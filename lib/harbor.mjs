// The old-fashioned face of the app, rendered on the server.
//
// Pages arrive as finished HTML. Nothing is assembled in the browser, there
// is no loading state and no script building the furniture in front of you
// -- which is how a page of this vintage behaved, and the only way it can
// really feel like one. Choices are form posts; the server writes the
// cookie and redirects; the browser asks for the next page.
//
// It runs the real engine: the same engine.js and picklist.js the new app
// loads, imported here instead of duplicated.
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  buildDb, generateSession, boardOf, victoryPileCount, costString, DEFAULT_OPTIONS,
  SET_ORDER, SETS_WITH_SECOND_EDITION,
} from "../public/engine.js";
import {
  buildPickList, seedBoxMap, collectWanted, boxLanes, slotDisplay,
  isComponentSlot, BOX_ORDERS,
} from "../public/picklist.js";
import { qrSvg } from "../public/qr.js";

const COOKIE = "dkbh";
const DEFAULT_OWNED = [{ set: "Base", edition: 2 }];
const DEFAULT_OPTS = {
  numKingdoms: 2, uniquePiles: true, maxLandscapes: 2,
  maxWays: 1, sortOrder: "cost",
};

// The card database is built once, when the server starts, rather than
// fetched and parsed by every visitor on every page. That alone is most of
// the difference between this and the version that ran in the browser.
let dbPromise = null;
function db(root) {
  if (!dbPromise) {
    dbPromise = readFile(path.join(root, "public", "data", "cards.json"), "utf8")
      .then((t) => buildDb(JSON.parse(t)));
  }
  return dbPromise;
}

export const esc = (s) => String(s).replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ── the cookie ─────────────────────────────────────────────────────────────
function readCookie(req) {
  const raw = (req.headers.cookie || "").split(";")
    .map((p) => p.trim()).find((p) => p.startsWith(COOKIE + "="));
  if (!raw) return {};
  try { return JSON.parse(decodeURIComponent(raw.slice(COOKIE.length + 1))); }
  catch { return {}; }
}

function cookieHeader(st) {
  const body = encodeURIComponent(JSON.stringify(st));
  // Cookies are capped at about 4KB. Ticks are the only part that grows, so
  // they are what gets dropped if the thing will not fit -- losing which
  // piles you have pulled is bad, losing the whole setup is worse.
  const value = body.length > 3500
    ? encodeURIComponent(JSON.stringify({ ...st, checks: {} }))
    : body;
  return `${COOKIE}=${value}; Path=/harbor; Max-Age=31536000; SameSite=Lax`;
}

// Which edition to serve. The phone gets the small one unless the reader
// says otherwise -- and that choice sticks, because somebody who asked for
// the full site on a phone meant it. A separate edition is how a site of
// this age handled a small screen: not one page that reflows, but two
// pages, with a link at the foot to cross between them.
const PHONE = /iphone|ipod|android.*mobile|windows phone|blackberry|iemobile|opera mini/i;
function wantsMobile(req, st) {
  if (st.view === "full") return false;
  if (st.view === "mobile") return true;
  return PHONE.test(req.headers["user-agent"] || "");
}

function normalise(raw) {
  const st = { ...raw };
  if (!Array.isArray(st.owned) || !st.owned.length) st.owned = DEFAULT_OWNED;
  st.opts = { ...DEFAULT_OPTS, ...(st.opts || {}) };
  st.opts.numKingdoms = Math.max(1, Math.min(12, Number(st.opts.numKingdoms) || 2));
  if (!st.checks || typeof st.checks !== "object") st.checks = {};
  st.boxStyle = st.boxStyle === "alpha" ? "alpha" : "per-set";
  st.boxOrder = BOX_ORDERS[st.boxOrder] ? st.boxOrder : "name";
  if (st.view !== "mobile" && st.view !== "full") delete st.view;
  return st;
}

function deal(D, st) {
  const session = generateSession(D, {
    owned: st.owned,
    kingdoms: Array.from({ length: st.opts.numKingdoms }, () => ({})),
    uniquePiles: st.opts.uniquePiles,
    maxLandscapes: st.opts.maxLandscapes,
    maxWays: st.opts.maxWays ?? DEFAULT_OPTIONS.maxWays,
    sortOrder: st.opts.sortOrder,
    seed: st.seed ?? undefined,
  });
  st.seed = session.seed;
  return session;
}

// A deal somebody asked for, added to everyone's kingdoms. Only the forms
// call this: a page load deals too, but that is as often a crawler.
async function dealAndRecord(D, st, history) {
  let session;
  try {
    session = deal(D, st);
  } catch { return; /* the page they land on says why */ }
  try {
    await history?.add(session.kingdoms.map(boardOf));
  } catch (err) {
    console.error(`kingdom not recorded: ${err.message}`);
  }
}

async function load(root, req) {
  const st = normalise(readCookie(req));
  const D = await db(root);
  const boxMap = seedBoxMap(D, st.owned, st.boxStyle, st.boxOrder);
  let session = null, dealError = null;
  try {
    session = deal(D, st);
  } catch (err) {
    dealError = err.message;
  }
  return { st, db: D, boxMap, session, dealError };
}

// ── chrome ─────────────────────────────────────────────────────────────────
const TABS = [
  ["", "Pick List"], ["boxes", "Box View"], ["play", "Play"],
  ["generate", "Generate"], ["settings", "Settings"], ["share", "Share"],
  ["help", "Help"],
];

function shell(here, title, ctx, main) {
  const { st, session } = ctx;
  const tabs = TABS.map(([slug, label]) =>
    `<td class="tab${slug === here ? " tab-on" : ""}"><a href="/harbor/${slug}">${label}</a></td>`).join("");

  const owned = new Map(st.owned.map((o) => [o.set, o]));
  const sets = SET_ORDER.map((set) => {
    const on = owned.has(set);
    return `<label><input type="checkbox" name="set" value="${esc(set)}"${on ? " checked" : ""}
      onchange="this.form.submit()"> ${esc(set)}`
      + (on && SETS_WITH_SECOND_EDITION.has(set) && owned.get(set).edition === 2
        ? ' <span class="ed">2e</span>' : "") + "</label>";
  }).join("");

  const kings = session
    ? session.kingdoms.map((k) =>
      `<a href="/harbor/play#k${k.index}">&nbsp;&nbsp;Kingdom ${k.index}
        <span class="dim">${k.players}p</span></a>`).join("")
    : "<i>nothing dealt</i>";

  const t = ctx.totals;
  const stats = session ? `
    <tr><td>Kingdoms</td><td align="right"><b>${session.kingdoms.length}</b></td></tr>
    ${t ? `<tr><td>Piles to pull</td><td align="right"><b>${t.total}</b></td></tr>
    <tr><td>Pulled so far</td><td align="right"><b>${t.pulled}</b></td></tr>
    <tr><td>Still to pull</td><td align="right"><b class="hot">${t.total - t.pulled}</b></td></tr>` : ""}
    <tr><td>Seed</td><td align="right"><b>${st.seed}</b></td></tr>` : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Kingdom Builder :: ${esc(title)}</title>
<link rel="stylesheet" href="/harbor/harbor.css">
</head>
<body>
<table class="shell" cellpadding="0" cellspacing="0">
<colgroup><col width="198"><col width="582"></colgroup>

<tr><td class="masthead" colspan="2">
  <table cellpadding="0" cellspacing="0" width="100%"><tr>
    <td width="76"><img src="/img/harbor/castle.png" width="64" height="48" alt="" class="crest"></td>
    <td class="wordmark">
      <span class="wm-main">Kingdom Builder</span><br>
      <span class="wm-sub">Deal several Dominion kingdoms at once &middot; pull every pile in one walk</span>
    </td>
    <td class="masthead-right" align="right" width="150">
      <b>Welcome back</b><br>
      <a href="/">New App</a> | <a href="/harbor/help">Help</a>
    </td>
  </tr></table>
</td></tr>

<tr><td class="tabrow" colspan="2">
  <table cellpadding="0" cellspacing="0"><tr>${tabs}<td class="tab-filler">&nbsp;</td></tr></table>
</td></tr>

<tr>
<td class="sidebar" valign="top">
  <div class="box"><div class="box-cap">Kingdoms</div>
    <div class="box-body nav">${kings}</div></div>
  <form method="post" action="/harbor/sets">
  <div class="box"><div class="box-cap">Sets Owned</div>
    <div class="box-body nav sets">${sets}
      <noscript><div class="btnrow"><button class="btn" type="submit">Apply</button></div></noscript>
    </div></div>
  </form>
  <form method="post" action="/harbor/deal">
  <div class="box"><div class="box-cap">Deal Again</div>
    <div class="box-body">
      <table cellpadding="0" cellspacing="0" width="100%">
      <tr><td class="f-lab">Kingdoms</td>
          <td><input type="text" name="n" value="${st.opts.numKingdoms}" size="3" class="f-num"></td></tr>
      <tr><td class="f-lab">No repeats</td>
          <td><input type="checkbox" name="unique"${st.opts.uniquePiles ? " checked" : ""}></td></tr>
      </table>
      <div class="btnrow"><button type="submit" class="btn btn-go">Generate</button></div>
    </div></div>
  </form>
  <div class="box"><div class="box-cap">Statistics</div>
    <div class="box-body stats"><table cellpadding="0" cellspacing="0" width="100%">${stats}</table></div></div>
</td>

<td class="content" valign="top">${ctx.session ? main : dealErrorBox(ctx)}</td>
</tr>

<tr><td class="statusbar" colspan="2">
  <table cellpadding="0" cellspacing="0" width="100%"><tr>
    <td>Kingdom Builder &middot; snowyvillage.net</td>
    <td align="center">Rendered on the server, the old way</td>
    <td align="right">Best viewed at 800&times;600 or better &middot;
      <a href="/harbor/${here}?view=mobile">Small screen version</a></td>
  </tr></table>
</td></tr>
</table>
</body>
</html>`;
}


/* The small edition. One column, no side panels beside the content -- they
   go underneath, where they are still all on the page and still nothing
   folds. The furniture is the same furniture, drawn to a narrower measure,
   and a link at the foot crosses to the full site. */
function shellMobile(here, title, ctx, main) {
  const { st, session } = ctx;
  const nav = TABS.map(([slug, label]) =>
    `<a class="mtab${slug === here ? " on" : ""}" href="/harbor/${slug}">${label}</a>`).join("");

  const owned = new Map(st.owned.map((o) => [o.set, o]));
  const sets = SET_ORDER.map((set) => {
    const on = owned.has(set);
    return `<label><input type="checkbox" name="set" value="${esc(set)}"${on ? " checked" : ""}> ${esc(set)}</label>`;
  }).join("");

  const t = ctx.totals;
  const summary = session
    ? `${session.kingdoms.length} kingdom${session.kingdoms.length === 1 ? "" : "s"}`
      + (t ? ` \u00b7 ${t.total - t.pulled} of ${t.total} still to pull` : "")
      + ` \u00b7 seed ${st.seed}`
    : "nothing dealt";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kingdom Builder :: ${esc(title)}</title>
<link rel="stylesheet" href="/harbor/harbor.css">
<link rel="stylesheet" href="/harbor/mobile.css">
</head>
<body class="m">

<div class="mhead">
  <img src="/img/harbor/castle.png" width="32" height="24" alt="">
  <span class="mtitle">Kingdom Builder</span>
</div>

<div class="mnav">${nav}</div>

<div class="mbar">${esc(summary)}</div>

<div class="mmain">${ctx.session ? main : dealErrorBox(ctx)}</div>

<form method="post" action="/harbor/deal">
<div class="box"><div class="box-cap">Deal Again</div>
  <div class="box-body">
    <label class="mrow">Kingdoms
      <input type="text" name="n" value="${st.opts.numKingdoms}" size="3" class="f-num"></label>
    <label class="mrow"><input type="checkbox" name="unique"${st.opts.uniquePiles ? " checked" : ""}>
      No repeats</label>
    <div class="btnrow"><button type="submit" class="btn btn-go">Generate</button></div>
  </div></div>
</form>

<form method="post" action="/harbor/sets">
<div class="box"><div class="box-cap">Sets Owned</div>
  <div class="box-body nav sets msets">${sets}
    <div class="btnrow"><button class="btn" type="submit">Apply</button></div>
  </div></div>
</form>

<div class="mfoot">
  Kingdom Builder &middot; snowyvillage.net<br>
  <a href="/harbor/${here}?view=full">View the full site</a> &middot;
  <a href="/">The new app</a>
</div>
</body>
</html>`;
}

function dealErrorBox(ctx) {
  return `<div class="box"><div class="box-cap">Cannot Deal That</div>
    <div class="box-body"><p class="dealerr">${esc(ctx.dealError || "Nothing dealt.")}</p>
    <p class="hint">Lower the number of kingdoms on the left, or tick another
    set you own, then press Generate again.</p></div></div>`;
}
export { shell, shellMobile, wantsMobile, load, cookieHeader, db };

// ── pages ──────────────────────────────────────────────────────────────────
const tickForm = (back) =>
  `<form id="tick" method="post" action="/harbor/tick">
     <input type="hidden" name="back" value="${esc(back)}"></form>`;

const tickBtn = (slot, on) =>
  `<button class="tickbtn${on ? " on" : ""}" form="tick" type="submit" name="slot"
     value="${esc(slot)}" title="${on ? "Put it back" : "Mark it pulled"}">${on ? "&#10003;" : "&nbsp;"}</button>`;

function totalsOf(ctx) {
  if (!ctx.session) return null;
  const pl = buildPickList(ctx.db, ctx.session, ctx.boxMap);
  const rows = [...pl.boxes.flatMap((b) => b.rows), ...pl.unplaced];
  return { total: rows.length, pulled: rows.filter((r) => ctx.st.checks[r.slotKey]).length, pl };
}

function pickList(ctx) {
  const { st, session } = ctx;
  const { pl, total, pulled } = ctx.totals;
  const groups = [...pl.boxes];
  if (pl.unplaced.length) groups.push({ name: "Not in your box map", rows: pl.unplaced });

  const grids = groups.map((box) => {
    const done = box.rows.filter((r) => st.checks[r.slotKey]).length;
    const head = `<div class="setbar">${esc(box.name)}
      <span class="setbar-right">${box.rows.length
        ? `${done} of ${box.rows.length} pulled` : "nothing from this box"}</span></div>`;
    if (!box.rows.length) return head + '<div class="emptybox">Leave it shut.</div>';
    const body = box.rows.map((r, i) => {
      const on = !!st.checks[r.slotKey];
      const kb = r.kingdoms.map((n) => `<span class="kb k${((n - 1) % 6) + 1}">K${n}</span>`).join(" ")
        || '<span class="kb kx">&mdash;</span>';
      const extra = r.cards.length ? `<div class="sub">${r.cards.map(esc).join(", ")}</div>` : "";
      const note = r.notes.length ? `<div class="sub note">${r.notes.map(esc).join(" · ")}</div>` : "";
      return `<tr class="${i % 2 ? "r2" : "r1"}${on ? " got" : ""}">
        <td class="tick">${tickBtn(r.slotKey, on)}</td>
        <td class="pile">${esc(r.name)}${extra}${r.count ? `<div class="sub note"><b>!</b> ${esc(r.count.long)}</div>` : ""}${note}</td>
        <td class="cost opt">${r.cost == null ? "&mdash;" : esc(costString(r.cost))}</td>
        <td class="kcell">${kb}</td>
        <td class="${on ? "done" : "todo"}">${on ? "yes" : "no"}</td></tr>`;
    }).join("");
    return head + `<table class="grid" cellpadding="0" cellspacing="0" width="100%">
      <tr class="gh"><th width="26">&nbsp;</th><th align="left">Pile</th>
      <th width="52" class="opt">Cost</th><th width="76">Kingdom</th>
      <th width="52">Pulled</th></tr>
      ${body}</table>`;
  }).join("");

  const warn = session.warnings.length
    ? `<div class="box"><div class="box-cap">Worth Knowing</div><div class="box-body">
       <ul class="warnlist">${session.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
       </div></div>` : "";

  return `${tickForm("")}${warn}
  <div class="box">
    <div class="box-cap">Pick List — ${session.kingdoms.length === 1
      ? "Kingdom 1" : `Kingdoms 1–${session.kingdoms.length}`}
      <span class="cap-right">${total} piles · ${total - pulled} still to pull</span></div>
    <div class="box-body">
      <div class="toolbar">
        <form method="post" action="/harbor/reset" class="inlineform">
          <button class="btn" type="submit">Reset Ticks</button></form>
        <a class="btn btnlink" href="/harbor/boxes">Box View</a>
        <a class="btn btnlink" href="/harbor/play">Play</a>
        <a class="btn btnlink" href="/harbor/share">Share</a>
        <span class="toolbar-note">Click the box beside a pile when it is out.
          Boxes are listed in the order they sit on your shelf.</span>
      </div>
      ${grids}
    </div></div>`;
}

function boxesPage(ctx) {
  const { st, db: D, session, boxMap } = ctx;
  const wanted = collectWanted(D, session,
    { basics: st.highlightBasics ? "all" : "conditional" });

  const grids = boxMap.boxes.filter((b) => b.slots.length).map((box) => {
    const lanes = boxLanes(box);
    if (!lanes.length) return "";
    const depth = Math.max(...lanes.map((l) => l.length));
    let rows = "";
    for (let r = 0; r < depth; r++) {
      rows += "<tr>" + lanes.map((lane) => {
        const slot = lane[r];
        if (slot == null) return '<td class="bc pad">&nbsp;</td>';
        const { label, set, component, blank } = slotDisplay(D, slot);
        if (blank) return '<td class="bc blank">&nbsp;</td>';
        if (component || isComponentSlot(slot)) {
          return `<td class="bc comp" title="a tray compartment, not a pile">${esc(label)}</td>`;
        }
        const entry = wanted.get(slot);
        const on = !!st.checks[slot];
        if (!entry) return `<td class="bc" title="${esc(set || "")}">${esc(label)}</td>`;
        const ks = [...entry.kingdoms].sort((a, b) => a - b)
          .map((n) => `<i class="k${((n - 1) % 6) + 1}">${n}</i>`).join("");
        return `<td class="bc want${on ? " done" : ""}">
          <button class="cellbtn" form="tick" type="submit" name="slot" value="${esc(slot)}"
            title="${on ? "Put it back" : "Mark it pulled"}"><span class="bl">${esc(label)}</span></button>
          <span class="bk">${ks}</span></td>`;
      }).join("") + "</tr>";
    }
    const hits = box.slots.filter((s) => wanted.has(s));
    const got = hits.filter((s) => st.checks[s]).length;
    return `<div class="setbar">${esc(box.name)}
      <span class="setbar-right">${hits.length
        ? `${got} of ${hits.length} pulled` : "nothing from this box"}</span></div>
      <div class="boxwrap"><table class="boxgrid" cellpadding="0" cellspacing="0"
      width="100%">${rows}</table></div>`;
  }).join("") || '<div class="emptybox">No boxes laid out yet.</div>';

  const orderOpts = Object.entries(BOX_ORDERS).map(([k, v]) =>
    `<option value="${esc(k)}"${st.boxOrder === k ? " selected" : ""}>${esc(v.label || k)}</option>`).join("");

  return `${tickForm("boxes")}
  <div class="box">
    <div class="box-cap">Box Layout
      <span class="cap-right">Highlighted compartments are the ones to open</span></div>
    <div class="box-body">
      <form method="post" action="/harbor/boxstyle">
      <div class="toolbar">
        <button class="btn" type="submit" name="style" value="per-set">One Box Per Set</button>
        <button class="btn" type="submit" name="style" value="alpha">Alphabetical</button>
        <label class="inline">Shelf order
          <select name="order" class="f-sel" onchange="this.form.submit()">${orderOpts}</select></label>
        <noscript><button class="btn" type="submit">Apply</button></noscript>
        <span class="toolbar-note">Click a compartment to tick that pile off.
          Grey compartments are dividers and inserts, not piles.</span>
      </div></form>
      ${grids}
    </div></div>`;
}

function playPage(ctx) {
  const cardOf = (x) => x?.card || x;
  const typeList = (c) => (c.types || []).join(" · ");
  const line = (x) => typeof x === "string" ? x : (x?.text || x?.name || "");

  return ctx.session.kingdoms.map((k) => {
    const piles = k.kingdomPiles.map((p, i) => {
      const c = cardOf(p);
      const marks = (p.marks || []).length ? ` <span class="mark">${p.marks.map(esc).join(" ")}</span>` : "";
      const count = victoryPileCount(c);
      const warn = count ? `<div class="sub note"><b>!</b> ${esc(count.long)}</div>` : "";
      const text = c.instructions
        ? `<div class="ctext">${esc(c.instructions).replace(/\n/g, "<br>")}</div>` : "";
      return `<tr class="${i % 2 ? "r2" : "r1"}">
        <td class="pile">${esc(c.name)}${marks}${warn}${text}</td>
        <td class="cost">${c.cost == null ? "&mdash;" : esc(costString(c.cost))}</td>
        <td class="tsmall opt">${esc(typeList(c))}</td>
        <td class="tsmall opt">${esc(c.set || "")}</td>
        <td class="cost opt">${p.size ?? ""}</td></tr>`;
    }).join("");

    const land = k.landscapes?.length ? `<div class="subcap">Landscapes</div>
      <table class="grid" cellpadding="0" cellspacing="0" width="100%">
      ${k.landscapes.map((l, i) => { const c = cardOf(l); return `<tr class="${i % 2 ? "r2" : "r1"}">
        <td class="pile">${esc(c.name)}${c.instructions
          ? `<div class="ctext">${esc(c.instructions).replace(/\n/g, "<br>")}</div>` : ""}</td>
        <td class="tsmall" width="118">${esc(typeList(c))}</td>
        <td class="tsmall" width="92">${esc(c.set || "")}</td></tr>`; }).join("")}</table>` : "";

    const extras = [...(k.extraPiles || []), ...(k.setAside || []), ...(k.nonSupply || [])];
    const extraHtml = extras.length ? `<div class="subcap">Extra Piles, Set Aside &amp; Non-Supply</div>
      <table class="grid" cellpadding="0" cellspacing="0" width="100%">
      ${extras.map((e, i) => { const c = cardOf(e); return `<tr class="${i % 2 ? "r2" : "r1"}">
        <td class="pile">${esc(c?.name || "")}</td>
        <td class="tsmall" width="150">${esc(e.mark || (e.marks || []).join(" ") || "")}</td></tr>`; }).join("")}</table>` : "";

    const flags = [];
    if (k.useColony) flags.push("Colony and Platinum are in the supply");
    if (k.useShelters) flags.push("Shelters instead of starting Estates");
    if (k.ally) flags.push(`Ally: ${cardOf(k.ally).name}`);
    if (k.prophecy) flags.push(`Prophecy: ${cardOf(k.prophecy).name}`
      + (k.sunTokens ? ` — ${k.sunTokens} Sun tokens` : ""));
    if (k.blackMarket?.length) flags.push(`Black Market deck of ${k.blackMarket.length} cards`);
    const setupLines = [...(k.setup || []).map(line), ...flags].filter(Boolean);
    const setupHtml = setupLines.length ? `<div class="subcap">Set Up</div>
      <ul class="setuplist">${setupLines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";

    const mats = (k.materials || []).map(line).filter(Boolean);
    const matHtml = mats.length
      ? `<div class="subcap">Tokens &amp; Mats</div><p class="hint">${esc(mats.join(", "))}</p>` : "";
    const deck = k.startingDeck
      ? `<div class="subcap">Each Player Starts With</div><p class="hint">${esc(String(k.startingDeck))}</p>` : "";

    return `<div class="box" id="k${k.index}">
      <div class="box-cap">Kingdom ${k.index}
        <span class="cap-right">${k.players} players · ${esc((k.sets || []).join(", "))}</span></div>
      <div class="box-body">
        <table class="grid" cellpadding="0" cellspacing="0" width="100%">
        <tr class="gh"><th align="left">Pile</th><th width="44">Cost</th>
        <th width="118" class="opt">Type</th><th width="92" class="opt">Set</th>
        <th width="34" class="opt">Qty</th></tr>
        ${piles}</table>${land}${extraHtml}${setupHtml}${matHtml}${deck}</div></div>`;
  }).join("");
}

function generatePage(ctx) {
  const o = ctx.st.opts;
  const sel = (name, label, value, choices, hint) => `
    <tr><td class="f-lab">${label}</td><td>
      <select name="${name}" class="f-sel">${choices.map(([v, t]) =>
        `<option value="${v}"${String(value) === String(v) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
      <div class="fhint">${hint}</div></td></tr>`;

  return `<div class="box"><div class="box-cap">Generate
    <span class="cap-right">Fill it in, then press the button</span></div>
  <div class="box-body"><form method="post" action="/harbor/options">
    <table cellpadding="0" cellspacing="0" width="100%" class="form">
      <tr><td class="f-lab">Kingdoms</td><td>
        <input type="text" name="n" class="f-num" size="3" value="${o.numKingdoms}">
        <div class="fhint">How many tables you are dealing for at once.</div></td></tr>
      <tr><td class="f-lab">No repeats</td><td>
        <input type="checkbox" name="unique"${o.uniquePiles ? " checked" : ""}>
        <span class="finline">Every kingdom draws different piles</span>
        <div class="fhint">Off, two tables may share a pile &mdash; which means sharing
          the physical cards, so only do it if they are not playing at once.</div></td></tr>
      ${sel("land", "Landscapes", o.maxLandscapes,
        [[0, "None"], [1, "Up to 1"], [2, "Up to 2"], [3, "Up to 3"], [4, "Up to 4"]],
        "Events, Landmarks, Projects and the rest.")}
      ${sel("ways", "Ways", o.maxWays,
        [[0, "None"], [1, "Up to 1"], [2, "Up to 2"]],
        "Ways are capped separately: more than one rarely improves a game.")}
      ${sel("sort", "Pile order", o.sortOrder,
        [["cost", "By cost"], ["name", "By name"], ["set", "By set"]],
        "How the ten piles are listed once dealt.")}
      <tr><td class="f-lab">Seed</td><td>
        <input type="text" name="seed" class="f-txt sm" value="${ctx.st.seed ?? ""}">
        <div class="fhint">Leave it to keep these kingdoms, or put an old seed back
          to return to that deal.</div></td></tr>
    </table>
    <div class="btnrow">
      <button class="btn" type="submit" name="keep" value="1">Keep This Seed</button>
      <button class="btn btn-go" type="submit" name="fresh" value="1">Deal Something New</button>
    </div>
  </form></div></div>`;
}

function settingsPage(ctx) {
  const { st } = ctx;
  const owned = new Map(st.owned.map((o) => [o.set, o]));
  const rows = SET_ORDER.map((set) => {
    const on = owned.has(set);
    const second = SETS_WITH_SECOND_EDITION.has(set);
    const ed = owned.get(set)?.edition ?? 2;
    return `<tr class="${on ? "r1" : "r2"}">
      <td width="22"><input type="checkbox" name="set" value="${esc(set)}"${on ? " checked" : ""}></td>
      <td class="pile">${esc(set)}</td>
      <td width="150">${second
        ? `<label class="inline"><input type="radio" name="ed-${esc(set)}" value="1"${ed === 1 ? " checked" : ""}> 1st</label>
           <label class="inline"><input type="radio" name="ed-${esc(set)}" value="2"${ed === 2 ? " checked" : ""}> 2nd</label>`
        : '<span class="dim">one edition</span>'}</td></tr>`;
  }).join("");

  return `<form method="post" action="/harbor/sets">
  <div class="box"><div class="box-cap">Sets You Own
    <span class="cap-right">Everything is dealt from these and nothing else</span></div>
  <div class="box-body">
    <div class="toolbar">
      <button class="btn" type="submit" name="all" value="1">Tick All</button>
      <button class="btn" type="submit" name="none" value="1">Base Only</button>
      <button class="btn btn-go" type="submit">Apply Ticks</button>
      <span class="toolbar-note">Changing this re-sorts your boxes.</span>
    </div>
    <table class="grid" cellpadding="0" cellspacing="0" width="100%">
      <tr class="gh"><th width="22">&nbsp;</th><th align="left">Set</th><th width="150">Edition</th></tr>
      ${rows}</table>
  </div></div></form>

  <form method="post" action="/harbor/prefs">
  <div class="box"><div class="box-cap">Pick List</div>
  <div class="box-body"><table cellpadding="0" cellspacing="0" width="100%" class="form">
    <tr><td class="f-lab">Base cards</td><td>
      <input type="checkbox" name="basics"${st.highlightBasics ? " checked" : ""}>
      <span class="finline">Highlight Copper, Estate and the rest in the box view</span>
      <div class="fhint">They come out every game, so most people leave this off.</div></td></tr>
  </table>
  <div class="btnrow"><button class="btn btn-go" type="submit">Save</button></div>
  </div></div></form>

  <div class="box"><div class="box-cap">About This Page</div>
  <div class="box-body"><p class="hint">The old-fashioned face of Kingdom
    Builder. Pages are built on the server and arrive finished, choices are
    form posts, and what you pick is kept in a cookie. It runs the same
    engine as <a href="/">the new app</a>.</p></div></div>`;
}

function sharePage(ctx, origin) {
  const url = `${origin}/harbor/?seed=${ctx.st.seed}`;
  return `<div class="box"><div class="box-cap">Share This Setup
    <span class="cap-right">Same seed, same sets, same kingdoms</span></div>
  <div class="box-body">
    <table cellpadding="0" cellspacing="0" width="100%"><tr>
      <td class="f-lab" width="46">Link</td>
      <td><input type="text" class="f-txt" value="${esc(url)}" readonly onfocus="this.select()"></td>
    </tr><tr>
      <td class="f-lab">Seed</td>
      <td><input type="text" class="f-txt sm" value="${ctx.st.seed}" readonly onfocus="this.select()"></td>
    </tr></table>
    <div class="hint">The link carries the seed, not the sets &mdash; whoever
      opens it needs <b>${esc(ctx.st.owned.map((o) => o.set).join(", "))}</b> ticked to match.</div>
  </div></div>

  <div class="box"><div class="box-cap">Scan It</div>
  <div class="box-body qrwrap">
    <div class="qrbox">${qrSvg(url)}</div>
    <p class="hint">Point a phone camera at this. The code is drawn into the
      page on the server, so there is nothing to fetch.</p>
  </div></div>

  <div class="box"><div class="box-cap">Put A Seed Back</div>
  <div class="box-body"><form method="get" action="/harbor/">
    <table cellpadding="0" cellspacing="0" width="100%"><tr>
      <td class="f-lab" width="46">Seed</td>
      <td><input type="text" class="f-txt sm" name="seed" placeholder="e.g. 3673108721"></td>
      <td width="80" align="right"><button class="btn btn-go" type="submit">Open It</button></td>
    </tr></table>
    <div class="hint">Someone read you a seed over the table? Put it in here.</div>
  </form></div></div>`;
}

const helpPage = () => `<div class="box"><div class="box-cap">Help</div>
  <div class="box-body helptext">
    <h4>What this is</h4>
    <p>Dominion is faster to set up if you pull every pile for every table in
    one walk down your shelf, instead of opening the same box four times. This
    deals the kingdoms, then sorts every pile you need into the order your
    boxes actually sit in.</p>
    <h4>Pulling piles</h4>
    <p>Work down the <a href="/harbor/">pick list</a> from the top and click
    the box beside a pile when it is out. A box with nothing in it still gets
    a heading, because &ldquo;nothing from this one&rdquo; is the answer that
    stops you opening it to check.</p>
    <h4>Box view</h4>
    <p><a href="/harbor/boxes">Box View</a> draws your storage as it sits
    &mdash; one column per lane, one row per compartment down the lane.
    Highlighted compartments are the ones to open. Grey ones are dividers and
    inserts, not piles.</p>
    <h4>Playing</h4>
    <p><a href="/harbor/play">Play</a> puts everything for the table on one
    page: the piles with their rules text, any landscapes, what to set aside,
    the tokens and mats, and what each player starts with.</p>
    <h4>Sharing</h4>
    <p>Every deal has a seed. <a href="/harbor/share">Share</a> gives a link
    and a QR code carrying it, so the same kingdoms come up on another phone.</p>
    <h4>How it works</h4>
    <p>Every page here is built on the server and arrives finished &mdash; no
    script assembles it in front of you, and there is no loading state.
    Choosing something posts a form and loads the next page. What you own and
    what you have pulled is kept in a cookie. It runs the same engine as
    <a href="/">the new app</a>.</p>
  </div></div>`;

export { pickList, boxesPage, playPage, generatePage, settingsPage, sharePage, helpPage, totalsOf };

// ── routing ────────────────────────────────────────────────────────────────
function body(req) {
  return new Promise((resolve) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > 1e5) req.destroy(); });
    req.on("end", () => resolve(new URLSearchParams(s)));
  });
}

function send(res, st, html) {
  res.writeHead(200, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "set-cookie": cookieHeader(st),
  });
  res.end(html);
}

// Every form post answers with a redirect rather than a page, so a reload
// does not repeat the post and the Back button walks pages, not submissions.
function redirect(res, st, to) {
  res.writeHead(303, { location: to, "set-cookie": cookieHeader(st) });
  res.end();
}

const PAGES = {
  "": ["Pick List", pickList],
  "boxes": ["Box View", boxesPage],
  "play": ["Play", playPage],
  "generate": ["Generate", generatePage],
  "settings": ["Settings", settingsPage],
  "share": ["Share", sharePage],
  "help": ["Help", helpPage],
};

export async function serveHarbor(req, res, url, root, history) {
  const slug = url.pathname.replace(/^\/harbor\/?/, "").replace(/\/$/, "");

  if (req.method === "POST") {
    const f = await body(req);
    const ctx = await load(root, req);
    const st = ctx.st;
    const back = f.get("back");

    switch (slug) {
      case "tick": {
        const slot = f.get("slot");
        if (slot) { if (st.checks[slot]) delete st.checks[slot]; else st.checks[slot] = 1; }
        return redirect(res, st, `/harbor/${back || ""}`);
      }
      case "reset":
        st.checks = {};
        return redirect(res, st, "/harbor/");
      case "deal":
        st.opts.numKingdoms = Math.max(1, Math.min(12, Number(f.get("n")) || 2));
        st.opts.uniquePiles = f.has("unique");
        st.seed = null;
        await dealAndRecord(ctx.db, st, history);
        return redirect(res, st, "/harbor/");
      case "options": {
        st.opts.numKingdoms = Math.max(1, Math.min(12, Number(f.get("n")) || 2));
        st.opts.uniquePiles = f.has("unique");
        st.opts.maxLandscapes = Number(f.get("land")) || 0;
        st.opts.maxWays = Number(f.get("ways")) || 0;
        st.opts.sortOrder = ["cost", "name", "set"].includes(f.get("sort")) ? f.get("sort") : "cost";
        const typed = (f.get("seed") || "").trim();
        st.seed = f.has("fresh") ? null : (/^\d+$/.test(typed) ? Number(typed) : null);
        await dealAndRecord(ctx.db, st, history);
        return redirect(res, st, "/harbor/");
      }
      case "sets": {
        if (f.has("all")) {
          st.owned = SET_ORDER.map((s) =>
            SETS_WITH_SECOND_EDITION.has(s) ? { set: s, edition: 2 } : { set: s });
        } else if (f.has("none")) {
          st.owned = [...DEFAULT_OWNED];
        } else {
          const picked = f.getAll("set");
          st.owned = picked.length
            ? picked.map((s) => SETS_WITH_SECOND_EDITION.has(s)
              ? { set: s, edition: Number(f.get(`ed-${s}`)) === 1 ? 1 : 2 }
              : { set: s })
            : [...DEFAULT_OWNED];
        }
        // A pile ticked off in a set you no longer own is meaningless.
        st.checks = {};
        return redirect(res, st, `/harbor/${back || ""}`);
      }
      case "boxstyle":
        if (f.get("style")) st.boxStyle = f.get("style") === "alpha" ? "alpha" : "per-set";
        if (f.get("order")) st.boxOrder = f.get("order");
        return redirect(res, st, "/harbor/boxes");
      case "prefs":
        st.highlightBasics = f.has("basics");
        return redirect(res, st, "/harbor/settings");
      default:
        return redirect(res, st, "/harbor/");
    }
  }

  const entry = PAGES[slug];
  if (!entry) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("Not found");
  }

  const ctx = await load(root, req);
  // A seed in the address wins, so a shared link opens that deal.
  const asked = url.searchParams.get("seed");
  if (asked && /^\d+$/.test(asked) && Number(asked) !== ctx.st.seed) {
    ctx.st.seed = Number(asked);
    return redirect(res, ctx.st, "/harbor/");
  }

  // Crossing between the two editions. The choice is kept, so the phone
  // stays on the full site once somebody has asked for it, and the link at
  // the foot of either one brings them back.
  const view = url.searchParams.get("view");
  if (view === "full" || view === "mobile") {
    ctx.st.view = view;
    return redirect(res, ctx.st, `/harbor/${slug}`);
  }

  ctx.totals = totalsOf(ctx);
  const [title, render] = entry;
  const origin = `https://${req.headers.host || "dominion.snowyvillage.net"}`;
  const mobile = wantsMobile(req, ctx.st);
  ctx.mobile = mobile;
  const main = ctx.session ? render(ctx, origin) : "";
  const page = mobile
    ? shellMobile(slug, title, ctx, main)
    : shell(slug, title, ctx, main);
  // Two editions share these addresses, so a cache between here and the
  // reader must not hand one of them to the other.
  res.setHeader("vary", "user-agent, cookie");
  send(res, ctx.st, page);
}
