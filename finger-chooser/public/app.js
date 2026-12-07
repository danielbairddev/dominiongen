// Who Goes First — everyone puts a finger on the phone, it picks.
//
// Multi-touch via touchstart/touchmove/touchend/touchcancel keyed on
// Touch.identifier. Pointer events are deliberately not used: on iOS they
// arrive for multiple fingers but the identifiers are not stable across the
// coalescing Safari does under four or more simultaneous contacts, and
// touchcancel (which is what a palm or a notification gives you) has no clean
// pointer equivalent. Mouse events are not handled at all — this app is only
// ever used with fingers.

import * as fb from "./feedback.js";

// How long the fingers must sit still, with no NEW arrival, before it picks.
// This is a settle time, not a fixed wait: it restarts only when a finger is
// genuinely added. 2000 felt like it never settled, because a table puts
// fingers down raggedly and every arrival pushed it out again.
const HOLD_MS = 1200;
// ...but arrivals cannot postpone the result for ever. Measured from the
// first finger of the round, this is the longest it will ever take.
const MAX_WAIT_MS = 5000;
// A touchcancel means we have lost a finger we may well still be able to see.
// Rather than decide in that moment of doubt, guarantee at least this long
// for it to come back.
const CANCEL_DEFER_MS = 450;
const GRACE_MS = 1300;  // result stays up this long after the last finger lifts
const FADE_MS = 480;    // losing rings fade out over this
const STORE = "fc.v1";

// Ten colours for ten fingers, picked to stay apart from each other on black.
const FINGER_COLOURS = [
  "#ff5d5d", "#ffb02e", "#4ade80", "#4aa8ff", "#c77dff",
  "#ff7ac0", "#2ee6d6", "#a3e635", "#ff8c42", "#e8e6df",
];

// Six team colours. Members of a team share one, so these have to read as
// "same / not same" at a glance, from across a table, upside down.
const TEAM_COLOURS = [
  "#4aa8ff", "#ff5d5d", "#4ade80", "#ffb02e", "#c77dff", "#2ee6d6",
];

const stage = document.getElementById("stage");
const ctx = stage.getContext("2d");
const hintEl = document.getElementById("hint");
const resultEl = document.getElementById("result");
const controlsEl = document.getElementById("controls");
const countsEl = document.getElementById("counts");
const muteEl = document.getElementById("mute");

let W = 0, H = 0, ringR = 52;

/** @type {Map<number, object>} live and lingering rings, keyed by Touch.identifier */
const rings = new Map();
/** identifiers currently touching the glass — kept apart from `rings` so a
 *  faded-out losing ring still counts as a finger that is down. */
const down = new Set();

// Touches that land while a result is still on screen. They are real fingers
// on the glass, so they are remembered and promoted into the next round
// rather than ignored until they lift and land again.
const pending = new Map();

let state = "idle";     // idle | arming | decided
let lastAddAt = 0;      // a genuinely ADDED finger restarts the settle timer
let roundStartAt = 0;   // the first finger of the round, for MAX_WAIT_MS
let decidedAt = 0;
let graceAt = 0;        // when the last finger lifted after a decision
let colourCursor = 0;
let running = false;

let mode = "one";       // one | groups
let groupCount = 2;
let muted = false;

// ---------------------------------------------------------------- randomness

// Unbiased: reject the tail that would make low values more likely.
function randBelow(n) {
  if (n <= 1) return 0;
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let v;
  do { crypto.getRandomValues(buf); v = buf[0]; } while (v >= limit);
  return v % n;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = randBelow(i + 1);
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

// ---------------------------------------------------------------- persistence

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || "{}");
    if (s.mode === "one" || s.mode === "groups") mode = s.mode;
    if (Number.isInteger(s.groups) && s.groups >= 2 && s.groups <= 6) groupCount = s.groups;
    if (typeof s.muted === "boolean") muted = s.muted;
  } catch (e) { /* no storage: the defaults are fine */ }
}

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({ mode, groups: groupCount, muted }));
  } catch (e) { /* private browsing: not worth a word to the user */ }
}

// ---------------------------------------------------------------- geometry

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  W = stage.clientWidth;
  H = stage.clientHeight;
  stage.width = Math.round(W * dpr);
  stage.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Big enough to see under a fingertip, small enough that six fit.
  ringR = Math.max(38, Math.min(66, Math.min(W, H) * 0.085));
  kick();
}

// ---------------------------------------------------------------- the round

function enough() {
  return mode === "groups" ? down.size >= groupCount : down.size >= 2;
}

// iOS and Android both report the real contact patch. Sizing the ring to it
// is a lot of why a native app feels like it is tracking YOUR finger: a thumb
// gets a bigger ring than a child's fingertip. Clamped hard, because some
// browsers report 0 or something silly.
function contactRadius(touch) {
  const rx = touch.radiusX || 0;
  const ry = touch.radiusY || 0;
  const avg = (rx + ry) / 2;
  if (!avg) return ringR;
  return Math.max(ringR * 0.85, Math.min(ringR * 1.3, ringR * (1 + (avg - 22) / 60)));
}

function addFingerAt(id, x, y, touch) {
  const r = {
    id,
    x,
    y,
    touchR: touch ? contactRadius(touch) : ringR,
    colour: FINGER_COLOURS[colourCursor % FINGER_COLOURS.length],
    born: performance.now(),
    team: null,
    winner: false,
    losing: false,
    lostAt: 0,
  };
  const index = colourCursor;
  colourCursor++;
  rings.set(id, r);
  return index;
}

function addFinger(touch) {
  return addFingerAt(touch.identifier, touch.clientX, touch.clientY, touch);
}

function clearRound() {
  fb.chargeStop();
  rings.clear();
  down.clear();
  colourCursor = 0;
  state = "idle";
  decidedAt = 0;
  graceAt = 0;
  resultEl.textContent = "";
  resultEl.classList.remove("shown");

  // Anyone who put a finger down while the last result was still up is
  // already at the table. Start the new round with them in it rather than
  // making them lift and land again.
  if (pending.size) {
    for (const [id, pt] of pending) {
      down.add(id);
      fb.finger(addFingerAt(id, pt.x, pt.y, pt.touch));
    }
    pending.clear();
    state = "arming";
    roundStartAt = performance.now();
    lastAddAt = roundStartAt;
    armSound();
  }
}

// The swell always runs out exactly when the decision lands, however much of
// the settle window is left.
function armSound() {
  if (state === "arming" && enough()) fb.chargeStart(remainingMs(performance.now()));
  else fb.chargeStop();
}

// Whichever comes first: settling after the last arrival, or the hard cap.
function remainingMs(now) {
  return Math.max(0, Math.min(HOLD_MS - (now - lastAddAt), MAX_WAIT_MS - (now - roundStartAt)));
}

// Hold the decision off for at least this long more, without restarting the
// whole settle window.
function deferAtLeast(ms) {
  const now = performance.now();
  if (HOLD_MS - (now - lastAddAt) < ms) lastAddAt = now - HOLD_MS + ms;
  armSound();
}

function decide() {
  const live = [...rings.values()].filter((r) => down.has(r.id));
  if (live.length === 0) return;

  state = "decided";
  decidedAt = performance.now();

  if (mode === "one") {
    const winner = live[randBelow(live.length)];
    for (const r of live) {
      if (r === winner) {
        r.winner = true;
      } else {
        r.losing = true;
        r.lostAt = decidedAt;
      }
    }
    resultEl.textContent = "Goes first";
  } else {
    // Shuffle, then deal round-robin: random membership, and sizes that
    // differ by at most one however the count divides.
    const order = shuffle(live.slice());
    order.forEach((r, i) => {
      r.team = i % groupCount;
      r.colour = TEAM_COLOURS[r.team % TEAM_COLOURS.length];
    });
    resultEl.textContent = groupCount + " teams";
  }

  resultEl.classList.add("shown");
  hintEl.classList.add("gone");
  if (mode === "one") fb.decideOne(); else fb.decideGroups(groupCount);
}

function setHint() {
  if (state === "decided") { hintEl.classList.add("gone"); return; }
  if (state === "idle") {
    hintEl.textContent = "Everyone put a finger down";
    hintEl.classList.remove("gone");
    return;
  }
  if (enough()) { hintEl.classList.add("gone"); return; }
  const need = mode === "groups" ? groupCount : 2;
  hintEl.textContent = need - down.size === 1
    ? "One more finger"
    : "Need " + need + " fingers";
  hintEl.classList.remove("gone");
}

// ---------------------------------------------------------------- drawing

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawRing(r, now) {
  let alpha = 1;
  let scale = 1;

  if (r.losing) {
    alpha = 1 - Math.min(1, (now - r.lostAt) / FADE_MS);
    scale = 1 - 0.18 * (1 - alpha);
    if (alpha <= 0.01) return;
  }

  // The chosen ring breathes so it is unmistakable which one it is.
  if (r.winner) {
    scale = 1 + 0.055 * Math.sin((now - decidedAt) / 320);
  }

  // Rings grow in over their first 180ms rather than popping.
  const age = Math.min(1, (now - r.born) / 180);
  scale *= 0.72 + 0.28 * (1 - Math.pow(1 - age, 3));

  const R = (r.touchR || ringR) * scale;
  ctx.save();
  ctx.globalAlpha = alpha;

  // A halo pulsing outward from the winner.
  if (r.winner) {
    const t = ((now - decidedAt) % 1100) / 1100;
    ctx.globalAlpha = alpha * (1 - t) * 0.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, R + t * 54, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = r.colour;
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // Translucent fill, so overlapping fingers still read as separate rings.
  ctx.beginPath();
  ctx.arc(r.x, r.y, R, 0, Math.PI * 2);
  ctx.fillStyle = r.colour;
  ctx.globalAlpha = alpha * 0.16;
  ctx.fill();
  ctx.globalAlpha = alpha;

  ctx.lineWidth = 7;
  ctx.strokeStyle = r.colour;
  ctx.stroke();

  // The hold countdown, drawn just outside the ring.
  if (state === "arming" && enough() && down.has(r.id)) {
    // Drawn from whichever clock will actually fire, so the ring never shows
    // a wait that is not the real one -- and visibly snaps back to empty the
    // moment another finger restarts the settle.
    const endsAt = Math.min(lastAddAt + HOLD_MS, roundStartAt + MAX_WAIT_MS);
    const startsAt = Math.max(lastAddAt, endsAt - HOLD_MS);
    const span = Math.max(1, endsAt - startsAt);
    const p = Math.min(1, Math.max(0, (now - startsAt) / span));
    ctx.beginPath();
    ctx.arc(r.x, r.y, R + 13, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.globalAlpha = alpha * 0.85;
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.globalAlpha = alpha;
  }

  // Team number, in a pill above the ring so a fingertip never covers it.
  if (r.team !== null) {
    const label = String(r.team + 1);
    const pw = 34, ph = 28;
    const px = r.x - pw / 2;
    let py = r.y - R - 18 - ph;
    if (py < 8) py = r.y + R + 18;   // flipped below for a finger near the top
    ctx.fillStyle = "rgba(10,11,15,0.86)";
    roundRect(px, py, pw, ph, 9);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = r.colour;
    ctx.stroke();
    ctx.fillStyle = r.colour;
    ctx.font = '700 17px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, r.x, py + ph / 2 + 1);
  }

  ctx.restore();
}

function frame(now) {
  // Decide once the fingers have settled -- or once arrivals have pushed it
  // out as far as they are allowed to.
  if (state === "arming" && enough() && remainingMs(now) <= 0) decide();

  // The round resets itself once the table has let go.
  if (state === "decided" && down.size === 0 && graceAt && now - graceAt >= GRACE_MS) {
    clearRound();
    setHint();
  }

  ctx.clearRect(0, 0, W, H);
  for (const r of rings.values()) drawRing(r, now);

  const idle = state === "idle" && rings.size === 0;
  if (idle) { running = false; return; }
  requestAnimationFrame(frame);
}

function kick() {
  if (running) return;
  running = true;
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- touch

// Which touches in this event are the screen's business, and which belong to
// the control pill.
//
// This MUST be decided per touch rather than per event. iOS delivers several
// fingers landing at once as ONE touchstart carrying several changedTouches,
// and the event's own `target` is merely where the FIRST of them happened to
// land. Testing that and returning early threw away every other finger in the
// same event -- so one person resting a finger near the pill silently deleted
// everybody else's. That is what "it misses touches" was.
//
// Touch.target is fixed at the moment that touch began, which is exactly the
// question being asked, and stays correct on touchend after a finger has
// moved somewhere else entirely.
function onUI(t) {
  const el = t.target;
  return !!(el && el.closest && el.closest(".ui"));
}

// The touches in this event that belong to the draw.
function ours(e) {
  const list = [];
  for (const t of e.changedTouches) if (!onUI(t)) list.push(t);
  return list;
}

function onStart(e) {
  const touches = ours(e);
  // Every touch in this event was on the pill: leave it alone so it can be a
  // button. (A mixed event still has to preventDefault for the fingers that
  // are playing, which costs that one pill tap -- the right trade.)
  if (!touches.length) return;
  e.preventDefault();

  // The one reliable user gesture in this app: the only moment an
  // AudioContext is allowed to start.
  fb.wake();

  // A finger arriving once everyone has let go starts the next round now.
  if (state === "decided" && down.size === 0) { clearRound(); }

  let added = 0;
  for (const t of touches) {
    if (state === "decided") {
      // Someone else is still holding on, so the round is not over. Remember
      // this finger instead of dropping it -- clearRound() promotes it.
      pending.set(t.identifier, { x: t.clientX, y: t.clientY, touch: t });
      continue;
    }
    if (state === "idle") { state = "arming"; roundStartAt = performance.now(); }
    down.add(t.identifier);
    fb.finger(addFinger(t));
    added++;
  }

  // Only a finger that actually joined the round restarts the settle timer.
  // A touch that was skipped -- during a result, say -- used to push the
  // decision out while registering nothing, which is half of "slow".
  if (added) lastAddAt = performance.now();
  armSound();
  controlsEl.classList.add("faded");
  setHint();
  kick();
}

function onMove(e) {
  const touches = ours(e);
  if (!touches.length) return;
  e.preventDefault();
  for (const t of touches) {
    const r = rings.get(t.identifier);
    if (r) { r.x = t.clientX; r.y = t.clientY; }
    const q = pending.get(t.identifier);
    if (q) { q.x = t.clientX; q.y = t.clientY; }
  }
}

function onEnd(e) {
  // A lift is NEVER skipped, whatever it began on. Deleting an identifier
  // that was never tracked costs nothing, whereas missing one leaves a
  // phantom finger in `down` for ever: enough() stays satisfied by fingers
  // that are not on the glass, the round never resets, and every real touch
  // afterwards lands in a state machine that thinks the table is still full.
  if (ours(e).length) e.preventDefault();

  for (const t of e.changedTouches) {
    down.delete(t.identifier);
    pending.delete(t.identifier);
    // After a decision the rings stay put so the result is still readable
    // while people take their hands away.
    if (state !== "decided") rings.delete(t.identifier);
  }

  // A lift never shortens or extends the settle; it only changes whether
  // there are enough fingers to decide at all.
  armSound();

  if (down.size === 0) {
    controlsEl.classList.remove("faded");
    if (state === "decided") {
      graceAt = performance.now();
    } else {
      clearRound();
    }
  }
  setHint();
  kick();
}

// A touchcancel is NOT a lift. On iOS it fires for a palm edge, an incoming
// notification, or a touch the system decides belongs to one of its own edge
// gestures -- and the finger is very often still flat on the glass.
//
// The ring still has to go, because the browser has stopped telling us where
// that finger is and will never send a touchend for it: keeping it would
// leave a ring nobody can move that can still win the draw, and a round that
// never resets. What we can do is refuse to decide in the moment of doubt,
// so that if the finger is still there and iOS picks it up again, its owner
// is back in the draw before anything is settled.
function onCancel(e) {
  if (ours(e).length) e.preventDefault();   // same reasoning as onEnd

  let lost = 0;
  for (const t of e.changedTouches) {
    if (down.delete(t.identifier)) lost++;
    pending.delete(t.identifier);
    if (state !== "decided") rings.delete(t.identifier);
  }

  if (lost && state === "arming") deferAtLeast(CANCEL_DEFER_MS);
  else armSound();

  if (down.size === 0) {
    controlsEl.classList.remove("faded");
    if (state === "decided") graceAt = performance.now();
    else clearRound();
  }
  setHint();
  kick();
}

document.addEventListener("touchstart", onStart, { passive: false });
document.addEventListener("touchmove", onMove, { passive: false });
document.addEventListener("touchend", onEnd, { passive: false });
document.addEventListener("touchcancel", onCancel, { passive: false });

// Safari's own pinch-zoom and the long-press menu, neither of which belongs
// on a screen people are all holding at once.
for (const ev of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

// ---------------------------------------------------------------- the control

function paint() {
  for (const b of controlsEl.querySelectorAll("[data-mode]")) {
    b.setAttribute("aria-checked", String(b.dataset.mode === mode));
  }
  for (const b of countsEl.querySelectorAll("[data-count]")) {
    b.setAttribute("aria-checked", String(Number(b.dataset.count) === groupCount));
  }
  countsEl.hidden = mode !== "groups";
  muteEl.setAttribute("aria-pressed", String(muted));
  muteEl.setAttribute("aria-label", muted ? "Sound off" : "Sound on");
  fb.setMuted(muted);
}

controlsEl.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;

  if (b === muteEl) {
    muted = !muted;
    save();
    paint();
    // A tap on this button is a user gesture, which is the only moment an
    // AudioContext may start -- so unmuting works even if the very first
    // touch of the session happened while muted.
    if (!muted) { fb.wake(); fb.finger(0); }
    return;         // no need to throw the round away over the volume
  }

  if (b.dataset.mode) mode = b.dataset.mode;
  if (b.dataset.count) groupCount = Number(b.dataset.count);
  save();
  paint();
  clearRound();     // changing the rules mid-round would be a cheat
  setHint();
  kick();
});

window.addEventListener("resize", resize);
window.addEventListener("orientationchange", resize);
if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);

load();
paint();
resize();
setHint();

// Offline shell. Nothing here phones home; the worker only caches this app's
// own four files so an installed copy opens at a table with no signal.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => { /* http, or denied */ });
  });
}

// A hook for driving the state machine from a test harness. Read-only.
window.__fc = {
  get state() { return state; },
  get down() { return down.size; },
  get mode() { return mode; },
  get groups() { return groupCount; },
  get muted() { return muted; },
  support: () => fb.support(),
  rings: () => [...rings.values()].map((r) => ({
    id: r.id, x: Math.round(r.x), y: Math.round(r.y),
    colour: r.colour, team: r.team, winner: r.winner, losing: r.losing,
  })),
};
