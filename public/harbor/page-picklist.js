// Pick List: every pile to pull, grouped by the box it lives in, in the
// order the boxes sit on the shelf. Click a row when that pile is out.
import {
  start, ctx, $, esc, layout, checksFor, writeState, costString, buildPickList,
} from "./common.js";

const { st, db, session } = await start();

function rowsOf(pl) {
  return [...pl.boxes.flatMap((b) => b.rows), ...pl.unplaced];
}

function gridFor(pl, checks) {
  const groups = [...pl.boxes];
  if (pl.unplaced.length) {
    groups.push({ name: "Not in your box map", rows: pl.unplaced, unplaced: true });
  }
  return groups.map((box) => {
    const done = box.rows.filter((r) => checks[r.slotKey]).length;
    const head = `<div class="setbar">${esc(box.name)}
      <span class="setbar-right">${box.rows.length
        ? `${done} of ${box.rows.length} pulled`
        : "nothing from this box"}</span></div>`;
    // An empty box still earns a heading: "nothing from this one" is the
    // answer that stops you opening it to check.
    if (!box.rows.length) return head + '<div class="emptybox">Leave it shut.</div>';

    const body = box.rows.map((r, i) => {
      const on = !!checks[r.slotKey];
      const kb = r.kingdoms.map((n) => `<span class="kb k${((n - 1) % 6) + 1}">K${n}</span>`).join(" ")
        || '<span class="kb kx">&mdash;</span>';
      const extra = r.cards.length ? `<div class="sub">${r.cards.map(esc).join(", ")}</div>` : "";
      const note = r.notes.length ? `<div class="sub note">${r.notes.map(esc).join(" · ")}</div>` : "";
      return `<tr class="${i % 2 ? "r2" : "r1"}${on ? " got" : ""}" data-slot="${esc(r.slotKey)}">
        <td class="tick">${on ? "&#10003;" : "&nbsp;"}</td>
        <td class="pile">${esc(r.name)}${extra}${note}</td>
        <td class="cost">${r.cost == null ? "&mdash;" : esc(costString(r.cost))}</td>
        <td class="kcell">${kb}</td>
        <td class="${on ? "done" : "todo"}">${on ? "yes" : "no"}</td></tr>`;
    }).join("");

    return head + `<table class="grid" cellpadding="0" cellspacing="0" width="100%">
      <tr class="gh"><th width="22">&nbsp;</th><th align="left">Pile</th>
      <th width="52">Cost</th><th width="76">Kingdom</th><th width="52">Pulled</th></tr>
      ${body}</table>`;
  }).join("");
}

let totals = null, mainHtml = '<div class="emptybox">Nothing dealt.</div>';

if (session) {
  const pl = buildPickList(db, session, st.boxMap);
  const checks = checksFor();
  const all = rowsOf(pl);
  const pulled = all.filter((r) => checks[r.slotKey]).length;
  totals = { total: all.length, pulled };

  const warn = session.warnings.length
    ? `<div class="box"><div class="box-cap">Worth Knowing</div><div class="box-body">
       <ul class="warnlist">${session.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
       </div></div>` : "";

  mainHtml = `${warn}
  <div class="box">
    <div class="box-cap">Pick List — ${session.kingdoms.length === 1
      ? "Kingdom 1" : `Kingdoms 1–${session.kingdoms.length}`}
      <span class="cap-right">${all.length} piles · ${all.length - pulled} still to pull</span></div>
    <div class="box-body">
      <div class="toolbar">
        <button class="btn" id="btnReset">Reset Ticks</button>
        <a class="btn btnlink" href="boxes.html">Box View</a>
        <a class="btn btnlink" href="play.html">Play</a>
        <a class="btn btnlink" href="share.html">Share</a>
        <span class="toolbar-note">Click a row when that pile is out of the box.
          Boxes are listed in the order they sit on your shelf.</span>
      </div>
      <div id="gridHost">${gridFor(pl, checks)}</div>
    </div>
  </div>`;
}

layout("index.html", mainHtml, { totals });

if (session) {
  $("#gridHost").addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-slot]");
    if (!tr) return;
    const checks = checksFor();
    const key = tr.dataset.slot;
    if (checks[key]) delete checks[key]; else checks[key] = true;
    writeState(st);
    location.reload();
  });
  $("#btnReset").addEventListener("click", () => {
    const all = st.checks || {};
    delete all[st.seed];
    st.checks = all;
    writeState(st);
    location.reload();
  });
}
