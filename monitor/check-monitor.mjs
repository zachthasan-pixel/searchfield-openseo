// Runs the monitor against an in-memory database and a pretend site.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { CHECKS, page, run, summary } from "./worker.mjs";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
const prepare = (sql, args = []) => ({
  bind: (...values) => prepare(sql, values),
  first: async () => db.prepare(sql).get(...args) ?? null,
  all: () => ({ results: db.prepare(sql).all(...args) }),
});
const env = { DB: { prepare, batch: async (list) => list.map((s) => s.all()) } };

let down = null;
let calls = 0;
const site = async (href) => {
  calls++;
  const url = new URL(href);
  const check = CHECKS.find((c) => (c.url ? c.url === href : new URL("https://x" + c.path).pathname === url.pathname));
  const fault = down?.(check);
  if (fault instanceof Error) throw fault;
  return fault ?? new Response((check.has ?? []).join(" "), { status: check.status ?? 200 });
};
let now = Date.UTC(2027, 0, 3, 0, 0);
const tick = (minutes = 5) => run(env, (now += minutes * 60_000), site, 0);

assert.equal((await summary(env, now)).status, "stale");
await tick();
assert.equal(calls, CHECKS.length);
assert.equal((await summary(env, now)).status, "ok");
calls = 0; await tick();
assert.equal(calls, CHECKS.filter((c) => !c.hourly).length, "hourly checks wait");

// One failed try that then recovers is not an incident.
let once = true;
down = (c) => c.name === "Home page" && once ? ((once = false), new Response("", { status: 500 })) : null;
await tick();
assert.equal((await summary(env, now)).incidents.length, 0);

// A real outage opens one incident, stays one, then closes.
down = (c) => (c.name === "Home page" ? new Response("", { status: 503 }) : null);
await tick(); await tick();
let s = await summary(env, now);
assert.equal(s.status, "problem");
assert.equal(s.incidents.length, 1);
assert.equal(s.incidents[0].detail, "Answered 503 instead of 200");
assert.match(page(s), /Something is wrong/);
down = null; await tick();
s = await summary(env, now);
assert.equal(s.status, "ok"); assert.ok(s.incidents[0].ended);

// A page that loads without its Buy link counts as broken; so does no connection.
down = (c) => (c.name.startsWith("Audit") ? new Response("Written SEO audit") : c.name === "Guides" ? new Error("x") : null);
await tick();
assert.deepEqual((await summary(env, now)).failing.sort(), ["Audit page and Buy button", "Guides"]);
down = null; await tick();

// A failed hourly check is retried every round until it recovers.
down = (c) => (c.name.startsWith("Stripe") ? new Response("", { status: 500 }) : null);
for (let i = 0; i < 12; i++) await tick();
assert.deepEqual((await summary(env, now)).failing, ["Stripe payment page"]);
down = null; await tick();
assert.equal((await summary(env, now)).status, "ok");

// Silence shows as stale, and the gap is recorded when checks return.
assert.equal((await summary(env, now + 20 * 60_000)).status, "stale");
await tick(40);
s = await summary(env, now);
assert.equal(s.incidents[0].name, "Monitor");
assert.ok(!page({ ...s, incidents: [{ name: "<b>", detail: "x", started: 1 }] }).includes("<b>"));
console.log("monitor checks passed");
