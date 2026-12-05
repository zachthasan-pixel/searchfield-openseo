import { $, say, element } from "./report-elements.mjs";
import { googleSession } from "./google-session.mjs";
import { drafts } from "./brief-editor.mjs";
import {
  targetFor,
  records,
  refreshRevision,
  saveMeasurement,
  windows,
} from "./revisions.mjs";
import { revisionCard } from "./revision-view.mjs";

let cycle = 0,
  sites = [];
function show() {
  const list = $("rv-list");
  list.replaceChildren();
  let edits;
  try {
    edits = records();
  } catch {
    list.append(
      element(
        "p",
        "Browser storage is unavailable. Allow site storage to view saved revisions.",
      ),
    );
    return [];
  }
  if (!edits.length) {
    const blank = element("div", "");
    blank.className = "sc-card";
    blank.append(
      element("h3", "Your first revision"),
      element(
        "p",
        "Open a page brief and choose “I updated this page” after you publish an edit.",
      ),
    );
    list.append(blank);
  }
  for (const edit of edits) {
    const period = windows(edit.date);
    const overlap = edits.some(
      (other) =>
        other !== edit &&
        other.page === edit.page &&
        other.date >= period.before.startDate &&
        other.date <= period.after.endDate,
    );
    list.append(revisionCard(edit, overlap));
  }
  const available = drafts().filter((d) => targetFor(d));
  if (available.length) {
    const section = element("section", "");
    section.className = "sc-card";
    section.append(element("h3", "Saved page briefs"));
    for (const draft of available) {
      const line = element("div", "");
      line.className = "sc-line";
      const link = element("a", "Open brief");
      link.className = "text-link";
      const path =
        JSON.parse(draft.id)[0] === "weekly"
          ? "weekly-shortlist"
          : "search-console";
      link.href =
        "./" + path + ".html#" + new URLSearchParams({ brief: draft.id });
      line.append(element("span", draft.page), link);
      section.append(line);
    }
    list.append(section);
  }
  return edits;
}
const session = googleSession(
  async (available) => {
    sites = available;
    $("rv-refresh").hidden = false;
    await refresh();
  },
  () => {
    cycle++;
    sites = [];
    $("rv-refresh").hidden = true;
    $("rv-refresh").disabled = false;
  },
);
async function refresh() {
  const version = ++cycle,
    edits = show(),
    button = $("rv-refresh");
  button.disabled = true;
  const days = new Map(),
    errors = new Set();
  if (edits.length) say("Reading finalized measurements…");
  try {
    for (const edit of edits) {
      if (version !== cycle) return;
      if (!sites.includes(edit.site)) {
        errors.add("This account cannot read " + edit.site);
        continue;
      }
      try {
        const api = session.forProperty(edit.site);
        if (!days.has(edit.site))
          days.set(edit.site, await api.finalDay(edit.site));
        await refreshRevision(
          api,
          edit,
          (item, field, snap) => {
            if (version === cycle) saveMeasurement(item, field, snap);
          },
          days.get(edit.site),
        );
      } catch (error) {
        if (error.status === 401) {
          session.disconnect(false);
          say(error.message);
          return;
        }
        if (error.name !== "AbortError") errors.add(error.message);
      }
    }
    if (version === cycle) {
      show();
      say(
        errors.size
          ? [...errors].join(" ")
          : edits.length
            ? "Measurements checked against Google’s finalized dates."
            : "Connected. Record a published edit from a page brief to begin.",
      );
    }
  } finally {
    if (version === cycle) button.disabled = false;
  }
}
$("rv-refresh").onclick = refresh;
window.addEventListener("storage", show);
show();
