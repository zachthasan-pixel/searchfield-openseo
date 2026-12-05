import assert from "node:assert/strict";
import {
  sampleRows,
  parseExport,
  csvText,
  briefText,
} from "../dist/assets/model.mjs";
import { audit } from "../dist/assets/audit.mjs";
import { liveSearchConsole } from "../dist/assets/live.mjs";
const { rows, invalid } = parseExport(
  'Top queries,Clicks,Impressions,CTR,Position\r\n"books, japan",3,100,3%,8\r\n"Books, Japan",4,300,1.3%,4\r\nbad,,30,0%,2',
);
assert.equal(invalid, 1);
assert.deepEqual(rows, [
  { query: "books, japan", clicks: 7, impressions: 400, position: 5 },
]);
assert.equal(parseExport(csvText(sampleRows)).rows.length, 16);
assert.equal(
  parseExport(
    "\ufeffQuery\tClicks\tImpressions\tPosition\nwriting\t4\t320\t5.5",
  ).rows[0].position,
  5.5,
);
assert.equal(
  parseExport("Query;Clicks;Impressions;Position\nwriting;4;320;5,5").rows[0]
    .position,
  5.5,
);
for (const text of [
  "",
  "query,clicks\nq,3",
  "Query,Clicks,Impressions,Position\nq,12,5,3",
  'Query,Clicks,Impressions,Position\n"a,3,5,2',
])
  assert.throws(() => parseExport(text));
assert.ok(csvText([{ ...sampleRows[0], query: "=1+1" }]).includes("'=1+1"));
assert.ok(
  briefText(rows, "QA", "Edit headline").includes(
    "400 impressions, 7 clicks, average position 5.0",
  ),
);
const html =
  '<html lang="en"><head><title>Guide</title><meta name="description" content="description"><link rel="canonical" href="https://example.org/guide"><meta name="viewport" content="width=device-width"></head><body><h1>Guide</h1><img src="cover.jpg" alt=""></body></html>';
assert.equal(audit(html).items.filter((r) => r.ok).length, 8);
assert.equal(
  audit(
    html.replace(
      "</head>",
      '<meta name="robots" content="noindex,nofollow"></head>',
    ),
  ).items.filter((r) => r.ok).length,
  7,
);
assert.throws(() => audit("this is plain text"));
assert.equal(audit('<svg><title>Image title</title></svg>').items.find(r => r.name === 'Page title').ok, false);
for (const target of ["robots","googlebot"]) {
  const markup = '<meta name="robots" content="index"><meta name="' + target + '" content="noindex">';
  assert.equal(audit(markup).items.find(r => r.name === "Indexing directive").ok, false);
}
assert.equal(
  audit("<h1>A</h1><h1>B</h1>").items.find((r) => r.name === "Primary heading")
    .ok,
  false,
);
const calls = [];
globalThis.fetch = async (url, o) => {
  assert.equal(url, "/mcp");
  assert.equal(o.redirect, "error");
  assert.equal(o.credentials, "omit");
  assert.equal(o.headers.Authorization, "Bearer qa-placeholder");
  const q = JSON.parse(o.body);
  calls.push(q);
  if (q.method === "notifications/initialized")
    return new Response(null, { status: 202 });
  let result =
    q.method === "initialize"
      ? { protocolVersion: "2025-03-26" }
      : q.params.name === "list_projects"
        ? { structuredContent: { projects: [{ id: "p1", name: "Test" }] } }
        : {
            structuredContent: {
              ok: true,
              rows: [],
              startDate: "2026-01-01",
              endDate: "2026-01-28",
            },
          };
  return Response.json({ jsonrpc: "2.0", id: q.id, result });
};
const client = liveSearchConsole("qa-placeholder");
assert.equal((await client.projects())[0].id, "p1");
assert.deepEqual((await client.queries("p1")).rows, []);
assert.deepEqual(
  calls.map((c) => c.method),
  ["initialize", "notifications/initialized", "tools/call", "tools/call"],
);
assert.equal(calls[3].params.arguments.rowLimit, 500);
console.log(
  "Passed CSV validation, aggregation, brief, audit and MCP contract checks.",
);
