// Tiny static server for the kingdom builder, plus a caching proxy for card
// art. No dependencies.
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  ART_CACHE, FETCH_GAP_MS, artFileName, wikiUrls, cachePath, download,
} from "./lib/art.mjs";
import { createLinkStore, validHash, DEFAULT_MAX } from "./lib/links.mjs";
import { cleanKingdoms, cleanName, createHistory } from "./lib/history.mjs";
import { buildDb } from "./public/engine.js";
import { serveHarbor } from "./lib/harbor.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, "public");
const PORT = Number(process.env.PORT || 8099);
// Behind a reverse proxy, bind the loopback only, so the app is not also
// reachable on the public IP at this port. BIND=0.0.0.0 to serve directly.
const BIND = process.env.BIND || "0.0.0.0";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

// ── Card art ────────────────────────────────────────────────────────────────
//
// Paths and fetching live in lib/art.mjs, shared with bin/warm-art.mjs.
// Being a good guest about it:
//   - a card is fetched at most once, ever, then served from disk
//   - only cards that actually turn up in a kingdom are fetched at all
//   - one request at a time, spaced out, with an honest User-Agent
//   - misses are remembered, so a card with no art is not asked for twice
//
// The allowlist is the card database itself, so this cannot be used to fetch
// anything else.

let allowedCards = new Set();
let cardDb = null;
const misses = new Set();
let queue = Promise.resolve();
let lastFetch = 0;

async function loadAllowlist() {
  try {
    const cards = JSON.parse(await readFile(path.join(PUBLIC, "data", "cards.json"), "utf8"));
    cardDb = buildDb(cards);
    allowedCards = new Set(cards.map((c) => c.name));
    console.log(`Card art proxy armed for ${allowedCards.size} card names`);
  } catch (err) {
    console.error("Could not load card data; art proxy disabled.", err.message);
  }
  // Cards the warm run already found to have no art.
  try {
    const known = JSON.parse(await readFile(path.join(ROOT, "cache", "art-misses.json"), "utf8"));
    for (const name of Object.keys(known)) misses.add(name);
    if (misses.size) console.log(`${misses.size} cards known to have no art`);
  } catch { /* no warm run yet */ }
}

// One at a time, spaced out.
function enqueue(task) {
  const run = queue.then(async () => {
    const wait = Math.max(0, FETCH_GAP_MS - (Date.now() - lastFetch));
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      return await task();
    } finally {
      lastFetch = Date.now();
    }
  });
  queue = run.catch(() => {});
  return run;
}

async function getArt(cardName) {
  if (!allowedCards.has(cardName) || misses.has(cardName)) return null;
  const file = cachePath(cardName);
  try {
    return await readFile(file);
  } catch { /* not cached yet */ }

  return enqueue(async () => {
    try {
      return await readFile(file); // another request may have just cached it
    } catch { /* still not cached */ }
    let lastError = "unknown";
    for (const url of wikiUrls(artFileName(cardName))) {
      try {
        const body = await download(url);
        await mkdir(ART_CACHE, { recursive: true });
        await writeFile(file, body);
        console.log(`cached art: ${cardName} (${body.length}b)`);
        return body;
      } catch (err) {
        lastError = err.message;
      }
    }
    misses.add(cardName);
    console.log(`no art for ${cardName}: ${lastError}`);
    return null;
  });
}

// ── Tiny links ──────────────────────────────────────────────────────────────
//
// Tiny links. The store keeps them in a file so they survive a restart and a
// redeploy -- see lib/links.mjs. Point LINKS_DB somewhere outside the app
// directory on a server, so a deploy cannot take the file with it.

const LINKS_DB = process.env.LINKS_DB || path.join(ROOT, "data", "links.jsonl");
const tinyLinks = createLinkStore({
  file: LINKS_DB,
  max: Number(process.env.TINY_MAX || DEFAULT_MAX),
});

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function createTinyLink(req, res) {
  let hash;
  try {
    const body = JSON.parse(await readBody(req, 32 * 1024));
    hash = body && body.hash;
  } catch {
    hash = null;
  }
  // The hash is base64url, so anything else is not one of ours.
  if (!validHash(hash)) {
    res.writeHead(400, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "bad hash" }));
  }

  let result;
  try {
    result = await tinyLinks.put(hash);
  } catch (err) {
    const full = err.full === true;
    if (full) console.error(`tiny link refused: ${err.message}`);
    else console.error(`tiny link write failed: ${err.message}`);
    res.writeHead(full ? 507 : 500, { "content-type": "application/json" });
    return res.end(JSON.stringify({
      error: full ? "link store is full" : "could not save that link",
    }));
  }

  if (result.created) {
    console.log(`tiny link ${result.code} -> ${hash.length} chars, `
      + `${tinyLinks.size} stored`);
  }
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ code: result.code }));
}

function followTinyLink(code, res) {
  const hash = tinyLinks.get(code);
  if (!hash) {
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    return res.end(
      '<!DOCTYPE html><meta charset="utf-8">'
      + '<title>No such link</title>'
      + '<body style="font:16px system-ui;background:#15171c;color:#eef1f6;'
      + 'padding:40px;max-width:32em;margin:0 auto">'
      + "<h1 style=\"color:#e8b23a;font-size:18px\">No such link</h1>"
      + "<p>Tiny links do not expire, so this one was either mistyped or "
      + "never existed. Ask for a fresh one, or use the full link.</p>"
      + '<p><a href="/" style="color:#e8b23a">Open the kingdom builder</a></p>',
    );
  }
  res.writeHead(302, { location: `/#g=${hash}`, "cache-control": "no-store" });
  res.end();
}

// ── Everyone's kingdoms ─────────────────────────────────────────────────────
//
// Beside the links file unless told otherwise, so on a server it is outside
// the app directory too.

const kingdomHistory = createHistory({
  file: process.env.HISTORY_DB || path.join(path.dirname(LINKS_DB), "kingdoms.jsonl"),
});

function sendJson(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function recordKingdoms(req, res) {
  let deal;
  try {
    deal = JSON.parse(await readBody(req, 32 * 1024));
  } catch { /* refused below */ }
  if (!cardDb) return sendJson(res, 503, { error: "no card data" });
  const kingdoms = cleanKingdoms(cardDb, deal?.kingdoms);
  if (!kingdoms || !/^[a-z0-9]{8,40}$/.test(deal.id)) {
    return sendJson(res, 400, { error: "not a kingdom" });
  }
  try {
    await kingdomHistory.add(kingdoms, deal.id, cleanName(deal.by));
  } catch (err) {
    console.error(`kingdom not recorded: ${err.message}`);
    return sendJson(res, err.full ? 507 : 500, { error: "could not save that kingdom" });
  }
  sendJson(res, 200, { ok: true });
}

function listKingdoms(url, res) {
  const before = url.searchParams.get("before");
  sendJson(res, 200, kingdomHistory.page(/^\d+$/.test(before) ? Number(before) : undefined));
}

// ── Server ──────────────────────────────────────────────────────────────────

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");

  if (url.pathname === "/healthz") {
    res.writeHead(200, { "content-type": "text/plain" });
    return res.end("ok");
  }

  if (url.pathname === "/tiny" && req.method === "POST") {
    return createTinyLink(req, res);
  }

  if (url.pathname === "/kingdoms") {
    return req.method === "POST" ? recordKingdoms(req, res) : listKingdoms(url, res);
  }

  if (url.pathname.startsWith("/t/")) {
    return followTinyLink(decodeURIComponent(url.pathname.slice("/t/".length)), res);
  }

  // The old-fashioned face of the app, rendered on the server. Its own
  // path prefix, so no route above or below it changes.
  if (url.pathname === "/harbor" || url.pathname.startsWith("/harbor/")) {
    if (!/\.[a-z0-9]+$/i.test(url.pathname)) return serveHarbor(req, res, url, ROOT, kingdomHistory);
  }

  if (url.pathname.startsWith("/art/")) {
    const name = decodeURIComponent(url.pathname.slice("/art/".length));
    const body = await getArt(name);
    if (!body) {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("no art");
    }
    res.writeHead(200, {
      "content-type": "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
    });
    return res.end(body);
  }

  let rel = decodeURIComponent(url.pathname);
  // A directory asks for its index. "/" has always meant /index.html; a
  // folder one level down means the same thing, and without this it 404s,
  // so a link to a folder has to spell out index.html. Paths that do not
  // end in a slash are untouched, so nothing that resolved before changes.
  if (rel === "") rel = "/";
  if (rel.endsWith("/")) rel += "index.html";

  // Resolve inside PUBLIC only.
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  try {
    const body = await readFile(file);
    // The harbor sprites are the page's background and furniture, and
    // revalidating them on every navigation is what made the background
    // flash between pages. They are generated art that rarely changes, so
    // a day is safe; everything else keeps the revalidate-always it had.
    const sprite = rel.startsWith("/img/harbor/");
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": sprite ? "public, max-age=86400" : "no-cache",
    });
    res.end(body);
  } catch {
    // A folder asked for without its trailing slash. Serving the index
    // here would be wrong -- the page's own links are relative, so they
    // would resolve one level too high -- so send the browser to the
    // slashed form and let it ask again.
    try {
      await readFile(path.join(file, "index.html"));
      res.writeHead(301, { location: url.pathname + "/" + (url.search || "") });
      return res.end();
    } catch { /* not a folder either; fall through to the 404 */ }
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(PORT, BIND, async () => {
  await loadAllowlist();
  const { loaded, skipped } = await tinyLinks.load();
  const past = await kingdomHistory.load();
  console.log(`kingdoms: ${past.loaded} deals loaded from ${kingdomHistory.file}`
    + (past.skipped ? `, ${past.skipped} unreadable line(s) skipped` : ""));
  console.log(`tiny links: ${loaded} loaded from ${LINKS_DB}`
    + (skipped ? `, ${skipped} unreadable line(s) skipped` : ""));
  console.log(`Dominion Kingdom Builder on http://${BIND}:${PORT}`);
});
