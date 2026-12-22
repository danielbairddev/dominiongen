// Every kingdom anyone has generated, for the "Everyone's kingdoms" screen.
//
// Like the tiny links, an append-only JSONL file read into memory at boot: one
// `{id, at, by, kingdoms}` record per deal. `by` is the dealer's profile name,
// left out if they never set one; no address or collection is kept.
//
// Anyone can post to this and everyone sees the result, so a board is rebuilt
// from the card database rather than stored as sent: the only free text that
// can get in is that one short name.

import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

export const PAGE_SIZE = 20;
// A guard against filling the disk, as for the links.
export const DEFAULT_MAX = 50000;
const MAX_KINGDOMS = 12;

/** The board with everything but known cards refused, or null if it is not one. */
export function cleanBoard(db, raw) {
  if (!raw || typeof raw !== "object") return null;
  let bad = false;
  const card = (name) => {
    if (name == null) return null;
    if (typeof name === "string" && db.byName.has(name)) return name;
    bad = true;
    return null;
  };
  const cards = (names, max, purpose) => {
    if (names == null) return [];
    if (!Array.isArray(names) || names.length > max || new Set(names).size !== names.length) {
      bad = true;
      return [];
    }
    return names.map((n) => {
      const name = card(n);
      if (!name || (purpose && db.byName.get(name).purpose !== purpose)) bad = true;
      return name;
    });
  };
  const pairs = (obj, key) => {
    const entries = Object.entries(obj || {});
    if (entries.length > 10) bad = true;
    return bad ? {} : Object.fromEntries(entries.map(([k, v]) => {
      if (!key(k)) bad = true;
      return [k, card(v)];
    }));
  };
  const flag = (v) => (typeof v === "boolean" ? v : null);

  const board = {
    kingdom: cards(raw.kingdom, 10, "Kingdom Pile"),
    landscapes: cards(raw.landscapes, 10, "Landscape"),
    ally: card(raw.ally),
    prophecy: card(raw.prophecy),
    // Keyed by what the pile is for: "Bane", "Ferryman" and so on.
    extraPiles: pairs(raw.extraPiles, (k) => /^[A-Za-z][A-Za-z' -]{0,39}$/.test(k)),
    traits: pairs(raw.traits, (k) => db.byName.has(k)),
    obelisk: card(raw.obelisk),
    druidBoons: cards(raw.druidBoons, 3),
    useColony: flag(raw.useColony),
    useShelters: flag(raw.useShelters),
  };
  return bad || !board.kingdom.length ? null : board;
}

const MAX_NAME = 30;

/** A profile name fit to show, or null for none. "Default" is not a name. */
export function cleanName(raw) {
  if (typeof raw !== "string") return null;
  // \p{C} is control and invisible characters, including the ones that
  // reverse the text around them.
  const name = [...raw.replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim()]
    .slice(0, MAX_NAME).join("").trim();
  return !name || name.toLowerCase() === "default" ? null : name;
}

/** Every board of a deal, cleaned, or null if any of them is not a kingdom. */
export function cleanKingdoms(db, raw) {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_KINGDOMS) return null;
  const boards = raw.map((b) => cleanBoard(db, b));
  return boards.every(Boolean) ? boards : null;
}

export function createHistory({ file, max = DEFAULT_MAX } = {}) {
  if (!file) throw new Error("createHistory needs a file");
  const deals = [];
  const ids = new Set();
  let loaded = false;
  // See lib/links.mjs: a crash can leave a last line with no newline.
  let needsNewline = false;

  return {
    get size() { return deals.length; },
    get file() { return file; },

    /** Read the file into memory. A missing one means nothing generated yet. */
    async load() {
      let text = "";
      try {
        text = await readFile(file, "utf8");
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      needsNewline = text.length > 0 && !text.endsWith("\n");
      let skipped = 0;
      for (const line of text.split("\n")) {
        if (!line.trim()) continue;
        try {
          const rec = JSON.parse(line);
          if (!Array.isArray(rec.kingdoms) || !rec.at) throw new Error("not a deal");
          deals.push(rec);
          if (rec.id) ids.add(rec.id);
        } catch {
          skipped++;
        }
      }
      loaded = true;
      return { loaded: deals.length, skipped };
    },

    /**
     * Add a deal of already-cleaned boards. `id` is the sender's own, so a
     * phone that lost the answer can send it again without it counting twice.
     * Returns whether it was new; throws if the store is full.
     */
    async add(kingdoms, id = null, by = null) {
      if (!loaded) throw new Error("call load() before add()");
      if (id && ids.has(id)) return false;
      if (deals.length >= max) {
        const err = new Error(`kingdom history is full (${max})`);
        err.full = true;
        throw err;
      }
      if (id) ids.add(id);
      const rec = { id, at: new Date().toISOString(), ...(by && { by }), kingdoms };
      const lead = needsNewline ? "\n" : "";
      needsNewline = false;
      try {
        await mkdir(path.dirname(file), { recursive: true });
        await appendFile(file, lead + JSON.stringify(rec) + "\n");
      } catch (err) {
        if (id) ids.delete(id);
        needsNewline = true;   // the append may have got part way
        throw err;
      }
      deals.push(rec);
      return true;
    },

    /**
     * Newest first. `before` is the `next` of the page above, a position in
     * the file, so new deals arriving do not shift the pages under a reader.
     */
    page(before = deals.length, size = PAGE_SIZE) {
      const end = Math.max(0, Math.min(deals.length, before));
      const start = Math.max(0, end - size);
      return {
        total: deals.reduce((n, d) => n + d.kingdoms.length, 0),
        deals: deals.slice(start, end).reverse()
          .map(({ at, by, kingdoms }) => ({ at, by: by || null, kingdoms })),
        next: start > 0 ? start : null,
      };
    },
  };
}
