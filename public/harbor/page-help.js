// Help, in the same chrome as everything else.
import { start, layout } from "./common.js";
await start();

layout("help.html", `
  <div class="box"><div class="box-cap">Help</div>
  <div class="box-body helptext">
    <h4>What this is</h4>
    <p>Dominion is faster to set up if you pull every pile for every table in
    one walk down your shelf, instead of opening the same box four times.
    This deals the kingdoms, then sorts every pile you need into the order
    your boxes actually sit in.</p>

    <h4>Pulling piles</h4>
    <p>Work down the <a href="index.html">pick list</a> from the top. Click a
    row when that pile is out of the box and it is struck off. A box with
    nothing in it still gets a heading, because &ldquo;nothing from this
    one&rdquo; is the answer that stops you opening it to check.</p>

    <h4>Box view</h4>
    <p><a href="boxes.html">Box View</a> draws your storage as it actually
    sits &mdash; one column per lane, one row per compartment down the lane.
    The highlighted compartments are the ones to open, and clicking one ticks
    that pile off. Grey compartments are dividers and inserts, not piles.</p>

    <h4>Playing</h4>
    <p><a href="play.html">Play</a> has everything for the table on one page:
    the ten piles, any landscapes, what to set aside, the tokens and mats, and
    what each player starts with.</p>

    <h4>Sharing</h4>
    <p>Every deal has a seed. <a href="share.html">Share</a> gives you a link
    and a QR code carrying it, so the same kingdoms come up on another phone.
    The link carries the seed but not the sets, so whoever opens it needs the
    same expansions ticked for it to match.</p>

    <h4>This page</h4>
    <p>This is the old-fashioned face of the app: fixed width, nothing that
    folds away, and a page load whenever you change something. It runs the
    same engine as <a href="../index.html">the new app</a> and shares the same
    saved record, so a pile ticked here is ticked there too.</p>
  </div></div>`, {});
