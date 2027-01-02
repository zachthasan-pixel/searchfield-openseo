// Uptime monitor for searchfieldseo.com. Runs every five minutes, sends nothing,
// and shows the results on its own page. No secrets, no visitor data.
const SITE = "https://searchfieldseo.com";
const PAY = "https://buy.stripe.com/3cI9AVb4KeHPbmnbaqcQU00";
const RUN_GAP = 5 * 60_000;
const STALE = 16 * 60_000;
const KEEP_DAYS = 90;
const KEEP_INCIDENTS = 20;
const MAX_BYTES = 500_000;

// `hourly` checks run once an hour; the rest run every time.
export const CHECKS = [
  { name: "Home page", path: "/", has: [PAY, "SearchfieldSEO</title>"] },
  { name: "Audit page and Buy button", path: "/seo-audit.html", has: [PAY, "Written SEO audit"] },
  { name: "Free homepage check page", path: "/homepage-check.html", has: ['id="check-form"'] },
  { name: "Guides", path: "/guides.html", has: ["SEO guides"] },
  { name: "Sitemap", path: "/sitemap.xml", has: ["<urlset", "/seo-audit.html"] },
  { name: "Missing-page handling", path: "/monitor-no-such-page", status: 404 },
  { name: "Free homepage check tool", path: "/api/check?url=https%3A%2F%2Fexample.com", has: ['"html"'], hourly: true },
  { name: "Google ownership file", path: "/google5e74cb54edff08bf.html", has: ["google-site-verification"], hourly: true },
  // Stripe sends the same page for live and switched-off links, so this only
  // shows that Stripe answers, not that the link still takes payments.
  { name: "Stripe checkout reachable", url: PAY, hourly: true },
];

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// Reads at most MAX_BYTES, then drops the rest of the download.
async function read(response) {
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    const part = value.subarray(0, MAX_BYTES - size);
    text += decoder.decode(part, { stream: true });
    size += part.length;
    if (size >= MAX_BYTES) {
      await reader.cancel();
      break;
    }
  }
  return text + decoder.decode();
}

async function attempt(check, fetcher) {
  const url = new URL(check.url ?? SITE + check.path);
  if (!check.url) url.searchParams.set("monitor", Date.now());
  const began = Date.now();
  try {
    const response = await fetcher(url.href, {
      headers: { "user-agent": "SearchfieldSEO-monitor", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(10_000),
    });
    const expected = check.status ?? 200;
    if (response.status !== expected || !check.has) {
      await response.body?.cancel();
      const ms = Date.now() - began;
      return response.status === expected ? { ok: true, ms } : { ok: false, ms, detail: `Answered ${response.status} instead of ${expected}` };
    }
    const body = await read(response);
    const ms = Date.now() - began;
    return check.has.some((text) => !body.includes(text)) ? { ok: false, ms, detail: "Loaded, but expected content is missing" } : { ok: true, ms };
  } catch (error) {
    return { ok: false, ms: Date.now() - began, detail: error?.name === "TimeoutError" ? "No answer within 10 seconds" : "Could not connect" };
  }
}

// One blip is not an outage: a failure only counts if a second try also fails.
async function probe(check, fetcher, pause) {
  const first = await attempt(check, fetcher);
  if (first.ok) return first;
  await wait(pause);
  return attempt(check, fetcher);
}

// Every statement here is safe to repeat, so a brief database fault is retried.
async function query(statement, pause) {
  for (let tries = 1; ; tries++) {
    try {
      return await statement.run();
    } catch (error) {
      if (tries === 3) throw error;
      await wait(pause);
    }
  }
}

const EMPTY = { last: 0, slot: 0, hourly: 0, checks: {}, days: [], incidents: [] };
const load = async (env, pause) => {
  const { results } = await query(env.DB.prepare("SELECT slot, json FROM monitor WHERE id = 1"), pause);
  return results[0] && { slot: results[0].slot, state: JSON.parse(results[0].json) };
};

// `slot` is the time the timer meant to run, which identifies the round.
// Returns null when this round is a repeat or a newer one has taken over.
export async function run(env, slot, { fetcher = fetch, pause = 15_000, clock = Date.now } = {}) {
  const claim = crypto.randomUUID();
  const row = await load(env, pause / 15);
  if (row && row.slot >= slot) return null;
  await query(env.DB.prepare(
    "INSERT INTO monitor (id, slot, json) VALUES (1, ?1, ?2) ON CONFLICT (id) DO UPDATE SET slot = ?1, json = json_set(json, '$.claim', ?3) WHERE slot < ?1",
  ).bind(slot, JSON.stringify({ ...EMPTY, claim }), claim), pause / 15);
  const mine = await load(env, pause / 15);
  if (mine.slot !== slot || mine.state.claim !== claim) return null;
  // Use what was saved at the moment of the claim: an older round may have
  // finished between the first read and the claim.
  const before = mine.state;

  const hourly = slot - before.hourly >= 60 * 60_000;
  const due = CHECKS.filter((check) => !check.hourly || hourly || before.checks[check.name]?.ok === false);
  const results = await Promise.all(due.map((check) => probe(check, fetcher, pause)));
  const now = clock();

  const checks = {};
  for (const { name } of CHECKS) if (before.checks[name]) checks[name] = before.checks[name];
  let incidents = [...before.incidents];
  // Two or more missed rounds means the site went unwatched; say so.
  if (before.slot && slot - before.slot > 2 * RUN_GAP) {
    incidents.unshift({ name: "Monitor", detail: "Checks did not run, so the site was not watched", started: before.slot + RUN_GAP, ended: now });
  }
  due.forEach(({ name }, i) => {
    const { ok, ms, detail } = results[i];
    const open = incidents.some((item) => item.name === name && !item.ended);
    if (!ok && !open) incidents.unshift({ name, detail, started: now });
    if (ok && open) incidents = incidents.map((item) => (item.name === name && !item.ended ? { ...item, ended: now } : item));
    checks[name] = { ok, ms, at: now, ...(detail && { detail }) };
  });
  const cutoff = now - KEEP_DAYS * 86_400_000;
  const resolved = incidents.filter((item) => item.ended > cutoff).sort((a, b) => b.ended - a.ended).slice(0, KEEP_INCIDENTS);
  incidents = [...incidents.filter((item) => !item.ended), ...resolved];

  const good = Object.values(checks).every((check) => check.ok) ? 1 : 0;
  const day = new Date(slot).toISOString().slice(0, 10);
  const today = before.days.find((d) => d.day === day) ?? { day, runs: 0, good: 0 };
  const days = [{ day, runs: today.runs + 1, good: today.good + good }, ...before.days.filter((d) => d.day !== day)].slice(0, KEEP_DAYS);

  const state = { last: now, slot, hourly: hourly ? slot : before.hourly, checks, days, incidents, claim };
  // Saves only if no newer round has started since.
  const saved = await query(env.DB.prepare(
    "UPDATE monitor SET json = ?1 WHERE id = 1 AND slot = ?2 AND json_extract(json, '$.claim') = ?3 RETURNING slot",
  ).bind(JSON.stringify(state), slot, claim), pause / 15);
  return saved.results.length ? state : null;
}

export async function summary(env, now = Date.now()) {
  const { last, checks, days, incidents } = (await load(env, 200))?.state ?? EMPTY;
  const failing = Object.entries(checks).filter(([, check]) => !check.ok).map(([name]) => name);
  const status = !last || now - last > STALE ? "stale" : failing.length ? "problem" : "ok";
  return { status, last, failing, checks, days, incidents };
}

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const time = (ms) => `<time datetime="${new Date(ms).toISOString()}">${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC</time>`;

export function page(data) {
  const title = { ok: "Everything is working", problem: "Something is wrong", stale: "Checks have stopped" }[data.status];
  const runs = data.days.reduce((sum, d) => sum + d.runs, 0);
  const good = data.days.reduce((sum, d) => sum + d.good, 0);
  const share = runs ? (Math.floor((good / runs) * 10_000) / 100).toFixed(2) : "0.00";
  const rows = CHECKS.filter(({ name }) => data.checks[name]).map(({ name }) => {
    const c = data.checks[name];
    return `<tr><td>${esc(name)}</td><td class="${c.ok ? "ok" : "bad"}">${c.ok ? "Working" : esc(c.detail)}</td><td>${c.ms} ms</td><td>${time(c.at)}</td></tr>`;
  }).join("");
  const past = data.incidents.map((i) =>
    `<li><strong>${esc(i.name)}</strong>: ${esc(i.detail)}. ${time(i.started)} to ${i.ended ? time(i.ended) : "now"}</li>`).join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta http-equiv="refresh" content="300"><title>${title} · SearchfieldSEO monitor</title><style>
:root{color-scheme:light dark;--ok:light-dark(#17683f,#6fd39f);--bad:light-dark(#a92318,#ff9b8f)}
body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2.5rem auto;padding:0 1rem}
h1{margin:0;font-size:1.9rem}h2{font-size:1.1rem;margin:2rem 0 .5rem}.ok{color:var(--ok)}.bad{color:var(--bad)}
.wrap{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:.5rem .75rem .5rem 0;border-bottom:1px solid #8884}
</style></head><body><h1 class="${data.status === "ok" ? "ok" : "bad"}">${title}</h1>
<p>${data.last ? `searchfieldseo.com was last checked ${time(data.last)}.` : "No checks have run yet."} Checks run every five minutes.</p>
<p>${share}% of ${runs} check rounds passed over ${data.days.length} day${data.days.length === 1 ? "" : "s"}.</p>
<h2>Checks</h2><div class="wrap"><table><thead><tr><th>What</th><th>Result</th><th>Speed</th><th>Checked</th></tr></thead><tbody>${rows}</tbody></table></div>
<h2>Problems</h2>${past ? `<ul>${past}</ul>` : "<p>None recorded.</p>"}
<script>for(const t of document.querySelectorAll("time"))t.textContent=new Date(t.dateTime).toLocaleString([],{dateStyle:"medium",timeStyle:"short"})</script>
</body></html>`;
}

export default {
  async scheduled(controller, env) {
    await run(env, controller.scheduledTime);
  },
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405 });
    if (pathname !== "/" && pathname !== "/status.json") return new Response("Not found", { status: 404 });
    const json = pathname === "/status.json";
    const headers = {
      "content-type": json ? "application/json" : "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex",
      "x-content-type-options": "nosniff",
    };
    try {
      const data = await summary(env);
      return new Response(json ? JSON.stringify(data) : page(data), { headers });
    } catch {
      const text = "The monitor cannot read its records right now, so the site's status is unknown. Try again in a few minutes.";
      return new Response(json ? JSON.stringify({ status: "unknown", detail: text }) : text, {
        status: 503,
        headers: { ...headers, "content-type": json ? "application/json" : "text/plain; charset=utf-8" },
      });
    }
  },
};
