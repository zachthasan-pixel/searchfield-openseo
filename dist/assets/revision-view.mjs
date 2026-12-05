import { element } from "./report-elements.mjs";
import { assessment, windows } from "./revisions.mjs";

const count = (value) => value.toLocaleString();
const signed = (value) => (value > 0 ? "+" : "") + count(value);
const asRange = (r) => r.startDate + " – " + r.endDate;

function metrics(totals) {
  if (!totals) return ["—", "—", "—", "—"];
  return [
    count(totals.clicks),
    count(totals.impressions),
    totals.impressions
      ? ((100 * totals.clicks) / totals.impressions).toFixed(1) + "%"
      : "—",
    totals.impressions && Number.isFinite(totals.position)
      ? totals.position.toFixed(1)
      : "—",
  ];
}
export function queryList(snap) {
  if (!snap) return element("p", "Waiting for Google data.");
  if (!snap.queries.length)
    return element(
      "p",
      "Google returned no query rows for this page and period.",
    );
  const list = element("ul", "");
  for (const row of snap.queries) {
    list.append(
      element(
        "li",
        row.keys[0] +
          " · " +
          count(row.impressions) +
          (row.impressions === 1 ? " impression · " : " impressions · ") +
          count(row.clicks) +
          (row.clicks === 1 ? " click" : " clicks"),
      ),
    );
  }
  return list;
}
export function baselineView(snap, range) {
  const box = element("section", "");
  if (!snap) {
    box.append(
      element("p", "This baseline does not yet have any finalized days."),
    );
    return box;
  }
  const r = snap.totals;
  box.className = "rv-baseline-box";
  box.append(
    element(
      "h4",
      snap.through === range.endDate
        ? "Pre-edit baseline"
        : "Partial pre-edit baseline",
    ),
    element(
      "p",
      asRange({ ...range, endDate: snap.through }) +
        " · Clicks " +
        count(r.clicks) +
        " · Impressions " +
        count(r.impressions),
    ),
    element("h4", "Leading queries"),
    queryList(snap),
  );
  return box;
}
export function revisionCard(record, overlaps) {
  const ranges = windows(record.date),
    card = element("article", "");
  card.className = "weekly-card rv-card";
  const full =
    record.before?.through === ranges.before.endDate &&
    record.after?.through === ranges.after.endDate;
  const badge = element(
    "span",
    full ? "Comparison available" : "Awaiting finalized data",
  );
  badge.className = "weekly-action";
  const head = element("div", "");
  head.className = "weekly-card-head";
  head.append(element("p", "Published " + record.date), badge);
  card.append(head, element("h3", record.page), element("p", record.note));
  if (overlaps)
    card.append(
      element(
        "p",
        "Another recorded edit to this URL falls within the measurement period. Both edits may affect these results.",
      ),
    );
  const table = element("table", "");
  const cap = table.createCaption();
  cap.textContent = "Google Web Search · Pacific time";
  const header = table.createTHead().insertRow();
  for (const text of ["Metric", "Before", "After"]) {
    const th = element("th", text);
    th.scope = "col";
    header.append(th);
  }
  const body = table.createTBody(),
    before = metrics(record.before?.totals),
    after = metrics(record.after?.totals);
  function row(label, left, right) {
    const tr = body.insertRow(),
      th = element("th", label);
    th.scope = "row";
    tr.append(th);
    tr.insertCell().textContent = left;
    tr.insertCell().textContent = right;
  }
  row("Window", asRange(ranges.before), asRange(ranges.after));
  for (const [i, label] of [
    "Clicks",
    "Impressions",
    "CTR",
    "Average position",
  ].entries())
    row(label, before[i], after[i]);
  const wrap = element("div", "");
  wrap.className = "rv-table";
  wrap.append(table);
  card.append(wrap);
  if (record.before && record.before.through < ranges.before.endDate)
    card.append(
      element(
        "p",
        "Baseline so far includes finalized dates through " +
          record.before.through +
          ".",
      ),
    );
  if (full)
    card.append(
      element(
        "p",
        "Click change " +
          signed(record.after.totals.clicks - record.before.totals.clicks) +
          " · Impression change " +
          signed(
            record.after.totals.impressions - record.before.totals.impressions,
          ),
      ),
      element("p", assessment(record)),
    );
  else
    card.append(
      element(
        "p",
        "The full comparison can be loaded once Google finalizes " +
          ranges.after.endDate +
          ".",
      ),
    );
  const details = element("details", "");
  details.append(element("summary", "Leading search queries"));
  for (const [field, title] of [
    ["before", "Before the edit"],
    ["after", "After the edit"],
  ])
    details.append(element("h4", title), queryList(record[field]));
  card.append(details);
  return card;
}
