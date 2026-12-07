// Sound and haptics for the finger chooser.
//
// Every sound is synthesised with Web Audio. There are no audio files, so the
// app still makes no network request at all after it has loaded and an
// installed copy still works at a table with no signal.
//
// Read the haptics section at the bottom before believing anything buzzes on
// an iPhone.

// C major pentatonic over two octaves: ten notes for ten fingers. Any subset
// of a pentatonic scale sounds consonant, so however many fingers land, and
// in whatever order, the result is a pleasant little figure rather than a
// cluster.
const SCALE = [
  261.63, 293.66, 329.63, 392.00, 440.00,
  523.25, 587.33, 659.25, 783.99, 880.00,
];

// Notes a team split resolves onto. Stacked pentatonic, so two teams and six
// teams are both chords rather than one being a crunch.
const CHORD = [523.25, 659.25, 783.99, 880.00, 1046.50, 1174.66];

let ctx = null;
let master = null;
let charge = null;      // the swell that runs while the countdown arc fills
let muted = false;
let lastBuzz = 0;

// --------------------------------------------------------------- the context

function build() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;                       // no Web Audio: stay silent
  try {
    ctx = new AC();
  } catch (e) {
    return null;
  }
  master = ctx.createGain();
  master.gain.value = 0.9;
  // A limiter, so five fingers landing together cannot clip.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -6;
  comp.ratio.value = 6;
  master.connect(comp);
  comp.connect(ctx.destination);
  return ctx;
}

// An AudioContext is born suspended and only a real user gesture may resume
// it. Call this from inside a touch handler; calling it anywhere else is
// harmless but may do nothing.
export function wake() {
  const c = build();
  if (!c) return;
  if (c.state === "suspended") c.resume().catch(() => { /* gesture required */ });
}

export function setMuted(m) {
  muted = !!m;
  if (muted) chargeStop();
}

export function isMuted() {
  return muted;
}

// --------------------------------------------------------------- one voice

function blip(freq, { at = 0, dur = 0.2, type = "sine", peak = 0.26 } = {}) {
  if (muted) return;
  const c = build();
  // Deliberately NOT gated on state === "running": wake() resumes the
  // context asynchronously, so on the very first touch of a session the
  // context is still "suspended" a microsecond later when this runs.
  // currentTime does not advance while suspended, so a sound scheduled at
  // currentTime simply plays the instant the context starts -- gating here
  // would silently swallow the first finger of every session.
  if (!c || c.state === "closed") return;
  const t0 = c.currentTime + at;

  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);

  // Exponential ramps cannot touch zero, hence the near-silent floor.
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.03);
}

// --------------------------------------------------------------- the moments

// A finger lands. The pitch climbs with each one down, so five fingers
// arriving make a rising figure rather than five identical taps.
export function finger(index) {
  const f = SCALE[index % SCALE.length];
  blip(f, { dur: 0.24, type: "triangle", peak: 0.2 });
  blip(f * 2, { at: 0.015, dur: 0.12, type: "sine", peak: 0.07 });
  buzz(10);
}

// The hold has started (or restarted): a quiet swell that runs out exactly as
// the countdown arc closes.
export function chargeStart(ms) {
  chargeStop();
  if (muted) return;
  const c = build();
  if (!c || c.state === "closed") return;

  const t0 = c.currentTime;
  const t1 = t0 + ms / 1000;

  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(98, t0);
  osc.frequency.exponentialRampToValueAtTime(196, t1);

  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.09, t1);

  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t1 + 0.05);
  charge = { osc, g, c };
}

export function chargeStop() {
  if (!charge) return;
  const { osc, g, c } = charge;
  charge = null;
  try {
    // Fade rather than cut, or stopping mid-swell clicks.
    g.gain.cancelScheduledValues(c.currentTime);
    g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.06);
    osc.stop(c.currentTime + 0.08);
  } catch (e) { /* already stopped */ }
}

// It has picked one finger: a short rising resolve.
export function decideOne() {
  chargeStop();
  blip(523.25, { dur: 0.16, type: "triangle", peak: 0.26 });
  blip(783.99, { at: 0.085, dur: 0.2, type: "triangle", peak: 0.26 });
  blip(1046.50, { at: 0.17, dur: 0.55, type: "sine", peak: 0.3 });
  buzz([14, 55, 35]);
}

// It has split the table: one note per team, arpeggiated into a chord.
export function decideGroups(n) {
  chargeStop();
  for (let i = 0; i < n; i++) {
    blip(CHORD[i % CHORD.length], { at: i * 0.075, dur: 0.6, type: "triangle", peak: 0.19 });
  }
  buzz([14, 50, 14, 50, 20]);
}

// --------------------------------------------------------------- haptics
//
// Android and desktop Chrome have the Vibration API and this just works.
//
// Safari on iOS does not implement navigator.vibrate at all -- the feature
// check below is simply always false there, which is why the single
// navigator.vibrate(18) this app shipped with had never once been felt on the
// phone it was written for.
//
// The only route anyone has found on iOS is a side effect: Safari gives
// haptic feedback when an <input type="checkbox" switch> is toggled, so a
// hidden switch toggled in code may produce a tap. Treat that as UNVERIFIED.
// Two reasons it may do nothing:
//   - the feedback may require a real touch on the control, not a scripted
//     click;
//   - the decision fires from the animation loop, which is not inside a user
//     gesture at all, so even if the trick works for a finger landing it may
//     well not work for the result.
// It is wrapped so that doing nothing is the worst case.

let hapticSwitch = null;

function switchEl() {
  if (hapticSwitch) return hapticSwitch;
  const el = document.createElement("input");
  el.type = "checkbox";
  el.setAttribute("switch", "");          // Safari 17.4+ renders this as a switch
  el.tabIndex = -1;
  el.setAttribute("aria-hidden", "true");
  // Off-screen rather than display:none -- a control that is not rendered at
  // all is the likeliest way to get no feedback.
  el.style.cssText =
    "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(el);
  hapticSwitch = el;
  return el;
}

export function buzz(pattern = 14) {
  const now = Date.now();
  if (now - lastBuzz < 25) return;        // several fingers at once: one tap
  lastBuzz = now;

  // Chrome refuses (and logs) a vibrate outside user activation. Where the
  // browser will tell us, ask first; Safari has no userActivation, but it has
  // no navigator.vibrate either, so it never reaches this line.
  const active = !navigator.userActivation || navigator.userActivation.isActive;
  if (navigator.vibrate && active) {
    try { navigator.vibrate(pattern); } catch (e) { /* denied */ }
  }
  try { switchEl().click(); } catch (e) { /* no switch support */ }
}

// What the page can actually tell us, for the README and for reporting back.
export function support() {
  const AC = window.AudioContext || window.webkitAudioContext;
  return {
    webAudio: !!AC,
    audioState: ctx ? ctx.state : "not created",
    vibrateAPI: !!navigator.vibrate,
    switchAttr: (() => {
      const el = document.createElement("input");
      el.type = "checkbox";
      return "switch" in el;              // true on Safari 17.4+
    })(),
  };
}
