// Pre-fetch card artwork so nobody waits at the table.
//
// Resumable: anything already in cache/art/ is skipped, so a stopped run picks
// up where it left off and a re-run after a new expansion only fetches what is
// new. Cards the wiki has no art for are recorded in cache/art-misses.json and
// not asked for again.
//
//   npm run warm-art            every Kingdom pile
//   npm run warm-art -- --all   also landscapes, non-Supply and basics
//
// Rate limited to one request every FETCH_GAP_MS with an honest User-Agent,
// and it asks the thumbnailer for a 320px copy rather than the full scan.

import { readFile, writeFile, mkdir, stat } from "node:fs/promises";
import path from "node:path";
import {
  ROOT, ART_CACHE, FETCH_GAP_MS, artFileName, wikiUrls, cachePath, download,
} from "../lib/art.mjs";

const MISSES_FILE = path.join(ROOT, "cache", "art-misses.json");
const WANTED_PURPOSES = new Set(["Kingdom Pile"]);
const ALL_PURPOSES = new Set([
  "Kingdom Pile", "Landscape", "Non-Supply", "Basic", "Status",
]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const all = process.argv.includes("--all");
  const purposes = all ? ALL_PURPOSES : WANTED_PURPOSES;

  const cards = JSON.parse(
    await readFile(path.join(ROOT, "public", "data", "cards.json"), "utf8"),
  );
  const wanted = cards
    .filter((c) => purposes.has(c.purpose))
    .sort((a, b) => a.name.localeCompare(b.name));

  await mkdir(ART_CACHE, { recursive: true });

  let misses = {};
  try {
    misses = JSON.parse(await readFile(MISSES_FILE, "utf8"));
  } catch { /* first run */ }

  const todo = [];
  let cached = 0;
  for (const card of wanted) {
    if (misses[card.name]) continue;
    if (await exists(cachePath(card.name))) {
      cached++;
      continue;
    }
    todo.push(card);
  }

  const known = Object.keys(misses).length;
  console.log(
    `${wanted.length} cards in scope — ${cached} already cached, ` +
    `${known} known to have no art, ${todo.length} to fetch.`,
  );
  if (!todo.length) return report(misses);

  const mins = Math.ceil((todo.length * FETCH_GAP_MS) / 60000);
  console.log(`One request every ${FETCH_GAP_MS}ms, so roughly ${mins} min.\n`);

  let got = 0;
  let bytes = 0;
  let failed = 0;

  for (const [i, card] of todo.entries()) {
    const urls = wikiUrls(artFileName(card.name));
    let saved = false;
    let lastError = "unknown";
    for (const url of urls) {
      try {
        const body = await download(url);
        await writeFile(cachePath(card.name), body);
        got++;
        bytes += body.length;
        saved = true;
        break;
      } catch (err) {
        lastError = err.message;
      }
      await sleep(FETCH_GAP_MS);
    }
    if (!saved) {
      misses[card.name] = lastError;
      failed++;
      console.log(`  no art: ${card.name} (${lastError})`);
    }
    if ((i + 1) % 25 === 0 || i === todo.length - 1) {
      console.log(
        `  ${i + 1}/${todo.length} — ${got} fetched, ${failed} without art, ` +
        `${(bytes / 1048576).toFixed(1)} MB`,
      );
    }
    await sleep(FETCH_GAP_MS);
  }

  await writeFile(MISSES_FILE, JSON.stringify(misses, null, 2));
  console.log(`\nDone: ${got} fetched (${(bytes / 1048576).toFixed(1)} MB), ${failed} without art.`);
  report(misses);
}

function report(misses) {
  const names = Object.keys(misses).sort();
  if (!names.length) return;
  console.log(`\n${names.length} cards have no artwork on the wiki:`);
  for (const n of names) console.log(`  ${n}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
