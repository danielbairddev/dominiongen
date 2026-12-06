// Tiny-link store tests. The point of the store is that a code survives a
// restart, so most of these write a file and then read it back with a second
// store, rather than trusting the in-memory maps.
//
// Run with: npm test

import { mkdtemp, readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createLinkStore, validHash, MAX_HASH } from "../lib/links.mjs";

let pass = 0;
const fails = [];
function ok(label, cond, detail = "") {
  if (cond) { pass++; return; }
  fails.push(`${label}${detail ? ` — ${detail}` : ""}`);
}
function eq(label, got, want) {
  ok(label, got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}
async function throws(label, fn, check = () => true) {
  try {
    await fn();
    fails.push(`${label} — expected a throw, got none`);
  } catch (err) {
    ok(label, check(err), `threw ${err.message}`);
  }
}

const dir = await mkdtemp(path.join(tmpdir(), "dominion-links-"));
const nth = (n) => path.join(dir, `links-${n}.jsonl`);

// ── validHash ────────────────────────────────────────────────────────────────

ok("base64url is a valid hash", validHash("abcDEF123_-"));
ok("empty is not", !validHash(""));
ok("non-string is not", !validHash(null));
ok("punctuation is not", !validHash("abc!def"));
ok("a hash at the limit is valid", validHash("a".repeat(MAX_HASH)));
ok("a hash past the limit is not", !validHash("a".repeat(MAX_HASH + 1)));

// ── A fresh store ────────────────────────────────────────────────────────────

{
  const file = nth("fresh");
  const store = createLinkStore({ file });
  const { loaded, skipped } = await store.load();
  eq("a missing file loads nothing", loaded, 0);
  eq("and skips nothing", skipped, 0);
  eq("and the store is empty", store.size, 0);
  eq("an unknown code resolves to nothing", store.get("nope"), undefined);
}

await throws("put before load is refused",
  () => createLinkStore({ file: nth("unloaded") }).put("abc"));

// ── Writing and reading back ─────────────────────────────────────────────────

{
  const file = nth("roundtrip");
  const a = createLinkStore({ file });
  await a.load();

  const first = await a.put("HASH_one");
  eq("a new hash is created", first.created, true);
  eq("the code is seven characters", first.code.length, 7);
  ok("the code is base36", /^[a-z0-9]{7}$/.test(first.code), first.code);
  eq("it resolves in the same store", a.get(first.code), "HASH_one");

  const again = await a.put("HASH_one");
  eq("the same hash gives the same code", again.code, first.code);
  eq("and is not reported as created", again.created, false);
  eq("and does not grow the store", a.size, 1);

  const second = await a.put("HASH_two");
  ok("a different hash gets a different code", second.code !== first.code);
  eq("now two are held", a.size, 2);

  // The actual point: a second store over the same file sees both.
  const b = createLinkStore({ file });
  const { loaded, skipped } = await b.load();
  eq("a restart loads both links", loaded, 2);
  eq("with nothing unreadable", skipped, 0);
  eq("the first code still resolves", b.get(first.code), "HASH_one");
  eq("the second code still resolves", b.get(second.code), "HASH_two");
  eq("and a repeat still dedupes after a restart",
    (await b.put("HASH_one")).code, first.code);

  const lines = (await readFile(file, "utf8")).trim().split("\n");
  eq("one line per distinct hash", lines.length, 2);
  const rec = JSON.parse(lines[0]);
  eq("a record carries its code", rec.code, first.code);
  eq("a record carries its hash", rec.hash, "HASH_one");
  ok("a record carries a timestamp", !Number.isNaN(Date.parse(rec.at)), rec.at);
}

// ── Damaged files ────────────────────────────────────────────────────────────

{
  const file = nth("damaged");
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file,
    JSON.stringify({ code: "good001", hash: "KEEP_me" }) + "\n"
    + "{ this is not json\n"
    + "\n"
    + JSON.stringify({ code: "nohash" }) + "\n"
    + JSON.stringify({ code: "bad0002", hash: "not valid!" }) + "\n"
    // A crash mid-append leaves a truncated last line.
    + '{"code":"trunc00","hash":"HAL',
  );
  const store = createLinkStore({ file });
  const { loaded, skipped } = await store.load();
  eq("the good record survives", loaded, 1);
  eq("four bad ones are skipped", skipped, 4);
  eq("and the good one resolves", store.get("good001"), "KEEP_me");
  ok("a blank line is not counted as damage", skipped === 4);

  // And the store still works afterwards.
  const added = await store.put("AFTER_damage");
  eq("a link can still be added", added.created, true);
  const reread = createLinkStore({ file });
  await reread.load();
  eq("and it survives the next restart", reread.get(added.code), "AFTER_damage");
}

// ── The cap ──────────────────────────────────────────────────────────────────

{
  const file = nth("full");
  const store = createLinkStore({ file, max: 2 });
  await store.load();
  await store.put("one");
  await store.put("two");
  eq("the store reaches its cap", store.size, 2);
  await throws("a third distinct link is refused",
    () => store.put("three"), (err) => err.full === true);
  eq("an existing hash is still served when full",
    (await store.put("one")).created, false);
  eq("and nothing was dropped to make room", store.size, 2);
}

// ── Bad input ────────────────────────────────────────────────────────────────

{
  const store = createLinkStore({ file: nth("badinput") });
  await store.load();
  await throws("an invalid hash is refused", () => store.put("no spaces here"));
  await throws("an empty hash is refused", () => store.put(""));
  eq("and none of it was stored", store.size, 0);
}

ok("a store needs a file", (() => {
  try { createLinkStore({}); return false; } catch { return true; }
})());

await rm(dir, { recursive: true, force: true });

// ── Report ───────────────────────────────────────────────────────────────────

console.log(`${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log("  FAIL " + f);
  process.exit(1);
}
