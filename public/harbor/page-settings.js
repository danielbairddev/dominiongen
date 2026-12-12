// Settings: the preferences, all of them visible, each saved the moment you
// change it. They are the same preferences the new app keeps, so turning
// something on here turns it on there.
import {
  start, ctx, $, esc, layout, writeState, seedBoxMap,
  SET_ORDER, SETS_WITH_SECOND_EDITION, BOX_ORDERS,
} from "./common.js";

const { st, db } = await start();

function main() {
  const owned = new Map(st.owned.map((o) => [o.set, o]));
  const rows = SET_ORDER.map((set) => {
    const on = owned.has(set);
    const second = SETS_WITH_SECOND_EDITION.has(set);
    const ed = owned.get(set)?.edition ?? 2;
    return `<tr class="${on ? "r1" : "r2"}">
      <td width="22"><input type="checkbox" class="setbox" data-set="${esc(set)}"${on ? " checked" : ""}></td>
      <td class="pile">${esc(set)}</td>
      <td width="150">${second
        ? `<label class="inline"><input type="radio" name="ed-${esc(set)}" value="1" data-set="${esc(set)}"
             class="edpick"${on && ed === 1 ? " checked" : ""}${on ? "" : " disabled"}> 1st</label>
           <label class="inline"><input type="radio" name="ed-${esc(set)}" value="2" data-set="${esc(set)}"
             class="edpick"${on && ed === 2 ? " checked" : ""}${on ? "" : " disabled"}> 2nd</label>`
        : '<span class="dim">one edition</span>'}</td></tr>`;
  }).join("");

  const orderOpts = Object.entries(BOX_ORDERS).map(([k, v]) =>
    `<option value="${esc(k)}"${(st.boxMap?.order || "name") === k ? " selected" : ""}>${esc(v.label || k)}</option>`).join("");

  return `
  <div class="box"><div class="box-cap">Sets You Own
    <span class="cap-right">Everything is dealt from these and nothing else</span></div>
  <div class="box-body">
    <div class="toolbar">
      <button class="btn" id="btnAll">Tick All</button>
      <button class="btn" id="btnNone">Base Only</button>
      <span class="toolbar-note">Changing this re-sorts your boxes, so the page reloads.</span>
    </div>
    <table class="grid" cellpadding="0" cellspacing="0" width="100%">
      <tr class="gh"><th width="22">&nbsp;</th><th align="left">Set</th><th width="150">Edition</th></tr>
      ${rows}</table>
  </div></div>

  <div class="box"><div class="box-cap">Pick List</div>
  <div class="box-body"><table cellpadding="0" cellspacing="0" width="100%" class="form">
    <tr><td class="f-lab">Show base cards</td><td>
      <input type="checkbox" id="sBasics"${st.highlightBasics ? " checked" : ""}>
      <span class="finline">Highlight Copper, Estate and the rest in the box view</span>
      <div class="fhint">They come out every game, so most people leave this off.</div></td></tr>
    <tr><td class="f-lab">Shelf order</td><td>
      <select id="sOrder" class="f-sel">${orderOpts}</select>
      <div class="fhint">The order your boxes sit on the shelf, which is the
        order the pick list walks.</div></td></tr>
    <tr><td class="f-lab">Box layout</td><td>
      <button type="button" class="btn" id="sPerSet">One Box Per Set</button>
      <button type="button" class="btn" id="sAlpha">Alphabetical</button>
      <div class="fhint">Rebuilds every box from scratch. See it on
        <a href="boxes.html">Box View</a>.</div></td></tr>
  </table></div></div>

  <div class="box"><div class="box-cap">Play</div>
  <div class="box-body"><table cellpadding="0" cellspacing="0" width="100%" class="form">
    <tr><td class="f-lab">Card pictures</td><td>
      <input type="checkbox" id="sArt"${st.playArt ? " checked" : ""}>
      <span class="finline">Show artwork on the Play page in the new app</span>
      <div class="fhint">This page lists cards as text either way; the setting
        is shared, so it follows you to the new app.</div></td></tr>
  </table></div></div>

  <div class="box"><div class="box-cap">About This Page</div>
  <div class="box-body"><p class="hint">This is the old-fashioned face of
    Kingdom Builder. It runs the same engine and shares the same saved
    settings as <a href="../index.html">the new app</a> &mdash; the two are
    one app with two faces, not two apps.</p></div></div>`;
}

layout("settings.html", main(), {});

const reload = () => location.reload();
const reseed = (style, order) => {
  st.boxMap = seedBoxMap(db, st.owned, style || st.boxMap?.style || "per-set",
    order || st.boxMap?.order || "name");
  writeState(st); reload();
};

document.querySelectorAll(".setbox").forEach((cb) => cb.addEventListener("change", () => {
  const set = cb.dataset.set;
  const owned = st.owned.filter((o) => o.set !== set);
  if (cb.checked) owned.push(SETS_WITH_SECOND_EDITION.has(set) ? { set, edition: 2 } : { set });
  st.owned = owned.length ? owned : [{ set: "Base", edition: 2 }];
  reseed();
}));
document.querySelectorAll(".edpick").forEach((r) => r.addEventListener("change", () => {
  const set = r.dataset.set;
  st.owned = st.owned.map((o) => o.set === set ? { ...o, edition: Number(r.value) } : o);
  reseed();
}));
$("#btnAll").onclick = () => {
  st.owned = SET_ORDER.map((set) => SETS_WITH_SECOND_EDITION.has(set) ? { set, edition: 2 } : { set });
  reseed();
};
$("#btnNone").onclick = () => { st.owned = [{ set: "Base", edition: 2 }]; reseed(); };
$("#sBasics").onchange = (e) => { st.highlightBasics = e.target.checked; writeState(st); };
$("#sArt").onchange = (e) => { st.playArt = e.target.checked; writeState(st); };
$("#sOrder").onchange = (e) => reseed(null, e.target.value);
$("#sPerSet").onclick = () => reseed("per-set");
$("#sAlpha").onclick = () => reseed("alpha");
