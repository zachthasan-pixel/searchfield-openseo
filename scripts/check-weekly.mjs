import assert from "node:assert/strict";
import {
  weeklyPeriods,
  classify,
  shortlist,
  loadEdition,
  assignment,
} from "../dist/assets/weekly-shortlist.mjs";
import { googleReports } from "../dist/assets/search-console.mjs";

const dates = weeklyPeriods("2026-12-02");
assert.deepEqual(dates, {
  before: { startDate: "2026-10-05", endDate: "2026-11-01" },
  after: { startDate: "2026-11-02", endDate: "2026-11-29" },
});
assert.deepEqual(weeklyPeriods("2026-11-29"), dates);
const page = "https://publisher.example/book",
  other = "https://writer.example/";
const row = (url, clicks, impressions, position) => ({
  keys: [url],
  clicks,
  impressions,
  position,
});
const before = row(page, 20, 430, 6),
  now = row(page, 12, 350, 7);
const loss = classify("publisher", page, now, before);
assert.equal(loss.kind, "decline");
assert.equal(
  classify("publisher", page, row(page, 0, 32, 12), null).kind,
  "watch",
);
assert.equal(classify("publisher", page, row(page, 0, 8, 10), null), null);
assert.equal(classify("publisher", page, row(page, 27, 400, 2), null), null);
const snippet = classify("author", other, row(other, 0, 125, 5));
const answer = classify(
  "third",
  other + "detail",
  row(other + "detail", 1, 120, 14),
);
const watch = classify("publisher", page + "2", row(page + "2", 0, 20, 20));
assert.deepEqual(shortlist([watch, snippet, answer, loss, loss]), [
  loss,
  snippet,
  answer,
]);
const fail = new Error("Unavailable property");
const fake = {
  async finalDay(site) {
    if (site === "unavailable") throw fail;
    return "2026-12-02";
  },
  async pages(site, range) {
    return range === undefined
      ? []
      : range.endDate === dates.after.endDate
        ? [row(other, 0, 125, 5)]
        : [before];
  },
  async exact(site, range, url) {
    assert.equal(url, page);
    return row(page, 13, 350, 7);
  },
};
const edition = await loadEdition(fake, ["reader", "unavailable"]);
assert.deepEqual(
  edition.cards.map((x) => x.kind),
  ["decline", "snippet"],
);
assert.equal(edition.cards[0].weight, 7);
assert.equal(edition.failed[0].site, "unavailable");
assert.match(
  assignment(edition.cards[0], edition, [row("field guide", 2, 59, 4)]),
  /field guide — 59 impressions, 2 clicks/,
);
const disappeared = await loadEdition({
  ...fake,
  pages: async (_, range) => range.endDate === dates.after.endDate ? [] : [before],
  exact: async () => row(page, 0, 0, null),
}, ["reader"]);
assert.equal(disappeared.cards[0].weight, 20);
assert.equal(disappeared.coverage[0].recent, 0);
const unresolved = await loadEdition({
  ...fake,
  pages: async (_, range) => range.endDate === dates.after.endDate ? [] : [before],
  exact: async () => { throw fail; },
}, ["reader"]);
assert.equal(unresolved.coverage[0].unconfirmed, 1);
assert.equal(unresolved.cards.length, 0);
assert.match(assignment(watch, edition, []), /Monitoring brief/);
await assert.rejects(loadEdition(fake, []), /Select between/);
await assert.rejects(
  loadEdition(
    {
      ...fake,
      finalDay: async () => {
        throw Object.assign(Error("expired"), { status: 401 });
      },
    },
    ["reader"],
  ),
  /expired/,
);
const api = googleReports("fixture", undefined, async (url, opts) => {
  const body = JSON.parse(opts.body);
  assert.deepEqual(body.dimensionFilterGroups, [
    { filters: [{ dimension: "page", operator: "equals", expression: page }] },
  ]);
  assert.deepEqual(body.dimensions, ["query"]);
  assert.equal(body.rowLimit, 25);
  return Response.json({ rows: [row("one", 2, 30, 4), row("two", 1, 40, 3)] });
});
assert.equal(
  (await api.pageQueries("sc-domain:publisher.example", dates.after, page))[0]
    .keys[0],
  "two",
);
console.log(
  "Passed weekly date alignment, portfolio ranking, empty baselines, confirmed losses, partial reads and query-backed briefs.",
);
