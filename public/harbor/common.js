// Everything the Safe Harbor pages share: the saved record, the card
// database, the deal, and the chrome each page draws around itself.
//
// Nothing here reimplements a rule. The pages import engine.js and
// picklist.js the same way the new app does, and they read and write the
// same localStorage record, so the two faces of the app stay in step --
// tick a pile on one and it is ticked on the other.
import {
  buildDb, generateSession, costString, DEFAULT_OPTIONS,
  SET_ORDER, SETS_WITH_SECOND_EDITION,
} from "../engine.js";
import {
  buildPickList, seedBoxMap, BOX_MAP_VERSION, DEFAULT_BOX_ORDER, BOX_ORDERS,
  collectWanted, boxLanes, slotDisplay, isComponentSlot,
} from "../picklist.js";

export { costString, SET_ORDER, SETS_WITH_SECOND_EDITION, BOX_ORDERS,
  buildPickList, collectWanted, boxLanes, slotDisplay, isComponentSlot, seedBoxMap };

const STORE_KEY = "dkb.v1";

export const DEFAULT_OWNED = [{ set: "Base", edition: 2 }];
export const DEFAULT_OPTS = {
  numKingdoms: 2, uniquePiles: true, maxLandscapes: 2,
  maxWays: 1, sortOrder: "cost", required: [],
};

/** Read the whole record. The new app keeps keys this side knows nothing
    about, so everything is read and written back, never replaced. */
export function readState() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; }
  catch { return {}; }
}
export function writeState(patch) {
  const next = { ...readState(), ...patch };
  try { localStorage.setItem(STORE_KEY, JSON.stringify(next)); } catch { /* private mode */ }
  return next;
}

export const esc = (s) => String(s).replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const $ = (sel) => document.querySelector(sel);

export const ctx = { db: null, st: null, session: null, dealError: null };

/** Load the cards, repair the record, and deal. Every page starts here. */
export async function start() {
  const st = readState();
  if (!st.owned || !st.owned.length) st.owned = DEFAULT_OWNED;
  st.opts = { ...DEFAULT_OPTS, ...(st.opts || {}) };
  ctx.st = st;

  ctx.db = buildDb(await fetch("../data/cards.json").then((r) => r.json()));

  // A box map built against an older slot vocabulary cannot match today's
  // slots, so it is re-seeded in the style that was chosen.
  if (!st.boxMap || st.boxMap.version !== BOX_MAP_VERSION) {
    st.boxMap = seedBoxMap(ctx.db, st.owned, st.boxMap?.style || "per-set",
      st.boxMap?.order || DEFAULT_BOX_ORDER);
  }

  // A ?seed= in the address wins: that is how a setup travels to another
  // phone here, since the new app's own share links carry an encoded board
  // and its encoder is private to app.js.
  const asked = new URLSearchParams(location.search).get("seed");
  if (asked && /^\d+$/.test(asked)) st.seed = Number(asked);

  // The engine refuses a deal it cannot make and says why -- more unique
  // piles than the sets you own can supply. That is worth showing, not
  // swallowing, so the page keeps working and can say what to change.
  try {
    ctx.session = deal(st.seed ?? undefined);
    st.seed = ctx.session.seed;
    writeState(st);
  } catch (err) {
    ctx.session = null;
    ctx.dealError = err.message;
  }
  return ctx;
}

export function deal(seed) {
  const { db, st } = ctx;
  const opts = { ...DEFAULT_OPTS, ...(st.opts || {}) };
  const n = Math.max(1, Math.min(12, opts.numKingdoms || 2));
  return generateSession(db, {
    owned: st.owned,
    kingdoms: Array.from({ length: n }, () => ({})),
    uniquePiles: opts.uniquePiles,
    maxLandscapes: opts.maxLandscapes,
    maxWays: opts.maxWays ?? DEFAULT_OPTIONS.maxWays,
    sortOrder: opts.sortOrder,
    required: opts.required,
    seed,
  });
}

/** The ticks for the deal on screen, keyed by seed as the new app keys them. */
export function checksFor() {
  const { st } = ctx;
  const all = st.checks || {};
  if (!all[st.seed]) all[st.seed] = {};
  st.checks = all;
  return all[st.seed];
}

// ── chrome ─────────────────────────────────────────────────────────────────
const TABS = [
  ["index.html", "Pick List"],
  ["boxes.html", "Box View"],
  ["play.html", "Play"],
  ["generate.html", "Generate"],
  ["settings.html", "Settings"],
  ["share.html", "Share"],
  ["help.html", "Help"],
];

/** The masthead, tab strip and status bar, identical on every page. The
    current tab is joined to the body below it, the way a tab should be. */
export function chrome(here, { sub = "" } = {}) {
  const tabs = TABS.map(([href, label]) =>
    `<td class="tab${href === here ? " tab-on" : ""}"><a href="${href}">${label}</a></td>`).join("");
  return `
<tr><td class="masthead" colspan="2">
  <table cellpadding="0" cellspacing="0" width="100%"><tr>
    <td width="76"><img src="../img/harbor/castle.png" width="64" height="48" alt="" class="crest"></td>
    <td class="wordmark">
      <span class="wm-main">Kingdom Builder</span><br>
      <span class="wm-sub">${sub || "Deal several Dominion kingdoms at once &middot; pull every pile in one walk"}</span>
    </td>
    <td class="masthead-right" align="right" width="150">
      <b>Welcome back</b><br>
      <a href="../index.html">New App</a> | <a href="help.html">Help</a>
    </td>
  </tr></table>
</td></tr>
<tr><td class="tabrow" colspan="2">
  <table cellpadding="0" cellspacing="0"><tr>${tabs}<td class="tab-filler">&nbsp;</td></tr></table>
</td></tr>`;
}

export function statusbar(middle) {
  return `<tr><td class="statusbar" colspan="2">
  <table cellpadding="0" cellspacing="0" width="100%"><tr>
    <td>Kingdom Builder &middot; snowyvillage.net</td>
    <td align="center">${middle || "Running the same engine as the new app"}</td>
    <td align="right">Best viewed at 800&times;600 or better</td>
  </tr></table></td></tr>`;
}

/** The left column's standing panels: which kingdoms, which sets, the deal
    form and the running totals. Every page carries them, because nothing
    on a page like this hides behind a menu. */
export function sidebar({ totals = null } = {}) {
  const { st, session } = ctx;
  const owned = new Map(st.owned.map((o) => [o.set, o]));
  const sets = SET_ORDER.map((set) => {
    const on = owned.has(set);
    return `<label><input type="checkbox" data-set="${esc(set)}"${on ? " checked" : ""}> ${esc(set)}`
      + (on && SETS_WITH_SECOND_EDITION.has(set) && owned.get(set).edition === 2
        ? ' <span class="ed">2e</span>' : "") + `</label>`;
  }).join("");

  const kings = session
    ? session.kingdoms.map((k) => `<a href="play.html#k${k.index}">&nbsp;&nbsp;Kingdom ${k.index}
        <span class="dim">${k.players}p</span></a>`).join("")
    : "<i>nothing dealt</i>";

  const stats = session ? `
    <tr><td>Kingdoms</td><td align="right"><b>${session.kingdoms.length}</b></td></tr>
    ${totals ? `<tr><td>Piles to pull</td><td align="right"><b>${totals.total}</b></td></tr>
    <tr><td>Pulled so far</td><td align="right"><b>${totals.pulled}</b></td></tr>
    <tr><td>Still to pull</td><td align="right"><b class="hot">${totals.total - totals.pulled}</b></td></tr>` : ""}
    <tr><td>Seed</td><td align="right"><b>${st.seed}</b></td></tr>` : "";

  return `
  <div class="box"><div class="box-cap">Kingdoms</div>
    <div class="box-body nav" id="navKingdoms">${kings}</div></div>
  <div class="box"><div class="box-cap">Sets Owned</div>
    <div class="box-body nav sets" id="navSets">${sets}</div></div>
  <div class="box"><div class="box-cap">Deal Again</div>
    <div class="box-body"><form id="dealForm">
      <table cellpadding="0" cellspacing="0" width="100%">
      <tr><td class="f-lab">Kingdoms</td>
          <td><input type="text" id="fKingdoms" value="${st.opts.numKingdoms}" size="3" class="f-num"></td></tr>
      <tr><td class="f-lab">No repeats</td>
          <td><input type="checkbox" id="fUnique"${st.opts.uniquePiles !== false ? " checked" : ""}></td></tr>
      </table>
      <div class="btnrow"><button type="submit" class="btn btn-go">Generate</button></div>
    </form></div></div>
  <div class="box"><div class="box-cap">Statistics</div>
    <div class="box-body stats"><table cellpadding="0" cellspacing="0" width="100%">${stats}</table></div></div>`;
}

/** Wire the sidebar. Changing anything writes the record and loads a page:
    there is no view that swaps in place anywhere on this site. */
export function wireSidebar() {
  const { st, db } = ctx;
  $("#navSets")?.addEventListener("change", (e) => {
    const set = e.target.dataset.set;
    if (!set) return;
    const owned = st.owned.filter((o) => o.set !== set);
    if (e.target.checked) {
      owned.push(SETS_WITH_SECOND_EDITION.has(set) ? { set, edition: 2 } : { set });
    }
    st.owned = owned.length ? owned : DEFAULT_OWNED;
    st.boxMap = seedBoxMap(db, st.owned, st.boxMap?.style || "per-set",
      st.boxMap?.order || DEFAULT_BOX_ORDER);
    writeState(st);
    location.reload();
  });

  $("#dealForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    st.opts = {
      ...st.opts,
      numKingdoms: Math.max(1, Math.min(12, Number($("#fKingdoms").value) || 2)),
      uniquePiles: $("#fUnique").checked,
    };
    st.seed = null;                       // a new deal wants a new seed
    writeState(st);
    location.reload();
  });
}

/** The box shown when the engine would not deal. */
export function dealErrorBox() {
  return `<div class="box"><div class="box-cap">Cannot Deal That</div>
    <div class="box-body"><p class="dealerr">${esc(ctx.dealError)}</p>
    <p class="hint">Lower the number of kingdoms on the left, or tick another
    set you own, then press Generate again.</p></div></div>`;
}

/** Draw the shell of a page: chrome, sidebar, main column, status bar. */
export function layout(here, mainHtml, opts = {}) {
  document.body.innerHTML = `
<table class="shell" cellpadding="0" cellspacing="0">
<colgroup><col width="198"><col width="582"></colgroup>
${chrome(here, opts)}
<tr>
<td class="sidebar" valign="top">${sidebar(opts)}</td>
<td class="content" valign="top">${ctx.session ? mainHtml : dealErrorBox()}</td>
</tr>
${statusbar(opts.status)}
</table>`;
  wireSidebar();
}
