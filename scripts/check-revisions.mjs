import assert from "node:assert/strict";
import {
  windows,
  targetFor,
  createRevision,
  records,
  refreshRevision,
  assessment,
  saveMeasurement,
} from "../dist/assets/revisions.mjs";
const map = new Map();
const storage = {
  get length() {
    return map.size;
  },
  key: (i) => [...map.keys()][i],
  getItem: (k) => map.get(k) ?? null,
  setItem: (k, v) => map.set(k, v),
};
const site = "https://press.example/",
  page = site + "book",
  target = { site, page };
const edit = "2024-03-01";
const ranges = windows(edit);
assert.deepEqual(ranges, {
  before: { startDate: "2024-02-02", endDate: "2024-02-29" },
  after: { startDate: "2024-03-02", endDate: "2024-03-29" },
});
assert.throws(() => windows("2026-02-30"));
assert.deepEqual(
  targetFor({ id: JSON.stringify([site, page, "x", "y"]) }),
  target,
);
assert.deepEqual(
  targetFor({ id: JSON.stringify(["weekly", "live", site, page, "x"]) }),
  target,
);
assert.equal(
  targetFor({ id: JSON.stringify(["weekly", "sample", site, page, "x"]) }),
  null,
);
assert.equal(
  targetFor({
    id: JSON.stringify([
      "sc-domain:example.com",
      "https://notexample.com/test",
      "x",
      "y",
    ]),
  }),
  null,
);
const record = createRevision(
  target,
  edit,
  "Changed the introduction.",
  storage,
  "2024-03-02",
);
assert.throws(
  () => createRevision(target, edit, "A duplicate", storage, "2024-03-02"),
  /already/,
);
assert.throws(
  () => createRevision(target, "2027-01-01", "X", storage, "2024-03-02"),
  /earlier/,
);
let exact = [],
  queries = [];
const api = {
  exact: async (s, r, p) => {
    assert.equal(s, site);
    assert.equal(p, page);
    exact.push(r);
    return { clicks: 12, impressions: 160, position: 7.2 };
  },
  pageQueries: async (s, r, p) => {
    assert.equal(p, page);
    queries.push(r);
    return [{ keys: ["book"], clicks: 4, impressions: 67 }];
  },
};
const save = (r, f, s) => saveMeasurement(r, f, s, storage);
await refreshRevision(api, record, save, "2024-02-26");
assert.equal(records(storage)[0].before.through, "2024-02-26");
await refreshRevision(api, records(storage)[0], save, "2024-03-28");
assert.equal(records(storage)[0].before.through, "2024-02-29");
assert.equal(records(storage)[0].after, undefined);
await refreshRevision(api, records(storage)[0], save, "2024-03-29");
const complete = records(storage)[0];
assert.deepEqual(exact, [
  { startDate: "2024-02-02", endDate: "2024-02-26" },
  ranges.before,
  ranges.after,
]);
assert.deepEqual(exact, queries);
assert.match(assessment(complete), /held steady/);
assert.match(
  assessment({ ...complete, after: { totals: { clicks: 0, impressions: 0 } } }),
  /too little/,
);
assert.match(
  assessment({
    ...complete,
    after: { totals: { clicks: 2, impressions: 80 } },
  }),
  /Low traffic/,
);
await refreshRevision(api, complete, save, "2024-04-04");
assert.equal(exact.length, 3);
console.log(
  "Verified date windows, legacy and sample briefs, duplicate edits, partial data, comparison timing, query snapshots and low-volume flags.",
);
