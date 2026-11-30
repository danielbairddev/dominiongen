// Where a card's artwork lives on the Dominion Strategy Wiki, and where we
// keep our copy. Shared by the server's /art proxy and bin/warm-art.mjs so
// the two can never disagree about a path.

import crypto from "node:crypto";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(HERE, "..");
export const ART_CACHE = path.join(ROOT, "cache", "art");

export const UA = "dominion-kingdom-builder/1.0 (personal board game tool)";
export const FETCH_GAP_MS = 600;
export const ART_WIDTH = 320;
const MAX_ART_BYTES = 4 * 1024 * 1024;

// Split piles ("Patrician/Emporium") have no file of their own; the wiki names
// the halves separately, so use the first one.
export function artFileName(cardName) {
  const base = cardName.split("/")[0].trim();
  return `${base.replace(/ /g, "_")}Art.jpg`;
}

// MediaWiki stores a file under the first two hex digits of the MD5 of its
// name, so every path is derivable and no lookup call is ever needed. The
// thumbnailer's 320px copy is about a fifteenth the bytes of the original,
// which is kinder to the wiki and plenty for a tile; fall back to the full
// image where no thumbnail exists.
export function wikiUrls(fileName) {
  const hash = crypto.createHash("md5").update(fileName).digest("hex");
  const dir = `${hash[0]}/${hash.slice(0, 2)}`;
  const file = encodeURI(fileName);
  const base = "https://wiki.dominionstrategy.com/images";
  return [
    `${base}/thumb/${dir}/${file}/${ART_WIDTH}px-${file}`,
    `${base}/${dir}/${file}`,
  ];
}

export function cachePath(cardName) {
  const safe = cardName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return path.join(ART_CACHE, `${safe}.jpg`);
}

export function download(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "user-agent": UA } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }
      const chunks = [];
      let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > MAX_ART_BYTES) {
          req.destroy();
          return reject(new Error("too large"));
        }
        chunks.push(c);
      });
      res.on("end", () => resolve(Buffer.concat(chunks)));
    });
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("timeout")));
  });
}
