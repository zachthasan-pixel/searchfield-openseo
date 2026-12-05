import {
  sampleRows,
  samplePrior,
  key,
  priority,
  opportunity,
  parseExport,
  csvText,
  briefText,
} from "./model.mjs";
import { audit } from "./audit.mjs";
const $ = (q) => document.querySelector(q);
const panel = $("#tool-panel"),
  modal = $("#modal"),
  body = $("#dialog-body");
const routes = {home:'index.html',workspace:'workspace.html',keywords:'keyword-explorer.html',ranks:'rank-tracking.html',audit:'page-audit.html',brief:'saved-brief.html',agents:'agent-setup.html',selfhost:'self-host.html',guide:'field-guide.html'};
const currentPage = document.body.dataset.page;
const paths = {
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  play:'<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  server:'<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M6 6.5h1M6 17.5h1"/>',
  launch: '<path d="M9 4H4v16h16v-5M13 4h7v7M20 4l-9 9"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.2"/><path d="m15 15 5 5"/>',
  trend: '<path d="m3 17 7-7 4 4 7-9m-6 0h6v6"/>',
  scan: '<path d="M8 3H4v5m12-5h4v5M4 16v5h4m12-5v5h-4M3 12h18"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  file: '<path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6"/>',
  terminal:
    '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v13h5"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  sort: '<path d="M4 6h15M4 12h10M4 18h5"/>',
};
const icon = (n) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' +
  (paths[n] || "") +
  "</svg>";
function icons(root = document) {
  root
    .querySelectorAll("[data-icon]:empty")
    .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
}
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const integer = (n) => n.toLocaleString("en-US");
const CACHE_KEY = "searchfield-v1";
const emptyCache = () => ({ mode: "sample", sample: { saved: [], goal: "" }, own: null });
function readCache() {
  try {
    const s = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (Array.isArray(s?.sample?.saved) &&
        (!s.own || (Array.isArray(s.own.rows) && Array.isArray(s.own.saved)))) return s;
  } catch { /* An unavailable store can still support a preview. */ }
  return null;
}
let cache = readCache() || emptyCache();
function sameProject(a, b) {
  if (!a || !b) return a === b;
  if (a.id || b.id) return a.id === b.id;
  return a.name === b.name && JSON.stringify(a.rows) === JSON.stringify(b.rows);
}
let view = currentPage,
  queryFilter = new URLSearchParams(location.search).get("q") || "",
  focusFilter = "all",
  ordering = currentPage === "ranks" ? "movement" : "opportunity",
  page = 0,
  visibleRows = [],
  timer,
  auditResult = null,
  auditSource = "";
const sample = () => cache.mode !== "own" || !cache.own;
const project = () => (sample() ? cache.sample : cache.own);
const rows = () => (sample() ? sampleRows : cache.own.rows);
const prior = () => (sample() ? samplePrior : (cache.own.prior ?? []));
const label = () => (sample() ? "Publishing · sample" : cache.own.name);
const savedRows = () => {
  const set = new Set(project().saved);
  return rows().filter((r) => set.has(key(r)));
};
function notify(msg) {
  clearTimeout(timer);
  $("#status").textContent = msg;
  timer = setTimeout(() => ($("#status").textContent = ""), 4200);
}
function persist(change, property) {
  const current = readCache() || cache;
  if (property === "own" && !sameProject(cache.own, current.own)) {
    cache = current;
    render();
    notify("The imported project changed in another tab. Review the current data and try again.");
    return false;
  }
  const next = { ...current, sample: { ...current.sample }, own: current.own && { ...current.own } };
  change(next);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    cache = next;
    return true;
  } catch {
    notify("Browser storage is unavailable or full. Your changes could not be saved.");
    return false;
  }
}
window.addEventListener("storage", event => {
  if (event.key !== CACHE_KEY && event.key !== null) return;
  const focused = document.activeElement;
  const goalFocused = focused?.id === "goal";
  const selection = goalFocused ? [focused.selectionStart, focused.selectionEnd] : null;
  cache = readCache() || emptyCache();
  if (view === "audit") updateChrome();
  else render();
  if (goalFocused && $("#goal")) {
    $("#goal").focus({preventScroll:true});
    $("#goal").setSelectionRange(...selection);
  }
});
function openDialog(title, html) {
  if (modal.open) modal.close();
  $("#dialog-title").textContent = title;
  body.innerHTML = html;
  icons(body);
  modal.showModal();
}
$("#close-modal").onclick = () => modal.close();
modal.addEventListener("close", () => {
  if (!modal.open) body.replaceChildren();
});

function download(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copyText(value) {
  try {
    await navigator.clipboard.writeText(value);
    notify("Copied to clipboard.");
  } catch {
    openDialog(
      "Copy text",
      '<label class="field"><span>Select and copy the text below.</span><textarea id="copy-fallback" readonly>' +
        esc(value) +
        "</textarea></label>",
    );
    $("#copy-fallback").select();
  }
}
function updateChrome() {
 const dataset = $("#dataset-text");
 if(dataset) dataset.textContent=sample() ? "Sample project" : cache.own.name;
}
function header(title, desc, action = "") {
 return '<div class="panel-head"><p class="fine">'+desc+'</p>'+action+'</div>';
}
function stats(items) {
  return (
    '<div class="stats">' +
    items
      .map(
        ([name, n]) =>
          '<div class="stat"><span>' +
          esc(name) +
          "</span><strong>" +
          esc(n) +
          "</strong></div>",
      )
      .join("") +
    "</div>"
  );
}
function bookmark(r, id) {
  const saved = project().saved.includes(key(r));
  return (
    '<button class="iconbtn ' +
    (saved ? "saved" : "") +
    '" data-save="' +
    id +
    '" aria-pressed="' +
    saved +
    '" aria-label="' +
    (saved ? "Remove " : "Save ") +
    esc(r.query) +
    (saved ? " from" : " to") +
    ' brief">' +
    icon(saved ? "check" : "bookmark") +
    "</button>"
  );
}
function browserFile(file) {
  return file.arrayBuffer().then((buf) => {
    const a = new Uint8Array(buf);
    return new TextDecoder(
      a[0] === 255 && a[1] === 254
        ? "utf-16le"
        : a[0] === 254 && a[1] === 255
          ? "utf-16be"
          : "utf-8",
    ).decode(buf);
  });
}
function render() {
  updateChrome();
  if (!panel) return;
  panel.dataset.report = view;
  if (view === "workspace") { renderOverview(); return; }
  if (view === "audit") {
    renderAudit();
    return;
  }
  if (view === "brief") {
    renderBrief();
    return;
  }
  const isRank = view === "ranks",
    data = rows(),
    previous = prior(),
    prevMap = new Map(previous.map((r) => [key(r), r.position]));
  if (isRank && !previous.length) {
    panel.innerHTML =
      header(
        "Rank tracking",
        "Compare the average position of matching queries across two exports.",
      ) +
      '<div class="empty"><strong>Add a comparison period</strong><p>Import an earlier Queries CSV for the same property and search type.</p><button class="btn dark" data-import="previous">' +
      icon("upload") +
      "Import earlier CSV</button></div>";
    return;
  }
  const newKeys = new Set(data.map(key));
  const change = (r) =>
    prevMap.has(key(r)) ? prevMap.get(key(r)) - r.position : null;
  const improvements = data.filter((r) => change(r) > 0.05).length,
    matched = data.filter((r) => prevMap.has(key(r))).length;
  const iset = isRank
    ? [
        ["Matched queries", integer(matched)],
        ["Improving", integer(improvements)],
        ["New in this export", integer(data.length - matched)],
      ]
    : [
        ["Queries", integer(data.length)],
        [
          "Search impressions",
          integer(data.reduce((s, r) => s + r.impressions, 0)),
        ],
        ["Search clicks", integer(data.reduce((s, r) => s + r.clicks, 0))],
      ];
  const desc = isRank
    ? sample()
      ? "Illustrative current and prior exports. Positive movement means a better position."
      : "Comparing " +
        esc(cache.own.name) +
        " with " +
        esc(cache.own.priorName) +
        ". Positive movement means a better position."
    : "Find terms already earning impressions and save promising queries to your brief.";
  panel.innerHTML =
    header(
      isRank ? "Rank tracking" : "Keyword explorer",
      desc,
      isRank && !sample()
        ? '<button class="btn plain compact" data-import="previous">Change earlier CSV</button>'
        : "",
    ) +
    stats(iset) +
    '<div class="toolbar"><label class="search">' +
    icon("search") +
    '<input id="query-filter" aria-label="Filter queries" placeholder="Filter queries…" value="' +
    esc(queryFilter) +
    '"></label><select aria-label="Sort queries" id="sort">' +
    (isRank
      ? '<option value="movement">Largest gain</option>'
      : '<option value="opportunity">Opportunity first</option>') +
    '<option value="impressions">Most impressions</option><option value="clicks">Most clicks</option><option value="position">Best position</option></select></div><div id="table-area"></div>';
  const filter=document.createElement("select");
  filter.setAttribute("aria-label",isRank ? "Filter by movement" : "Filter by focus");
  const filters=isRank?[["all","All movements"],["up","Improving"],["down","Declining"],["new","New queries"]]:[["all","All focus areas"],["Near page one","Near page one"],["Defend","Defend"],["Build visibility","Build visibility"]];
  filters.forEach(([v,t])=>filter.add(new Option(t,v)));
  filter.value=focusFilter;
  $("#sort").before(filter);
  filter.onchange=()=>{focusFilter=filter.value;page=0;table()};
  const sort = $("#sort");
  sort.value = ordering;
  if (sort.selectedIndex < 0) {
    sort.selectedIndex = 0;
    ordering = sort.value;
  }
  const absent = isRank ? previous.filter((r) => !newKeys.has(key(r))) : [];
  function table() {
    const matching = data
      .filter(r=>{if(!key(r).includes(queryFilter.toLowerCase().trim()))return false;if(focusFilter==='all')return true;if(!isRank)return priority(r)===focusFilter;const diff=change(r);return focusFilter==='new'?diff===null:diff!==null&&(focusFilter==='up'?diff>0.05:diff<-.05)})
      .slice();
    const score = (r) =>
      ordering === "position"
        ? -r.position
        : ordering === "movement"
          ? (change(r) ?? -Infinity)
          : ordering === "opportunity"
            ? opportunity(r)
            : r[ordering];
    matching.sort(
      (a, b) => score(b) - score(a) || a.query.localeCompare(b.query),
    );
    page = Math.min(Math.max(0, Math.ceil(matching.length / 8) - 1), page);
    visibleRows = matching.slice(page * 8, page * 8 + 8);
    const lines = visibleRows
      .map((r, i) => {
        const p = priority(r),
          d = change(r);
        return (
          '<tr><td><button class="row-link" data-detail="' +
          i +
          '">' +
          esc(r.query) +
          '</button></td><td class="num">' +
          integer(isRank ? r.clicks : r.impressions) +
          '</td><td class="num">' +
          r.position.toFixed(1) +
          "</td><td>" +
          (isRank
            ? '<span class="badge ' +
              (d === null ? "neutral" : d < 0 ? "warm" : "") +
              '">' +
              (d === null ? "New" : (d > 0 ? "+" : "") + d.toFixed(1)) +
              "</span>"
            : '<span class="badge ' +
              (p === "Defend"
                ? "neutral"
                : p === "Build visibility"
                  ? "warm"
                  : "") +
              '">' +
              p +
              "</span>") +
          '</td><td class="num">' +
          bookmark(r, i) +
          "</td></tr>"
        );
      })
      .join("");
    $("#table-area").innerHTML = matching.length
      ? '<div class="table-wrap" role="region" aria-label="Keyword results" tabindex="0"><table><thead><tr><th scope="col">Search query</th><th class="num" scope="col">' +
        (isRank ? "Clicks" : "Impressions") +
        '</th><th class="num" scope="col">Avg. position</th><th scope="col">' +
        (isRank ? "Movement" : "Focus") +
        '</th><th class="num" scope="col">Save</th></tr></thead><tbody>' +
        lines +
        '</tbody></table></div><div class="table-foot"><span>' +
        integer(page * 8 + 1) +
        "–" +
        integer(Math.min(page * 8 + 8, matching.length)) +
        " of " +
        integer(matching.length) +
        ' queries</span><div class="button-row"><button class="btn compact plain" data-page="-1" ' +
        (!page ? "disabled" : "") +
        '>Previous</button><button class="btn compact plain" data-page="1" ' +
        ((page + 1) * 8 >= matching.length ? "disabled" : "") +
        ">Next</button></div></div>"
      : '<div class="empty">No queries match your filter.</div>';
  }
  if (absent.length) {
    const detail = document.createElement("details");
    detail.className = "absent";
    const summary = document.createElement("summary");
    summary.textContent =
      integer(absent.length) +
      " earlier " +
      (absent.length === 1 ? "query is" : "queries are") +
      " absent from this export";
    detail.append(summary);
    const info = document.createElement("p");
    info.className = "fine";
    info.textContent =
      "Export limits and sampling can omit queries. These rows have no current position to compare.";
    detail.append(info);
    const list = document.createElement("p");
    list.className = "fine";
    list.textContent =
      absent
        .slice(0, 20)
        .map((r) => r.query)
        .join(" · ") + (absent.length > 20 ? " · …" : "");
    detail.append(list);
    panel.append(detail);
  }
  sort.onchange = () => {
    ordering = sort.value;
    page = 0;
    table();
  };
  $("#query-filter").oninput = (e) => {
    queryFilter = e.target.value;
    page = 0;
    table();
  };
  table();
}
function save(r) {
  const k = key(r), property = sample() ? "sample" : "own";
  const add = !project().saved.includes(k);
  persist(next => {
    const saved = new Set(next[property].saved);
    if (add) saved.add(k); else saved.delete(k);
    next[property].saved = [...saved];
  }, property);
  render();
}
function details(r) {
  const prev = prior().find((v) => key(v) === key(r)),
    saved = project().saved.includes(key(r));
  openDialog(
    r.query,
    '<p class="dialog-help">' +
      esc(label()) +
      "</p>" +
      stats([
        ["Impressions", integer(r.impressions)],
        ["Clicks", integer(r.clicks)],
        ["Avg. position", r.position.toFixed(1)],
      ]) +
      '<p class="note">Click-through rate: ' +
      ((100 * r.clicks) / r.impressions).toFixed(2) +
      "%. " +
      (prev
        ? "Earlier average position: " + prev.position.toFixed(1) + "."
        : "No matched earlier position.") +
      '</p><p class="dialog-help">The opportunity sort favors queries in positions 4–15 with more impressions and a lower click-through rate. It is an editorial heuristic.</p><button class="btn dark" id="save-detail">' +
      icon("bookmark") +
      (saved ? "Remove from brief" : "Save to brief") +
      "</button>",
  );
  $("#save-detail").onclick = () => {
    save(r);
    modal.close();
  };
}
function datasetMenu() {
  openDialog(
    "Choose a project",
    '<p class="dialog-help">Imported data and saved queries stay in this browser. The sample project is separate.</p><div class="dialog-list"><button class="btn plain" data-mode="sample">' +
      icon("grid") +
      "Publishing · sample</button>" +
      (cache.own
        ? '<button class="btn plain" data-mode="own">' +
          icon("file") +
          esc(cache.own.name) +
          "</button>"
        : "") +
      '<button class="btn dark" id="new-import">' +
      icon("upload") +
      'Import a current CSV</button><button class="text-link bare" id="sample-download">Download sample Queries CSV</button></div>',
  );
  body.querySelectorAll("[data-mode]").forEach(
    (b) =>
      (b.onclick = () => {
        if (!persist(next => { next.mode = b.dataset.mode; })) return;
        queryFilter = "";
        page = 0;
        render();
        modal.close();
      }),
  );
  $("#sample-download").onclick = () =>
    download("sample-queries.csv", csvText(sampleRows), "text/csv");
  $("#new-import").onclick = () => importDialog("current");
}
if ($("#dataset-button")) $("#dataset-button").onclick = datasetMenu;
function importDialog(kind) {
  const previous = kind === "previous";
  openDialog(
    previous ? "Import earlier period" : "Import search queries",
    '<p class="dialog-help">' +
      (previous
        ? "Choose the same Search Console property and search type, using an earlier date range."
        : "In Google Search Console, export Performance → Search results → Queries as CSV. You can also paste CSV or tab-separated rows.") +
      '</p><div class="field"><label for="project-name">' +
      (previous ? "Earlier period label" : "Project or period label") +
      '</label><input id="project-name" maxlength="65" placeholder="' +
      (previous ? "e.g. November queries" : "e.g. My website · December") +
      '"></div><div class="field"><label for="csv-file">Choose a CSV or TSV</label><input id="csv-file" type="file" accept=".csv,.tsv,.txt,text/csv"></div><div class="field"><label for="csv-text">Or paste rows</label><textarea id="csv-text" placeholder="Query,Clicks,Impressions,Position"></textarea></div><div id="import-feedback" role="status"></div><div class="button-row"><button class="btn dark" id="review-import">Preview import</button><button class="bare" id="csv-example">Get sample CSV</button></div>',
  );
  let staged = null,
    readId = 0;
  function invalidate() {
    staged = null;
    $("#import-feedback").textContent = "";
    $("#review-import").textContent = "Preview import";
  }
  $("#csv-text").oninput = () => {
    readId++;
    $("#csv-file").value = "";
    $("#review-import").disabled = false;
    invalidate();
  };
  $("#csv-file").onchange = async (e) => {
    const f = e.target.files[0],
      request = ++readId;
    if (!f) return;
    invalidate();
    $("#csv-text").value = "";
    if (f.size > 2000000) {
      $("#import-feedback").textContent = "Choose a file smaller than 2 MB.";
      return;
    }
    const area = $("#csv-text"),
      btn = $("#review-import");
    btn.disabled = true;
    try {
      const value = await browserFile(f);
      if (request !== readId || !area.isConnected) return;
      area.value = value;
      if (!$("#project-name").value)
        $("#project-name").value = f.name.replace(/\.[^.]+$/, "").slice(0, 65);
    } catch {
      $("#import-feedback").textContent = "Could not read this file.";
    } finally {
      if (request === readId && btn.isConnected) btn.disabled = false;
    }
  };
  $("#csv-example").onclick = () =>
    download("sample-queries.csv", csvText(sampleRows), "text/csv");
  $("#review-import").onclick = () => {
    const feedback = $("#import-feedback");
    if (!staged) {
      try {
        staged = parseExport($("#csv-text").value);
        feedback.innerHTML =
          '<p class="note">' +
          integer(staged.rows.length) +
          " usable queries. " +
          staged.invalid +
          " invalid rows skipped." +
          (!previous && cache.own
            ? " Continuing replaces your imported project, comparison and saved brief."
            : "") +
          "</p>";
        $("#review-import").textContent = "Use this export";
      } catch (e) {
        feedback.innerHTML = '<p class="note error">' + esc(e.message) + "</p>";
      }
      return;
    }
    const name =
      $("#project-name").value.trim() ||
      (previous ? "Earlier export" : "My search project");
    const saved = persist(next => {
      if (previous) {
        next.own.prior = staged.rows;
        next.own.priorName = name;
      } else {
        next.own = { id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2), name, rows: staged.rows, prior: [], priorName: "", saved: [], goal: "" };
        next.mode = "own";
      }
    }, "own");
    if (!saved) {
      feedback.textContent = "Import could not be saved. Your CSV is still here. Check available browser storage and preview the import again.";
      staged = null;
      $("#review-import").textContent = "Preview import";
      return;
    }
    modal.close();
    queryFilter = "";
    page = 0;
    go(previous ? "ranks" : "keywords");
    if (saved)
      notify(
        "Export imported. " +
          integer(staged.rows.length) +
          " queries available.",
      );
  };
}
function renderAudit() {
  panel.innerHTML =
    header(
      "Page audit",
      "Check eight on-page signals in a saved HTML file or pasted page source.",
    ) +
    '<div class="audit-form"><label class="field-label" for="html-source">Page HTML</label><textarea id="html-source" placeholder="Paste the HTML source of a page here…">' +
    esc(auditSource) +
    '</textarea><label class="field"><span class="field-label">Or choose an HTML file</span><input type="file" id="html-file" accept=".html,.htm,text/html"></label><div class="button-row"><button id="run-audit" class="btn dark">' +
    icon("scan") +
    'Run page audit</button><button class="btn plain" id="audit-example">Try sample HTML</button></div><p class="fine">Analyzed locally. The audit checks the supplied markup, including titles, headings, indexing directives and image descriptions.</p></div><div id="audit-results" class="audit-result" aria-live="polite"></div>';
  const input = $("#html-source"),
    result = $("#audit-results");
  let revision = 0;
  function clearResult() {
    auditResult = null;
    result.innerHTML = "";
  }
  input.oninput = () => {
    revision++;
    auditSource = input.value;
    clearResult();
  };
  $("#html-file").onchange = async (e) => {
    const f = e.target.files[0],
      id = ++revision;
    if (!f) return;
    try {
      if (f.size > 2000000) throw Error("Choose a file smaller than 2 MB.");
      const text = await browserFile(f);
      if (!input.isConnected || revision !== id) return;
      auditSource = input.value = text;
      clearResult();
    } catch (e) {
      result.textContent = e.message;
    }
  };
  $("#audit-example").onclick = () => {
    revision++;
    auditSource = input.value =
      '<!doctype html>\n<html lang="en"><head>\n<title>A Field Guide to Independent Publishing</title>\n<meta name="viewport" content="width=device-width, initial-scale=1">\n</head><body>\n<h1>Independent publishing</h1>\n<img src="book-cover.jpg">\n</body></html>';
    clearResult();
  };
  function display() {
    if (!auditResult) return;
    const { title, items } = auditResult;
    result.innerHTML =
      "<h3>" +
      items.filter((r) => r.ok).length +
      " of " +
      items.length +
      ' checks passed</h3><p class="fine">' +
      esc(title) +
      "</p><ul>" +
      items
        .map(
          (r) =>
            '<li><span class="badge ' +
            (r.ok ? "" : "warm") +
            '">' +
            (r.ok ? "Pass" : "Review") +
            "</span><div><strong>" +
            esc(r.name) +
            '</strong><p class="fine">' +
            esc(r.detail) +
            "</p></div></li>",
        )
        .join("") +
      '</ul><button class="btn plain" id="audit-export">' +
      icon("download") +
      'Export audit</button><p class="fine done-for-you">Want this done across your site? <a class="text-link" href="./index.html#hire">We can review up to ten pages for you</a> and send a written list of edits.</p>';
    $("#audit-export").onclick = () =>
      download(
        "searchfieldseo-page-audit.md",
        "# Page audit — " +
          title +
          "\n\n" +
          items
            .map(
              (r) =>
                "- " +
                (r.ok ? "Pass" : "Review") +
                " — " +
                r.name +
                ": " +
                r.detail,
            )
            .join("\n"),
        "text/markdown",
      );
  }
  $("#run-audit").onclick = () => {
    try {
      auditSource = input.value;
      auditResult = audit(auditSource);
      display();
    } catch (e) {
      auditResult = null;
      result.textContent = e.message;
    }
  };
  display();
}
function renderBrief() {
  const selected = savedRows();
  panel.innerHTML =
    header(
      "Saved brief",
      "Collect queries for one editorial assignment and export a brief with the evidence.",
    ) +
    (selected.length
      ? '<ul class="brief-list">' +
        selected
          .map(
            (r, i) =>
              "<li><div><strong>" +
              esc(r.query) +
              "</strong><small>" +
              integer(r.impressions) +
              " impressions · position " +
              r.position.toFixed(1) +
              '</small></div><button class="iconbtn" data-remove="' +
              i +
              '" aria-label="Remove ' +
              esc(r.query) +
              '">' +
              icon("x") +
              "</button></li>",
          )
          .join("") +
        '</ul><label class="field"><span>Editorial goal</span><input id="goal" maxlength="230" placeholder="e.g. Improve our independent publishing guide" value="' +
        esc(project().goal) +
        '"></label><pre id="brief-output" class="brief-output"></pre><div class="button-row"><button class="btn dark" id="copy-brief">' +
        icon("copy") +
        'Copy brief</button><button class="btn plain" id="export-brief">' +
        icon("download") +
        'Download brief</button><button class="btn plain" id="export-saved">Export CSV</button></div>'
      : '<div class="empty"><strong>Your brief starts with a query.</strong><p>Use the bookmark beside a query to add its search evidence here.</p><a class="btn dark" href="./keyword-explorer.html">Browse queries</a></div>');
  const revisions = document.createElement("p");
  const revLink = document.createElement("a");
  revLink.className = "text-link";
  revLink.href = "./search-console.html#sc-drafts";
  revLink.textContent = "Open page revision briefs";
  revisions.append(revLink);
  panel.append(revisions);
  if (!selected.length) return;
  const contents = () => briefText(savedRows(), label(), project().goal);
  $("#brief-output").textContent = contents();
  $("#goal").oninput = (e) => {
    const value = e.target.value, property = sample() ? "sample" : "own";
    if (!persist(next => { next[property].goal = value; }, property)) return;
    $("#brief-output").textContent = contents();
  };
  $("#copy-brief").onclick = () => copyText(contents());
  $("#export-brief").onclick = () =>
    download("searchfieldseo-editorial-brief.md", contents(), "text/markdown");
  $("#export-saved").onclick = () =>
    download("searchfieldseo-saved-queries.csv", csvText(savedRows()), "text/csv");
  panel
    .querySelectorAll("[data-remove]")
    .forEach(
      (b) => (b.onclick = () => save(selected[Number(b.dataset.remove)])),
    );
}
function go(dest) {
 if(currentPage===dest) render(); else location.assign("./"+routes[dest]);
}
function renderOverview() {
 const data=rows(), impressions=data.reduce((sum,r)=>sum+r.impressions,0), clicks=data.reduce((sum,r)=>sum+r.clicks,0);
 const best=[...data].sort((a,b)=>opportunity(b)-opportunity(a)).slice(0,4);
 const opportunities=best.map(r=>'<li><a href="./keyword-explorer.html?q='+encodeURIComponent(r.query)+'"><span>'+esc(r.query)+'</span><small>Position '+r.position.toFixed(1)+'</small></a></li>').join('');
 const bands=[['Top 3',1,4],['Positions 4–10',4,11],['Positions 11–20',11,21],['Beyond 20',21,Infinity]];
 const buckets=bands.map(([name,lo,hi])=>{const n=data.filter(r=>r.position>=lo&&r.position<hi).length;return '<div class="dist-row"><span>'+name+'<strong>'+integer(n)+'</strong></span><progress aria-label="'+name+'" value="'+n+'" max="'+Math.max(1,data.length)+'"></progress></div>'}).join('');
 panel.innerHTML=stats([['Search impressions',integer(impressions)],['Search clicks',integer(clicks)],['Average CTR',impressions?(100*clicks/impressions).toFixed(1)+'%':'—']])+
 '<div class="overview-grid"><section><h2>Queries to investigate</h2><p>Ranked by impressions, position and click-through rate.</p><ul class="overview-list">'+opportunities+'</ul><a class="text-link" href="./keyword-explorer.html">View all '+integer(data.length)+' queries</a></section><section class="distribution"><h2>Position distribution</h2><p>Query counts by average search position.</p>'+buckets+'</section></div>'+
 '<section class="overview-links"><h2>Continue your work</h2><p><a class="btn dark" href="./weekly-shortlist.html">Open weekly editorial shortlist</a></p><p><a class="text-link" href="./search-console.html">Find pages losing clicks in Google Search Console</a></p><p>'+integer(project().saved.length)+' saved '+(project().saved.length===1?'query':'queries')+' in your editorial brief.</p><div><a class="btn plain" href="./revision-tracker.html">Review published edits</a><a class="btn plain" href="./rank-tracking.html">Compare rankings</a><a class="btn plain" href="./saved-brief.html">Open saved brief</a></div></section>';
}
document.addEventListener("click", (e) => {
  const imp = e.target.closest("[data-import]");
  if (imp) {
    importDialog(imp.dataset.import);
    return;
  }
  const b = e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-detail"))
    details(visibleRows[Number(b.dataset.detail)]);
  if (b.hasAttribute("data-save")) {
    const i = Number(b.dataset.save);
    save(visibleRows[i]);
    panel
      .querySelector('[data-save="' + i + '"]')
      ?.focus({ preventScroll: true });
  }
  if (b.hasAttribute("data-page")) {
    page += Number(b.dataset.page);
    render();
  }
});
const disclosures=[...document.querySelectorAll('.nav-drop,.mobile-nav')];
disclosures.forEach(item=>item.addEventListener('toggle',()=>{if(item.open)disclosures.filter(x=>x!==item).forEach(x=>x.open=false)}));
document.addEventListener('click',e=>disclosures.filter(x=>!x.contains(e.target)).forEach(x=>x.open=false));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){for(const d of disclosures)if(d.open){d.open=false;d.querySelector('summary').focus()}}});
const deployedWithBackend =
  document.documentElement.dataset.backend === "same-origin";
async function showLiveImport() {
  openDialog(
    "Import from Search Console",
    '<p class="dialog-help">Read the top 500 queries from the last 28 days in a connected OpenSEO project. The key goes only to this installation and is held for this dialog.</p><div class="field"><label for="instance-key">OpenSEO API key</label><input id="instance-key" type="password" autocomplete="off" placeholder="oseo_…"></div><button id="list-projects" class="btn dark">List my projects</button><div id="live-status" class="fine" role="status"></div><div id="live-projects"></div>',
  );
  const field = $("#instance-key"),
    projectsButton = $("#list-projects"),
    status = $("#live-status"),
    box = $("#live-projects");
  async function run(btn, fn) {
    btn.disabled = true;
    status.textContent = "Reading from OpenSEO…";
    try {
      await fn();
    } catch (e) {
      if (status.isConnected)
        status.textContent =
          e.name === "AbortError"
            ? "The server did not respond in time. Try again."
            : e.message;
    } finally {
      if (btn.isConnected) btn.disabled = false;
    }
  }
  projectsButton.onclick = () =>
    run(projectsButton, async () => {
      const token = field.value.trim();
      if (!token) throw Error("Enter an API key from OpenSEO settings.");
      const { liveSearchConsole } = await import("./live.mjs");
      const client = liveSearchConsole(token),
        projects = await client.projects();
      if (!modal.open || !box.isConnected) return;
      field.value = "";
      if (!projects?.length) {
        status.textContent =
          "Create a project in the live platform and connect Search Console first.";
        return;
      }
      field.closest(".field").hidden = true;
      projectsButton.hidden = true;
      status.textContent = "";
      box.innerHTML =
        '<div class="field"><label for="live-project">Connected project</label><select id="live-project">' +
        projects
          .map(
            (p, i) => '<option value="' + i + '">' + esc(p.name) + "</option>",
          )
          .join("") +
        '</select></div><button class="btn dark" id="fetch-queries">Preview queries</button>';
      const load = $("#fetch-queries");
      load.onclick = () =>
        run(load, async () => {
          const selected = projects[Number($("#live-project").value)];
          const r = await client.queries(selected.id);
          if (!modal.open || !box.isConnected) return;
          if (!r.rows?.length)
            throw Error(
              "This project returned no queries for the last 28 days.",
            );
          const records = r.rows
            .filter(
              (x) =>
                x.keys?.[0] &&
                Number.isFinite(x.position) &&
                x.position >= 1 &&
                x.impressions > 0,
            )
            .map((x) => ({
              query: x.keys[0],
              clicks: x.clicks,
              impressions: x.impressions,
              position: x.position,
            }));
          if (!records.length)
            throw Error("There were no queries with position data.");
          importDialog("current");
          $("#csv-text").value = csvText(records);
          $("#project-name").value = (
            selected.name +
            " · " +
            r.startDate +
            " to " +
            r.endDate
          ).slice(0, 65);
          $("#review-import").click();
        });
    });
}
if (deployedWithBackend) {
 const actions=document.querySelector('.data-actions');
 if(actions && ['localhost','127.0.0.1','[::1]'].includes(location.hostname)){
  const button=document.createElement('button');button.className='btn plain';button.textContent='Sync Search Console';button.onclick=showLiveImport;actions.append(button);
 }
 if($('#origin'))$('#origin').value=location.origin;
 const link=$('#kit-download');if(link){link.href='/';link.removeAttribute('download');link.textContent='Open live platform'}
 const live=document.createElement('a');live.href='/';live.textContent='Live OpenSEO';document.querySelector('.atlas-footer nav')?.append(live);
}
function setup() {
  let origin;
  try {
    const u = new URL($("#origin").value);
    if (
      u.username ||
      u.password ||
      u.pathname !== "/" ||
      u.search ||
      u.hash ||
      !(
        u.protocol === "https:" ||
        (u.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
      )
    )
      throw Error();
    origin = u.origin;
  } catch {
    $("#command").textContent =
      "Enter an HTTPS server origin, or http://localhost with its port.";
    $("#copy-setup").disabled = true;
    return;
  }
  $("#copy-setup").disabled = false;
  const url = origin + "/mcp",
    client = $("#client").value;
  $("#command").textContent =
    client === "Codex"
      ? "codex mcp add openseo --url " + url + "\ncodex mcp login openseo"
      : client === "Claude Code"
        ? "claude mcp add --transport http openseo " +
          url +
          "\nOpen Claude Code and use /mcp to sign in."
        : "Enable Developer mode in ChatGPT settings. In Plugins or Apps, create a custom MCP app with this server URL and select OAuth.\n" +
          url;
}
if($('#origin')){$('#origin').oninput=setup;$('#client').onchange=setup;$('#copy-setup').onclick=()=>copyText($('#command').textContent);setup()}
if (currentPage === "selfhost") {
  // A fresh source checkout works before its optional download bundles are built.
  for (const link of document.querySelectorAll('a[download][href^="./downloads/"]')) {
    fetch(link.href, {method:"HEAD"}).then(response => {
      if (response.status !== 404 && response.status !== 410 &&
          !(response.ok && response.headers.get("content-type")?.includes("text/html"))) return;
      const guide = $("#build-downloads");
      guide.hidden = false;
      link.removeAttribute("download");
      link.href = "#build-downloads";
      link.textContent = "Build " + (link.id === "kit-download" ? "the self-host kit" :
        link.textContent.includes("README") ? "the README download" : "the source download");
    }).catch(() => { /* Keep the normal download action for transient network errors. */ });
  }
}
if($('#copy-install'))$('#copy-install').onclick=()=>copyText($('#install-cmd').textContent);
icons();
const legacy=location.hash.slice(1);
if(currentPage==='home' && legacy && legacy!=='home' && Object.hasOwn(routes,legacy))location.replace('./'+routes[legacy]);
else render();
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
