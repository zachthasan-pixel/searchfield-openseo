import { $ } from "./report-elements.mjs";
import { pacificDate } from "./search-console.mjs";
import {
  createRevision,
  refreshRevision,
  saveMeasurement,
  snapshot,
  targetFor,
  windows,
} from "./revisions.mjs";
import { baselineView } from "./revision-view.mjs";

export function revisionEntry(reportFor, onExpired) {
  const form = $("rv-form"),
    start = $("rv-start"),
    day = $("rv-date"),
    note = $("rv-note"),
    preview = $("rv-preview"),
    recordButton = $("rv-record"),
    message = $("rv-message");
  let target = null,
    sequence = 0,
    recorded = false;
  function clearPreview() {
    sequence++;
    $("rv-baseline").replaceChildren();
    message.textContent = "";
    preview.disabled = false;
    recordButton.disabled = recorded;
  }
  function setTarget(draft) {
    target = targetFor(draft);
    recorded = false;
    $("rv-actions").hidden = !target;
    start.setAttribute("aria-expanded", "false");
    form.hidden = true;
    day.value = day.max = pacificDate();
    note.value = "";
    clearPreview();
  }
  start.onclick = () => {
    form.hidden = !form.hidden;
    start.setAttribute("aria-expanded", String(!form.hidden));
    if (!form.hidden) {
      $("rv-target").textContent = target.page;
      day.focus();
    }
  };
  day.oninput = () => {
    recorded = false;
    clearPreview();
  };
  preview.onclick = async () => {
    if (!target || !day.reportValidity()) return;
    const version = ++sequence,
      range = windows(day.value).before,
      page = target;
    preview.disabled = true;
    message.textContent = "Reading the pre-edit baseline…";
    try {
      const api = reportFor(page.site),
        final = await api.finalDay(page.site);
      const result = await snapshot(api, page, range, final);
      if (sequence !== version) return;
      $("rv-baseline").replaceChildren(baselineView(result, range));
      message.textContent = recorded ? "Baseline refreshed for your recorded edit." : "Baseline preview only. No edit has been recorded.";
    } catch (e) {
      if (e.status === 401) onExpired();
      if (sequence === version) message.textContent = e.message;
    } finally {
      if (sequence === version) preview.disabled = false;
    }
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!target || !form.reportValidity() || recorded) return;
    const version = ++sequence;
    let item;
    try {
      item = createRevision(target, day.value, note.value);
    } catch (e) {
      message.textContent =
        e.name === "QuotaExceededError" || e.name === "SecurityError"
          ? "This browser could not save the revision. Check available storage."
          : e.message;
      return;
    }
    recorded = true;
    recordButton.disabled = true;
    preview.disabled = true;
    message.textContent =
      "Published edit recorded in this browser. Reading finalized search data…";
    try {
      const api = reportFor(item.site);
      await refreshRevision(api, item, (saved, field, data) => {
        saveMeasurement(saved, field, data);
        if (sequence === version && field === "before")
          $("rv-baseline").replaceChildren(
            baselineView(data, windows(saved.date).before),
          );
      });
      if (sequence === version)
        message.textContent =
          "Published edit recorded. Open the revision tracker to see its measurement windows.";
    } catch (e) {
      if (e.status === 401) onExpired();
      if (sequence === version)
        message.textContent =
          "Edit saved. " +
          e.message +
          " You can refresh the measurements in the revision tracker.";
    } finally {
      if (sequence === version) preview.disabled = false;
    }
  };
  return {setTarget, hasPendingNote: () => !!target && !recorded && !!note.value.trim()};
}
