// Generate: every option the engine takes, on one form, with a Submit
// button. No live preview, no option that reveals another when ticked --
// you fill the form in and you press the button.
import { start, ctx, $, esc, layout, writeState, deal } from "./common.js";

const { st } = await start();
const o = st.opts;

const sel = (id, label, value, choices, hint) => `
  <tr><td class="f-lab">${label}</td><td>
    <select id="${id}" class="f-sel">${choices.map(([v, t]) =>
      `<option value="${esc(v)}"${String(value) === String(v) ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>
    ${hint ? `<div class="fhint">${hint}</div>` : ""}</td></tr>`;

function main() {
  return `
  <div class="box"><div class="box-cap">Generate
    <span class="cap-right">These settings are shared with the new app</span></div>
  <div class="box-body">
    <form id="genForm">
    <table cellpadding="0" cellspacing="0" width="100%" class="form">
      <tr><td class="f-lab">Kingdoms</td><td>
        <input type="text" id="gNum" class="f-num" size="3" value="${o.numKingdoms}">
        <div class="fhint">How many tables you are dealing for at once.</div></td></tr>

      <tr><td class="f-lab">No repeats</td><td>
        <input type="checkbox" id="gUnique"${o.uniquePiles !== false ? " checked" : ""}>
        <span class="finline">Every kingdom draws different piles</span>
        <div class="fhint">Off, two tables may share a pile &mdash; which means
          sharing the physical cards, so only do it if they are not playing at once.</div></td></tr>

      ${sel("gLand", "Landscapes", o.maxLandscapes,
        [[0, "None"], [1, "Up to 1"], [2, "Up to 2"], [3, "Up to 3"], [4, "Up to 4"]],
        "Events, Landmarks, Projects and the rest.")}

      ${sel("gWays", "Ways", o.maxWays ?? 1,
        [[0, "None"], [1, "Up to 1"], [2, "Up to 2"]],
        "Ways are capped separately: more than one rarely improves a game.")}

      ${sel("gSort", "Pile order", o.sortOrder,
        [["cost", "By cost"], ["name", "By name"], ["set", "By set"]],
        "How the ten piles are listed once dealt.")}

      <tr><td class="f-lab">Seed</td><td>
        <input type="text" id="gSeed" class="f-txt sm" value="${st.seed ?? ""}">
        <div class="fhint">Leave it to deal something new, or put an old seed
          back to get the same kingdoms again.</div></td></tr>
    </table>
    <div class="btnrow">
      <button type="button" class="btn" id="gKeep">Re-deal This Seed</button>
      <button type="submit" class="btn btn-go">Generate</button>
    </div>
    </form>
  </div></div>

  <div class="box"><div class="box-cap">What You Own</div>
    <div class="box-body"><p class="hint">Dealt from
      <b>${esc(st.owned.map((x) => x.set).join(", "))}</b>.
      Tick sets in the left column, or on the
      <a href="settings.html">Settings</a> page.</p></div></div>`;
}

layout("generate.html", main(), {});

function collect(newSeed) {
  st.opts = {
    ...st.opts,
    numKingdoms: Math.max(1, Math.min(12, Number($("#gNum").value) || 2)),
    uniquePiles: $("#gUnique").checked,
    maxLandscapes: Number($("#gLand").value),
    maxWays: Number($("#gWays").value),
    sortOrder: $("#gSort").value,
  };
  const typed = $("#gSeed").value.trim();
  st.seed = newSeed ? null : (/^\d+$/.test(typed) ? Number(typed) : null);
  writeState(st);
  location.href = "index.html";
}
$("#genForm")?.addEventListener("submit", (e) => { e.preventDefault(); collect(true); });
$("#gKeep")?.addEventListener("click", () => collect(false));
