// Google Search Console reporting. Dates are inclusive Pacific calendar days.
const API = "https://www.googleapis.com/webmasters/v3/sites";
export const READ_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const GOOGLE_CLIENT_ORIGINS = new Set([
  "https://searchfieldseo.com",
  "https://searchfield-seo-studio.breezy-gnat-9251.chatgpt.site",
]);
export const DEFAULT_GOOGLE_CLIENT_ID =
  "867134800525-kvj0jp33f1bt56lmtjurk2cvn6m5b16q.apps.googleusercontent.com";
export const validClientId = (id) =>
  /^[0-9]+(?:-[a-z0-9]+)?\.apps\.googleusercontent\.com$/i.test(id);
const DAY = 86400000;
export function hostedClientId(origin) {
  return GOOGLE_CLIENT_ORIGINS.has(origin) ? DEFAULT_GOOGLE_CLIENT_ID : "";
}
export function shift(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * DAY)
    .toISOString()
    .slice(0, 10);
}
export function pacificDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (k) => parts.find((x) => x.type === k).value;
  return [get("year"), get("month"), get("day")].join("-");
}
export function periods(end, days) {
  if (![7, 28, 90].includes(days)) throw Error("Choose 7, 28 or 90 days.");
  return {
    before: { startDate: shift(end, 1 - 2 * days), endDate: shift(end, -days) },
    after: { startDate: shift(end, 1 - days), endDate: end },
  };
}
export function googleReports(token, signal, send = fetch) {
  async function read(url, body) {
    const response = await send(url, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal,
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      let message =
        response.status === 401
          ? "Your Google session expired. Connect again."
          : response.status === 403
            ? "Google denied this request. Check property access and that the Search Console API is enabled for this OAuth project."
            : response.status === 429
              ? "Google’s request limit was reached. Try again later."
              : "Google could not return this report. Try again.";
      if (
        (problem.error?.errors || []).some((x) =>
          /limit|quota/i.test(x.reason || ""),
        )
      )
        message = "Google’s request limit was reached. Try again later.";
      throw Object.assign(Error(message), { status: response.status });
    }
    return response.json();
  }
  function query(site, body) {
    return read(
      API + "/" + encodeURIComponent(site) + "/searchAnalytics/query",
      { type: "web", dataState: "final", ...body },
    );
  }
  return {
    async sites() {
      const result = await read(API);
      return (result.siteEntry || [])
        .filter((x) => x.siteUrl && x.permissionLevel !== "siteUnverifiedUser")
        .map((x) => x.siteUrl)
        .sort();
    },
    async finalDay(site) {
      const today = pacificDate(),
        report = await query(site, {
          startDate: shift(today, -10),
          endDate: today,
          dataState: "all",
          dimensions: ["date"],
        });
      const first =
        report.metadata?.first_incomplete_date ||
        report.metadata?.firstIncompleteDate;
      return first && /^\d{4}-\d\d-\d\d$/.test(first)
        ? shift(first, -1)
        : shift(today, -3);
    },
    async pages(site, range) {
      const limit = 25000,
        rows = [];
      for (let offset = 0; offset < 50000; offset += limit) {
        const reply = await query(site, {
          ...range,
          dimensions: ["page"],
          rowLimit: limit,
          startRow: offset,
        });
        const batch = reply.rows || [];
        rows.push(...batch);
        if (batch.length < limit) break;
      }
      return rows;
    },
    async pageQueries(site, range, page) {
      const response = await query(site, {
        ...range,
        dimensions: ["query"],
        aggregationType: "byPage",
        rowLimit: 25,
        dimensionFilterGroups: [
          {
            filters: [
              { dimension: "page", operator: "equals", expression: page },
            ],
          },
        ],
      });
      return (response.rows || [])
        .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
        .slice(0, 5);
    },
    async exact(site, range, page) {
      const reply = await query(site, {
        ...range,
        aggregationType: "byPage",
        dimensionFilterGroups: [
          {
            filters: [
              { dimension: "page", operator: "equals", expression: page },
            ],
          },
        ],
      });
      return (
        reply.rows?.[0] || { clicks: 0, impressions: 0, ctr: 0, position: null }
      );
    },
  };
}
export function pageChanges(before, after) {
  const current = new Map(after.map((x) => [x.keys[0], x])),
    declines = [],
    missing = [];
  for (const previous of before) {
    const page = previous.keys[0],
      latest = current.get(page);
    if (!latest && previous.clicks > 0) missing.push({ page, previous });
    if (latest && latest.clicks < previous.clicks)
      declines.push({
        page,
        previous,
        latest,
        lost: previous.clicks - latest.clicks,
      });
  }
  declines.sort((a, b) => b.lost - a.lost || a.page.localeCompare(b.page));
  missing.sort(
    (a, b) =>
      b.previous.clicks - a.previous.clicks || a.page.localeCompare(b.page),
  );
  return { declines, missing };
}
export function revisionBrief(site, dates, row) {
  const { page, previous: a, latest: b } = row;
  const n = (x) => Number(x).toLocaleString("en-US");
  const ctr = (x) =>
    x.impressions ? ((100 * x.clicks) / x.impressions).toFixed(2) + "%" : "n/a";
  const rank = (x) =>
    x.impressions && Number.isFinite(x.position)
      ? x.position.toFixed(1)
      : "n/a";
  const lines = [
    "# Revision brief",
    "",
    "Page: " + page,
    "Search Console property: " + site,
    "Search type: Google Web Search",
    "",
    "## Evidence",
    "| Period | Clicks | Impressions | CTR | Average position |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const [range, data] of [
    [dates.before, a],
    [dates.after, b],
  ])
    lines.push(
      "| " +
        range.startDate +
        " to " +
        range.endDate +
        " | " +
        n(data.clicks) +
        " | " +
        n(data.impressions) +
        " | " +
        ctr(data) +
        " | " +
        rank(data) +
        " |",
    );
  const lost = a.clicks - b.clicks;
  lines.push(
    "",
    "Click loss: " +
      n(lost) +
      " (" +
      ((100 * lost) / a.clicks).toFixed(1) +
      "%).",
    "",
    "## Editorial assignment",
  );
  if (!b.impressions)
    lines.push(
      "Check that this URL is indexed and canonical, and whether it has moved. Verify that search impressions have returned before rewriting the page.",
    );
  else {
    if (b.impressions < a.impressions)
      lines.push(
        "Compare the page’s leading queries across both periods. Check whether demand or visibility fell for its main topic.",
      );
    if (b.clicks / b.impressions < a.clicks / a.impressions)
      lines.push(
        "Review the title and snippet against the intent of the queries still earning impressions.",
      );
    if (b.position > a.position)
      lines.push(
        "Review the search results for the page’s main query and identify information those pages answer more clearly.",
      );
    lines.push(
      "Record the specific passage to revise and the change you expect readers to benefit from.",
    );
  }
  lines.push(
    "",
    "## Measurement",
    "Record the publication date. Compare clicks, impressions, CTR and average position over the next equivalent reporting period.",
  );
  return lines.join("\n");
}
