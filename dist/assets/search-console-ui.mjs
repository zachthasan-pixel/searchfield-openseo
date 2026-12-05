import { periods, pageChanges, revisionBrief } from "./search-console.mjs";
import { $, say, element, action } from "./report-elements.mjs";
import { googleSession } from "./google-session.mjs";
import { briefEditor } from "./brief-editor.mjs";
const chooseDraft = briefEditor(site => session.forProperty(site), () => session.disconnect(false));
let generation = 0,
  controller,
  report = null,
  visible = 20,
  pendingVisible = 10;
function resetReport() {
  generation++;
  controller?.abort();
  controller = new AbortController();
  report = null;
  $("sc-report").hidden = true;
}
function handleError(error) {
  if (error.name === "AbortError") return;
  if (error.status === 401) session.disconnect(false);
  say(error.message || "The connection failed. Try again.");
}
const session = googleSession(
  async (sites) => {
    $("sc-site").replaceChildren(...sites.map((s) => new Option(s, s)));
    $("sc-filters").hidden = false;
    if (sites.length === 1) await compare();
    else say("Choose a verified property, then compare pages.");
  },
  () => {
    resetReport();
    $("sc-site").replaceChildren();
    $("sc-filters").hidden = true;
  },
);
function invalidate() {
  resetReport();
  say("Selection changed. Compare pages to load the new report.");
}
$("sc-site").onchange = invalidate;
$("sc-days").onchange = invalidate;
$("sc-filters").onsubmit = (e) => {
  e.preventDefault();
  compare();
};
async function compare() {
  resetReport();
  const version = generation,
    site = $("sc-site").value;
  if (!site) return;
  say("Reading finalized Google Search data for both periods…");
  try {
    const api = session.reports(controller.signal),
      end = await api.finalDay(site);
    if (version !== generation) return;
    const dates = periods(end, Number($("sc-days").value));
    const [prior, current] = await Promise.all([
      api.pages(site, dates.before),
      api.pages(site, dates.after),
    ]);
    if (version !== generation) return;
    report = {
      site,
      dates,
      ...pageChanges(prior, current),
      priorCount: prior.length,
      currentCount: current.length,
    };
    visible = 20;
    pendingVisible = 10;
    draw();
    say("Comparison loaded.");
  } catch (e) {
    if (version === generation || e.message.includes("session expired"))
      handleError(e);
  }
}
const format = (n) => n.toLocaleString("en-US");
function draw() {
  const r = report;
  if (!r) return;
  const { before, after } = r.dates;
  $("sc-report").hidden = false;
  $("sc-dates").textContent =
    r.site +
    " · " +
    before.startDate +
    " – " +
    before.endDate +
    " compared with " +
    after.startDate +
    " – " +
    after.endDate +
    " (Pacific time).";
  $("sc-note").textContent =
    format(r.declines.length) +
    " confirmed declines. Google returned " +
    format(r.priorCount) +
    " earlier and " +
    format(r.currentCount) +
    " recent page rows. Results cover the top reported URLs, up to 50,000 per period.";
  const list = $("sc-rows");
  list.replaceChildren();
  if (!r.declines.length)
    list.append(element("p", "No confirmed declines in the returned rows."));
  if (r.declines.length) {
    const table = document.createElement("table"),
      head = table.createTHead().insertRow(),
      body = table.createTBody();
    for (const t of [
      "Page",
      "Earlier clicks",
      "Recent clicks",
      "Clicks lost",
      "Action",
    ])
      head.append(element("th", t));
    for (const row of r.declines.slice(0, visible)) {
      const tr = body.insertRow();
      for (const v of [
        row.page,
        format(row.previous.clicks),
        format(row.latest.clicks),
        format(row.lost),
      ])
        tr.insertCell().textContent = v;
      tr.insertCell().append(
        action("Create revision brief", () => openDraft(r, row)),
      );
    }
    const scroll = document.createElement("div");
    scroll.className = "sc-scroll";
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", "Page click comparison");
    scroll.tabIndex = 0;
    scroll.append(table);
    list.append(scroll);
    if (visible < r.declines.length)
      list.append(
        action("Show more pages", () => {
          visible += 20;
          draw();
        }),
      );
  }
  const missing = $("sc-missing");
  missing.replaceChildren();
  if (!r.missing.length) return;
  missing.append(
    element("h3", "Pages only in the earlier report"),
    element(
      "p",
      "A missing row can fall outside Google’s top results. Check the exact URL before counting a loss.",
    ),
  );
  for (const row of r.missing.slice(0, pendingVisible)) {
    const line = element("div", "");
    line.className = "sc-line";
    line.append(
      element(
        "span",
        row.page + " · " + format(row.previous.clicks) + " earlier clicks",
      ),
      action("Check this page", async (e) => {
        const button = e.currentTarget;
        button.disabled = true;
        const version = generation;
        try {
          const latest = await session
            .reports(controller.signal)
            .exact(r.site, r.dates.after, row.page);
          if (version !== generation || report !== r) return;
          r.missing = r.missing.filter((x) => x !== row);
          if (latest.clicks < row.previous.clicks) {
            r.declines.push({
              ...row,
              latest,
              lost: row.previous.clicks - latest.clicks,
            });
            r.declines.sort((a, b) => b.lost - a.lost);
            say("Page decline confirmed.");
          } else say("Google reported no click decline for this page.");
          draw();
        } catch (e) {
          if (version === generation || e.message.includes("session expired"))
            handleError(e);
        } finally {
          button.disabled = false;
        }
      }),
    );
    missing.append(line);
  }
  if (pendingVisible < r.missing.length)
    missing.append(
      action("Show more earlier pages", () => {
        pendingVisible += 10;
        draw();
      }),
    );
}
function openDraft(report, row) {
  const id = JSON.stringify([
    report.site,
    row.page,
    report.dates.after.startDate,
    report.dates.after.endDate,
  ]);
  const next = {
    id,
    page: row.page,
    body: revisionBrief(report.site, report.dates, row),
  };
  chooseDraft(next);
}
