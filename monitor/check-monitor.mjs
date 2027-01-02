// Runs the monitor against an in-memory database and a pretend site.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker, { CHECKS, page, run, summary } from "./worker.mjs";

const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
let dbFaults = 0;
const prepare = (sql, args = []) => ({
  bind: (...values) => prepare(sql, values),
  run: async () => {
    if (dbFaults > 0) { dbFaults--; throw new Error("database fault"); }
    return { results: db.prepare(sql).all(...args) };
  },
});
const env = { DB: { prepare } };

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
const options = (fetcher = site) => ({ fetcher, pause: 0, clock: () => now });
const tick = (minutes = 5) => run(env, (now += minutes * 60_000), options());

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
assert.deepEqual((await summary(env, now)).failing, ["Stripe checkout reachable"]);
down = null; await tick();
assert.equal((await summary(env, now)).status, "ok");

// Silence shows as stale, and the gap is recorded when checks return.
assert.equal((await summary(env, now + 20 * 60_000)).status, "stale");
await tick(40);
s = await summary(env, now);
assert.equal(s.incidents[0].name, "Monitor");
assert.ok(!page({ ...s, incidents: [{ name: "<b>", detail: "x", started: 1 }] }).includes("<b>"));

// A 15-minute gap is two missed rounds, and is recorded too.
const gaps = async () => (await summary(env, now)).incidents.filter((i) => i.name === "Monitor").length;
await tick(15); assert.equal(await gaps(), 2);
await tick(10); assert.equal(await gaps(), 2, "one missed round is not reported");

// The same slot twice at once counts once and opens one incident.
const runs = async () => (await summary(env, now)).days.reduce((n, d) => n + d.runs, 0);
const count = await runs();
down = (c) => (c.name === "Home page" ? new Response("", { status: 503 }) : null);
now += 5 * 60_000;
const pair = await Promise.all([run(env, now, options()), run(env, now, options())]);
assert.equal(pair.filter(Boolean).length, 1);
assert.equal(await runs(), count + 1);
assert.equal((await summary(env, now)).incidents.filter((i) => !i.ended).length, 1);

// A slow old round cannot overwrite a newer one.
let release; const gate = new Promise((done) => (release = done));
now += 5 * 60_000;
const old = run(env, now, options(async (href) => (await gate, site(href))));
await new Promise((done) => setTimeout(done, 20));
down = null; await tick();
down = () => new Response("", { status: 500 }); release();
assert.equal(await old, null);
assert.equal((await summary(env, now)).status, "ok");
assert.equal(await run(env, now - 300_000, options()), null, "late old slot is ignored");

// Steady rate limiting of the check tool is a failure, not a pass.
down = (c) => (c.name === "Free homepage check tool" ? new Response("", { status: 429 }) : null);
await tick(60);
assert.ok((await summary(env, now)).failing.includes("Free homepage check tool"));
down = null; await tick();

// Brief database faults are retried; lasting ones show as unknown, never as fine.
dbFaults = 2; assert.ok(await tick());
dbFaults = 99; await assert.rejects(tick());
for (const path of ["/", "/status.json"]) {
  const r = await worker.fetch(new Request("https://m.test" + path), env);
  assert.equal(r.status, 503);
  assert.match(await r.text(), /unknown/);
}
dbFaults = 0;
assert.equal((await worker.fetch(new Request("https://m.test/"), env)).status, 200);
assert.equal((await worker.fetch(new Request("https://m.test/", { method: "POST" }), env)).status, 405);

// An older round that saves between a newer round's first read and its claim
// keeps its outage and its count.
const baseRuns = await runs();
const oldSlot = (now += 5 * 60_000);
down = (c) => (c.name === "Guides" ? new Response("", { status: 500 }) : null);
let reached, go;
const atClaim = new Promise((done) => (reached = done));
const resume = new Promise((done) => (go = done));
const held = { DB: { prepare: (sql) => {
  const inner = prepare(sql);
  return sql.startsWith("INSERT") ? { bind: (...v) => ({ run: async () => { reached(); await resume; return inner.bind(...v).run(); } }) } : inner;
} } };
const newer = run(held, oldSlot + 300_000, options());
await atClaim;
assert.ok(await run(env, oldSlot, options()));
now = oldSlot + 300_000; down = null; go();
assert.ok(await newer);
s = await summary(env, now);
assert.equal(await runs(), baseRuns + 2);
assert.ok(s.incidents.some((i) => i.name === "Guides" && i.started === oldSlot && i.ended === now));

// A long outage is still listed after it ends, however many shorter ones came since.
const began = now + 300_000;
for (let i = 0; i < 50; i++) {
  down = (c) => (c.name === "Sitemap" || (i % 2 === 0 && c.name === "Guides") ? new Response("", { status: 500 }) : null);
  await tick();
}
down = null; await tick();
s = await summary(env, now);
assert.ok(s.incidents.some((i) => i.name === "Sitemap" && i.started === began && i.ended === now));
assert.ok(s.incidents.length <= 20);

// Oversized pages are cut off rather than downloaded whole.
let sent = 0, cancelled = false;
const endless = () => new Response(new ReadableStream({
  pull(c) { sent += 100_000; c.enqueue(new Uint8Array(100_000)); },
  cancel() { cancelled = true; },
}));
down = (c) => (c.name === "Guides" ? endless() : null);
await tick();
assert.ok(cancelled && sent <= 1_600_000);
assert.ok((await summary(env, now)).failing.includes("Guides"));
down = null; await tick();

// History stays bounded.
for (let i = 0; i < 100; i++) await tick(24 * 60);
s = await summary(env, now);
assert.equal(s.days.length, 90); assert.ok(s.incidents.length <= 20);
console.log("monitor checks passed");
