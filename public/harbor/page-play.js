// Play: the kingdoms themselves, once the piles are out of the boxes.
// Everything for a table is on the page at once -- piles, landscapes, what
// to set up, what each player starts with -- because flipping between
// panels mid-game is worse than scrolling.
import { start, ctx, $, esc, layout, costString } from "./common.js";

const { st, session } = await start();

const typeList = (c) => (c.types || []).join(" \u00b7 ");
// A pile is { card, marks, size }; a landscape may be the card itself or
// wrapped the same way, so both are unwrapped here.
const cardOf = (x) => x?.card || x;

function pileRows(piles) {
  return piles.map((p, i) => {
    const c = cardOf(p);
    const marks = (p.marks || []).length
      ? ` <span class="mark">${p.marks.map(esc).join(" ")}</span>` : "";
    const text = c.instructions
      ? `<div class="ctext">${esc(c.instructions).replace(/\n/g, "<br>")}</div>` : "";
    return `<tr class="${i % 2 ? "r2" : "r1"}">
      <td class="pile">${esc(c.name)}${marks}${text}</td>
      <td class="cost">${c.cost == null ? "&mdash;" : esc(costString(c.cost))}</td>
      <td class="tsmall">${esc(typeList(c))}</td>
      <td class="tsmall">${esc(c.set || "")}</td>
      <td class="cost">${p.size ?? c.quantity ?? ""}</td></tr>`;
  }).join("");
}

function kingdomBox(k) {
  const piles = `<table class="grid" cellpadding="0" cellspacing="0" width="100%">
    <tr class="gh"><th align="left">Pile</th><th width="44">Cost</th>
    <th width="118">Type</th><th width="92">Set</th><th width="34">Qty</th></tr>
    ${pileRows(k.kingdomPiles)}</table>`;

  const land = k.landscapes?.length ? `<div class="subcap">Landscapes</div>
    <table class="grid" cellpadding="0" cellspacing="0" width="100%">
    ${k.landscapes.map((l, i) => { const c = cardOf(l); return `<tr class="${i % 2 ? "r2" : "r1"}">
      <td class="pile">${esc(c.name)}${c.instructions
        ? `<div class="ctext">${esc(c.instructions).replace(/\n/g, "<br>")}</div>` : ""}</td>
      <td class="tsmall" width="118">${esc(typeList(c))}</td>
      <td class="tsmall" width="92">${esc(c.set || "")}</td></tr>`; }).join("")}</table>` : "";

  const extras = [...(k.extraPiles || []), ...(k.setAside || []), ...(k.nonSupply || [])];
  const extraHtml = extras.length ? `<div class="subcap">Extra Piles, Set Aside &amp; Non-Supply</div>
    <table class="grid" cellpadding="0" cellspacing="0" width="100%">
    ${extras.map((e, i) => { const c = cardOf(e); return `<tr class="${i % 2 ? "r2" : "r1"}">
      <td class="pile">${esc(c?.name || String(e))}</td>
      <td class="tsmall" width="150">${esc(e.mark || (e.marks || []).join(" ") || "")}</td>
      <td class="cost" width="34">${e.size ?? ""}</td></tr>`; }).join("")}</table>` : "";

  const line = (x) => typeof x === "string" ? x : (x?.text || x?.name || JSON.stringify(x));
  const flags = [];
  if (k.useColony) flags.push("Colony and Platinum are in the supply");
  if (k.useShelters) flags.push("Shelters instead of starting Estates");
  if (k.ally) flags.push(`Ally: ${cardOf(k.ally).name}`);
  if (k.prophecy) flags.push(`Prophecy: ${cardOf(k.prophecy).name}`
    + (k.sunTokens ? ` \u2014 ${k.sunTokens} Sun tokens` : ""));
  if (k.obelisk) flags.push(`Obelisk on ${cardOf(k.obelisk).name}`);
  if (k.blackMarket?.length) flags.push(`Black Market deck of ${k.blackMarket.length} cards`);
  for (const [t, c] of Object.entries(k.traitAssignments || {})) {
    flags.push(`Trait ${t} on ${typeof c === "string" ? c : cardOf(c).name}`);
  }
  if (k.druidBoons?.length) flags.push(`Druid Boons: ${k.druidBoons.map((b) => cardOf(b).name).join(", ")}`);

  const setupLines = [...(k.setup || []).map(line), ...flags];
  const setupHtml = setupLines.length ? `<div class="subcap">Set Up</div>
    <ul class="setuplist">${setupLines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : "";

  const matList = (k.materials || []).map(line);
  const mats = matList.length
    ? `<div class="subcap">Tokens &amp; Mats</div><p class="hint">${esc(matList.join(", "))}</p>` : "";

  const deck = k.startingDeck
    ? `<div class="subcap">Each Player Starts With</div><p class="hint">${esc(
        typeof k.startingDeck === "string" ? k.startingDeck
          : Object.entries(k.startingDeck).map(([c, n]) => `${n} ${c}`).join(", "))}</p>` : "";

  return `<div class="box" id="k${k.index}">
    <div class="box-cap">Kingdom ${k.index}
      <span class="cap-right">${k.players} players \u00b7 ${esc((k.sets || []).join(", "))}</span></div>
    <div class="box-body">${piles}${land}${extraHtml}${setupHtml}${mats}${deck}</div></div>`;
}

function main() {
  return `
  <div class="box"><div class="box-cap">Play
    <span class="cap-right">Everything for the table, on one page</span></div>
    <div class="box-body">
      <div class="toolbar">
        <a class="btn btnlink" href="https://straws.snowyvillage.net/" target="_blank" rel="noopener">Draw Straws</a>
        <a class="btn btnlink" href="index.html">Back to the Pick List</a>
        <span class="toolbar-note">Who goes first? Draw straws. Then play down the list.</span>
      </div>
      <label class="inline">Find a card
        <input type="text" id="cardFind" class="f-txt sm" placeholder="type a card name"></label>
      <span id="findOut" class="findout"></span>
    </div></div>
  ${session.kingdoms.map(kingdomBox).join("")}`;
}

layout("play.html", main(), {});

if (session) {
  $("#cardFind")?.addEventListener("input", (e) => {
    const q = e.target.value.trim().toLowerCase();
    let hits = 0;
    document.querySelectorAll("td.pile").forEach((td) => {
      const row = td.parentElement;
      const on = q.length >= 2 && td.textContent.toLowerCase().includes(q);
      row.classList.toggle("hitrow", on);
      if (on) hits++;
    });
    $("#findOut").textContent = q.length < 2 ? ""
      : hits ? `${hits} match${hits === 1 ? "" : "es"}` : "not in these kingdoms";
  });
}
