// UI. State lives in localStorage so the collection and box map are set up
// once and the pick list survives a refresh mid-setup.

import {
  buildDb, generateSession, boardOf, victoryPileCount, eligible, costString,
  SET_ORDER, SETS_WITH_SECOND_EDITION, REQUIREMENTS, SHELTER_NAMES, SET_META,
  ownsCard, slugify,
  pileComponents, pileIsShuffled,
  SUN_TOKENS, DEFAULT_OPTIONS,
} from "./engine.js";
import {
  seedBoxMap, buildPickList, collectWanted, stackParts, boxRows, boxLanes, slotDisplay,
  PLAYER_COUNTS,
  isComponentSlot, KNOWN_TRAYS, KNOWN_LAYOUTS, UNREVEALED,
  DEFAULT_GEOMETRY, BOX_MAP_VERSION, BOX_ORDERS, DEFAULT_BOX_ORDER,
} from "./picklist.js";
import { qrSvg } from "./qr.js";

const STORE_KEY = "dkb.v1";
const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids.flat()) if (k != null) n.append(k);
  return n;
};
const esc = (s) => String(s);

let db = null;

const state = {
  view: "generate",
  owned: [{ set: "Base", edition: 2 }],
  boxMap: null,
  opts: {
    numKingdoms: 2,
    // One count for every table -- in practice a group splits evenly.
    uniquePiles: true,
    maxLandscapes: 2,
    maxWays: 1,
    sortOrder: "cost",
    required: [],
  },
  // what generated the current session, so it can be re-derived
  pins: null,
  seed: null,
  session: null,
  checks: {},
  pickView: "box",
  playQuery: "",
  playFilter: null,
  // Card artwork on the Play tab. Off, the cards are just their text, which
  // fits far more on a phone screen.
  playArt: true,
  // The box layout editor is a one-time setup most players never need.
  showBoxes: false,
  // Copper through Province are out every game, so lighting them up is noise.
  highlightBasics: false,
  theme: "victory",
  // Dark mode is its own switch and the default. A saved value only counts
  // once someone has used the switch (darkSet): until then every visit had
  // saved dark: false without anyone choosing it.
  dark: true,
  darkSet: false,
  // Profiles live on this device only. Each has its own "work through every
  // card" switch and list of played cards; see the Profiles section.
  profiles: [],
  profileId: null,
  // The played cards the current session was dealt around, so a reload
  // re-derives the same kingdoms even after more cards are marked played.
  dealtAvoid: [],
};

// The colour schemes, each from a card frame. The inline script in
// index.html carries the same ids and default, to apply one before paint.
const THEMES = [
  { id: "victory", label: "Green" },
  { id: "reaction", label: "Blue" },
  { id: "curse", label: "Purple" },
];

function applyTheme() {
  // "Dark" used to be a colour scheme; it is a switch now.
  if (state.theme === "night") { state.theme = THEMES[0].id; state.dark = true; save(); }
  if (!state.darkSet) state.dark = true;
  if (!THEMES.some((t) => t.id === state.theme)) state.theme = THEMES[0].id;
  const root = document.documentElement;
  root.dataset.theme = state.theme;
  if (state.dark) root.dataset.mode = "dark"; else delete root.dataset.mode;
  // Dark mode has its own colours, so while it is on the colour picker has
  // nothing to change; the choice is kept for when it goes off.
  for (const sel of [$("#themeSelect"), $("#themeSelectSettings")]) {
    if (!sel) continue;
    sel.value = state.theme;
    sel.disabled = !!state.dark;
    sel.title = state.dark ? "Dark mode uses its own colours" : "Colour scheme";
  }
  const note = $("#themeDarkNote");
  if (note) note.hidden = !state.dark;
  const btn = $("#btnDark");
  btn.setAttribute("aria-pressed", String(!!state.dark));
  btn.title = state.dark ? "Light mode" : "Dark mode";
  btn.setAttribute("aria-label", btn.title);
  $("#setDark").checked = !!state.dark;
  // The phone's own address bar, and the status bar of the installed app on
  // an iPhone, take the colour of the header's top edge, which they touch.
  const bar = getComputedStyle(document.documentElement).getPropertyValue("--bar-hi").trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && bar) meta.content = bar;
}

function wireTheme() {
  for (const sel of [$("#themeSelect"), $("#themeSelectSettings")]) {
    sel.append(...THEMES.map((t) => el("option", { value: t.id, textContent: t.label })));
    sel.onchange = () => {
      state.theme = sel.value;
      save();
      applyTheme();
    };
  }
  const setDark = (on) => { state.dark = on; state.darkSet = true; save(); applyTheme(); };
  $("#btnDark").onclick = () => setDark(!state.dark);
  $("#setDark").onchange = (e) => setDark(e.target.checked);
  applyTheme();
}

// ── Persistence ──────────────────────────────────────────────────────────────

function save() {
  const { view, session, ...rest } = state;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(rest));
  } catch { /* quota or private mode; the app still works for this visit */ }
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) Object.assign(state, JSON.parse(raw));
  } catch { /* corrupt store; fall back to defaults */ }
}

// ── Profiles ─────────────────────────────────────────────────────────────────
//
// A profile is a name, a "work through every card" switch and the cards it
// has played. Nothing else: the collection, options and box map are the
// device's. Played cards are dealt last, so with the switch on every card
// gets a game before any card gets a second one.

function newProfile(name) {
  return {
    id: "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name, noRepeat: false, played: [], lastMark: null,
  };
}

function ensureProfiles() {
  if (!Array.isArray(state.profiles) || !state.profiles.length) {
    state.profiles = [newProfile("Default")];
  }
  if (!state.profiles.some((p) => p.id === state.profileId)) {
    state.profileId = state.profiles[0].id;
  }
}

function profile() {
  ensureProfiles();
  return state.profiles.find((p) => p.id === state.profileId);
}

// Every kingdom pile and landscape in the current session, by name.
function sessionCards() {
  if (!state.session) return [];
  return [...new Set(state.session.kingdoms.flatMap((k) => [
    ...k.kingdomPiles.map((pile) => pile.card.name),
    ...k.landscapes.map((c) => c.name),
  ]))];
}

// How far through the owned kingdom cards a profile is.
function playedProgress(p) {
  const played = new Set(p.played);
  const pool = eligible(db, state.owned).kingdom;
  return { done: pool.filter((c) => played.has(c.name)).length, total: pool.length };
}

function markPlayed() {
  const p = profile();
  const prev = p.played.slice();
  const names = sessionCards();
  const played = new Set([...p.played, ...names]);
  // Once every owned card of a kind has been played, that kind starts over,
  // keeping only what was just played: those are the freshest memories.
  const pool = eligible(db, state.owned);
  let restarted = false;
  for (const kind of [pool.kingdom, pool.landscapes]) {
    if (!kind.length || !kind.every((c) => played.has(c.name))) continue;
    const inKind = new Set(kind.map((c) => c.name));
    for (const n of inKind) played.delete(n);
    for (const n of names) if (inKind.has(n)) played.add(n);
    if (kind === pool.kingdom) restarted = true;
  }
  p.played = [...played];
  p.lastMark = { seed: state.seed, prev };
  save();
  renderPlayedPanel();
  toast(restarted
    ? "Every card has been played. Starting over with this game's cards set aside."
    : "These cards won't be dealt again until the rest have been played.");
}

function undoMark() {
  const p = profile();
  if (!p.lastMark) return;
  p.played = p.lastMark.prev;
  p.lastMark = null;
  save();
  renderPlayedPanel();
}

function renderPlayedPanel() {
  const p = profile();
  const panel = $("#playedPanel");
  panel.hidden = !p.noRepeat || !state.session;
  if (panel.hidden) return;
  const marked = !!p.lastMark && p.lastMark.seed === state.seed;
  const { done, total } = playedProgress(p);
  $("#playedText").textContent = marked
    ? `Marked as played. ${done} of ${total} cards played.`
    : `${p.name}: ${done} of ${total} cards played.`;
  const btn = $("#btnPlayed");
  btn.textContent = marked ? "Undo" : "Don't deal these again";
  btn.className = marked ? "" : "primary";
  btn.onclick = marked ? undoMark : markPlayed;
}

function wireProfiles() {
  $("#profileSelect").onchange = (e) => {
    state.profileId = e.target.value;
    save();
    renderProfiles();
  };
  $("#btnProfileNew").onclick = () => {
    const name = (prompt("Name for the new profile:") || "").trim();
    if (!name) return;
    const p = newProfile(name);
    state.profiles.push(p);
    state.profileId = p.id;
    save();
    renderProfiles();
  };
  $("#btnProfileRename").onclick = () => {
    const p = profile();
    const name = (prompt("Rename this profile:", p.name) || "").trim();
    if (!name) return;
    p.name = name;
    save();
    renderProfiles();
  };
  $("#btnProfileDelete").onclick = () => {
    const p = profile();
    if (state.profiles.length < 2) return;
    if (!confirm(`Delete the profile "${p.name}" and its played cards?`)) return;
    state.profiles = state.profiles.filter((x) => x !== p);
    state.profileId = state.profiles[0].id;
    save();
    renderProfiles();
  };
  $("#profileNoRepeat").onchange = (e) => {
    profile().noRepeat = e.target.checked;
    save();
    renderProfiles();
  };
  $("#btnProfileReset").onclick = () => {
    const p = profile();
    if (!confirm(`Forget every card "${p.name}" has played?`)) return;
    p.played = [];
    p.lastMark = null;
    save();
    renderProfiles();
  };
}

function renderProfiles() {
  const p = profile();
  const sel = $("#profileSelect");
  sel.textContent = "";
  sel.append(...state.profiles.map((x) =>
    el("option", { value: x.id, textContent: x.name })));
  sel.value = p.id;
  $("#btnProfileDelete").disabled = state.profiles.length < 2;
  $("#profileNoRepeat").checked = !!p.noRepeat;
  const { done, total } = playedProgress(p);
  $("#profileProgressRow").hidden = !p.noRepeat && !p.played.length;
  $("#profileProgress").textContent = `${done} of ${total} kingdom cards played.`;
  $("#btnProfileReset").disabled = !p.played.length;
  renderGenerate();
  renderPlayedPanel();
}

// ── Boot ─────────────────────────────────────────────────────────────────────

async function boot() {
  load();
  ensureProfiles();
  const res = await fetch("data/cards.json");
  db = buildDb(await res.json());

  // A box map built before the slot vocabulary changed cannot match the
  // current slots, so re-seed it in the style the person had chosen.
  let reseeded = false;
  if (!state.boxMap) {
    state.boxMap = seedBoxMap(db, state.owned, "per-set");
    save();
  } else if (state.boxMap.version !== BOX_MAP_VERSION) {
    state.boxMap = seedBoxMap(db, state.owned, state.boxMap.style || "per-set", boxOrder());
    reseeded = true;
    save();
  }

  wireMenu();
  wireTheme();
  $("#btnHome").onclick = () => show("generate");
  $("#btnHomeSettings").onclick = () => show("settings");
  $("#btnResume").onclick = () => show("picklist");
  $("#btnEditBoxes").onclick = () => show("boxes");
  $("#btnPickPlay").onclick = () => show("play");
  for (const b of document.querySelectorAll("[data-back]")) b.onclick = goBack;
  // The gear toggles: pressed again inside Settings, it closes it.
  $("#btnSettings").onclick = () =>
    (state.view === "settings" || state.view === "boxes") ? goBack() : show("settings");
  wireGenerate();
  wirePlay();
  wireCollection();
  wireSettings();
  wireProfiles();
  wireInstall();
  wireBoxes();
  wirePickList();
  wireEveryone();

  // Re-derive the session the page was last showing. Generation is
  // deterministic, so the seed is enough -- a refresh mid-setup keeps both the
  // pick list and the ticks.
  const shared = loadShared();
  if (!shared && state.seed != null) {
    try { regenerate({ reuse: true }); } catch { state.session = null; }
  }
  // A reload keeps the browser's history, so pick up where it was counting.
  navDepth = history.state?.depth ?? 0;
  // Opening the app starts on Generate; only a shared link opens on its
  // kingdom. The last one is still there behind Resume and the menu. A
  // reload stays on the screen it was showing, which its history entry holds.
  const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";
  const was = reloaded ? history.state?.view : null;
  show(shared ? shared.view : was || "generate", { replace: true });
  if (shared) toast(sharedMessage(shared));

  // Pasting a link into a tab that already has the app open only changes the
  // hash, which does not reload the page -- so handle it here too.
  window.addEventListener("hashchange", () => {
    const opened = loadShared();
    if (opened) {
      show(opened.view);
      toast(sharedMessage(opened));
    }
  });
  if (reseeded) toast("Box map re-seeded: each set's landscapes are now one stack");
}

// Home is just Generate and Settings. Once there is something generated, the
// two things you do with it -- pull the piles, then play -- join Generate in
// the sidebar menu.
const VIEWS = ["generate", "picklist", "play", "everyone", "settings", "boxes"];
// Every screen change is a browser history entry, so the Back button on the
// page and the phone's own back gesture do the same thing: return to the
// screen you came from. `depth` counts how many of those steps are this
// app's, so Back never walks off the site -- with none left, it goes Home.
let navDepth = 0;

function goBack() {
  if (navDepth > 0) history.back();   // popstate does the showing
  else show("generate", { replace: true });
}

window.addEventListener("popstate", (e) => {
  // Pasting a share link changes the hash, which also fires popstate with no
  // state; the hashchange handler opens that one.
  if (!e.state && window.location.hash) return;
  // Leaving the QR code's own entry only closes it; the page under it stays.
  if (!$("#qrScreen").hidden) {
    closeQr();
    if (e.state?.view === state.view) return;
  }
  // The same for the camera.
  if (!$("#scanScreen").hidden) {
    closeScanner();
    if (e.state?.view === state.view) return;
  }
  navDepth = e.state?.depth ?? 0;
  show(e.state?.view || "generate", { fromHistory: true });
});

function show(view, { fromHistory = false, replace = false } = {}) {
  // The collection lives inside Settings now; old links still land there.
  if (view === "collection") view = "settings";
  // The Kingdoms screen is gone: its re-rolls and setup notes live on Play,
  // and a link or history entry that pointed at it opens the pick list.
  if (view === "kingdoms") view = "picklist";
  if (view === "boxes" && !state.showBoxes) view = "settings";
  if (!VIEWS.includes(view)) view = "generate";
  const changed = state.view !== view;
  if (!fromHistory) {
    if (replace || !history.state) {
      history.replaceState({ view, depth: navDepth }, "");
    } else if (changed) {
      navDepth++;
      history.pushState({ view, depth: navDepth }, "");
    }
  }
  state.view = view;
  closeMenu();
  // A lone kingdom has nothing to be told apart from, so it takes the
  // scheme's pale colour (see themes.css).
  document.body.classList.toggle("one-kingdom", state.session?.kingdoms.length === 1);
  document.body.dataset.view = view;
  for (const b of $("#menu").querySelectorAll("[data-view]")) {
    b.classList.toggle("on", b.dataset.view === view
      || (b.dataset.view === "settings" && view === "boxes"));
    // Pick list and Play need something generated first.
    if (b.dataset.view === "picklist" || b.dataset.view === "play") b.hidden = !state.session;
  }
  $("#btnSettings").classList.toggle("on", view === "settings" || view === "boxes");
  for (const name of VIEWS) $(`#view-${name}`).hidden = name !== view;
  if (view === "generate") renderGenerate();
  if (view === "picklist") renderPickList();
  if (view === "play") renderPlay();
  if (view === "everyone") renderEveryone();
  if (view === "settings") renderSettings();
  if (view === "boxes") renderBoxes();
  if (changed) window.scrollTo(0, 0);
  showBar();
}

// ── Menu and app bar ────────────────────────────────────────────────────────
//
// The screens are in a sidebar opened from the menu button at the top left,
// rather than a tab bar along the bottom, so the whole screen is the page. The bar itself slides away as
// you scroll down into a list and comes back the moment you scroll up.

function wireMenu() {
  const btn = $("#btnMenu");
  btn.onclick = () => (menuOpen() ? closeMenu() : openMenu());
  $("#btnMenuClose").onclick = () => { closeMenu(); btn.focus(); };
  $("#menuScrim").onclick = () => closeMenu();
  for (const b of $("#menu").querySelectorAll("[data-view]")) {
    b.onclick = () => show(b.dataset.view);
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && menuOpen()) { closeMenu(); btn.focus(); }
  });

  let lastY = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    const bar = $("header.appbar").offsetHeight;
    // A few pixels of slack, so a jittery thumb does not flicker it.
    if (y > lastY + 4 && y > bar && !menuOpen()) {
      document.body.classList.add("bar-away");
    } else if (y < lastY - 4 || y <= bar) {
      document.body.classList.remove("bar-away");
    }
    if (Math.abs(y - lastY) > 4) lastY = y;
  }, { passive: true });
}

const menuOpen = () => document.body.classList.contains("menu-open");

// The sidebar is always in the page so it can slide; while shut it is
// `inert`, so neither a tap nor the Tab key can reach it.
function openMenu() {
  showBar();
  document.body.classList.add("menu-open");
  $("#menu").inert = false;
  $("#btnMenu").setAttribute("aria-expanded", "true");
  const menu = $("#menu");
  (menu.querySelector("button.on") || menu.querySelector("[data-view]:not([hidden])"))?.focus();
}

function closeMenu() {
  document.body.classList.remove("menu-open");
  $("#menu").inert = true;
  $("#btnMenu").setAttribute("aria-expanded", "false");
}

function showBar() {
  document.body.classList.remove("bar-away");
}

// One message, not two racing each other.
function sharedMessage({ added }) {
  return added.length
    ? `Opened a shared kingdom — turned on ${listOf(added)}`
    : "Opened a shared set of kingdoms";
}

function listOf(items) {
  if (items.length === 1) return items[0];
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2600);
}

// ── Generate ─────────────────────────────────────────────────────────────────

function wireGenerate() {
  $("#reqBoxes").append(...Object.keys(REQUIREMENTS).map((name) =>
    el("label", { className: "inline" },
      Object.assign(el("input", { type: "checkbox", value: name }), {
        checked: state.opts.required.includes(name),
        onchange: (e) => {
          const set = new Set(state.opts.required);
          e.target.checked ? set.add(name) : set.delete(name);
          state.opts.required = [...set];
          save();
        },
      }),
      el("span", { textContent: name }),
    )));

  const setKingdoms = (n) => {
    state.opts.numKingdoms = Math.max(1, Math.min(8, Number(n) || 1));
    save();
    renderGenerate();
  };
  $("#numKingdoms").onchange = (e) => setKingdoms(e.target.value);
  $("#btnKMinus").onclick = () => setKingdoms(state.opts.numKingdoms - 1);
  $("#btnKPlus").onclick = () => setKingdoms(state.opts.numKingdoms + 1);
  $("#uniquePiles").onchange = (e) => {
    state.opts.uniquePiles = e.target.checked;
    save();
    renderGenerate();
  };
  $("#maxLandscapes").onchange = (e) => { state.opts.maxLandscapes = Number(e.target.value); save(); };
  $("#maxWays").onchange = (e) => { state.opts.maxWays = Number(e.target.value); save(); };
  $("#sortOrder").onchange = (e) => { state.opts.sortOrder = e.target.value; save(); };
  $("#btnGenerate").onclick = () => {
    const raw = $("#seed").value.trim();
    state.seed = raw === "" ? null : (Number(raw) >>> 0);
    state.pins = null;
    try {
      regenerate();
      recordKingdoms(state.session.kingdoms);
      dropHash();
      show("picklist");
    } catch (err) {
      toast(err.message);
    }
  };
}

// Drop a shared link's hash, but keep this entry's place in the history.
function dropHash() {
  if (window.location.hash) history.replaceState(history.state, "", window.location.pathname);
}

function renderGenerate() {
  $("#numKingdoms").value = state.opts.numKingdoms;
  $("#kLabel").textContent = state.opts.numKingdoms === 1 ? "kingdom" : "kingdoms";
  $("#btnKMinus").disabled = state.opts.numKingdoms <= 1;
  $("#btnKPlus").disabled = state.opts.numKingdoms >= 8;
  $("#btnResume").hidden = !state.session;
  const sets = new Set(state.owned.map((o) => o.set)).size;
  $("#ownedSummary").textContent = sets
    ? `${sets} box${sets === 1 ? "" : "es"} owned · options`
    : "Choose the boxes you own";
  $("#maxLandscapes").value = state.opts.maxLandscapes;
  $("#maxWays").value = state.opts.maxWays ?? DEFAULT_OPTIONS.maxWays;
  $("#sortOrder").value = state.opts.sortOrder;
  $("#uniquePiles").checked = state.opts.uniquePiles !== false;

  const pool = eligible(db, state.owned);
  const need = state.opts.numKingdoms * 10;
  const hint = $("#poolHint");
  hint.textContent =
    `${pool.kingdom.length} kingdom piles and ${pool.landscapes.length} landscapes available` +
    ` from ${state.owned.length} set${state.owned.length === 1 ? "" : "s"}.` +
    (state.opts.uniquePiles !== false && state.opts.numKingdoms > 1
      ? ` ${state.opts.numKingdoms} kingdoms with no repeats need ${need}.`
      : "");
  const p = profile();
  if (p.noRepeat) {
    const { done, total } = playedProgress(p);
    hint.textContent += ` ${p.name} has played ${done} of ${total}; fresh cards are dealt first.`;
  }
  hint.style.color =
    (state.opts.uniquePiles !== false && pool.kingdom.length < need) ? "var(--bad)" : "";
}

// Nobody picks a player count any more -- the base-card table covers every
// count instead. Generation still needs one number to size piles with, so it
// uses this: the only piles it changes are the Victory ones, which are 12 for
// three or more players and 8 for two, and the kingdom list says so.
const SIZING_PLAYERS = 4;

function playerCount() {
  return SIZING_PLAYERS;
}

// Build the kingdom specs, pinning any kingdom the user has locked in.
function kingdomSpecs() {
  return Array.from({ length: state.opts.numKingdoms }, (_, i) => {
    const spec = { players: playerCount() };
    const pin = state.pins && state.pins[i];
    if (pin) {
      const card = (n) => (n ? db.byName.get(n) || db.bySlug.get(n) || null : null);
      const cards = (names) => (names || []).map(card).filter(Boolean);
      const extraPiles = {};
      for (const [mark, name] of Object.entries(pin.extraPiles || {})) {
        const c = card(name);
        if (c) extraPiles[mark] = c;
      }
      spec.board = {
        kingdom: cards(pin.kingdom),
        landscapes: cards(pin.landscapes),
        ally: card(pin.ally),
        prophecy: card(pin.prophecy),
        extraPiles,
        traits: pin.traits || {},
        obelisk: pin.obelisk || null,
        druidBoons: cards(pin.druidBoons),
        useColony: pin.useColony ?? null,
        useShelters: pin.useShelters ?? null,
      };
    }
    return spec;
  });
}

function regenerate({ reuse = false } = {}) {
  const seed = reuse && state.seed != null ? state.seed : (state.seed ?? undefined);
  const p = profile();
  const avoid = reuse ? (state.dealtAvoid || []) : (p.noRepeat ? p.played : []);
  state.dealtAvoid = avoid.slice();
  state.session = generateSession(db, {
    avoid,
    owned: state.owned,
    kingdoms: kingdomSpecs(),
    uniquePiles: state.opts.uniquePiles,
    maxLandscapes: state.opts.maxLandscapes,
    // Saved settings from before this option have none: the engine's default.
    maxWays: state.opts.maxWays ?? DEFAULT_OPTIONS.maxWays,
    sortOrder: state.opts.sortOrder,
    required: state.opts.required,
    seed,
  });
  state.seed = state.session.seed;
  save();
}

// Lock every kingdom in place except the one being changed.
function pinAll({ except = -1 } = {}) {
  state.pins = state.session.kingdoms.map((k, i) => (i === except ? null : boardOf(k)));
}

function rerollKingdom(i) {
  pinAll({ except: i });
  state.seed = null;
  try { regenerate(); } catch (e) { return toast(e.message); }
  recordKingdoms([state.session.kingdoms[i]]);   // the others are not new
  render();
}

function render() {
  show(state.view);
}

// ── Shareable links ─────────────────────────────────────────────────────────
//
// The link carries the kingdoms themselves, not the seed. A seed only
// reproduces a draw against the same collection, so a seed link would show
// your friend something different -- or nothing, if they own less than you.
// Pinned boards reproduce exactly for anyone.

const SHARE_VERSION = 1;

function encodeShare(obj) {
  const json = JSON.stringify(obj);
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeShare(code) {
  const b64 = code.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

// The whole setup encoded into a URL hash. Nothing offers this link to the
// user any more -- the toolbar shortens it instead -- but it is still what a
// tiny link is made of, and what /t/<code> redirects back to, so the format
// is load-bearing and every code already stored is one of these hashes.
function shareLink() {
  if (!state.session) return null;
  const payload = {
    v: SHARE_VERSION,
    k: state.session.kingdoms.map(boardOf),
  };
  const url = new URL(window.location.href);
  url.hash = `g=${encodeShare(payload)}`;
  url.search = "";
  return url.toString();
}

// Every card a shared board names, so the sets they come from can be worked
// out. Trait keys and values are already covered by the landscapes and the
// kingdom piles.
function pinnedCardNames(pin) {
  return [
    ...(pin.kingdom || []),
    ...(pin.landscapes || []),
    pin.ally,
    pin.prophecy,
    ...Object.values(pin.extraPiles || {}),
    ...(pin.druidBoons || []),
  ].filter(Boolean);
}

function findCard(name) {
  return db.byName.get(name) || db.bySlug.get(slugify(name)) || null;
}

// A shared link is useless if the person opening it does not have the
// expansions ticked -- the cards have no box to sit in and land under "Not in
// any box". So turn on whatever the link needs, and say so.
function enableSetsFor(pins) {
  const names = pins.flatMap(pinnedCardNames);
  const added = [];
  for (const name of names) {
    const card = findCard(name);
    if (!card || ownsCard(state.owned, card)) continue;
    // Prefer the newest edition the card appears in.
    const edition = Math.max(...card.editions);
    if (state.owned.some((o) => o.set === card.set && o.edition === edition)) continue;
    state.owned.push({ set: card.set, edition });
    const label = SETS_WITH_SECOND_EDITION.has(card.set)
      ? `${card.set} ${edition}E`
      : card.set;
    if (!added.includes(label)) added.push(label);
  }
  if (added.length) {
    state.boxMap = seedBoxMap(db, state.owned, state.boxMap?.style || "per-set", boxOrder());
    save();
  }
  return added;
}

// Make these boards the current session. Returns the sets it had to turn on.
function openBoards(boards) {
  state.opts.numKingdoms = boards.length;
  state.pins = boards;
  // Tick the expansions this kingdom needs before building anything, or
  // its cards have nowhere to sit.
  const added = enableSetsFor(boards);
  regenerate();
  return added;
}

// Returns the view to open on, or null if there was no shared game.
function loadShared() {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash.startsWith("g=")) return null;
  try {
    const payload = decodeShare(hash.slice(2));
    if (!payload || !Array.isArray(payload.k) || !payload.k.length) return null;
    const added = openBoards(payload.k);
    // Old links may say "kingdoms"; that screen is gone, and the pick list
    // is where anyone opening a setup starts.
    return { view: "picklist", added };
  } catch (err) {
    console.warn("Could not read that shared link:", err.message);
    return null;
  }
}

// ── Everyone's kingdoms ─────────────────────────────────────────────────────
//
// Each kingdom dealt here is sent to the server, with the profile's name if
// it has one, and this screen lists what everyone has dealt. Opening somebody else's link is not dealing
// one, so it is not sent. The app works without a signal, so a deal waits in
// localStorage until the server has it.

const UNSENT_KEY = "dkb.unsent";
const UNSENT_MAX = 50;

function unsent() {
  try {
    const list = JSON.parse(localStorage.getItem(UNSENT_KEY));
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

function setUnsent(list) {
  try { localStorage.setItem(UNSENT_KEY, JSON.stringify(list.slice(-UNSENT_MAX))); } catch { /* full or private */ }
}

// The name to show beside a deal, if they have given their profile one.
function profileName() {
  const { name } = profile();
  return name === "Default" ? null : name;
}

function recordKingdoms(kingdoms) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  setUnsent([...unsent(), { id, by: profileName(), kingdoms: kingdoms.map(boardOf) }]);
  sendKingdoms();
}

// One send at a time; a call during one waits for it, then sends what is left.
let sending = Promise.resolve();
function sendKingdoms() {
  sending = sending.then(async () => {
    for (const deal of unsent()) {
      try {
        const res = await fetch("kingdoms", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(deal),
        });
        // Refused is final; a server in trouble is worth another try later.
        if (res.status >= 500) return;
      } catch { return; }
      setUnsent(unsent().filter((d) => d.id !== deal.id));
    }
  });
  return sending;
}

let everyoneNext = null;
// Counts visits, so an answer for an earlier one is not added to this one.
let everyoneVisit = 0;

function wireEveryone() {
  $("#btnMoreKingdoms").onclick = () => loadEveryone(everyoneNext);
  window.addEventListener("online", sendKingdoms);
  sendKingdoms();
}

async function renderEveryone() {
  const visit = ++everyoneVisit;
  $("#everyoneBody").textContent = "";
  $("#btnMoreKingdoms").hidden = true;
  $("#everyoneNote").textContent = "Loading…";
  await sendKingdoms();   // so your own latest is in the list
  if (visit === everyoneVisit) loadEveryone();
}

async function loadEveryone(before = null) {
  const visit = everyoneVisit;
  const more = $("#btnMoreKingdoms");
  const note = $("#everyoneNote");
  more.disabled = true;
  try {
    const res = await fetch("kingdoms" + (before == null ? "" : `?before=${before}`));
    if (!res.ok) throw new Error(`server said ${res.status}`);
    const page = await res.json();
    if (visit !== everyoneVisit) return;
    $("#everyoneBody").append(...page.deals.map(dealPanel));
    everyoneNext = page.next;
    more.hidden = page.next == null;
    note.textContent = page.total
      ? `${page.total.toLocaleString()} kingdom${page.total === 1 ? "" : "s"} so far, newest first.`
      : "Nothing yet. Generate a kingdom and it will be the first.";
  } catch {
    if (visit === everyoneVisit) note.textContent = "Could not load the kingdoms. This screen needs a connection.";
  } finally {
    more.disabled = false;
  }
}

function dealPanel({ at, by, kingdoms }) {
  const when = new Date(at);
  const open = el("button", {
    textContent: kingdoms.length === 1 ? "Open" : `Open all ${kingdoms.length}`,
    onclick: () => {
      let added;
      try { added = openBoards(kingdoms); } catch (err) { return toast(err.message); }
      dropHash();
      show("picklist");
      if (added.length) toast(`Turned on ${listOf(added)}`);
    },
  });
  return el("article", { className: "panel deal" },
    el("div", { className: "deal-head" },
      el("div", { className: "deal-who" },
        by ? el("strong", { textContent: by }) : null,
        el("time", {
          dateTime: at,
          textContent: when.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }),
        })),
      open),
    kingdoms.map((board, i) => dealtKingdom(board, kingdoms.length > 1 ? i + 1 : null)));
}

function dealtKingdom(board, n) {
  const chip = (name, note) => {
    const card = findCard(name);
    return el("li", {},
      card ? setBadge(card.set) : null,
      el("span", { textContent: name }),
      note ? el("em", { textContent: note }) : null);
  };
  const extra = Object.entries(board.extraPiles).map(([mark, name]) => chip(name, mark));
  const sideways = [...board.landscapes, board.ally, board.prophecy].filter(Boolean)
    .map((name) => chip(name, board.traits[name]
      ? `on ${board.traits[name]}`
      : name === "Obelisk" && board.obelisk ? `on ${board.obelisk}` : null));
  const also = [board.useColony && "Platinum and Colony", board.useShelters && "Shelters"].filter(Boolean);
  return el("div", { className: "dealt" },
    n ? kchip(n) : null,
    el("ul", { className: "dealt-cards" }, board.kingdom.map((name) => chip(name)), extra),
    sideways.length ? el("ul", { className: "dealt-cards sideways" }, sideways) : null,
    also.length ? el("p", { className: "hint", textContent: `With ${listOf(also)}.` }) : null);
}

// The modern clipboard API only exists in a secure context, and this is
// served over plain http on an IP, so the old selection-and-execCommand
// route is the one that actually fires there. It needs a user gesture,
// which a click handler is.
function legacyCopy(text) {
  const ta = el("textarea", { value: text, readOnly: true });
  ta.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.append(ta);
  const selection = document.getSelection();
  const previous = selection.rangeCount ? selection.getRangeAt(0) : null;
  ta.select();
  ta.setSelectionRange(0, text.length);
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch { copied = false; }
  ta.remove();
  // Put the user's own selection back.
  if (previous) {
    selection.removeAllRanges();
    selection.addRange(previous);
  }
  return copied;
}

async function copyToClipboard(text, button) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  const done = () => {
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = label; }, 1800);
    const box = button.nextElementSibling;
    if (box && box.classList.contains("share-box")) box.remove();
    return true;
  };
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return done();
    }
  } catch { /* fall through to the older route */ }
  if (legacyCopy(text)) return done();
  // Neither worked, so show the link rather than silently failing.
  showShareBox(text, button);
  return false;
}

// The full link runs to 800-odd characters. This trades it for a short code
// the server stores in a file. Codes are permanent, and the same setup always
// shortens to the same code.
async function tinyLink() {
  const link = shareLink();
  if (!link) return null;
  const hash = new URL(link).hash.replace(/^#g=/, "");
  const res = await fetch("tiny", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hash }),
  });
  if (!res.ok) throw new Error(`server said ${res.status}`);
  const { code } = await res.json();
  return `${window.location.origin}/t/${code}`;
}

// Runs `then` with the tiny link, showing "Shortening…" on the button meanwhile.
async function withTinyLink(button, then) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.textContent = "Shortening…";
  try {
    const link = await tinyLink();
    button.textContent = label;
    if (link) await then(link);
  } catch (err) {
    button.textContent = label;
    toast(`Could not shorten that link: ${err.message}`);
  }
}

const copyTinyLink = (button) => withTinyLink(button, (link) => copyToClipboard(link, button));

// The tiny link as a QR code over the whole screen, for another phone at the
// table to scan. It is a history entry, so the phone's back gesture closes it.
const showTinyQr = (button) => withTinyLink(button, (link) => {
  $("#qrCode").innerHTML = qrSvg(link);
  $("#qrUrl").textContent = link.replace(/^https?:\/\//, "");
  $("#qrScreen").hidden = false;
  document.body.classList.add("qr-open");
  history.pushState({ ...history.state, qr: true }, "");
  $("#btnQrClose").focus();
});

function closeQr() {
  $("#qrScreen").hidden = true;
  document.body.classList.remove("qr-open");
}

function wireQr() {
  // Closing steps back over the entry opening pushed; popstate hides it.
  const close = () => (history.state?.qr ? history.back() : closeQr());
  $("#btnQrClose").onclick = close;
  $("#qrScreen").onclick = (e) => { if (e.target === e.currentTarget) close(); };
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#qrScreen").hidden) close();
  });
}

// ── Scanning a QR code from inside the app ──────────────────────────────────
//
// An iPhone opens a scanned link in Safari, never in an app added to the Home
// Screen, and Safari keeps its own storage, so the setup never reaches the
// app. Scanning from inside the app gets round that. The reader is Nimiq's
// qr-scanner (MIT, in vendor/), loaded only when the camera opens; it uses the
// phone's own barcode reader where there is one and its worker elsewhere.
// Only this site's own setup links are followed.

let scanner = null;

function scannedSetup(text) {
  let url;
  try { url = new URL(text, window.location.href); } catch { return null; }
  if (url.origin !== window.location.origin) return null;
  if (/^\/t\/[a-z0-9]+$/i.test(url.pathname)) return url;
  if (url.pathname === "/" && url.hash.startsWith("#g=")) return url;
  return null;
}

async function openScanner() {
  $("#scanCaption").textContent = "Point at the QR code on the other phone";
  $("#scanScreen").hidden = false;
  document.body.classList.add("qr-open");
  history.pushState({ ...history.state, scan: true }, "");
  try {
    const { default: QrScanner } = await import("./vendor/qr-scanner/qr-scanner.min.js");
    if ($("#scanScreen").hidden) return;   // closed while it loaded
    let done = false;
    scanner = new QrScanner($("#scanVideo"), ({ data }) => {
      if (done) return;
      const url = scannedSetup(data);
      if (!url) {
        $("#scanCaption").textContent = "That isn't a Kingdom Builder setup";
        return;
      }
      done = true;
      $("#scanCaption").textContent = "Opening…";
      scanner.stop();
      // A tiny link goes to the server, which sends it on as #g=…; a full
      // link only changes the hash, so load it afresh to open it.
      if (url.hash) {
        history.replaceState(null, "", url.pathname + url.hash);
        window.location.reload();
      } else {
        window.location.assign(url.href);
      }
    }, { returnDetailedScanResult: true, preferredCamera: "environment", maxScansPerSecond: 10 });
    await scanner.start();
  } catch (err) {
    console.warn("Camera:", err);
    $("#scanCaption").textContent = /denied|NotAllowed/i.test(String(err?.name || err))
      ? "The camera is blocked. Allow it for this site in the phone's settings."
      : "Could not start the camera.";
  }
}

function closeScanner() {
  if (scanner) { scanner.destroy(); scanner = null; }
  $("#scanScreen").hidden = true;
  document.body.classList.remove("qr-open");
}

function wireScanner() {
  $("#btnScan").hidden = !navigator.mediaDevices?.getUserMedia;
  $("#btnScan").onclick = openScanner;
  const close = () => (history.state?.scan ? history.back() : closeScanner());
  $("#btnScanClose").onclick = close;
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#scanScreen").hidden) close();
  });
}

function showShareBox(link, button) {
  let box = button.nextElementSibling;
  if (!box || !box.classList.contains("share-box")) {
    box = el("input", { className: "share-box", type: "text", readOnly: true });
    box.onclick = () => box.select();
    button.after(box);
  }
  box.value = link;
  box.hidden = false;
  box.select();
  toast("Select and copy the link");
}

// ── Pick list ────────────────────────────────────────────────────────────────

function wirePickList() {
  $("#btnClearChecks").onclick = () => {
    state.checks[state.seed] = {};
    save();
    renderPickList();
  };
  $("#btnTinyPick").onclick = (e) => copyTinyLink(e.currentTarget);
  $("#btnQrPick").onclick = (e) => showTinyQr(e.currentTarget);
  wireQr();
  wireScanner();
  $("#segBox").onclick = () => { state.pickView = "box"; save(); renderPickList(); };
  $("#segList").onclick = () => { state.pickView = "list"; save(); renderPickList(); };
}

// Toggle a pile between pulled and not, from either view.
function togglePile(name, on) {
  checksFor()[name] = on;
  save();
  renderPickList();
}

// ── Box view: the tray from above, with the piles you want lit up ────────────

// A box padded out to a set's announced size is not a box anybody owns yet.
// Say so wherever that box is shown: 39 compartments otherwise read as a tray
// already sitting on a shelf, and the empty ones as piles you have mislaid
// rather than piles nobody has seen.
function unreleasedTag(box) {
  if (!box.unreleased) return null;
  return el("span", {
    className: "tray-tag unreleased",
    textContent: "not out yet",
    title: "This set has been announced but not released. Its box is drawn at"
      + " the announced size, so the empty compartments are the piles nobody"
      + " has previewed yet rather than cards you are missing.",
  });
}

function renderBoxView(body) {
  const wanted = collectWanted(db, state.session, {
    basics: state.highlightBasics ? "all" : "conditional",
  });
  const checks = checksFor();

  for (const box of state.boxMap.boxes) {
    if (!box.slots.length) continue;
    const hits = box.slots.filter((n) => wanted.has(n));

    // One element per lane, because a real tray's lanes are uneven.
    const lanes = boxLanes(box);
    const grid = el("div", { className: "box-grid" });
    grid.style.gridTemplateColumns = `repeat(${lanes.length}, minmax(0, 1fr))`;
    const laneEls = lanes.map(() => el("div", { className: "lane" }));
    grid.append(...laneEls);
    const laneOf = new Map();
    lanes.forEach((slots, i) => slots.forEach((slot) => laneOf.set(slot, laneEls[i])));
    // A tray separates its compartments; the kingdom run, the landscape
    // stacks and the base cards are not one continuous list.
    const breaks = groupBreaks(lanes, box);

    for (const slot of box.slots) {
      const entry = isComponentSlot(slot) ? undefined : wanted.get(slot);
      const { label, set, group, component, blank: isBlank } = slotDisplay(db, slot);
      // An unlabelled compartment: the tray has one there, so the lane needs
      // a cell, but there is nothing to write in it and nothing to pull.
      if (isBlank) {
        (laneOf.get(slot) || laneEls[laneEls.length - 1]).append(el("div", {
          className: "cell empty" + (breaks.has(slot) ? " after-gap" : ""),
        }));
        continue;
      }

      const guessed = component && (box.estimatedSlots || []).includes(slot);
      // Usually one cell per slot; a landscape stack serving several tables
      // gets one per table, each naming that table's cards.
      const parts = entry ? stackParts(slot, entry, group) : [{ key: slot }];
      parts.forEach((part, i) => {
        const isDone = !!checks[part.key];
        const cell = el("div", {
          className: "cell" + (entry ? " want" : "") + (isDone ? " done" : "")
            + (component ? " component" : "") + (guessed ? " guessed" : ""),
          title: component
            ? `${label} — a tray compartment, not a pile`
              + (guessed ? ". Its position here is estimated." : "")
            : slot,
        });
        if (!component) cell.append(setBadge(set));

        if (entry) {
          const ks = part.kingdoms;
          // A colour band per kingdom down the left edge of the cell, and the
          // whole slot washed in that kingdom's colour.
          cell.style.setProperty("--bands", bandGradient(ks));
          cell.style.setProperty("--ktint", tintFor(ks));
          if (ks.length) cell.classList.add("tinted");
          // For a landscape stack, name the cards to pull out of it.
          const cards = part.cards;
          const pull = group || cards.length > 1 || cards[0] !== label
            ? cards.join(", ") : "";
          cell.append(
            el("span", { className: "cell-main" },
              el("span", { className: "cell-name", textContent: label }),
              entry.count ? el("span", { className: "cell-count" },
                countMark(entry.count), entry.count.short) : null,
              pull ? el("span", { className: "cell-pull", textContent: pull }) : null,
            ),
            el("span", { className: "cell-ks" }, ...ks.map(kchip)),
          );
          cell.onclick = () => togglePile(part.key, !checks[part.key]);
        } else {
          cell.append(el("span", { className: "cell-main" },
            el("span", { className: "cell-name", textContent: label })));
        }
        if (i === 0 && breaks.has(slot)) cell.classList.add("after-gap");
        (laneOf.get(slot) || laneEls[laneEls.length - 1]).append(cell);
      });
    }
    // A tray's lanes are the same length; the short one just has empty
    // compartments. Pad so the box looks like a box rather than a ragged list.
    // Counted in cells, since a split landscape stack takes more than one.
    const deepest = Math.max(...laneEls.map((l) => l.children.length));
    laneEls.forEach((laneEl) => {
      for (let n = laneEl.children.length; n < deepest; n++) {
        laneEl.append(el("div", { className: "cell empty" }));
      }
    });
    // The lanes share their rows, so a compartment is level with the one
    // beside it in the tray, however many slots above it are lit up.
    grid.classList.add("rows");
    grid.style.gridTemplateRows = `repeat(${deepest}, auto)`;

    body.append(el("div", { className: "box-view" },
      el("h3", {},
        el("span", { textContent: box.name }),
        el("span", { className: "muted", textContent: `${hits.length} of ${box.slots.length} slots` }),
        unreleasedTag(box),
      ),
      grid,
    ));
  }
}

// The first slot of each kind within a lane, so the view can show a tray's
// compartment breaks instead of one undifferentiated column.
function groupBreaks(lanes, box) {
  // A tray whose compartment walls were measured uses those exactly; the kind
  // heuristic below is only a stand-in for trays nobody has measured.
  if (box && box.gaps) return new Set(box.gaps);
  const kindOf = (slot) => {
    const c = db.byName.get(slot);
    if (!c) return "landscape";
    if (c.purpose === "Kingdom Pile") return "kingdom";
    if (c.purpose === "Landscape") return "landscape";
    return "shared";
  };
  const breaks = new Set();
  for (const slots of lanes) {
    let previous = null;
    for (const slot of slots) {
      const kind = kindOf(slot);
      if (previous !== null && kind !== previous) breaks.add(slot);
      previous = kind;
    }
  }
  return breaks;
}

// Split the left edge of a cell into one band per kingdom that wants it.
// The light wash of a kingdom's colour behind a slot or row, so which table a
// pile is for reads at a glance: K1's piles blue, K2's red. A pile two tables
// both need is split, one half each.
function tintFor(kingdoms, { solid = false } = {}) {
  const tints = kingdoms.map((n) => `var(--k${((n - 1) % 6) + 1}${solid ? "" : "-tint"})`);
  if (tints.length === 1) return tints[0];
  const step = 100 / tints.length;
  const stops = tints.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`);
  return `linear-gradient(90deg, ${stops.join(", ")})`;
}

function bandGradient(kingdoms) {
  const colors = kingdoms.map((n) => `var(--k${((n - 1) % 6) + 1})`);
  if (colors.length === 1) return colors[0];
  const step = 100 / colors.length;
  const stops = colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`);
  return `linear-gradient(${stops.join(", ")})`;
}

function checksFor() {
  if (!state.checks[state.seed]) state.checks[state.seed] = {};
  return state.checks[state.seed];
}

function kchip(n) {
  return el("span", { className: `kchip k${((n - 1) % 6) + 1}`, textContent: `K${n}` });
}

// The set symbol printed on the card, so a slot is identifiable the same way
// the card in your hand is. Falls back to the set's short code if the image
// will not load.
function setBadge(set) {
  const meta = SET_META[set];
  const badge = el("span", { className: "setbadge", title: set || "unknown set" });
  if (!meta) {
    badge.textContent = "?";
    return badge;
  }
  badge.style.setProperty("--set", meta.color);
  // A set with no icon file of its own shows its code. Do that here rather
  // than through the onerror below: an <img> with no src fetches /undefined,
  // so the badge only settled after a 404, once per badge on the page.
  if (!meta.icon) {
    badge.textContent = meta.code;
    badge.classList.add("code");
    return badge;
  }
  const img = el("img", { src: meta.icon, alt: "", loading: "lazy" });
  img.onerror = () => {
    img.remove();
    badge.textContent = meta.code;
    badge.classList.add("code");
  };
  badge.append(img);
  return badge;
}

// The "!" on a pile whose number of copies is easy to get wrong.
function countMark(count) {
  return el("span", { className: "count-mark", textContent: "!", title: count.long, ariaHidden: "true" });
}

function renderPickList() {
  const body = $("#pickBody");
  body.textContent = "";
  if (!state.session) {
    $("#pickHeader").hidden = true;
    body.append(el("div", { className: "panel" },
      el("p", { textContent: "Nothing generated yet." }),
      el("div", { className: "actions" },
        el("button", { className: "primary", textContent: "Go to Generate", onclick: () => show("generate") })),
    ));
    return;
  }
  $("#pickHeader").hidden = false;
  $("#segBox").classList.toggle("on", state.pickView === "box");
  $("#segList").classList.toggle("on", state.pickView === "list");

  const pl = buildPickList(db, state.session, state.boxMap);
  const checks = checksFor();

  if (state.session.warnings.length) {
    body.append(el("div", { className: "banner warn" },
      el("h4", { textContent: "Worth knowing" }),
      el("ul", {}, ...state.session.warnings.map((w) => el("li", { textContent: w }))),
    ));
  }

  if (state.pickView === "box") {
    renderBoxView(body);
    if (pl.unplaced.length) {
      body.append(el("div", { className: "banner warn" },
        el("h4", { textContent: "Not in any box" }),
        el("p", { textContent: pl.unplaced.map((r) => r.name).join(", ") }),
      ));
    }
    appendSetupPanel(body);
    appendBaseCardTable(body, pl, { tickable: false });
    body.append(playCta(pl, checks));
    return;
  }

  const groups = [...pl.boxes];
  if (pl.unplaced.length) {
    groups.push({ name: "Not in your box map", rows: pl.unplaced, unplaced: true });
  }

  for (const box of groups) {
    const empty = !box.rows.length;
    const group = el("div", { className: "box-group" + (empty ? " box-empty" : "") });
    group.append(el("h3", {},
      el("span", { textContent: box.name }),
      el("span", {
        className: "muted",
        textContent: empty
          ? "nothing to pull"
          : `${box.rows.length} pile${box.rows.length === 1 ? "" : "s"}`,
      }),
      box.unplaced
        ? el("span", { className: "muted", textContent: "— add these to a box so they get sorted next time" })
        : null,
      unreleasedTag(box),
    ));
    // An empty box still earns its heading: it is how you know to leave it
    // shut rather than opening it to check.
    if (empty) {
      body.append(group);
      continue;
    }

    for (const r of box.rows) {
      const isDone = !!checks[r.slotKey];
      const cb = el("input", { type: "checkbox" });
      cb.checked = isDone;
      const row = el("label", { className: "pick tinted" + (isDone ? " done" : "") },
        cb,
        setBadge(r.set),
        el("div", { className: "pick-main" },
          el("div", {},
            el("span", { className: "pick-name", textContent: r.name }),
            r.cost ? costEl(r.cost, "pick-cost") : null,
            r.cards.length
              ? el("span", { className: "pick-pull", textContent: r.cards.join(", ") })
              : null,
          ),
          r.count ? el("div", { className: "pick-count" }, countMark(r.count), r.count.long) : null,
          r.notes.length ? el("div", { className: "pick-note", textContent: r.notes.join(" · ") }) : null,
        ),
        el("div", { className: "pick-ks" }, ...r.kingdoms.map(kchip)),
      );
      // On the light page a row needs the solid colour; the tray's lighter
      // fill would barely show against it.
      row.style.setProperty("--ktint", tintFor(r.kingdoms, { solid: true }));
      row.style.setProperty("--bands", bandGradient(r.kingdoms));
      cb.onchange = () => {
        checks[r.slotKey] = cb.checked;
        save();
        renderPickList();
      };
      group.append(row);
    }
    body.append(group);
  }

  appendSetupPanel(body);
  appendBaseCardTable(body, pl, { tickable: true });
  body.append(playCta(pl, checks));
}

// Each kingdom's Setup lines -- where the Trait goes, which pile is the Bane
// -- so they are read while the cards are still being laid out, not later
// on the Play screen.
// Shown even when there is nothing to do, so "no special setup" reads as an
// answer rather than as a missing panel.
function appendSetupPanel(body) {
  const multi = state.session.kingdoms.length > 1;
  const none = el("p", { className: "hint", textContent: "Nothing extra to set up." });
  body.append(el("div", { className: "panel pick-setup" },
    el("h2", { textContent: "Setup" }),
    ...state.session.kingdoms.map((k) => el("div", { className: "kv" },
      multi ? el("h4", {}, kchip(k.index)) : null,
      k.setup.length
        ? el("ul", {}, ...k.setup.map((s) => el("li", { textContent: `${s.label}: ${s.text}` })))
        : none.cloneNode(true),
    )),
  ));
}

// The end of the pick list is the start of the game, so it ends on the one
// thing to do next. It counts what is still to pull, so the button also
// answers "have we got everything?".
function playCta(pl, checks) {
  const rows = [...pl.boxes.flatMap((b) => b.rows), ...pl.unplaced];
  const left = rows.filter((r) => !checks[r.slotKey]).length;
  return el("div", { className: "play-cta" },
    el("p", {
      className: "play-cta-note",
      textContent: left
        ? `${left} pile${left === 1 ? "" : "s"} still to pull.`
        : "Everything is out.",
    }),
    el("button", {
      className: "primary big",
      textContent: "Start playing ›",
      onclick: () => show("play"),
    }),
  );
}

// Base cards: shared across every table, so they get their own table.
// Sun tokens scale with the table like the base cards do, so they are quoted
// the same way: one number per player count.
function sunTokenSummary() {
  return `${PLAYER_COUNTS.map((n) => SUN_TOKENS[n]).join(" / ")} `
    + `at ${PLAYER_COUNTS[0]}\u2013${PLAYER_COUNTS[PLAYER_COUNTS.length - 1]} players`;
}

// One column per player count, because the number of people at each table is
// not known when the kingdoms are generated -- each table reads its own.
function appendBaseCardTable(body, pl, { tickable = false } = {}) {
  const checks = checksFor();
  if (!pl.baseCards.length) return;

  const multi = state.session.kingdoms.length > 1;
  const t = el("table", { className: "base" });
  t.append(el("thead", {},
    el("tr", {},
      ...(tickable ? [el("th", { textContent: "" })] : []),
      el("th", { className: "nm", textContent: "" }),
      el("th", { className: "players-head", colSpan: PLAYER_COUNTS.length, textContent: "players at that table" }),
    ),
    el("tr", {},
      ...(tickable ? [el("th", { textContent: "" })] : []),
      el("th", { className: "nm", textContent: "" }),
      ...PLAYER_COUNTS.map((n) => el("th", { textContent: String(n) })),
    ),
  ));

  const tb = el("tbody");
  for (const r of pl.baseCards) {
    // A row splits only when two tables genuinely need different numbers --
    // heirlooms change the Copper count.
    // A conditional card (Curse, Potion...) that only some tables need says
    // which ones, so the other tables don't count one out for nothing.
    const some = multi && r.perKingdom.length < state.session.kingdoms.length;
    const lines = r.uniform
      ? [{
        label: some ? `${r.name} (${r.perKingdom.map((k) => `K${k.kingdom}`).join(", ")})` : r.name,
        counts: r.counts,
      }]
      : r.perKingdom.map((k) => ({
        // The reason, where there is one, is the whole point of the split.
        label: `${r.name} (K${k.kingdom}${k.reason ? `, ${k.reason}` : ""})`,
        counts: k.counts,
      }));

    for (const [i, line] of lines.entries()) {
      const isDone = !!checks[r.name];
      let tick = null;
      if (tickable && i === 0) {
        const cb = el("input", { type: "checkbox" });
        cb.checked = isDone;
        cb.onchange = () => togglePile(r.name, cb.checked);
        tick = el("td", { className: "tick" }, cb);
      } else if (tickable) {
        tick = el("td", { className: "tick" });
      }
      tb.append(el("tr", { className: tickable && isDone ? "done" : "" },
        ...(tick ? [tick] : []),
        el("td", { className: "nm" + (r.token ? " token" : ""), textContent: line.label }),
        ...PLAYER_COUNTS.map((n) => el("td", { textContent: String(line.counts[n]) })),
      ));
    }
  }
  t.append(tb);

  body.append(el("div", { className: "panel" },
    el("h2", { textContent: "Base cards" }),
    t,
    el("p", {
      className: "hint",
      textContent: "Per table. Estate is the Supply pile only: each player's 3 starting"
        + " Estates are extra, and a table using Shelters has none."
        + " Copper includes the starting decks."
        + " Find the column for however many people are sitting down."
        + (multi ? " Each table needs its own set of these." : ""),
    }),
  ));
}

// ── Costs ───────────────────────────────────────────────────────────────────

// Events, Projects and the rest: printed sideways, and mostly without a cost.
const LANDSCAPE_TYPE_SET = new Set(
  ["Event", "Landmark", "Project", "Way", "Trait", "Ally", "Prophecy"]);

// A cost drawn the way the card prints it: a gold coin, a potion flask, a
// debt hexagon. "$4P" as text is something you decode; a coin is something
// you already recognise from the table.
function costEl(cost, className = "") {
  const wrap = el("span", { className: `cost ${className}`.trim(), title: costString(cost) });
  const coinsShown = cost.coins != null && !((cost.potion || cost.debt) && !cost.coins);
  if (coinsShown) {
    wrap.append(el("span", { className: "coin", textContent: `${cost.coins}${cost.extra || ""}` }));
  }
  if (cost.potion) wrap.append(el("span", { className: "potion", title: "Potion" }));
  if (cost.debt) wrap.append(el("span", { className: "debt", textContent: String(cost.debt) }));
  return wrap;
}

// ── Play: every card's text in one place ────────────────────────────────────
//
// What you want mid-game is not a picture, it is the wording. This is the
// whole supply as readable text, plus the question that actually comes up at
// the table -- "who has +Buy?" -- as a row of filters over the same rules the
// generator uses to guarantee them.

// One setting, two switches: the top of Play and Settings.
function setPlayArt(on) {
  state.playArt = on;
  save();
  $("#playArt").checked = on;
  $("#setPlayArt").checked = on;
  renderPlayBody();
}

function wirePlay() {
  // Chwazi is an Android app, opened through an intent: link (see index.html).
  $("#playChwazi").hidden = !/Android/.test(navigator.userAgent);
  $("#playSearch").oninput = (e) => {
    state.playQuery = e.target.value.trim().toLowerCase();
    renderPlayBody();
  };
  $("#playArt").onchange = (e) => setPlayArt(e.target.checked);
}

function matchesQuery(card) {
  if (!state.playQuery) return true;
  const q = state.playQuery;
  return card.name.toLowerCase().includes(q)
    || (card.instructions || "").toLowerCase().includes(q)
    || card.types.some((t) => t.toLowerCase().includes(q));
}

function matchesFilter(card) {
  if (!state.playFilter) return true;
  const test = REQUIREMENTS[state.playFilter];
  return test ? test(card) : true;
}

// Dominion colours its cards by type, and that is how you scan a board: the
// orange ones are Durations, the gold ones Treasures. A card carrying two
// colours is printed split -- Stowaway is half orange, half blue -- so it is
// striped here too.
const TYPE_COLOURS = {
  Curse: "#8d6fb5",
  Night: "#3f4463",
  Duration: "#d98a3d",
  Reserve: "#c9a86a",
  Shelter: "#c98a7a",
  Ruins: "#8a7f6a",
  Reaction: "#5f9ee0",
  Treasure: "#d4b23a",
  Victory: "#5f9e5f",
  Boon: "#d8c87a",
  Hex: "#7a5f8d",
  // Landscapes, which have their own colours on the table.
  Prophecy: "#5f8fc4",
  Landmark: "#5f9e5f",
  Project: "#d4694a",
  Way: "#4ec0c0",
  Trait: "#d87ab0",
  Ally: "#7aa85f",
  Event: "#9a9a9a",
  Action: "#b9b2a4",
};

// The order stripes appear in, top to bottom.
const COLOUR_ORDER = [
  "Action", "Treasure", "Duration", "Night", "Reserve", "Reaction",
  "Victory", "Curse", "Shelter", "Ruins", "Boon", "Hex",
  "Event", "Landmark", "Project", "Way", "Trait", "Ally", "Prophecy",
];

// These replace the plain Action colour rather than adding to it, which is
// why Moat is simply blue while Mill really is half grey, half green.
const REPLACES_ACTION = new Set(["Duration", "Reaction", "Night", "Reserve"]);

function cardColours(card) {
  let types = COLOUR_ORDER.filter((t) => card.types.includes(t));
  if (types.includes("Action") && types.some((t) => REPLACES_ACTION.has(t))) {
    types = types.filter((t) => t !== "Action");
  }
  const colours = types.map((t) => TYPE_COLOURS[t]).filter(Boolean);
  return colours.length ? colours : [TYPE_COLOURS.Action];
}

// Hard-stopped bands, so two colours read as a split card and not a blur.
function stripes(colours) {
  if (colours.length === 1) return colours[0];
  const step = 100 / colours.length;
  const stops = colours.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`);
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

// ── A card drawn the way Dominion prints it ────────────────────────────────
//
// Name on a parchment banner across the top, the artwork under it, the rules
// in a text box with the plain bonuses ("+1 Card", "+$2") set large and bold,
// a rule between the above- and below-the-line abilities, and the type banner
// along the bottom with the cost in the left corner and the set's icon in the
// right. Events, Projects and the rest are printed sideways on the table, so
// they get the wide landscape frame.

// A whole line that is just a bonus: "+1 Card", "+$2", "+1 VP", "+2D".
const BONUS_LINE = /^\+(\$?\d+|\d+D|\d+ ?Sun)( [A-Z][A-Za-z]*)?$/;

// Coins, debt and potions inside running text drawn as the symbols the card
// uses. "$" followed by a number is always a coin; "2D" only ever means debt.
function richText(line) {
  const out = [];
  const re = /\$(\d+\+?)|\b(\d+)D\b/g;
  let last = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    out.push(m[1] != null
      ? el("span", { className: "coin", textContent: m[1] })
      : el("span", { className: "debt", textContent: m[2] }));
    last = re.lastIndex;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

function cardTextLine(line, alone) {
  const t = line.trim();
  // A Treasure's or Victory card's whole text: one big symbol, as printed.
  // Inside longer text ("Now and at the start of your next turn: $1") the
  // same symbol is just a bonus.
  if (!alone) {
    if (/^\$\d+$/.test(t) || BONUS_LINE.test(t)) return el("div", { className: "dc-bonus" }, ...richText(t));
    return el("p", { className: "dc-line" }, ...richText(t));
  }
  if (/^\$\d+$/.test(t)) {
    return el("div", { className: "dc-big" },
      el("span", { className: "coin", textContent: t.slice(1) }));
  }
  if (t === "P") {
    return el("div", { className: "dc-big" }, el("span", { className: "potion", title: "Potion" }));
  }
  if (/^\d+ VP$/.test(t)) {
    return el("div", { className: "dc-big dc-vp", textContent: t.replace(" VP", "") },
      el("span", { className: "dc-vp-mark", textContent: "VP" }));
  }
  if (BONUS_LINE.test(t)) return el("div", { className: "dc-bonus" }, ...richText(t));
  return el("p", { className: "dc-line" }, ...richText(t));
}

// The text box. Sections the card splits with a rule keep that rule; a
// trailing "Setup:" section is how to lay the game out, not what the card
// does, so it sits apart in italics.
function cardTextBox(instructions) {
  const box = el("div", { className: "dc-text" });
  const sections = (instructions || "").split(/\n-{3,}\n/);
  sections.forEach((sec, i) => {
    const s = sec.trim();
    if (!s) return;
    const setup = /^Setup:/i.test(s);
    const lines = s.split("\n").filter((l) => l.trim());
    if (i > 0) box.append(el("hr", { className: setup ? "dc-rule dc-rule-setup" : "dc-rule" }));
    const part = el("div", { className: setup ? "dc-sec dc-setup" : "dc-sec" },
      ...lines.map((l) => cardTextLine(l, lines.length === 1)));
    box.append(part);
  });
  return box;
}

function cardFace(card) {
  const landscape = card.types.some((t) => LANDSCAPE_TYPE_SET.has(t));
  const colours = cardColours(card);
  // With pictures off there is no image at all, so nothing is downloaded.
  let art = null;
  if (state.playArt !== false) {
    art = el("div", { className: "dc-art" });
    const img = el("img", { src: `art/${encodeURIComponent(card.name)}`, alt: "", loading: "lazy" });
    img.onerror = () => { art.classList.add("noart"); img.remove(); };
    art.append(img);
  }

  // A Way, Landmark or Ally has no cost and prints no coin at all.
  const c = card.cost || {};
  const cost = c.coins != null || c.potion || c.debt ? costEl(c, "dc-cost") : null;

  // Built through el(), which drops a null art; native append() would not.
  const face = el("div", { className: "dcard" + (landscape ? " landscape" : "") },
    el("div", { className: "dc-name" }, el("span", { textContent: card.name })),
    art,
    cardTextBox(card.instructions),
    el("div", { className: "dc-type" },
      cost,
      el("span", { className: "dc-types", textContent: card.types.join(" – ") }),
      setBadge(card.set),
    ),
  );
  face.style.setProperty("--frame", stripes(colours));
  face.style.setProperty("--tint", colours[0]);
  return face;
}

// The cards inside a mixed pile, laid out after it. Settlers/Bustling Village
// or Castles on their own only carry a Setup line, which names the cards but
// never says what they do -- so the pile's entry holds its cards too.
function pileMembers(parent, parts) {
  const shuffled = pileIsShuffled(parent);
  const details = el("details", { className: "pile-break pile-members" });
  details.open = parts.length <= 5;
  details.append(
    el("summary", {},
      el("span", { className: "pile-note",
        textContent: shuffled
          ? `${parts.length} different cards, shuffled`
          : `${parts.length} cards, listed top of the pile first` }),
    ),
    el("div", { className: "entries member-entries" }, ...parts.map((c) => cardEntry(c))),
  );
  return details;
}

function cardEntry(card, note, parts = null, count = null) {
  const dim = !matchesFilter(card);
  const landscape = card.types.some((t) => LANDSCAPE_TYPE_SET.has(t));
  const withParts = parts && parts.length;
  // Built through el(), which drops nulls; native append() would write the
  // literal text "null" for every section a card happens not to have.
  const entry = el("div", {
    className: "entry" + (dim ? " dim" : "") + (landscape ? " wide" : ""),
  },
    cardFace(card),
    count ? el("p", { className: "entry-note entry-count" }, countMark(count), count.long) : null,
    note ? el("p", { className: "entry-note", textContent: note }) : null,
  );
  if (count) entry.querySelector(".dcard").append(countMark(count));
  if (!withParts) return entry;
  // A mixed pile is a card like any other, so it takes one slot in the row;
  // its own cards follow on a full-width row of their own. The wrapper is
  // display: contents, so both are items of the surrounding grid.
  return el("div", { className: "entry-group" }, entry, pileMembers(card, parts));
}

function renderPlay() {
  $("#playSearch").value = state.playQuery;
  $("#playArt").checked = state.playArt !== false;
  const bar = $("#playFilters");
  bar.textContent = "";
  if (state.session) {
    for (const name of Object.keys(REQUIREMENTS)) {
      const on = state.playFilter === name;
      const count = state.session.kingdoms
        .flatMap((k) => k.kingdomPiles.map((p) => p.card))
        .filter(REQUIREMENTS[name]).length;
      bar.append(el("button", {
        className: "glance-chip" + (on ? " on" : "") + (count ? "" : " none"),
        textContent: `${name} ${count}`,
        title: count ? `${count} piles` : "nothing in these kingdoms does this",
        onclick: () => {
          state.playFilter = on ? null : name;
          renderPlay();
        },
      }));
    }
  }
  renderPlayBody();
  renderPlayedPanel();
}

function renderPlayBody() {
  const body = $("#playBody");
  body.textContent = "";
  body.classList.toggle("no-art", state.playArt === false);
  if (!state.session) {
    body.append(el("div", { className: "panel" },
      el("p", { textContent: "Nothing generated yet." })));
    return;
  }

  let shown = 0;
  for (const k of state.session.kingdoms) {
    const panel = el("div", { className: "kingdom" });
    panel.append(el("header", {},
      kchip(k.index),
      el("h3", { textContent: `Kingdom ${k.index}` }),
      el("span", { className: "sets", textContent: k.sets.join(", ") }),
      el("span", { className: "grow" }),
      el("button", {
        className: "tiny", textContent: "Re-roll kingdom",
        onclick: () => rerollKingdom(k.index - 1),
      }),
    ));
    // What to lay out beyond the piles. Not a card, so a search hides it.
    if (!state.playQuery && !state.playFilter) {
      const setup = kingdomSetup(k);
      if (setup) panel.append(setup);
    }

    const section = (heading, entries) => {
      const kept = entries.filter(Boolean);
      if (!kept.length) return;
      panel.append(
        el("h4", { className: "play-head", textContent: heading }),
        el("div", { className: "entries" }, ...kept),
      );
    };

    const keep = (card) => matchesQuery(card);

    // A pile made of several different cards is useless as one line: the
    // Setup text names them but never says what they do. So wherever such a
    // pile gets an entry, its cards ride along inside it. A search for one of
    // the cards ("Bustling") finds the pile; a search for the pile shows all.
    const pileEntry = (card, note, count = victoryPileCount(card)) => {
      const all = pileComponents(db, card);
      const parts = keep(card) ? all : all.filter(keep);
      if (!keep(card) && !parts.length) return null;
      shown += 1 + parts.length;
      return cardEntry(card, note, parts, count);
    };

    section("Supply", k.kingdomPiles.map((p) =>
      pileEntry(p.card, p.marks.length ? p.marks.join(", ") : null)));

    // Piles with no entry of their own -- Ruins and Shelters come in as basic
    // piles -- still get broken open, as a block of their own.
    const hasEntry = new Set([
      ...k.kingdomPiles.map((p) => p.card.name),
      ...k.extraPiles.map((e) => e.card.name),
      ...k.setAside.map((e) => e.card.name),
      ...k.nonSupply.map((c) => c.name),
    ]);
    const seenPile = new Set();
    for (const parent of k.basicPiles.map((p) => p.card)) {
      if (seenPile.has(parent.name) || hasEntry.has(parent.name)) continue;
      seenPile.add(parent.name);
      const parts = pileComponents(db, parent).filter(keep);
      if (!parts.length) continue;
      shown += parts.length;
      const shuffled = pileIsShuffled(parent);
      const details = el("details", { className: "pile-break" });
      details.open = parts.length <= 5;
      details.append(
        el("summary", {},
          el("span", { className: "pile-name", textContent: parent.name }),
          el("span", {
            className: "pile-note",
            textContent: shuffled
              ? `${parts.length} different cards, shuffled`
              : `${parts.length} cards, listed top of the pile first`,
          }),
        ),
        el("div", { className: "entries" }, ...parts.map((c) => cardEntry(c))),
      );
      panel.append(details);
    }

    section("Landscapes", k.landscapes.filter(keep).map((l) => {
      const assigned = k.traitAssignments.find((a) => a.trait === l.name);
      shown++;
      return cardEntry(l, assigned ? `On ${assigned.pile}.` : null);
    }));

    if (k.ally && keep(k.ally)) { shown++; section("Ally", [cardEntry(k.ally)]); }
    if (k.prophecy && keep(k.prophecy)) {
      shown++;
      section("Prophecy", [cardEntry(k.prophecy,
        `Starts with ${sunTokenSummary()} Sun tokens; nothing happens until `
        + "the last one is gone.")]);
    }

    section("Extra piles", k.extraPiles.map((e) =>
      pileEntry(e.card, `${e.mark}${e.inSupply ? "" : " — not in the Supply"}`)));

    section("Set aside", k.setAside.map((e) =>
      pileEntry(e.card, `Set aside for ${e.trigger}.`, null)));

    section("Non-Supply", k.nonSupply.map((c) => pileEntry(c)));

    section("Druid boons", k.druidBoons.filter(keep).map((c) => {
      shown++;
      return cardEntry(c);
    }));

    // Only show a kingdom that still has something in it after filtering.
    if (panel.querySelector(".entry")) body.append(panel);
  }

  if (!shown) {
    body.append(el("div", { className: "panel" },
      el("p", { textContent: `Nothing matches “${state.playQuery}”.` })));
  }
  if (!state.playQuery && !state.playFilter) body.append(vsAiPanel(), bgStatsPanel());
  body.append(el("p", { className: "hint play-seed",
    textContent: `Seed ${state.session.seed} — reuse it to get these kingdoms back.` }));
}

// ── Against the AI in the Dominion app ──────────────────────────────────────
//
// The Dominion app takes no links, so a page can't start a game in it. What
// it does take is a comma-separated list typed or pasted into Specify Card on
// New Game → Kingdom: it adds every name it knows, landscapes included, and
// skips the rest. Split piles go in by their top card ("Catapult", not
// "Catapult/Rocks"); mixed piles by the pile's name ("Knights", "Augurs").
// The Players tab keeps its last line-up, so Hard AI only has to be set once.

// Cards a second edition dropped (Great Hall, Mountebank...). The app sells
// these apart, in 1st Edition packs for these five sets, so without the pack
// it skips them and the kingdom comes up short.
const APP_FIRST_EDITION_PACKS = new Set(["Base", "Intrigue", "Seaside", "Prosperity", "Hinterlands"]);
const firstEditionOnly = (card) =>
  APP_FIRST_EDITION_PACKS.has(card.set) && !card.editions.includes(2);

// What goes in their place: the lowest-rated kingdom cards of all, whatever
// they cost, from the Dominion Card Glicko on the Dominion Strategy wiki
// (ratings as read in December 2026), so the hard AI has no reason to buy them and
// the game plays as if the pile weren't there. Worst first. Skipped on
// purpose: cards the app may not have (first-edition-only cards, Promos),
// Victory cards (the AI buys those for points), and sets whose cards change
// setup (Dark Ages brings Shelters; Prosperity, Platinum and Colony).
const APP_FILL_INS = [
  "Philosopher's Stone", // -4.70
  "Transmute",           // -4.08
  "Mine",                // -2.95
  "Bureaucrat",          // -2.85
  "Raider",              // -2.84
  "Merchant Ship",       // -2.61
  "Miser",               // -2.36
  "Crypt",               // -2.35
  "Harbinger",           // -2.31
  "Herbalist",           // -2.16
  "Treasure Map",        // -2.08
];

// The kingdom as the app's Specify Card field wants it, and which
// first-edition piles were swapped for which fill-ins.
function appKingdom(k) {
  const inKingdom = new Set(k.kingdomPiles.map((p) => p.card.name));
  const spare = APP_FILL_INS.filter((n) => !inKingdom.has(n));
  const swaps = [];
  const piles = k.kingdomPiles.map((p) => {
    const name = p.card.name.split("/")[0].trim();
    if (!firstEditionOnly(p.card) || !spare.length) return name;
    const fill = spare.shift();
    swaps.push({ out: p.card.name, in: fill });
    return fill;
  });
  const list = [
    ...piles,
    ...k.landscapes.map((l) => l.name),
    ...(k.ally ? [k.ally.name] : []),
    ...(k.prophecy ? [k.prophecy.name] : []),
  ].join(", ");
  return { list, swaps };
}

// The Dominion app has no link that opens it from a web page, so this goes to
// its store page, whose button says Open (or Play) once it is installed.
const dominionAppStore = () => isApple()
  ? "https://apps.apple.com/app/id1476461085"
  : "https://play.google.com/store/apps/details?id=com.templegatesgames.DominionAndroid";

// BG Stats documents this link: it opens the app on its New Play screen
// with the game already picked (36218 is Dominion on BoardGameGeek). Both
// stores' copies claim app.bgstatsapp.com, so a tap opens the app; without
// it, the page offers the App Store and Google Play.
// https://www.bgstatsapp.com/support/push-plays-to-bg-stats-from-other-apps-or-websites/
const BG_STATS_NEW_PLAY = "https://app.bgstatsapp.com/addPlay.html?gameId=36218";

// The tap also copies the kingdom's tiny link, to paste in the play's
// Comments: the New Play link takes only gameId and location. The link is
// made when the panel is drawn, since a copy after waiting on the server
// would lose the tap, and iPhones refuse it then.
function bgStatsPanel() {
  const hint = el("p", { className: "hint", textContent:
    "Log the play in BG Stats. It opens on a new Dominion play." });
  let tiny = null;
  const link = el("a", {
    className: "button", href: BG_STATS_NEW_PLAY, target: "_blank", rel: "noopener",
    textContent: "Open BG Stats",
    onclick: () => { if (tiny) navigator.clipboard?.writeText(tiny).catch(() => {}); },
  });
  tinyLink().then((made) => {
    if (!made) return;
    tiny = made;
    hint.textContent = "Log the play in BG Stats. It opens on a new Dominion "
      + "play, and copies the kingdom's tiny link to paste in Comments.";
  }).catch(() => {});
  return el("div", { className: "panel" },
    el("h3", { className: "panel-title", textContent: "Record the game" }),
    hint,
    el("div", { className: "actions" }, link));
}

function vsAiPanel() {
  const kingdoms = state.session.kingdoms.map((k) => ({ k, ...appKingdom(k) }));
  const many = kingdoms.length > 1;
  return el("div", { className: "panel vs-ai" },
    el("h3", { className: "panel-title", textContent: "Play the hard AI" }),
    el("p", { className: "hint", textContent:
      "Rematch on the Dominion app. The button copies the kingdom and opens "
      + "the app's store page; tap Open (or Play) there, then in the app:" }),
    el("ol", { className: "hint" },
      el("li", { textContent: "New Game → Players: you and Hard AI (it remembers this)." }),
      el("li", { textContent: "Kingdom → Clear, tap Specify Card and paste." }),
      el("li", { textContent: "Play." })),
    // The copy starts before the store page opens, both inside the tap,
    // which an iPhone needs for either.
    el("div", { className: "actions" }, ...kingdoms.map(({ k, list }) => el("button", {
      className: "primary",
      textContent: many ? `Open Kingdom ${k.index} in the app` : "Open the Dominion app",
      onclick: () => {
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText(list).catch(() => legacyCopy(list));
        } else legacyCopy(list);
        window.open(dominionAppStore(), "_blank", "noopener");
      },
    }))),
    ...kingdoms.filter((x) => x.swaps.length).map(({ k, swaps }) =>
      el("div", { className: "hint vs-ai-swaps" },
        el("p", { textContent: `${many ? `Kingdom ${k.index}: f` : "F"}ill-ins for `
          + "first-edition cards the app only has with its 1st Edition packs:" }),
        el("ul", {}, ...swaps.map((s) =>
          el("li", {}, el("s", { textContent: s.out }), ` → ${s.in}`))))),
    kingdoms.some((x) => x.swaps.length) ? el("p", { className: "hint", textContent:
      "The fill-ins are the lowest-rated cards in Dominion (Dominion Card "
      + "Glicko), so the AI shouldn't buy them and the game plays as if the "
      + "pile weren't there. If you own the 1st Edition pack, put the real card "
      + "back on the Kingdom tab." }) : null,
    el("p", { className: "hint", textContent:
      "The app skips any card it doesn't have." }));
}

// Everything a table lays out besides the piles: the starting deck, mats and
// tokens, and the setup rules some cards bring. Open by default -- it is the
// first thing you need -- and one tap folds it away for the rest of the game.
function kingdomSetup(k) {
  const rows = [];
  const kv = (heading, text) => rows.push(el("div", { className: "kv" },
    el("h4", { textContent: heading }),
    typeof text === "string" ? el("p", { textContent: text }) : text));
  kv("Starting deck", k.startingDeck + (k.heirlooms.length
    ? ` (Heirlooms: ${k.heirlooms.map((h) => `${h.heirloom.name} from ${h.from}`).join(", ")})`
    : ""));
  if (k.materials.length) kv("Mats and tokens", k.materials.join(", "));
  // Obelisk's pile, the Black Market deck, a Bane and the like are resolved
  // by the engine and named in their Setup line.
  if (k.setup.length) {
    kv("Setup", el("ul", {}, ...k.setup.map(
      (s) => el("li", { textContent: `${s.label}: ${s.text}` }))));
  }
  const details = el("details", { className: "kingdom-setup", open: true },
    el("summary", { textContent: "Setup" }), ...rows);
  return details;
}

// ── Install as an app ───────────────────────────────────────────────────────
//
// Chrome on Android offers the install through beforeinstallprompt; the
// event is kept so the Settings button can show the prompt when tapped. The
// manifest opens the installed app full screen. Elsewhere (iPhone, Firefox)
// there is no prompt to show, so Settings says where the browser keeps it.

let installPrompt = null;

const runningInstalled = () =>
  matchMedia("(display-mode: fullscreen)").matches
  || matchMedia("(display-mode: standalone)").matches
  || navigator.standalone === true;

// iPhone, or an iPad, which asks for desktop pages as a Mac with a touch screen.
const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  renderInstall();
});

window.addEventListener("appinstalled", () => {
  installPrompt = null;
  renderInstall(true);
  toast("Installed. Kingdom Builder is on your home screen.");
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => { /* no offline, still works */ });
}

function wireInstall() {
  $("#btnInstall").onclick = async () => {
    if (!installPrompt) return renderInstall();
    const prompt = installPrompt;
    installPrompt = null;
    prompt.prompt();
    await prompt.userChoice.catch(() => null);
    renderInstall();
  };
  renderInstall();
}

function renderInstall(justInstalled = false) {
  const btn = $("#btnInstall"), text = $("#installText");
  if (!btn) return;
  btn.hidden = !installPrompt;
  if (runningInstalled() && isApple()) {
    // A home-screen app on iOS gets its own storage, apart from Safari's.
    text.textContent = "You're in the app. It keeps its own settings, apart "
      + "from Safari's, so tick your boxes here once.";
  } else if (runningInstalled()) {
    text.textContent = "You're in the app. Your boxes and settings are the "
      + "same ones the website uses on this phone.";
  } else if (justInstalled) {
    text.textContent = "Installed. Open Kingdom Builder from your home screen "
      + "to play full screen.";
  } else if (installPrompt) {
    text.textContent = "Put Kingdom Builder on your home screen. It opens full "
      + "screen, like any other app, and works without a signal.";
  } else if (isApple()) {
    // iOS has no install prompt to show: it is always the Share sheet.
    text.textContent = "To put Kingdom Builder on your home screen, tap the "
      + "Share button (the square with an arrow), scroll down and tap Add to "
      + "Home Screen. It opens without Safari's bars and works without a signal.";
  } else {
    text.textContent = "To put Kingdom Builder on your home screen, open the "
      + "browser menu (⋮ in Chrome) and choose Install app or Add to home "
      + "screen. It opens full screen and works without a signal.";
  }
}

// ── Settings ────────────────────────────────────────────────────────────────

function wireSettings() {
  const sel = $("#boxOrder");
  for (const [key, o] of Object.entries(BOX_ORDERS)) {
    sel.append(el("option", { value: key, textContent: o.label }));
  }
  sel.onchange = () => {
    state.boxMap = seedBoxMap(db, state.owned, state.boxMap.style || "per-set", sel.value);
    save();
    renderSettings();
    toast(`Every box re-sorted: ${BOX_ORDERS[sel.value].label}`);
  };
  $("#setPlayArt").onchange = (e) => setPlayArt(e.target.checked);
  $("#setHighlightBasics").onchange = (e) => {
    state.highlightBasics = e.target.checked;
    save();
  };
  $("#showBoxes").onchange = (e) => {
    state.showBoxes = e.target.checked;
    save();
    renderSettings();
    show("settings");
  };
}

function renderSettings() {
  renderCollection();
  renderGenerate();
  $("#btnEditBoxes").hidden = !state.showBoxes;
  $("#boxOrder").value = boxOrder();
  $("#boxOrderHint").textContent = BOX_ORDERS[boxOrder()].hint;
  $("#setHighlightBasics").checked = !!state.highlightBasics;
  $("#setPlayArt").checked = state.playArt !== false;
  $("#showBoxes").checked = !!state.showBoxes;
  renderProfiles();
}

// ── Collection ───────────────────────────────────────────────────────────────

// The shelf this was built for. Second editions where Daniel's photographs of
// the trays showed one (Base and Seaside); Hinterlands is assumed 2nd too,
// since that is the common case -- tick the 1st edition box if yours is older.
const DANS_COLLECTION = [
  "Base", "Seaside", "Hinterlands", "Empires", "Renaissance",
  "Menagerie", "Allies", "Plunder", "Rising Sun",
];

// Ian and Skye's shelf: first editions of Intrigue and Prosperity, so their
// removed cards are in play. Dark Ages, Adventures and Menagerie only ever
// had the one.
const IANS_COLLECTION = [
  { set: "Base", edition: 2 },
  { set: "Intrigue", edition: 1 },
  { set: "Prosperity", edition: 1 },
  { set: "Dark Ages", edition: 1 },
  { set: "Adventures", edition: 1 },
  { set: "Menagerie", edition: 1 },
];

function wireCollection() {
  $("#btnAllSets").onclick = () => {
    state.owned = SET_ORDER.map((s) => ({
      set: s, edition: SETS_WITH_SECOND_EDITION.has(s) ? 2 : 1,
    }));
    afterCollectionChange();
  };
  $("#btnDansSets").onclick = () => {
    state.owned = DANS_COLLECTION.map((s) => ({
      set: s, edition: SETS_WITH_SECOND_EDITION.has(s) ? 2 : 1,
    }));
    afterCollectionChange();
  };
  $("#btnIansSets").onclick = () => {
    state.owned = IANS_COLLECTION.map((o) => ({ ...o }));
    afterCollectionChange();
  };
  $("#btnNoSets").onclick = () => { state.owned = []; afterCollectionChange(); };
}

function afterCollectionChange() {
  state.boxMap = seedBoxMap(db, state.owned, state.boxMap?.style || "per-set", boxOrder());
  save();
  renderCollection();
  renderGenerate();
}

function owns(set, edition) {
  return state.owned.some((o) => o.set === set && o.edition === edition);
}

function setOwn(set, edition, on) {
  state.owned = state.owned.filter((o) => !(o.set === set && o.edition === edition));
  if (on) state.owned.push({ set, edition });
  afterCollectionChange();
}

// Whether this set's tray layout came from a photo or is estimated. Shown on
// the Collection page so it is obvious which boxes are worth photographing.
function trayKnown(set) {
  return !!(KNOWN_LAYOUTS[set] || KNOWN_LAYOUTS[`${set}/1`] || KNOWN_LAYOUTS[`${set}/2`]
    || KNOWN_TRAYS[set] || KNOWN_TRAYS[`${set}/1`] || KNOWN_TRAYS[`${set}/2`]);
}

function trayNote(set) {
  const known = trayKnown(set);
  return el("div", {
    className: "tray-note" + (known ? " known" : ""),
    textContent: known ? "tray layout from a photo" : "tray layout estimated",
    title: known
      ? "The box view matches a photograph of this tray."
      : "No photo of this tray yet, so its lanes are estimated from the ones that have been measured. Photograph it and the box view can match exactly.",
  });
}

// A set that has been announced but not released. Unlike the tray note this
// shows whether or not the set is ticked: the moment to learn that a box does
// not exist yet is before you tick it, not after.
function unreleasedNote(set) {
  const pending = UNREVEALED[set];
  if (!pending) return null;
  const total = pending.counts["Kingdom Pile"];
  const have = db.kingdom.filter((c) => c.set === set).length;
  return el("div", {
    className: "tray-note unreleased",
    textContent: "announced — not out yet",
    title: `${set} has been announced but not released.`
      + (total
        ? ` ${have} of its ${total} kingdom piles have been previewed; the rest`
          + " of the box is drawn as empty compartments."
        : " Its box is drawn at the announced size, with empty compartments for"
          + " the piles nobody has previewed yet."),
  });
}

function renderCollection() {
  const list = $("#setList");
  list.textContent = "";
  for (const set of SET_ORDER) {
    const twoEd = SETS_WITH_SECOND_EDITION.has(set);
    const any = twoEd ? (owns(set, 1) || owns(set, 2)) : owns(set, 1);
    const count = db.kingdom.filter(
      (c) => c.set === set && state.owned.some((o) => o.set === set && c.editions.includes(o.edition)),
    ).length;

    const row = el("div", { className: "set-row" + (any ? " on" : "") });
    if (twoEd) {
      row.append(...[
        el("div", { className: "set-title" },
          setBadge(set),
          el("span", { className: "nm", textContent: set })),
        el("div", { className: "eds" },
          ...[1, 2].map((ed) => el("label", {},
            Object.assign(el("input", { type: "checkbox" }), {
              checked: owns(set, ed),
              onchange: (e) => setOwn(set, ed, e.target.checked),
            }),
            el("span", { textContent: ed === 1 ? "1st edition" : "2nd edition" }),
          )),
        ),
        el("div", { className: "cnt", textContent: any ? `${count} kingdom piles` : "" }),
        unreleasedNote(set),
        any ? trayNote(set) : null,
      ].filter(Boolean));
    } else {
      row.append(...[
        el("label", { className: "inline set-title" },
          Object.assign(el("input", { type: "checkbox" }), {
            checked: owns(set, 1),
            onchange: (e) => setOwn(set, 1, e.target.checked),
          }),
          setBadge(set),
          el("span", { className: "nm", textContent: set }),
        ),
        el("div", { className: "cnt", textContent: any ? `${count} kingdom piles` : "" }),
        unreleasedNote(set),
        any ? trayNote(set) : null,
      ].filter(Boolean));
    }
    list.append(row);
  }
}

// ── Boxes ────────────────────────────────────────────────────────────────────

function wireBoxes() {
  $("#btnSeedPerSet").onclick = () => {
    state.boxMap = seedBoxMap(db, state.owned, "per-set", boxOrder());
    save(); renderBoxes(); toast("Seeded one box per expansion");
  };
  $("#btnSeedAlpha").onclick = () => {
    state.boxMap = seedBoxMap(db, state.owned, "alphabetical", boxOrder());
    save(); renderBoxes(); toast("Seeded a single A–Z box");
  };
  $("#btnAddBox").onclick = () => {
    state.boxMap.boxes.push({ id: `box${Date.now()}`, name: "New box", ...DEFAULT_GEOMETRY, slots: [] });
    save(); renderBoxes();
  };
  $("#slotSearch").oninput = renderSlotSearch;
}

function renderSlotSearch() {
  const q = $("#slotSearch").value.trim().toLowerCase();
  const out = $("#slotSearchResults");
  out.textContent = "";
  if (q.length < 2) return;

  const hits = [];
  state.boxMap.boxes.forEach((box, bi) => {
    box.slots.forEach((name, si) => {
      if (name.toLowerCase().includes(q)) hits.push({ name, box, bi, si });
    });
  });
  for (const h of hits.slice(0, 30)) {
    const move = el("select", {});
    move.append(el("option", { value: "", textContent: "move to…" }));
    state.boxMap.boxes.forEach((b, i) => {
      if (i !== h.bi) move.append(el("option", { value: String(i), textContent: b.name }));
    });
    move.onchange = () => {
      const to = Number(move.value);
      if (Number.isNaN(to)) return;
      h.box.slots.splice(h.si, 1);
      const target = state.boxMap.boxes[to];
      target.slots.push(h.name);
      target.slots.sort((a, b) => a.localeCompare(b));
      save(); renderSlotSearch(); renderBoxes();
      toast(`${h.name} → ${target.name}`);
    };
    out.append(el("div", { className: "found" },
      el("strong", { textContent: h.name }),
      el("span", { className: "where", textContent: `${h.box.name}, slot ${h.si + 1}` }),
      move,
    ));
  }
  if (!hits.length) out.append(el("p", { className: "hint", textContent: "Not in any box." }));
}

// A scaled-down version of the tray, so the shape you are setting is visible.
function miniGrid(box) {
  const lanes = boxLanes(box);
  const grid = el("div", { className: "box-grid mini" });
  grid.style.gridTemplateColumns = `repeat(${lanes.length}, minmax(0, 1fr))`;
  for (const slots of lanes) {
    const lane = el("div", { className: "lane" });
    for (const slot of slots) {
      const { label, set, component, blank: isBlank } = slotDisplay(db, slot);
      if (isBlank) {
        lane.append(el("div", { className: "cell empty" }));
        continue;
      }
      lane.append(el("div", {
        className: "cell" + (component ? " component" : ""),
        title: slot,
      },
        component ? null : setBadge(set),
        el("span", { className: "cell-main" },
          el("span", { className: "cell-name", textContent: label }))));
    }
    grid.append(lane);
  }
  return grid;
}

function boxOrder() {
  const o = state.boxMap && state.boxMap.order;
  return BOX_ORDERS[o] ? o : DEFAULT_BOX_ORDER;
}

function renderBoxes() {
  const body = $("#boxBody");
  body.textContent = "";
  state.boxMap.boxes.forEach((box, i) => {
    const row = el("div", { className: "box-edit" });
    const nameInput = el("input", { type: "text", value: box.name });
    nameInput.onchange = () => { box.name = nameInput.value || "Box"; save(); };

    const moveBox = (delta) => {
      const j = i + delta;
      if (j < 0 || j >= state.boxMap.boxes.length) return;
      const [b] = state.boxMap.boxes.splice(i, 1);
      state.boxMap.boxes.splice(j, 0, b);
      save(); renderBoxes();
    };

    const colsInput = el("input", {
      type: "number", min: "1", max: "12",
      value: String(box.columns || DEFAULT_GEOMETRY.columns),
    });
    colsInput.onchange = () => {
      box.measured = true;   // the owner just told us what it looks like
      box.columns = Math.max(1, Math.min(12, Number(colsInput.value) || DEFAULT_GEOMETRY.columns));
      colsInput.value = String(box.columns);
      save(); renderBoxes();
    };

    const fillSelect = el("select");
    fillSelect.append(
      el("option", { value: "column", textContent: "fill down each lane" }),
      el("option", { value: "row", textContent: "fill across each row" }),
    );
    fillSelect.value = box.fill || DEFAULT_GEOMETRY.fill;
    fillSelect.onchange = () => { box.fill = fillSelect.value; save(); renderBoxes(); };

    row.append(
      el("div", { className: "row" },
        nameInput,
        el("button", { className: "tiny", textContent: "↑", title: "Move up", onclick: () => moveBox(-1) }),
        el("button", { className: "tiny", textContent: "↓", title: "Move down", onclick: () => moveBox(1) }),
        el("label", { className: "inline" }, el("span", { textContent: "lanes" }), colsInput),
        fillSelect,
        el("span", { className: "grow" }),
        el("button", {
          className: "tiny", textContent: "A–Z", title: "Sort slots alphabetically",
          onclick: () => { box.slots.sort((a, b) => a.localeCompare(b)); save(); renderBoxes(); },
        }),
        el("button", {
          className: "tiny", textContent: "Remove box",
          onclick: () => {
            state.boxMap.boxes.splice(i, 1);
            save(); renderBoxes();
            toast(`Removed ${box.name}. Its piles are now unplaced.`);
          },
        }),
      ),
      el("div", { className: "slots" },
        el("span", {
          textContent: `${box.slots.length} slots in lanes of `
            + boxLanes(box).map((l) => l.length).join(" + "),
        }),
        el("span", {
          className: "tray-tag" + (box.measured ? " measured" : ""),
          textContent: box.measured ? "from a photo" : "estimated",
          title: box.measured
            ? "This shape came from a photo of a real tray."
            : "Estimated from the trays that have been measured — right to within a slot or so. Set the lanes to match yours to make it exact.",
        }),
        unreleasedTag(box),
      ),
      miniGrid(box),
    );
    body.append(row);
  });

  if (!state.boxMap.boxes.length) {
    body.append(el("div", { className: "panel" },
      el("p", { textContent: "No boxes yet. Seed one from your collection above." })));
  }
}

boot();
