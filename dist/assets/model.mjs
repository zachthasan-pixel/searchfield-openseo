export const sampleRows = [
  ["how to publish a field guide", 142, 6840, 8.4],
  ["independent publishing guide", 196, 5280, 7.2],
  ["book marketing for authors", 218, 4120, 5.6],
  ["writing workshop ideas", 132, 3680, 9.1],
  ["how to format a paperback", 301, 3240, 3.8],
  ["field guide book design", 52, 2940, 11.3],
  ["author website checklist", 108, 2710, 8.1],
  ["book launch timeline", 66, 2240, 10.4],
  ["how to outline a nonfiction book", 172, 2010, 4.9],
  ["small press publishing", 64, 1980, 12.6],
  ["workshop writing prompts", 86, 1610, 6.8],
  ["book cover typography", 33, 1360, 14.2],
  ["printing a field guide", 24, 1160, 17.4],
  ["author newsletter ideas", 45, 920, 9.4],
  ["writing an editorial brief", 19, 790, 16.1],
  ["local writing workshop", 40, 690, 5.1],
].map(([query, clicks, impressions, position]) => ({
  query,
  clicks,
  impressions,
  position,
}));
export const samplePrior = sampleRows
  .slice(0, -1)
  .map((r, i) => ({
    ...r,
    position: +Math.max(
      1,
      r.position + [2.3, -1.1, 1.8, 0.4, -0.6, 3.1][i % 6],
    ).toFixed(1),
  }));
export const key = (r) => r.query.normalize("NFKC").toLowerCase().trim();
export function priority(r) {
  return r.position >= 4 && r.position <= 15
    ? "Near page one"
    : r.position < 4
      ? "Defend"
      : "Build visibility";
}
export function opportunity(r) {
  return (
    r.impressions *
    (r.position >= 4 && r.position <= 15 ? 1 : r.position > 15 ? 0.36 : 0.12) *
    (1 - Math.min(1, r.clicks / Math.max(1, r.impressions)))
  );
}
export function parseRecords(input) {
  const s = input
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!s) throw Error("Paste an export or choose a CSV file first.");
  const header = s.slice(0, s.indexOf("\n") < 0 ? s.length : s.indexOf("\n"));
  const sep = ["\t", ";", ","].sort(
    (a, b) => header.split(b).length - header.split(a).length,
  )[0];
  const all = [];
  let row = [],
    field = "",
    quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && ch === sep) {
      row.push(field);
      field = "";
    } else if (!quoted && ch === "\n") {
      row.push(field);
      all.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (quoted)
    throw Error("A quoted field is incomplete. Check the CSV and try again.");
  row.push(field);
  all.push(row);
  return all.filter((r) => r.some((c) => c.trim()));
}
export function parseExport(input) {
  if (input.length > 2_000_000) throw Error("Use a CSV smaller than 2 MB.");
  const [head, ...lines] = parseRecords(input);
  if (lines.length > 10000)
    throw Error("Import up to 10,000 query rows at a time.");
  const names = head.map((h) => h.trim().toLowerCase().replace(/[_-]/g, " "));
  const col = (...opts) => names.findIndex((n) => opts.includes(n));
  const idx = [
    col(
      "query",
      "queries",
      "top queries",
      "keyword",
      "keywords",
      "search query",
    ),
    col("clicks", "total clicks"),
    col("impressions", "total impressions"),
    col("position", "average position", "avg position", "avg. position"),
  ];
  if (idx.includes(-1))
    throw Error(
      "Use the Queries export with Query, Clicks, Impressions and Position columns. A Pages or Dates export uses different headers.",
    );
  const mapped = new Map();
  let invalid = 0;
  const number = (s, decimal = false) => {
    const v = (s ?? "").trim().replace(/[\u00a0\s]/g, "");
    if (!v) return NaN;
    if (decimal && /^\d+,\d{1,2}$/.test(v)) return Number(v.replace(",", "."));
    return /^[0-9]+(?:\.\d+)?$/.test(v) || /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)
      ? Number(v.replaceAll(",", ""))
      : NaN;
  };
  for (const line of lines) {
    let q = line[idx[0]]?.trim(),
      c = number(line[idx[1]]),
      n = number(line[idx[2]]),
      p = number(line[idx[3]], true);
    if (
      !q ||
      q.length > 500 ||
      !Number.isSafeInteger(c) ||
      !Number.isSafeInteger(n) ||
      n <= 0 ||
      c < 0 ||
      c > n ||
      !Number.isFinite(p) ||
      p < 1
    ) {
      invalid++;
      continue;
    }
    const id = key({ query: q });
    const prev = mapped.get(id);
    if (prev) {
      prev.weight += p * n;
      prev.clicks += c;
      prev.impressions += n;
    } else
      mapped.set(id, { query: q, clicks: c, impressions: n, weight: p * n });
  }
  const rows = [...mapped.values()].map(({ weight, ...r }) => ({
    ...r,
    position: weight / r.impressions,
  }));
  if (!rows.length)
    throw Error(
      "No usable rows found. Check query text, numeric clicks, impressions and position.",
    );
  return { rows, invalid };
}
export function csvText(rows) {
  const safe = (s) => {
    let v = String(s);
    if (/^[\t\r\s]*[=+@\-]|^[\t\r]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"', '""') + '"';
  };
  return (
    "\uFEFF" +
    [
      ["Query", "Clicks", "Impressions", "Position"],
      ...rows.map((r) => [
        r.query,
        r.clicks,
        r.impressions,
        r.position.toFixed(2),
      ]),
    ]
      .map((r) => r.map(safe).join(","))
      .join("\r\n")
  );
}
export function briefText(rows, project, goal) {
  return [
    "# Search brief — " + project,
    "",
    goal
      ? "Editorial goal: " + goal
      : "Editorial goal: Improve visibility for the selected queries.",
    "",
    ...rows.flatMap((r, i) => [
      String(i + 1) + ". " + r.query,
      "   Evidence: " +
        r.impressions.toLocaleString("en-US") +
        " impressions, " +
        r.clicks +
        " clicks, average position " +
        r.position.toFixed(1) +
        ".",
      "   Next step: " +
        (r.position < 4
          ? "Review the page for freshness and check that the title still matches intent."
          : r.position <= 15
            ? "Compare the ranking page with the query intent. Identify one missing answer and revise the relevant section."
            : "Check whether an existing page answers the query. Outline a focused page if there is a gap."),
      "",
    ]),
    "Measurement: Compare clicks, impressions and average position against a comparable Search Console period after the change.",
  ].join("\n");
}
