import assert from "node:assert/strict";
import {
  googleReports,
  hostedClientId,
  periods,
  pacificDate,
  pageChanges,
  revisionBrief,
  validClientId,
} from "../dist/assets/search-console.mjs";

assert.equal(pacificDate(new Date("2026-12-01T05:00:00Z")), "2026-11-30");
const ranges = periods("2024-03-03", 7);
assert.deepEqual(ranges, {
  before: { startDate: "2024-02-19", endDate: "2024-02-25" },
  after: { startDate: "2024-02-26", endDate: "2024-03-03" },
});
assert.equal(validClientId("invalid"), false);
const hostedId = hostedClientId("https://searchfieldseo.com");
assert.ok(validClientId(hostedId));
assert.equal(hostedClientId("https://searchfield-seo-studio.breezy-gnat-9251.chatgpt.site"), hostedId);
for (const other of ["https://example.org", "http://searchfieldseo.com", "https://searchfieldseo.com.example.org"])
  assert.equal(hostedClientId(other), "");
function row(url, clicks, impressions, position) {
  return { keys: [url], clicks, impressions, position };
}
const before = [
  row("https://example.org/a", 15, 300, 6),
  row("https://example.org/b", 30, 200, 5),
  row("https://example.org/c", 10, 90, 12),
];
const after = [
  row("https://example.org/a", 6, 200, 8),
  row("https://example.org/c", 12, 110, 11),
];
const changes = pageChanges(before, after);
assert.equal(changes.declines.length, 1);
assert.equal(changes.declines[0].lost, 9);
assert.equal(changes.missing[0].page, "https://example.org/b");
const brief = revisionBrief(
  "sc-domain:example.org",
  ranges,
  changes.declines[0],
);
assert.match(brief, /9 \(60.0%\)/);
assert.match(brief, /2024-02-26 to 2024-03-03/);
const site = "sc-domain:example.org",
  calls = [];
const source = googleReports("test-only", undefined, async (url, options) => {
  assert.equal(options.headers.Authorization, "Bearer test-only");
  assert.equal(options.credentials, "omit");
  if (!options.body)
    return Response.json({
      siteEntry: [
        { siteUrl: site, permissionLevel: "siteOwner" },
        { siteUrl: "other", permissionLevel: "siteUnverifiedUser" },
      ],
    });
  assert.ok(url.endsWith("sc-domain%3Aexample.org/searchAnalytics/query"));
  const q = JSON.parse(options.body);
  calls.push(q);
  if (q.dimensions?.[0] === "date")
    return Response.json({ metadata: { first_incomplete_date: "2024-03-04" } });
  if (!q.dimensions) return Response.json({});
  return Response.json({
    rows: q.startRow === 0 ? Array(25000).fill(before[0]) : [before[1]],
  });
});
assert.deepEqual(await source.sites(), [site]);
assert.equal(await source.finalDay(site), "2024-03-03");
assert.equal((await source.pages(site, ranges.after)).length, 25001);
assert.equal(
  (await source.exact(site, ranges.after, changes.missing[0].page)).clicks,
  0,
);
assert.equal(
  calls.at(-1).dimensionFilterGroups[0].filters[0].operator,
  "equals",
);
assert.deepEqual(
  calls.filter((x) => x.dimensions?.includes("page")).map((x) => x.startRow),
  [0, 25000],
);
const denied = googleReports("test-only", undefined, async () =>
  Response.json({}, { status: 401 }),
);
await assert.rejects(denied.sites(), /expired/);
console.log(
  "Passed Search Console periods, pagination, report limits, click comparisons, brief evidence and auth errors.",
);
