import { $, say, element, action } from "./report-elements.mjs";
import { googleSession } from "./google-session.mjs";
import { briefEditor } from "./brief-editor.mjs";
import {
  maxSites,
  counted,
  loadEdition,
  evidenceText,
  assignment,
  weeklyPeriods,
  classify,
  shortlist,
} from "./weekly-shortlist.mjs";
import { pacificDate, shift } from "./search-console.mjs";

const edit = briefEditor(site => session.forProperty(site), () => session.disconnect(false)),
  results = $("weekly-results"),
  form = $("weekly-form");
let controller = new AbortController(),
  edition,
  example = false;
const rows = (...args) =>
  args.map(([term, impressions, clicks]) => ({
    keys: [term],
    impressions,
    clicks,
  }));
const sampleQueries = [
  rows(
    ["how to publish a field guide", 240, 8],
    ["field guide publishing checklist", 95, 1],
  ),
  rows(
    ["community garden handbook", 144, 1],
    ["garden planning handbook", 63, 0],
  ),
  rows(
    ["public economics reading list", 41, 0],
    ["economics books for students", 19, 1],
  ),
];
function demo() {
  stop();
  example = true;
  const dates = weeklyPeriods(shift(pacificDate(), -3));
  const sites = [
    "https://press.example/",
    "https://garden.example/",
    "https://teaching.example/",
  ];
  const sample = [
    [sites[0], "field-guide", 21, 430, 8.5, 39, 440, 6.2],
    [sites[1], "handbook", 1, 310, 6.1, 1, 260, 6.5],
    [sites[2], "reading-list", 1, 67, 12.4, null, 0, null],
  ];
  const cards = sample.map(
    ([site, path, clicks, impressions, position, old, oi, op]) =>
      classify(
        site,
        site + path,
        { clicks, impressions, position },
        old === null ? null : { clicks: old, impressions: oi, position: op },
      ),
  );
  edition = {
    dates,
    cards: shortlist(cards),
    coverage: sites.map((site, i) => ({
      site,
      recent: 1,
      previous: i === 2 ? 0 : 1,
      unconfirmed: 0,
    })),
    failed: [],
  };
  render();
  say(
    "Sample shortlist loaded. All sample properties and figures are illustrative.",
  );
}
function stop() {
  controller.abort();
  controller = new AbortController();
  edition = null;
  example = false;
  results.hidden = true;
  $("weekly-cards").replaceChildren();
}
function available(sites) {
  stop();
  const box = $("weekly-sites");
  box.replaceChildren();
  for (const [i, site] of sites.entries()) {
    const label = document.createElement("label"),
      input = document.createElement("input");
    input.type = "checkbox";
    input.value = site;
    input.checked = i < maxSites;
    label.append(input, document.createTextNode(site));
    box.append(label);
  }
  form.hidden = false;
  say("Select the properties for this edition, then build your shortlist.");
}
const session = googleSession(available, () => {
  stop();
  form.hidden = true;
  $("weekly-sites").replaceChildren();
});
$("weekly-example").onclick = demo;
form.onchange = () => {
  stop();
  say(
    "Property selection changed. Build your shortlist to refresh the results.",
  );
};
form.onsubmit = async (e) => {
  e.preventDefault();
  stop();
  const sites = Array.from(
    form.querySelectorAll("input:checked"),
    (i) => i.value,
  );
  if (!sites.length || sites.length > maxSites) {
    say("Choose one to " + maxSites + " properties.");
    return;
  }
  const signal = controller.signal;
  say(
    "Comparing finalized Google Search data for " +
      sites.length +
      " " +
      (sites.length === 1 ? "property" : "properties") +
      "…",
  );
  try {
    const data = await loadEdition(session.reports(signal), sites);
    if (signal.aborted) return;
    edition = data;
    render();
    say("Weekly shortlist loaded.");
  } catch (err) {
    if (!signal.aborted || err.status === 401) handle(err);
  }
};
function handle(error) {
  if (error.name === "AbortError") return;
  if (error.status === 401) session.disconnect(false);
  say(error.message);
}
function hostname(value) {
  try {
    return new URL(value).host;
  } catch {
    return value.replace(/^sc-domain:/, "");
  }
}
function pageTitle(url) {
  const path = new URL(url).pathname.split("/").filter(Boolean).pop();
  if (!path) return "Homepage";
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {}
  return decoded.replace(/\.html?$/i, "").replace(/[-_]+/g, " ");
}
function metric(name, value) {
  const pair = element("div", "");
  pair.append(element("dt", name), element("dd", value));
  return pair;
}
function coverage() {
  const wrapper = $("weekly-coverage"),
    list = element("ul", "");
  wrapper.replaceChildren();
  const details = element("details", ""),
    summary = element(
      "summary",
      "Property coverage · " +
        edition.coverage.length +
        " loaded" +
        (edition.failed.length
          ? " · " + edition.failed.length + " unavailable"
          : ""),
    );
  for (const r of edition.coverage)
    list.append(
      element(
        "li",
        hostname(r.site) +
          " — " +
          r.recent.toLocaleString() +
          " recent page rows, " +
          r.previous.toLocaleString() +
          " earlier" +
          (r.unconfirmed
            ? "; " + r.unconfirmed + " earlier-only URLs unconfirmed"
            : "") +
          ".",
      ),
    );
  for (const r of edition.failed)
    list.append(element("li", hostname(r.site) + " — " + r.reason));
  details.open = edition.failed.length > 0;
  details.append(summary, list);
  wrapper.append(details);
}
function render() {
  results.hidden = false;
  $("weekly-source").textContent = example
    ? "SAMPLE EDITION"
    : "GOOGLE SEARCH CONSOLE";
  const { before, after } = edition.dates;
  $("weekly-period").textContent =
    "Edition ending " +
    after.endDate +
    " · " +
    after.startDate +
    " to " +
    after.endDate +
    ", compared with " +
    before.startDate +
    " to " +
    before.endDate +
    " (Pacific time).";
  coverage();
  const stack = $("weekly-cards");
  stack.replaceChildren();
  if (!edition.cards.length) {
    stack.append(
      element(
        "p",
        "No pages met this week’s selection rules. Check property coverage and revisit next week.",
      ),
    );
    return;
  }
  for (const item of edition.cards) stack.append(card(item));
}
function card(item) {
  const article = element("article", ""),
    tag = element("span", item.label),
    host = element("p", hostname(item.site)),
    metricList = element("dl", "");
  article.className = "weekly-card";
  article.dataset.kind = item.kind;
  tag.className = "weekly-action";
  host.className = "weekly-host";
  const title = element("h3", pageTitle(item.page)),
    link = element("a", item.page);
  link.href = item.page;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.className = "weekly-url";
  const a = item.latest;
  metricList.append(
    metric("Clicks", a.clicks.toLocaleString()),
    metric("Impressions", a.impressions.toLocaleString()),
    metric(
      "Avg. position",
      a.impressions && a.position != null ? a.position.toFixed(1) : "—",
    ),
  );
  const copy = element("p", item.task),
    reason = element("p", evidenceText(item));
  reason.className = "weekly-reason";
  const details = element("details", ""),
    summary = element("summary", "View search queries"),
    evidence = element("div", "");
  details.append(summary, evidence);
  const signal = controller.signal,
    editionAtOpen = edition,
    isSample = example;
  let data, pending;
  async function readQueries() {
    if (data) return data;
    if (pending) return pending;
    evidence.replaceChildren(element("p", "Loading query evidence…"));
    pending = (async () => {
      const values = isSample
        ? sampleQueries[
            ["press.example", "garden.example", "teaching.example"].indexOf(
              hostname(item.site),
            )
          ]
        : await session
            .reports(signal)
            .pageQueries(item.site, editionAtOpen.dates.after, item.page);
      if (signal.aborted) return;
      data = values;
      evidence.replaceChildren();
      if (data.length) {
        const list = element("ul", "");
        for (const row of data)
          list.append(
            element(
              "li",
              row.keys[0] +
                " · " +
                counted(row.impressions, "impression") +
                " · " +
                counted(row.clicks, "click"),
            ),
          );
        evidence.append(
          element(
            "p",
            isSample
              ? "Illustrative queries"
              : "Up to five queries by impressions among Google’s top 25 returned rows.",
          ),
          list,
        );
      } else
        evidence.append(
          element(
            "p",
            "Google returned no query rows for this page and period.",
          ),
        );
      return data;
    })()
      .catch((e) => {
        if (!signal.aborted) {
          evidence.replaceChildren(
            element("p", "Could not retrieve query evidence. Reopen to retry."),
          );
          handle(e);
        }
        return undefined;
      })
      .finally(() => {
        pending = null;
      });
    return pending;
  }
  details.ontoggle = () => {
    if (details.open) readQueries();
  };
  const create = action(
    item.kind === "watch"
      ? "Create monitoring brief"
      : "Create editorial brief",
    async () => {
      create.disabled = true;
      try {
        const queries = await readQueries();
        if (signal.aborted) return;
        edit({
          id: JSON.stringify([
            "weekly",
            isSample ? "sample" : "live",
            item.site,
            item.page,
            editionAtOpen.dates.after.endDate,
          ]),
          page: (isSample ? "Sample · " : "") + item.page,
          queryEvidence: isSample ? [] : (queries || []).map(q => q.keys[0]),
          body: assignment(item, editionAtOpen, queries, isSample),
        });
      } finally {
        create.disabled = false;
      }
    },
  );
  create.className = "btn dark";
  const headline = element("div", "");
  headline.className = "weekly-card-head";
  headline.append(host, tag);
  article.append(
    headline,
    title,
    isSample ? element("span", item.page) : link,
    metricList,
    reason,
    copy,
    details,
    create,
  );
  return article;
}
