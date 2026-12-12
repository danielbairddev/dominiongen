// Share: a link and a QR code for the deal on screen, so the same kingdoms
// come up on somebody else's phone. The code is drawn by the app's own
// qr.js -- the same one the new app uses -- so there is nothing to fetch
// and it works with no signal in somebody's dining room.
import { start, ctx, $, esc, layout } from "./common.js";
import { qrSvg } from "../qr.js";

const { st, session } = await start();

const url = `${location.origin}${location.pathname.replace(/share\.html$/, "index.html")}?seed=${st.seed}`;

function main() {
  const sets = st.owned.map((o) => o.set).join(", ");
  return `
  <div class="box"><div class="box-cap">Share This Setup
    <span class="cap-right">Same seed, same sets, same kingdoms</span></div>
  <div class="box-body">
    <table cellpadding="0" cellspacing="0" width="100%"><tr>
      <td class="f-lab" width="46">Link</td>
      <td><input type="text" class="f-txt" id="shareUrl" value="${esc(url)}" readonly></td>
      <td width="56" align="right"><button class="btn" id="btnCopy">Copy</button></td>
    </tr><tr>
      <td class="f-lab">Seed</td>
      <td colspan="2"><input type="text" class="f-txt sm" id="shareSeed" value="${st.seed}" readonly></td>
    </tr></table>
    <div class="hint" id="copyNote">Opening that link deals these kingdoms again.
      It carries the seed, not the sets &mdash; whoever opens it needs
      <b>${esc(sets)}</b> ticked for it to match.</div>
  </div></div>

  <div class="box"><div class="box-cap">Scan It</div>
  <div class="box-body qrwrap">
    <div class="qrbox">${qrSvg(url)}</div>
    <p class="hint">Point a phone camera at this. The code is drawn on the
      page itself, so it works with no signal.</p>
  </div></div>

  <div class="box"><div class="box-cap">Put A Seed Back</div>
  <div class="box-body">
    <form id="seedForm">
      <table cellpadding="0" cellspacing="0" width="100%"><tr>
        <td class="f-lab" width="46">Seed</td>
        <td><input type="text" class="f-txt sm" id="seedIn" placeholder="e.g. 3673108721"></td>
        <td width="80" align="right"><button class="btn btn-go" type="submit">Open It</button></td>
      </tr></table>
      <div class="hint">Someone read you a seed over the table? Put it in here.</div>
    </form>
  </div></div>`;
}

layout("share.html", main(), {});

$("#btnCopy")?.addEventListener("click", () => {
  const f = $("#shareUrl");
  f.select();
  navigator.clipboard?.writeText(f.value);
  $("#copyNote").textContent = "Copied to the clipboard.";
});
$("#seedForm")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = $("#seedIn").value.trim();
  if (/^\d+$/.test(v)) location.href = `index.html?seed=${v}`;
  else $("#seedIn").value = "";
});
