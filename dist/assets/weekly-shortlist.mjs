import { periods, shift } from "./search-console.mjs";

export const maxSites = 8;
export function counted(value, noun) {
  return value.toLocaleString() + " " + noun + (value === 1 ? "" : "s");
}
export function weeklyPeriods(latestFinalDay) {
  const weekday = new Date(latestFinalDay + "T00:00:00Z").getUTCDay();
  return periods(shift(latestFinalDay, -weekday), 28);
}
const rules = {
  decline: {
    rank: 0,
    label: "Investigate a decline",
    task: "Compare the page’s leading queries with its current content. Identify the reader question that should be answered more clearly before choosing a revision.",
  },
  snippet: {
    rank: 1,
    label: "Review the search snippet",
    task: "Check the title and description against the leading queries. Draft a more specific search snippet if the existing one misses the reader’s intent.",
  },
  answer: {
    rank: 2,
    label: "Strengthen the answer",
    task: "Read the page alongside its leading queries. Find one question the page only partly answers and outline a focused addition.",
  },
  watch: {
    rank: 3,
    label: "Watch for another month",
    task: "Keep the page as it is. Revisit after another 28 days and check whether the same queries continue to earn impressions.",
  },
};
export function classify(site, page, latest, previous) {
  if (!/^https?:\/\//i.test(page)) return null;
  const loss = previous ? previous.clicks - latest.clicks : 0;
  const ctr = latest.impressions ? latest.clicks / latest.impressions : null;
  let kind;
  if (previous?.clicks >= 10 && loss >= 5 && loss / previous.clicks >= 0.25)
    kind = "decline";
  else if (
    latest.impressions >= 120 &&
    latest.position >= 1 &&
    latest.position <= 10 &&
    ctr < 0.01
  )
    kind = "snippet";
  else if (
    latest.impressions >= 80 &&
    latest.position > 10 &&
    latest.position <= 20
  )
    kind = "answer";
  else if (
    latest.impressions >= 15 &&
    latest.impressions < 120 &&
    (latest.clicks === 0 ||
      (ctr < 0.04 && latest.position >= 4 && latest.position <= 20))
  )
    kind = "watch";
  else return null;
  return {
    site,
    page,
    latest,
    previous,
    kind,
    ...rules[kind],
    weight: kind === "decline" ? loss : latest.impressions,
  };
}
export function shortlist(candidates) {
  const sorted = candidates
    .filter(Boolean)
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        b.weight - a.weight ||
        a.page.localeCompare(b.page) ||
        a.site.localeCompare(b.site),
    );
  const chosen = [],
    pages = new Set(),
    sites = new Set();
  for (const rank of [0, 1, 2, 3]) {
    const group = sorted.filter((x) => x.rank === rank);
    for (const preferNewSite of [true, false]) {
      for (const item of group) {
        if (pages.has(item.page) || (preferNewSite && sites.has(item.site)))
          continue;
        chosen.push(item);
        sites.add(item.site);
        pages.add(item.page);
        if (chosen.length === 3) return chosen;
      }
    }
  }
  return chosen;
}
export async function loadEdition(api, sites) {
  if (!sites.length || sites.length > maxSites)
    throw Error("Select between one and " + maxSites + " properties.");
  const failed = [];
  async function collect(items, read) {
    const result = [];
    // Two properties at once bounds Search Console load for larger portfolios.
    for (let n = 0; n < items.length; n += 2) {
      const batch = items.slice(n, n + 2);
      const responses = await Promise.allSettled(batch.map(read));
      responses.forEach((r, i) => {
        if (r.status === "fulfilled") result.push(r.value);
        else if (r.reason?.name === "AbortError" || r.reason?.status === 401)
          throw r.reason;
        else
          failed.push({
            site: batch[i],
            reason: r.reason?.message || "Google did not return data.",
          });
      });
    }
    return result;
  }
  const days = await collect(sites, async (site) => ({
    site,
    end: await api.finalDay(site),
  }));
  if (!days.length)
    throw Error("No properties could be read. " + failed[0].reason);
  const dates = weeklyPeriods(days.map((d) => d.end).sort()[0]);
  const reports = await collect(
    days.map((d) => d.site),
    async (site) => {
      const [previous, recent] = await Promise.all([
        api.pages(site, dates.before),
        api.pages(site, dates.after),
      ]);
      const earlier = new Map(previous.map((r) => [r.keys[0], r]));
      const items = recent.map((r) =>
        classify(site, r.keys[0], r, earlier.get(r.keys[0])),
      );
      // Google may omit a URL from its top rows. Confirm large apparent losses via an exact-page read.
      let unconfirmed = 0;
      const seen = new Set(recent.map((r) => r.keys[0]));
      const absent = previous
        .filter((r) => r.clicks >= 10 && !seen.has(r.keys[0]))
        .sort((a, b) => b.clicks - a.clicks);
      unconfirmed = Math.max(0, absent.length - 3);
      for (const row of absent.slice(0, 3)) {
        try {
          const latest = await api.exact(site, dates.after, row.keys[0]);
          items.push(classify(site, row.keys[0], latest, row));
        } catch (e) {
          if (e.status === 401 || e.name === "AbortError") throw e;
          unconfirmed++;
        }
      }
      return {
        site,
        items,
        previous: previous.length,
        recent: recent.length,
        unconfirmed,
      };
    },
  );
  if (!reports.length)
    throw Error(
      "Google returned no usable property reports. " +
        (failed[0]?.reason || "Try again."),
    );
  return {
    dates,
    failed,
    coverage: reports.map(({ items, ...rest }) => rest),
    cards: shortlist(reports.flatMap((r) => r.items)),
  };
}
const pct = (row) =>
  row.impressions
    ? ((100 * row.clicks) / row.impressions).toFixed(1) + "%"
    : "—";
const pos = (row) =>
  row.impressions && Number.isFinite(row.position)
    ? row.position.toFixed(1)
    : "—";
export function evidenceText(item) {
  const a = item.latest,
    b = item.previous;
  if (item.kind === "decline")
    return (
      (b.clicks - a.clicks).toLocaleString() +
      " fewer clicks across two comparable windows (" +
      b.clicks +
      " → " +
      a.clicks +
      ")."
    );
  if (item.kind === "snippet")
    return (
      a.impressions.toLocaleString() +
      " impressions at average position " +
      pos(a) +
      ", with a " +
      pct(a) +
      " click-through rate."
    );
  if (item.kind === "answer")
    return (
      a.impressions.toLocaleString() +
      " impressions at average position " +
      pos(a) +
      ". The page is already appearing for searches."
    );
  return (
    "The page appeared " +
    a.impressions.toLocaleString() +
    " times and earned " +
    counted(a.clicks, "click") +
    ". Check again before deciding whether to rewrite."
  );
}
export function assignment(item, edition, queries, example = false) {
  const { dates } = edition;
  const lines = [
    "# " + (item.kind === "watch" ? "Monitoring brief" : "Editorial brief"),
    "",
    item.label,
    "",
    "Page: " + item.page,
    "Property: " + item.site,
    "Source: " +
      (example
        ? "Illustrative sample data"
        : "Google Search Console · Web Search"),
    "",
    "## Evidence",
    evidenceText(item),
    "",
    "| Period | Clicks | Impressions | CTR | Average position |",
    "| --- | ---: | ---: | ---: | ---: |",
  ];
  for (const [when, row] of [
    [dates.before, item.previous],
    [dates.after, item.latest],
  ]) {
    if (row)
      lines.push(
        "| " +
          when.startDate +
          " to " +
          when.endDate +
          " | " +
          row.clicks +
          " | " +
          row.impressions +
          " | " +
          pct(row) +
          " | " +
          pos(row) +
          " |",
      );
    else
      lines.push(
        "| " +
          when.startDate +
          " to " +
          when.endDate +
          " | No page row | — | — | — |",
      );
  }
  lines.push("", "## Search queries");
  if (queries?.length)
    for (const q of queries)
      lines.push(
        "- " +
          q.keys[0] +
          " — " +
          counted(q.impressions, "impression") +
          ", " +
          counted(q.clicks, "click") +
          ".",
      );
  else
    lines.push(
      queries
        ? "No query rows were returned for this URL and period."
        : "Query evidence was unavailable when this brief was created.",
    );
  lines.push(
    "",
    "## Assignment",
    item.task,
    "",
    "## Follow-up",
    "Compare the next 28-day window with " +
      dates.after.startDate +
      " to " +
      dates.after.endDate +
      ". Record the date of any edit.",
  );
  return lines.join("\n");
}
