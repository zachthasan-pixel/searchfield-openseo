// Uptime monitor for searchfieldseo.com. Runs every five minutes, sends nothing,
// and shows the results on its own page. No secrets, no visitor data.
const SITE = "https://searchfieldseo.com";
const PAY = "https://buy.stripe.com/3cI9AVb4KeHPbmnbaqcQU00";
const RUN_GAP = 5 * 60_000;
const STALE = 16 * 60_000;
const KEEP_DAYS = 90;

// `hourly` checks run once an hour; the rest run every time.
export const CHECKS = [
  { name: "Home page", path: "/", has: [PAY, "SearchfieldSEO</title>"] },
  { name: "Audit page and Buy button", path: "/seo-audit.html", has: [PAY, "Written SEO audit"] },
  { name: "Free homepage check page", path: "/homepage-check.html", has: ['id="check-form"'] },
  { name: "Guides", path: "/guides.html", has: ["SEO guides"] },
  { name: "Sitemap", path: "/sitemap.xml", has: ["<urlset", "/seo-audit.html"] },
  { name: "Missing-page handling", path: "/monitor-no-such-page", status: 404 },
  { name: "Free homepage check tool", path: "/api/check?url=https%3A%2F%2Fexample.com", has: ['"html"'], busy: 429, hourly: true },
  { name: "Google ownership file", path: "/google5e74cb54edff08bf.html", has: ["google-site-verification"], hourly: true },
  { name: "Stripe payment page", url: PAY, hourly: true },
];

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function attempt(check, fetcher) {
  const url = new URL(check.url ?? SITE + check.path);
  if (!check.url) url.searchParams.set("monitor", Date.now());
  const began = Date.now();
  try {
    const response = await fetcher(url.href, {
      headers: { "user-agent": "SearchfieldSEO-monitor", "cache-control": "no-cache" },
      signal: AbortSignal.timeout(10_000),
    });
    const body = await response.text();
    const ms = Date.now() - began;
    if (check.busy && response.status === check.busy) return { ok: true, ms };
    const expected = check.status ?? 200;
    if (response.status !== expected) return { ok: false, ms, detail: `Answered ${response.status} instead of ${expected}` };
    const missing = (check.has ?? []).some((text) => !body.includes(text));
    return missing ? { ok: false, ms, detail: "Loaded, but expected content is missing" } : { ok: true, ms };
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

export async function run(env, now = Date.now(), fetcher = fetch, pause = 15_000) {
  const row = await env.DB.prepare("SELECT json FROM state WHERE id = 1").first();
  const before = row ? JSON.parse(row.json) : { last: 0, hourly: 0, checks: {} };
  // Timers may start a little late, so the hourly mark allows a minute of slack.
  const hourly = now - before.hourly >= 59 * 60_000;
  const due = CHECKS.filter((check) => !check.hourly || hourly || before.checks[check.name]?.ok === false);
  const results = await Promise.all(due.map((check) => probe(check, fetcher, pause)));

  const checks = {};
  for (const { name } of CHECKS) if (before.checks[name]) checks[name] = before.checks[name];
  const writes = [];
  due.forEach((check, i) => {
    const { ok, ms, detail } = results[i];
    const was = before.checks[check.name];
    if (!ok && was?.ok !== false) {
      writes.push(env.DB.prepare("INSERT INTO incidents (name, detail, started) VALUES (?, ?, ?)").bind(check.name, detail, now));
    }
    if (ok && was?.ok === false) {
      writes.push(env.DB.prepare("UPDATE incidents SET ended = ? WHERE name = ? AND ended IS NULL").bind(now, check.name));
    }
    checks[check.name] = { ok, ms, at: now, ...(detail && { detail }) };
  });
  if (before.last && now - before.last > STALE) {
    writes.push(env.DB.prepare("INSERT INTO incidents (name, detail, started, ended) VALUES (?, ?, ?, ?)")
      .bind("Monitor", "Checks did not run, so the site was not watched", before.last + RUN_GAP, now));
  }
  const good = Object.values(checks).every((check) => check.ok) ? 1 : 0;
  const day = new Date(now).toISOString().slice(0, 10);
  const cutoff = now - KEEP_DAYS * 86_400_000;
  const state = { last: now, hourly: hourly ? now : before.hourly, checks };
  writes.push(
    env.DB.prepare("INSERT INTO days (day, runs, good) VALUES (?, 1, ?) ON CONFLICT (day) DO UPDATE SET runs = runs + 1, good = good + excluded.good").bind(day, good),
    env.DB.prepare("INSERT INTO state (id, json) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET json = excluded.json").bind(JSON.stringify(state)),
    env.DB.prepare("DELETE FROM days WHERE day < ?").bind(new Date(cutoff).toISOString().slice(0, 10)),
    env.DB.prepare("DELETE FROM incidents WHERE ended < ?").bind(cutoff),
  );
  await env.DB.batch(writes);
  return state;
}

export async function summary(env, now = Date.now()) {
  const [stateRows, dayRows, incidentRows] = await env.DB.batch([
    env.DB.prepare("SELECT json FROM state WHERE id = 1"),
    env.DB.prepare("SELECT day, runs, good FROM days ORDER BY day DESC LIMIT 90"),
    env.DB.prepare("SELECT name, detail, started, ended FROM incidents ORDER BY id DESC LIMIT 20"),
  ]);
  const state = stateRows.results[0] ? JSON.parse(stateRows.results[0].json) : { last: 0, checks: {} };
  const failing = Object.entries(state.checks).filter(([, check]) => !check.ok).map(([name]) => name);
  const status = !state.last || now - state.last > STALE ? "stale" : failing.length ? "problem" : "ok";
  return { status, last: state.last, failing, checks: state.checks, days: dayRows.results, incidents: incidentRows.results };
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
    await run(env);
  },
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Not allowed", { status: 405 });
    if (pathname !== "/" && pathname !== "/status.json") return new Response("Not found", { status: 404 });
    const data = await summary(env);
    const json = pathname === "/status.json";
    return new Response(json ? JSON.stringify(data) : page(data), {
      headers: {
        "content-type": json ? "application/json" : "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex",
        "x-content-type-options": "nosniff",
      },
    });
  },
};
