// Tiny static server for the kingdom builder, plus a caching proxy for card
// art. No dependencies.
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  ART_CACHE, FETCH_GAP_MS, artFileName, wikiUrls, cachePath, download,
} from "./lib/art.mjs";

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
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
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
const misses = new Set();
let queue = Promise.resolve();
let lastFetch = 0;

async function loadAllowlist() {
  try {
    const cards = JSON.parse(await readFile(path.join(PUBLIC, "data", "cards.json"), "utf8"));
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
// A share link carries the whole setup in its hash, which runs to 800-odd
// characters. This trades that for a short code held in memory for a day --
// long enough to send someone a kingdom, short enough that nothing has to be
// stored on disk or cleaned up by hand. A restart drops them all, which is
// the honest bargain for not having a database.

const TINY_TTL_MS = 24 * 60 * 60 * 1000;
const TINY_MAX = 5000;
const TINY_MAX_HASH = 8192;
const tinyLinks = new Map();

function sweepTinyLinks() {
  const now = Date.now();
  for (const [code, entry] of tinyLinks) {
    if (entry.expires <= now) tinyLinks.delete(code);
  }
}

function newTinyCode() {
  for (let i = 0; i < 20; i++) {
    const code = Math.random().toString(36).slice(2, 9);
    if (!tinyLinks.has(code)) return code;
  }
  return null;
}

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
  if (typeof hash !== "string" || !hash || hash.length > TINY_MAX_HASH
      || !/^[A-Za-z0-9_-]+$/.test(hash)) {
    res.writeHead(400, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "bad hash" }));
  }

  sweepTinyLinks();
  if (tinyLinks.size >= TINY_MAX) {
    // Drop the oldest rather than refuse; Map keeps insertion order.
    tinyLinks.delete(tinyLinks.keys().next().value);
  }
  const code = newTinyCode();
  if (!code) {
    res.writeHead(503, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "no code available" }));
  }
  const expires = Date.now() + TINY_TTL_MS;
  tinyLinks.set(code, { hash, expires });
  console.log(`tiny link ${code} -> ${hash.length} chars, ${tinyLinks.size} held`);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ code, expires }));
}

function followTinyLink(code, res) {
  sweepTinyLinks();
  const entry = tinyLinks.get(code);
  if (!entry) {
    res.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    return res.end(
      '<!DOCTYPE html><meta charset="utf-8">'
      + '<title>Link expired</title>'
      + '<body style="font:16px system-ui;background:#15171c;color:#eef1f6;'
      + 'padding:40px;max-width:32em;margin:0 auto">'
      + "<h1 style=\"color:#e8b23a;font-size:18px\">That link has expired</h1>"
      + "<p>Tiny links last 24 hours. Ask for a fresh one, or use the full "
      + "link, which never expires.</p>"
      + '<p><a href="/" style="color:#e8b23a">Open the kingdom builder</a></p>',
    );
  }
  res.writeHead(302, { location: `/#g=${entry.hash}`, "cache-control": "no-store" });
  res.end();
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

  if (url.pathname.startsWith("/t/")) {
    return followTinyLink(decodeURIComponent(url.pathname.slice("/t/".length)), res);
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
  if (rel === "/" || rel === "") rel = "/index.html";

  // Resolve inside PUBLIC only.
  const file = path.join(PUBLIC, path.normalize(rel));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  try {
    const body = await readFile(file);
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}).listen(PORT, BIND, async () => {
  await loadAllowlist();
  console.log(`Dominion Kingdom Builder on http://${BIND}:${PORT}`);
});
