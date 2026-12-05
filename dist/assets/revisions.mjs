import { pacificDate, shift } from "./search-console.mjs";

const PREFIX = "searchfield-change-v1:";
function validDate(value) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    shift(value, 0) === value
  );
}

export function windows(date) {
  if (!validDate(date)) throw Error("Enter a valid publication date.");
  return {
    before: { startDate: shift(date, -28), endDate: shift(date, -1) },
    after: { startDate: shift(date, 1), endDate: shift(date, 28) },
  };
}

export function targetFor(draft) {
  // Previous editions stored the property and URL in the structured draft ID.
  let parts;
  try {
    parts = JSON.parse(draft.id);
  } catch {
    return null;
  }
  if (!Array.isArray(parts)) return null;
  const weekly = parts[0] === "weekly";
  if (weekly && parts[1] !== "live") return null;
  const site = weekly ? parts[2] : parts[0],
    page = weekly ? parts[3] : parts[1];
  try {
    const url = new URL(page);
    if (!["https:", "http:"].includes(url.protocol) || !site) return null;
    if (site.startsWith("sc-domain:")) {
      const host = site.slice(10).toLowerCase();
      if (url.hostname !== host && !url.hostname.endsWith("." + host))
        return null;
    } else if (!url.href.startsWith(new URL(site).href)) return null;
    return { site, page };
  } catch {
    return null;
  }
}

function key(record) {
  return PREFIX + JSON.stringify([record.site, record.page, record.date]);
}
export function createRevision(
  target,
  date,
  note,
  storage = localStorage,
  today = pacificDate(),
) {
  windows(date);
  if (date > today)
    throw Error("Choose today or an earlier publication date (Pacific time).");
  if (!note.trim()) throw Error("Describe the change you published.");
  const record = { ...target, date, note: note.trim(), created: Date.now() };
  if (storage.getItem(key(record)))
    throw Error(
      "An edit is already recorded for this page and date. Open it in the revision tracker.",
    );
  storage.setItem(key(record), JSON.stringify(record));
  return record;
}
export function records(storage = localStorage) {
  const result = [];
  for (let i = 0; i < storage.length; i++) {
    const id = storage.key(i);
    if (!id?.startsWith(PREFIX)) continue;
    try {
      const record = JSON.parse(storage.getItem(id));
      if (
        record &&
        validDate(record.date) &&
        typeof record.note === "string" &&
        key(record) === id
      )
        result.push(record);
    } catch {
      /* Leave unrelated or unreadable entries alone. */
    }
  }
  return result.sort(
    (a, b) => b.date.localeCompare(a.date) || b.created - a.created,
  );
}
export function saveMeasurement(
  record,
  field,
  snapshot,
  storage = localStorage,
) {
  const id = key(record),
    current = JSON.parse(storage.getItem(id));
  if (!current) return;
  if (!current[field] || current[field].through <= snapshot.through)
    current[field] = snapshot;
  storage.setItem(id, JSON.stringify(current));
}
export async function snapshot(api, target, range, lastFinal) {
  if (lastFinal < range.startDate) return null;
  const through = lastFinal < range.endDate ? lastFinal : range.endDate;
  const period = { ...range, endDate: through };
  const [totals, queries] = await Promise.all([
    api.exact(target.site, period, target.page),
    api.pageQueries(target.site, period, target.page),
  ]);
  return { through, totals, queries };
}
export async function refreshRevision(api, record, onSnapshot, lastFinal) {
  const end = lastFinal || (await api.finalDay(record.site));
  const periods = windows(record.date);
  for (const field of ["before", "after"]) {
    const range = periods[field];
    if (
      (field === "after" && end < range.endDate) ||
      (record[field] &&
        (record[field].through >= end ||
          record[field].through === range.endDate))
    )
      continue;
    const next = await snapshot(api, record, range, end);
    if (next) onSnapshot(record, field, next);
  }
  return end;
}
export function assessment(record) {
  const a = record.before?.totals,
    b = record.after?.totals;
  if (!a || !b) return "";
  if (!a.impressions || !b.impressions)
    return "Google returned no impressions for at least one period. There is too little data to judge the change.";
  if (
    Math.min(a.impressions, b.impressions) < 100 ||
    Math.min(a.clicks, b.clicks) < 5
  )
    return "Low traffic. At least one period had fewer than 100 impressions or 5 clicks. Treat the difference as preliminary.";
  const change = b.clicks - a.clicks;
  return (
    (change
      ? Math.abs(change).toLocaleString() +
        (change > 0 ? " more" : " fewer") +
        " clicks after the edit."
      : "Clicks held steady after the edit.") +
    " Other changes in traffic can also affect the comparison."
  );
}
