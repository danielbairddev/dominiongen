// Box View: your storage as it actually sits. A tray is a grid of
// compartments, so it is drawn as a table -- one column per lane, one row
// per position down the lane -- which is the honest element for it and
// needs no grid framework to say so.
import {
  start, ctx, $, esc, layout, checksFor, writeState,
  collectWanted, boxLanes, slotDisplay, isComponentSlot, seedBoxMap, BOX_ORDERS,
} from "./common.js";

const { st, db, session } = await start();

function boxTable(box, wanted, checks) {
  const lanes = boxLanes(box);
  if (!lanes.length) return "";
  const depth = Math.max(...lanes.map((l) => l.length));

  let rows = "";
  for (let r = 0; r < depth; r++) {
    rows += "<tr>" + lanes.map((lane) => {
      const slot = lane[r];
      if (slot == null) return '<td class="bc pad">&nbsp;</td>';
      const { label, set, component, blank } = slotDisplay(db, slot);
      if (blank) return '<td class="bc blank">&nbsp;</td>';
      if (component || isComponentSlot(slot)) {
        return `<td class="bc comp" title="${esc(label)} — a tray compartment, not a pile">${esc(label)}</td>`;
      }
      const entry = wanted.get(slot);
      const done = !!checks[slot];
      const cls = "bc" + (entry ? " want" : "") + (done ? " done" : "");
      const ks = entry ? [...entry.kingdoms].sort((a, b) => a - b) : [];
      const marks = ks.length
        ? `<span class="bk">${ks.map((n) => `<i class="k${((n - 1) % 6) + 1}">${n}</i>`).join("")}</span>`
        : "";
      return `<td class="${cls}" data-slot="${esc(slot)}" title="${esc(set || "")}">
        <span class="bl">${esc(label)}</span>${marks}</td>`;
    }).join("") + "</tr>";
  }

  const hits = box.slots.filter((s) => wanted.has(s));
  const got = hits.filter((s) => checks[s]).length;
  return `<div class="setbar">${esc(box.name)}
      <span class="setbar-right">${hits.length
        ? `${got} of ${hits.length} pulled`
        : "nothing from this box"}</span></div>
    <table class="boxgrid" cellpadding="0" cellspacing="0" width="100%">${rows}</table>`;
}

function main() {
  const wanted = collectWanted(db, session,
    { basics: st.highlightBasics ? "all" : "conditional" });
  const checks = checksFor();
  const boxes = st.boxMap.boxes.filter((b) => b.slots.length);

  const grids = boxes.map((b) => boxTable(b, wanted, checks)).join("")
    || '<div class="emptybox">No boxes laid out yet.</div>';

  const orderOpts = Object.entries(BOX_ORDERS).map(([k, v]) =>
    `<option value="${esc(k)}"${(st.boxMap.order || "name") === k ? " selected" : ""}>${esc(v.label || k)}</option>`).join("");

  return `
  <div class="box">
    <div class="box-cap">Box Layout
      <span class="cap-right">Highlighted compartments are the ones to open</span></div>
    <div class="box-body">
      <div class="toolbar">
        <button class="btn" id="btnPerSet">One Box Per Set</button>
        <button class="btn" id="btnAlpha">Alphabetical</button>
        <label class="inline">Shelf order
          <select id="boxOrder" class="f-sel">${orderOpts}</select></label>
        <span class="toolbar-note">Click a compartment to tick that pile off.
          Grey compartments are dividers and inserts, not piles.</span>
      </div>
      <div class="findrow">
        <label class="inline">Find a pile
          <input type="text" id="slotFind" class="f-txt sm" placeholder="type a card name"></label>
        <span id="findOut" class="findout"></span>
      </div>
      <div id="boxHost">${grids}</div>
    </div>
  </div>`;
}

layout("boxes.html", main(), { totals: totals() });

function totals() {
  if (!session) return null;
  const wanted = collectWanted(db, session, { basics: "conditional" });
  const checks = st.checks?.[st.seed] || {};
  const all = [...wanted.keys()];
  return { total: all.length, pulled: all.filter((s) => checks[s]).length };
}

// ── events ─────────────────────────────────────────────────────────────────
if (session) {
  $("#boxHost").addEventListener("click", (e) => {
    const td = e.target.closest("td[data-slot]");
    if (!td) return;
    const checks = checksFor();
    const key = td.dataset.slot;
    if (checks[key]) delete checks[key]; else checks[key] = true;
    writeState(st);
    location.reload();
  });

  const reseed = (style) => {
    st.boxMap = seedBoxMap(db, st.owned, style, st.boxMap?.order || "name");
    writeState(st);
    location.reload();
  };
  $("#btnPerSet").onclick = () => reseed("per-set");
  $("#btnAlpha").onclick = () => reseed("alpha");

  $("#boxOrder").onchange = (e) => {
    st.boxMap = seedBoxMap(db, st.owned, st.boxMap?.style || "per-set", e.target.value);
    writeState(st);
    location.reload();
  };

  // Find a pile: say which box and whereabouts in it, which is the question
  // you are actually asking when you cannot see it on the shelf.
  $("#slotFind").addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll("td.bc.hit").forEach((td) => td.classList.remove("hit"));
    if (q.length < 2) { $("#findOut").textContent = ""; return; }
    let found = 0, where = "";
    for (const box of st.boxMap.boxes) {
      for (const slot of box.slots) {
        if (!slot.toLowerCase().includes(q)) continue;
        found++;
        if (!where) where = `${box.name}`;
        const td = document.querySelector(`td[data-slot="${CSS.escape(slot)}"]`);
        if (td) { td.classList.add("hit"); if (found === 1) td.scrollIntoView({ block: "center" }); }
      }
    }
    $("#findOut").textContent = found
      ? `${found} match${found === 1 ? "" : "es"} — first one in ${where}`
      : "nothing by that name in your boxes";
  });
}
