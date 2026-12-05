import assert from "node:assert/strict";
import { passages, revision } from "../server/revision.mjs";
import { evidence } from "../dist/assets/suggest-revision.mjs";

const page = "https://mapleandpinepress.com/book/black-companies-in-japan";
const site = "https://mapleandpinepress.com/";
const original =
  "The volume explains how employers record working time and how workers document unpaid overtime.";
const q = "japan black companies";
const url = "https://studio.example/api/revision";
const request = (body) =>
  new Request(url, {
    method: "POST",
    headers: {
      Origin: "https://studio.example",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
assert.deepEqual(
  passages(
    "<footer><p>" +
      original +
      "</p></footer><main><p>The subtitle of a book</p><p>" +
      original +
      "</p><p hidden>" +
      original +
      "</p></main>",
  ),
  [original],
);
const saved = {
  id: JSON.stringify(["weekly", "live", site, page, "2026-11-29"]),
  body: "## Search queries\n- japan black companies — 9 impressions, 0 clicks.\n\n## Assignment\nDo the work.",
};
assert.deepEqual(
  (
    await evidence(saved, () => {
      throw Error("Unexpected Google call");
    })
  ).queries,
  [q],
);
const ranges = [];
const decline = {
  id: JSON.stringify([site, page, "2026-11-01", "2026-11-07"]),
  body: "",
};
const prior = await evidence(decline, () => ({
  pageQueries: async (_site, range, exactPage) => {
    assert.equal(exactPage, page);
    ranges.push(range);
    return ranges.length === 1 ? [] : [{ keys: [q] }];
  },
}));
assert.deepEqual(prior.range, {
  startDate: "2026-10-25",
  endDate: "2026-10-31",
});
const calls = [];
const upstream = async (endpoint, options) => {
  calls.push(endpoint);
  if (endpoint === page)
    return new Response("<main><p>" + original + "</p></main>", {
      headers: { "Content-Type": "text/html" },
    });
  assert.equal(endpoint, "https://api.openai.com/v1/responses");
  const body = JSON.parse(options.body);
  assert.deepEqual(JSON.parse(body.input), {
    passages: [original],
    queries: [q],
  });
  assert.equal(body.store, false);
  return Response.json({
    output: [
      {
        content: [
          {
            type: "output_text",
            text: JSON.stringify({
              passage: 0,
              query: 0,
              replacement:
                "This volume shows how working time is recorded and how workers can document unpaid overtime.",
              reason: "The replacement makes the reader’s task explicit.",
            }),
          },
        ],
      },
    ],
  });
};
const bucket = () => {
  const items = new Map();
  return {
    items,
    get: async (key) =>
      items.has(key) ? { text: async () => items.get(key) } : null,
    put: async (key, value) => void items.set(key, value),
  };
};
const env = { OPENAI_API_KEY: "test-only", RELEASES: bucket() };
const success = await revision(request({ page, queries: [q] }), env, upstream);
const result = await success.json();
assert.equal(success.status, 200);
assert.equal(result.before, original);
assert.equal(result.query, q);
assert.notEqual(result.after, original);
assert.equal(calls.length, 2);
const blocked = () => {
  throw Error("Unexpected network call");
};
for (const target of [
  "https://example.org",
  "https://localhost",
  "http://127.0.0.1",
]) {
  const res = await revision(
    request({ page: target, queries: [q] }),
    env,
    blocked,
  );
  assert.equal((await res.json()).code, "passage_required");
}
const noQueries = await revision(request({ page, queries: [] }), env, blocked);
assert.equal(noQueries.status, 422);
const pasted = await revision(
  request({ page, queries: [q], passage: original }),
  env,
  upstream,
);
assert.equal((await pasted.json()).source, "Pasted passage");
const quota = await revision(
  request({ page, queries: [q], passage: original }),
  env,
  async () =>
    Response.json({ error: { code: "insufficient_quota" } }, { status: 429 }),
);
assert.match((await quota.json()).error, /credit/);
const foreign = new Request(url, {
  method: "POST",
  headers: {
    Origin: "https://outside.example",
    "Content-Type": "application/json",
  },
  body: "{}",
});
assert.equal((await revision(foreign, env, blocked)).status, 403);
{
// Daily cap: two per person, three for the site, counted only when OpenAI is called.
const capped = {
  OPENAI_API_KEY: "test-only",
  RELEASES: bucket(),
  REVISION_DAILY_LIMIT: "3",
  REVISION_USER_DAILY_LIMIT: "2",
};
const as = (user) => {
  const req = request({ page, queries: [q], passage: original });
  req.headers.set("oai-authenticated-user-id", user);
  return req;
};
let openai = 0;
const counted = async (endpoint, options) => (openai++, upstream(endpoint, options));
assert.equal((await revision(as("ann"), capped, counted)).status, 200);
assert.equal((await revision(as("ann"), capped, counted)).status, 200);
const personal = await revision(as("ann"), capped, counted);
assert.equal(personal.status, 429);
assert.equal((await personal.json()).code, "daily_limit");
assert.equal((await revision(as("bob"), capped, counted)).status, 200);
const siteCap = await revision(as("cy"), capped, counted);
assert.equal(siteCap.status, 429);
assert.match((await siteCap.json()).error, /SearchfieldSEO has reached/);
assert.equal(openai, 3);
const [saved] = [...capped.RELEASES.items.entries()];
assert.match(saved[0], /^limits\/revisions-\d{4}-\d\d-\d\d$/);
assert.ok(!/ann|bob|cy/.test(saved[1]));
assert.equal(JSON.parse(saved[1]).total, 3);
// A rejected request is not counted, and a missing or failing store refuses the call.
const before = capped.RELEASES.items.get(saved[0]);
await revision(request({ page, queries: [] }), capped, blocked);
assert.equal(capped.RELEASES.items.get(saved[0]), before);
const uncounted = await revision(
  as("ann"),
  { OPENAI_API_KEY: "test-only" },
  blocked,
);
assert.equal(uncounted.status, 503);
const broken = await revision(
  as("ann"),
  {
    OPENAI_API_KEY: "test-only",
    RELEASES: {
      get: async () => {
        throw Error("down");
      },
    },
  },
  blocked,
);
assert.equal((await broken.json()).code, "limit_unavailable");
}
console.log(
  "Verified source extraction, saved and earlier Google evidence, preview output, safe URL fallback, billing errors, daily caps and cross-origin rejection.",
);
