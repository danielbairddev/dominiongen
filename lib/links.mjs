// Short links for shared setups.
//
// A share link carries the whole setup in its hash, which runs to 800-odd
// characters. This trades that for a seven-character code.
//
// The store is an append-only JSONL file: one `{code, hash, at}` record per
// line, loaded into memory at boot and appended to on write. Append-only
// because nothing is ever deleted -- codes are permanent, so there is no
// compaction to do, and a crash mid-write can at worst leave one short line,
// which load() skips. No database, in keeping with the rest of this thing.
//
// Links used to live in memory with a 24-hour expiry. That was the honest
// bargain while the app shared a box with twenty others; now that it has its
// own, they persist.

import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

export const MAX_HASH = 8192;

// A guard against a public write endpoint filling the disk, not a real
// ceiling: 50k links is about 45 MB and far beyond any table's use.
export const DEFAULT_MAX = 50000;

// Base36, so 36^7 -- collisions are handled by retrying rather than by hoping.
const CODE_LENGTH = 7;
const CODE_ATTEMPTS = 20;

/** A hash is one of ours only if it looks like the base64url we emit. */
export function validHash(hash) {
  return typeof hash === "string"
    && hash.length > 0
    && hash.length <= MAX_HASH
    && /^[A-Za-z0-9_-]+$/.test(hash);
}

export function createLinkStore({ file, max = DEFAULT_MAX } = {}) {
  if (!file) throw new Error("createLinkStore needs a file");

  const byCode = new Map();
  const byHash = new Map();
  let loaded = false;
  // A crash mid-append can leave a last line with no newline on it. Appending
  // straight onto that would glue the next record to the broken one and lose
  // them both, so the first write after such a load opens with a newline.
  let needsNewline = false;

  function remember(code, hash) {
    byCode.set(code, hash);
    // First code wins, so a hash that somehow has two codes keeps the
    // older one and both keep resolving.
    if (!byHash.has(hash)) byHash.set(hash, code);
  }

  function newCode() {
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const code = Math.random().toString(36).slice(2, 2 + CODE_LENGTH);
      if (code.length === CODE_LENGTH && !byCode.has(code)) return code;
    }
    return null;
  }

  return {
    get size() { return byCode.size; },
    get file() { return file; },

    /** Read the file into memory. Missing file is fine -- it means no links yet. */
    async load() {
      let text;
      try {
        text = await readFile(file, "utf8");
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
        loaded = true;
        return { loaded: 0, skipped: 0 };
      }
      needsNewline = text.length > 0 && !text.endsWith("\n");
      let skipped = 0;
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        let rec;
        try {
          rec = JSON.parse(line);
        } catch {
          skipped++;
          continue;
        }
        if (rec && typeof rec.code === "string" && validHash(rec.hash)) {
          remember(rec.code, rec.hash);
        } else {
          skipped++;
        }
      }
      loaded = true;
      return { loaded: byCode.size, skipped };
    },

    /**
     * Code for this hash, creating one if it is new. The same setup always
     * gets the same code back, which keeps the file from growing every time
     * somebody shares the same kingdom twice.
     *
     * Returns { code, created }, or throws if the store is full.
     */
    async put(hash) {
      if (!loaded) throw new Error("call load() before put()");
      if (!validHash(hash)) throw new Error("bad hash");

      const existing = byHash.get(hash);
      if (existing) return { code: existing, created: false };

      if (byCode.size >= max) {
        const err = new Error(`link store is full (${max})`);
        err.full = true;
        throw err;
      }

      const code = newCode();
      if (!code) {
        const err = new Error("could not find a free code");
        err.full = true;
        throw err;
      }

      // Write before remembering, so a code is never handed out that would
      // not survive a restart.
      await mkdir(path.dirname(file), { recursive: true });
      const record = JSON.stringify({ code, hash, at: new Date().toISOString() });
      await appendFile(file, (needsNewline ? "\n" : "") + record + "\n");
      needsNewline = false;
      remember(code, hash);
      return { code, created: true };
    },

    /** The hash for a code, or undefined. */
    get(code) {
      return byCode.get(code);
    },
  };
}
