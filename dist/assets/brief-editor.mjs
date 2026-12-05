import { $, say, stored, element, action } from "./report-elements.mjs";
import { revisionEntry } from "./revision-entry.mjs";
import { revisionSuggestion } from "./suggest-revision.mjs";
const DRAFT_KEY = "searchfield-page-revisions-v1";
export function drafts() {
  try {
    const x = JSON.parse(stored(DRAFT_KEY) || "[]");
    return Array.isArray(x)
      ? x.filter(
          (d) =>
            d &&
            typeof d.id === "string" &&
            typeof d.page === "string" &&
            typeof d.body === "string",
        )
      : [];
  } catch {
    return [];
  }
}
export function briefEditor(reportFor, onExpired) {
  const revision = revisionEntry(reportFor, onExpired);
  const suggestion = revisionSuggestion(reportFor, onExpired);
  let draft = null;
  function showEditor() {
    revision.setTarget(draft);
    suggestion.setTarget(draft);
    $("sc-editor").hidden = false;
    $("sc-text").value = draft.body;
    $("sc-text").focus();
  }
  function chooseDraft(next) {
    if (
      draft &&
      ($("sc-text").value !== draft.body || revision.hasPendingNote()) &&
      !window.confirm("Switch briefs and discard the unsaved text or publication note?")
    )
      return;
    draft = next;
    showEditor();
  }
  function showDrafts() {
    const rows = drafts(),
      list = $("sc-list");
    list.replaceChildren();
    $("sc-drafts").hidden = !rows.length;
    for (const d of rows) {
      const line = element("div", "");
      line.className = "sc-line";
      line.append(
        element("span", d.page),
        action("Open brief", () => chooseDraft(drafts().find(x => x.id === d.id) || d)),
      );
      list.append(line);
    }
  }
  $("sc-save").onclick = () => {
    if (!draft) return;
    const saved = drafts();
    const latest = saved.find(d => d.id === draft.id);
    const typed = $("sc-text").value;
    if (latest && latest.body !== draft.body && latest.body !== typed) {
      if (typed === draft.body) {
        draft = latest;
        $("sc-text").value = latest.body;
        showDrafts();
        say("Loaded the newer brief saved in another tab.");
        return;
      }
      if (!window.confirm("Another tab saved a different version. Replace that version with your edits?")) {
        say("Your edits are still here. Download them or reopen the saved version.");
        return;
      }
    }
    const updated = { ...draft, body: typed };
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify([
          updated,
          ...saved.filter((x) => x.id !== updated.id),
        ]),
      );
      draft = updated;
      showDrafts();
      say("Revision brief saved in this browser.");
    } catch {
      say(
        "Browser storage is unavailable. Download the Markdown file to keep your brief.",
      );
    }
  };
  $("sc-export").onclick = () => {
    const link = document.createElement("a"),
      url = URL.createObjectURL(
        new Blob([$("sc-text").value], { type: "text/markdown;charset=utf-8" }),
      );
    link.href = url;
    link.download = "searchfieldseo-revision-brief.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  window.addEventListener("storage", e => { if (e.key === DRAFT_KEY) showDrafts(); });
  showDrafts();
  const id = new URLSearchParams(location.hash.slice(1)).get("brief");
  const linked = id && drafts().find(d => d.id === id);
  if (linked) chooseDraft(linked);
  return (next) => chooseDraft(drafts().find((d) => d.id === next.id) || next);
}
