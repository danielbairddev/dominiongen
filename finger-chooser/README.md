# Who Goes First

A finger chooser for the table. Everyone puts a finger on the phone at once;
after a couple of seconds of everyone holding still it picks.

Two modes, and one small pill at the bottom to switch between them:

- **Pick one** — one finger wins. The rest fade out, the winner's ring pulses
  with a halo coming off it.
- **Groups** — splits the fingers into 2–6 teams. Each team shares a colour and
  every ring gets its team's number in a pill above it, so nobody's fingertip
  is covering the answer.

Lifting every finger resets it for the next round; the result stays up for a
second or so afterwards so you can get your hands out of the way and still see
it. Putting a finger down during that second starts the next round straight
away.

Live at **https://straws.snowyvillage.net/** (as in drawing straws) — static files served by Caddy's
`file_server`, no app process behind it, no systemd unit and no port. Not in
the portal directory and not linked from anywhere.

Two things the Caddy block has to do that are easy to miss, both found by
checking the deployed site rather than the local one: `.webmanifest` is not in
the droplet's mime types, so `file_server` sends it as `text/plain` and a
browser may refuse the manifest (there goes the home-screen install); and a
request for `/` serves `index.html` without matching a `/index.html` path
matcher, so the no-cache matcher has to list both or the shell goes stale and
a deploy never lands.

> **The hostname is not a secret.** Caddy's certificate for it is published to
> the public Certificate Transparency logs within minutes of issue, and anyone
> can list every name on the domain without authenticating. Unlisted means
> nobody has been given the link, not that nobody can find it. If this ever
> needs to be actually private, that is `basic_auth` or `forward_auth` in the
> Caddy block, not a harder-to-guess name.

## Sound and haptics

Sound is synthesised with Web Audio — there are no audio files, so the app
still makes no network request at all once loaded. A soft tick as each finger
lands, climbing a C major pentatonic so five fingers arriving make a rising
figure; a quiet swell that runs out exactly as the countdown arc closes; a
rising resolve when it picks one; and one note per team, arpeggiated into a
chord, on a split. The speaker button in the pill mutes it, persisted in
`localStorage` beside the mode.

An `AudioContext` is born suspended and only a real user gesture may start it,
so it is resumed on the first `touchstart`. Deliberately, sounds are scheduled
even while the context is still `suspended`: `resume()` is asynchronous, and
gating on `state === "running"` silently swallows the first finger of every
session.

Levels were measured by rendering the same envelopes through an
`OfflineAudioContext`: one finger peaks at 0.05, five at 0.13, ten at 0.21,
the decision at 0.27. Nothing clips even with ten fingers down, and the
decision is the loudest moment by design.

**Two things about this are unverified, and both need a real iPhone.**

*Does it play through the silent switch?* iOS has historically let Web Audio
sound through the hardware mute switch. If it does here, a phone on silent
will make noise at a table, which is rude. This has not been tested.

*Haptics on iOS may simply not be possible.* Safari on iOS does not implement
`navigator.vibrate` at all — the feature check is always false there, which is
why the single `navigator.vibrate(18)` this app originally shipped with had
never once been felt on the phone it was written for. The only known route is
a side effect: Safari gives haptic feedback when an
`<input type="checkbox" switch>` is toggled, so `buzz()` also clicks a hidden
switch. Treat that as unproven. Two reasons it may do nothing: the feedback
may need a real touch on the control rather than a scripted click, and the
decision fires from the animation loop, which is not inside a user gesture at
all — so even if a finger landing buzzes, the result may not. Android and
desktop Chrome use the real Vibration API and are fine either way. If it turns
out there is no route on iOS, the honest answer is that a web page cannot do
it, not a workaround that silently does nothing.

## Running it

```bash
python3 -m http.server 8111 --directory public
```

Then open <http://localhost:8111/>. There is no build step and nothing to
install — vanilla ES modules, one HTML file, one CSS file, one JS file, and a
service worker. Nothing is fetched from a third party: the type is the system
UI font, so there are no webfonts to ship, and the app makes no network request
at all after it has loaded. It keeps the chosen mode and group count in
`localStorage` under `fc.v1`, and nothing else.

## Deploying

```bash
./deploy/deploy.sh
```

rsyncs `public/` to `/opt/finger-chooser` on `206.189.177.24`, adds the Caddy
block if it is missing, backs the Caddyfile up, validates it, reloads, and
waits for the site to answer 200. It refuses to run at all until the DNS A
record resolves, because Caddy cannot get a certificate for a name that does
not. See `/opt/RUNBOOK.md` on the droplet.

## Why the touch handling looks the way it does

This is only ever used on a phone with several hands on it, which rules out a
lot of browser defaults:

- **`touchstart` / `touchmove` / `touchend` / `touchcancel`, keyed on
  `Touch.identifier`.** Not pointer events: on iOS their identifiers are not
  dependable once four or more fingers are down, and `touchcancel` — which is
  what you get from a palm or an incoming notification — has no clean pointer
  equivalent. Mouse events are not handled at all.
- **`touch-action: none` and `preventDefault()` on every touch** that does not
  land on the control pill, so the page never scrolls, pans, or double-tap
  zooms under a hand. Touches that *do* land on the pill are left alone, so the
  buttons stay buttons.
- `overscroll-behavior: none` so a drag never pulls-to-refresh mid-round, and
  `gesturestart` / `contextmenu` suppressed so pinch-zoom and the long-press
  "Copy / Look Up" bubble cannot appear.
- `user-scalable=no` with `viewport-fit=cover`, and `env(safe-area-inset-*)`
  padding on the text and the pill, so nothing hides under the notch or the
  home bar.
- `100dvh`, not `100vh`, and the stage is `position: fixed` — the canvas keeps
  the full screen when the iOS address bar collapses.
- `user-select: none` and a transparent `-webkit-tap-highlight-color`, because
  a grey selection box appearing under somebody's finger reads as a bug.
- Rings are ~52px in radius and the pill's buttons are 40px tall and at least
  38px wide: sized for a fingertip, not a cursor.

## How long it waits, and why

It picks **1200 ms after the last finger arrives**, not 2000 ms after the last
touch event. Those are different things and the difference is most of what
made it feel slow:

- The settle clock restarts only when a finger is *genuinely added*. It used
  to restart on any `touchstart`, including ones that were skipped because a
  result was still on screen — a touch that registered nothing still pushed
  the decision out.
- A table puts fingers down raggedly, so every arrival restarting a 2 s wait
  compounded. 1200 ms after the *last* arrival settles quickly without ever
  cutting a late hand out.
- Arrivals cannot postpone it for ever: `MAX_WAIT_MS` is a hard 5 s from the
  first finger of the round. Measured, it fires at ~5.1 s even with a new
  finger landing every 400 ms.
- The countdown arc is drawn from whichever clock will actually fire, so it
  never shows a wait that is not the real one and visibly snaps back to empty
  when another finger restarts the settle. Half of "slow" is not being able to
  see why it is waiting.

## `touchcancel` is not a lift

On iOS `touchcancel` is routine: a palm edge, an incoming notification, or a
touch the system claims for one of its own edge gestures. The finger is very
often still flat on the glass.

It used to be wired straight to the `touchend` handler, so that person was
silently dropped out of the draw and could no longer win — a fairness bug, not
a feel bug. It now has its own handler.

The ring still has to go, because the browser has stopped reporting that
finger and will never send a `touchend` for it. Keeping it would leave a ring
nobody can move that can still win the draw, and a round that never resets.
What the app does instead is **refuse to decide in the moment of doubt**:
a cancel guarantees at least another 450 ms, so if iOS picks the finger up
again its owner is back in the draw before anything is settled. Re-acquisition
arrives as a new touch with a new identifier, which is also why the old ring
must not be kept — that would give one person two rings and two chances.

## What cannot be fixed from a web page

iOS reserves the screen edges for its own gestures and a web page cannot opt
out. A finger landing right on the edge may be taken by the system before the
page ever sees it. **Installing to the home screen helps a lot** — a
standalone PWA has no back-swipe — but the home indicator strip at the bottom
is still the system's. If fingers keep getting lost at the very edge, that is
the reason, and no amount of JavaScript closes it.

Ring size does follow the real contact patch (`Touch.radiusX`/`radiusY`,
clamped to ±30%), which is a small part of why a native app feels like it is
tracking *your* finger rather than drawing a fixed circle near it.

## Is it actually fair?

The picks come from `crypto.getRandomValues` through a `randBelow` that
rejects the tail of the 32-bit range that would otherwise make low values
slightly more likely — no `Math.random`, no modulo bias.

Groups are a Fisher–Yates shuffle dealt round-robin, which gives random
membership and sizes that differ by at most one however the count divides:
seven fingers into three teams is always 3/2/2, and each finger is in the
three-seat team 3/7 of the time. Checked over 200k pick-one runs and 120k
group runs; both came out flat inside noise.
