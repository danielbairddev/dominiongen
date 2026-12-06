// A layout check for a narrow screen. The unit suite cannot see layout, so
// this is the counterpart: paste it into the browser console with the
// viewport at 375px wide (or any width worth checking).
//
// It walks every tab and reports three things per view:
//   docOverflowPx  - the page is wider than the window, so it scrolls sideways
//   clipped        - an element whose text is cut off by overflow hidden
//   pastRightEdge  - an element sticking out past the right edge
//
// The toolbar is excluded from pastRightEdge: it is deliberately a strip that
// scrolls sideways rather than wrapping to three rows.
//
// Everything should read "none" / 0. It has caught: a segmented control
// squeezed to 31px by the nowrap toolbar, and card names clipped to
// "Triumphal Ar…" in tile captions.

(async () => {
  const $ = (s) => document.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Home and Settings are reached from the app bar; Pick list and Play are in
  // the sidebar menu, and only once something has been generated.
  const views = ["generate", "picklist", "play", "settings"];
  const opener = {
    generate: "#btnHome",
    settings: "#btnSettings",
  };
  const report = {};

  for (const view of views) {
    const tab = $(opener[view] || `#menu button[data-view=${view}]`);
    if (!tab || tab.hidden) continue;
    // The sidebar is inert while shut, so open it before using it.
    if (tab.closest("#menu")) { $("#btnMenu").click(); await sleep(300); }
    tab.click();
    await sleep(500);
    const all = [...document.querySelectorAll(`#view-${view} *`)];

    const clipped = all
      .filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0)
      .filter((e) => ["hidden", "clip"].includes(getComputedStyle(e).overflowX))
      .map((e) => `${e.className || e.tagName}: "${(e.textContent || "").trim().slice(0, 24)}" `
        + `${e.scrollWidth}>${e.clientWidth}`);

    const past = all
      .filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1)
      .filter((e) => !e.closest(".panel.toolbar"))
      .map((e) => String(e.className || e.tagName));

    report[view] = {
      docOverflowPx: document.documentElement.scrollWidth - window.innerWidth,
      clipped: clipped.length ? clipped.slice(0, 6) : "none",
      pastRightEdge: past.length ? past.slice(0, 4) : "none",
    };
  }

  console.table(report);
  return report;
})();
