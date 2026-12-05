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
    put: async (key, value) => void items.set(key, value),
    delete: async (key) => void items.delete(key),
    list: async ({ prefix }) => ({
      objects: [...items.keys()]
        .filter((key) => key.startsWith(prefix))
        .map((key) => ({ key })),
      truncated: false,
    }),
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
const marks = () => [...capped.RELEASES.items.keys()];
assert.equal(marks().length, 3);
for (const key of marks())
  assert.match(key, /^limits\/\d{4}-\d\d-\d\d\/[0-9a-f]{24}\/[0-9a-f-]{36}$/);
assert.ok(!/ann|bob|cy/.test(marks().join()));
// A rejected request is not counted, and a missing or failing store refuses the call.
await revision(request({ page, queries: [] }), capped, blocked);
assert.equal(marks().length, 3);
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
      put: async () => {},
      list: async () => {
        throw Error("down");
      },
    },
  },
  blocked,
);
assert.equal((await broken.json()).code, "limit_unavailable");
// Requests arriving together never pass the cap, and a refused burst leaves no markers.
const burst = { ...capped, RELEASES: bucket(), REVISION_DAILY_LIMIT: "50" };
openai = 0;
const together = await Promise.all(
  Array.from({ length: 6 }, () => revision(as("dee"), burst, counted)),
);
assert.ok(together.filter((res) => res.status === 200).length <= 2);
assert.ok(openai <= 2);
const kept = burst.RELEASES.items.size;
assert.equal(kept, openai);
for (let n = kept; n < 2; n++)
  assert.equal((await revision(as("dee"), burst, counted)).status, 200);
assert.equal((await revision(as("dee"), burst, counted)).status, 429);
assert.equal(burst.RELEASES.items.size, 2);
assert.equal(openai, 2);
// Public deployment: no sign-in header, a Turnstile token and a cap per address.
const open = {
  OPENAI_API_KEY: "test-only",
  RELEASES: bucket(),
  SUGGESTIONS: "public",
  TURNSTILE_SITE_KEY: "site-key",
  TURNSTILE_SECRET: "test-secret",
  REVISION_USER_DAILY_LIMIT: "1",
};
const from = (address, token) => {
  const req = request({
    page,
    queries: [q],
    passage: original,
    ...(token ? { token } : {}),
  });
  req.headers.set("cf-connecting-ip", address);
  req.headers.set("oai-authenticated-user-id", "forged");
  return req;
};
const checks = [];
const turnstile = async (endpoint, options) => {
  if (!endpoint.includes("siteverify")) return upstream(endpoint, options);
  const sent = JSON.parse(options.body);
  checks.push(sent);
  return Response.json({ success: sent.response === "good" });
};
const info = await (
  await revision(new Request(url), open, blocked)
).json();
assert.equal(info.check, "site-key");
assert.equal((await revision(from("203.0.113.5"), open, blocked)).status, 403);
const bad = await revision(from("203.0.113.5", "bad"), open, turnstile);
assert.equal((await bad.json()).code, "check_failed");
assert.equal(open.RELEASES.items.size, 0);
assert.equal(
  (await revision(from("203.0.113.5", "good"), open, turnstile)).status,
  200,
);
assert.deepEqual(checks.at(-1), {
  secret: "test-secret",
  response: "good",
  remoteip: "203.0.113.5",
});
// The forged sign-in header is ignored: the same address is capped, another is not.
assert.equal(
  (await revision(from("203.0.113.5", "good"), open, turnstile)).status,
  429,
);
assert.equal(
  (await revision(from("203.0.113.9", "good"), open, turnstile)).status,
  200,
);
const unset = await revision(
  from("203.0.113.5", "good"),
  { ...open, TURNSTILE_SECRET: "" },
  blocked,
);
assert.equal((await unset.json()).code, "check_unavailable");
}
console.log(
  "Verified source extraction, saved and earlier Google evidence, preview output, safe URL fallback, billing errors, daily caps, public visitor checks and cross-origin rejection.",
);
