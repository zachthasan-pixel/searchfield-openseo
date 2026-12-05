import { $ } from "./report-elements.mjs";
import { targetFor } from "./revisions.mjs";
import { shift } from "./search-console.mjs";

function reportedQueries(rows) {
  return (rows || [])
    .map((row) => row.keys?.[0])
    .filter((q) => typeof q === "string" && q.trim())
    .slice(0, 5);
}
function queryRange(draft) {
  const id = JSON.parse(draft.id);
  return id[0] === "weekly"
    ? { startDate: shift(id[4], -27), endDate: id[4] }
    : { startDate: id[2], endDate: id[3] };
}
export async function evidence(draft, reportFor) {
  const target = targetFor(draft),
    range = queryRange(draft);
  let queries = Array.isArray(draft.queryEvidence)
    ? draft.queryEvidence
        .filter((q) => typeof q === "string" && q.trim())
        .slice(0, 5)
    : [];
  if (!queries.length && JSON.parse(draft.id)[0] === "weekly") {
    const section =
      draft.body.match(
        /^## Search queries\s*\n([\s\S]*?)(?=^## |$(?![\s\S]))/m,
      )?.[1] || "";
    queries = Array.from(
      section.matchAll(/^- (.+) — [\d,.]+ impressions?, [\d,.]+ clicks?\.$/gm),
      (m) => m[1],
    ).slice(0, 5);
  }
  if (queries.length) return { queries, range };
  const api = reportFor(target.site);
  queries = reportedQueries(
    await api.pageQueries(target.site, range, target.page),
  );
  if (queries.length) return { queries, range };
  const days =
    Math.round(
      (Date.parse(range.endDate) - Date.parse(range.startDate)) / 86400000,
    ) + 1;
  const earlier = {
    startDate: shift(range.startDate, -days),
    endDate: shift(range.startDate, -1),
  };
  queries = reportedQueries(
    await api.pageQueries(target.site, earlier, target.page),
  );
  if (!queries.length)
    throw Error(
      "Google returned no queries for this page in either comparison period. A query-based revision needs at least one.",
    );
  return { queries, range: earlier };
}
export function revisionSuggestion(reportFor, onExpired) {
  const area = $("suggest-area"),
    start = $("suggest-start"),
    status = $("suggest-status"),
    result = $("suggest-result"),
    manual = $("suggest-manual"),
    pasted = $("suggest-paste"),
    add = $("suggest-add");
  let draft = null,
    sequence = 0,
    active = null,
    suggestion = null,
    source = null,
    signal = null;
  const endpoint = new URL("/api/revision", location.href);
  let capability,
    siteKey = null;
  // A public deployment names a Turnstile site key; each request then carries a token.
  async function visitorToken() {
    if (!siteKey) return undefined;
    const trouble = (text) => Error("The visitor check " + text);
    if (!window.turnstile)
      await new Promise((ok, fail) => {
        const script = document.createElement("script");
        script.src =
          "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = ok;
        script.onerror = () =>
          fail(trouble("could not load. Check your connection and try again."));
        document.head.append(script);
      });
    const box = document.createElement("div");
    area.append(box);
    let widget;
    try {
      return await new Promise((ok, fail) => {
        const fault = () => fail(trouble("did not complete. Try again."));
        setTimeout(fault, 90000);
        widget = window.turnstile.render(box, {
          sitekey: siteKey,
          appearance: "interaction-only",
          callback: ok,
          "error-callback": fault,
          "timeout-callback": fault,
        });
      });
    } finally {
      if (widget) window.turnstile.remove(widget);
      box.remove();
    }
  }
  function available() {
    if (typeof fetch !== "function") return Promise.resolve(false);
    capability ??= fetch(endpoint, { headers: { Accept: "application/json" } })
      .then(async (r) => {
        if (
          !r.ok ||
          !r.headers.get("content-type")?.includes("application/json")
        )
          return false;
        const info = await r.json();
        siteKey = typeof info.check === "string" ? info.check : null;
        return info.service === "searchfield-revisions";
      })
      .catch(() => false);
    return capability;
  }
  function clear() {
    sequence++;
    active?.abort();
    active = null;
    source = null;
    suggestion = null;
    status.textContent = "";
    result.hidden = true;
    manual.hidden = true;
    pasted.value = "";
    start.disabled = false;
    add.disabled = false;
    start.hidden = false;
  }
  function setTarget(next) {
    clear();
    draft = next;
    area.hidden = true;
    const seq = sequence;
    if (targetFor(next))
      available().then((ok) => {
        if (seq === sequence) area.hidden = !ok;
      });
  }
  async function request(usePaste) {
    if (!draft || active || (usePaste && !pasted.reportValidity())) return;
    const seq = ++sequence,
      target = targetFor(draft);
    active = new AbortController();
    signal = active.signal;
    start.disabled = true;
    $("suggest-retry").disabled = true;
    result.hidden = true;
    status.textContent = "Reading this page’s search queries…";
    try {
      const currentSource = source || (await evidence(draft, reportFor));
      if (seq !== sequence) return;
      source = currentSource;
      const token = await visitorToken();
      if (seq !== sequence) return;
      status.textContent = "Preparing a revision for your review…";
      const response = await fetch(endpoint, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: target.page,
          queries: source.queries,
          ...(token ? { token } : {}),
          ...(usePaste ? { passage: pasted.value } : {}),
        }),
      });
      if (seq !== sequence) return;
      if (!response.headers.get("content-type")?.includes("application/json"))
        throw Error(
          "Your SearchfieldSEO session may have expired. Reload this page and sign in.",
        );
      const data = await response.json();
      if (seq !== sequence) return;
      if (!response.ok) {
        if (data.code === "passage_required") {
          manual.hidden = false;
          start.hidden = true;
          pasted.focus();
        }
        throw Error(data.error || "Could not generate a revision.");
      }
      manual.hidden = true;
      start.hidden = false;
      if (data.noChange) {
        status.textContent =
          "No supported edit was found for these queries. You can keep the current passage.";
        return;
      }
      suggestion = data;
      result.hidden = false;
      start.hidden = true;
      $("suggest-before").textContent = data.before;
      $("suggest-after").value = data.after;
      $("suggest-reason").textContent = data.reason;
      $("suggest-evidence").textContent =
        data.source +
        " · Search Console query “" +
        data.query +
        "” · " +
        source.range.startDate +
        " to " +
        source.range.endDate;
      status.textContent =
        "Review the wording below. You can edit the replacement before adding it.";
      $("suggest-heading").focus();
    } catch (e) {
      if (seq !== sequence || e.name === "AbortError") return;
      if (e.status === 401) onExpired();
      status.textContent = e.message;
    } finally {
      if (seq === sequence) {
        active = null;
        start.disabled = false;
        $("suggest-retry").disabled = false;
      }
    }
  }
  start.onclick = () => request(false);
  $("suggest-retry").onclick = () => request(true);
  $("suggest-discard").onclick = () => {
    clear();
    status.textContent = "Suggestion discarded.";
    start.focus();
  };
  $("suggest-cancel").onclick = () => {
    clear();
    start.focus();
  };
  add.onclick = () => {
    if (!suggestion || !$("suggest-after").value.trim()) {
      $("suggest-after").reportValidity();
      return;
    }
    const editor = $("sc-text"),
      replacement = $("suggest-after").value.trim();
    const block = [
      "## Suggested revision",
      "Search query: " + suggestion.query,
      "Search Console period: " +
        source.range.startDate +
        " to " +
        source.range.endDate,
      "Original passage (" + suggestion.source.toLowerCase() + ")",
      suggestion.before,
      "Proposed replacement",
      replacement,
      "Editorial reason",
      suggestion.reason,
    ].join("\n\n");
    editor.value = editor.value.trimEnd() + "\n\n" + block + "\n";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    clear();
    status.textContent =
      "Added to the editable brief. Choose Save to this browser to keep it.";
    editor.focus();
    editor.setSelectionRange(editor.value.length, editor.value.length);
  };
  return { setTarget };
}
