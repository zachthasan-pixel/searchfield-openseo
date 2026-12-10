// Free homepage check: asks the server for one page's HTML, then runs the same
// audit as the studio's page audit in the browser.
import { audit } from "./audit.mjs";
const AUDIT_URL = "https://buy.stripe.com/3cI9AVb4KeHPbmnbaqcQU00";
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const form = $("#check-form"),
  input = $("#check-url"),
  status = $("#check-status"),
  results = $("#check-results"),
  button = form?.querySelector("button");

function show(url, { title, items }, truncated) {
  const passed = items.filter((r) => r.ok).length,
    review = items.length - passed;
  const next = review
    ? "<h3>" +
      review +
      (review === 1 ? " thing" : " things") +
      " to fix on this page.</h3><p>These are quick edits you can make yourself. The harder question is which of your pages to edit first, and that depends on what people search for.</p>"
    : "<h3>This page passes every check.</h3><p>The basics are in place. What this check can’t tell you is which pages are losing clicks or sitting just off the first page of results.</p>";
  results.innerHTML =
    "<h2>" +
    passed +
    " of " +
    items.length +
    ' checks passed</h2><p class="fine">' +
    esc(title) +
    " · " +
    esc(url) +
    (truncated ? " · Only the first 1 MB of the page was read." : "") +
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
    '</ul><div class="check-next">' +
    next +
    '<p>The written audit reviews up to ten pages against your Google Search Console data and sends the edits in priority order. $149, one time, with a full refund if it isn’t useful.</p><div class="home-actions"><a class="btn dark" href="' +
    AUDIT_URL +
    '" ping="/go/audit?from=check" rel="noopener">Buy an audit · $149</a><a class="btn light" href="./seo-audit.html">How the audit works</a><a class="text-link" href="./sample-audit.html">See a sample report</a></div></div>';
  results.hidden = false;
  results.scrollIntoView({ behavior: "smooth", block: "start" });
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const value = input.value.trim();
  if (!value) {
    status.textContent = "Enter your web address first.";
    input.focus();
    return;
  }
  button.disabled = true;
  results.hidden = true;
  status.textContent = "Reading the page…";
  try {
    const response = await fetch(
      "./api/check?url=" + encodeURIComponent(value),
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok)
      throw Error(data.error || "The check is unavailable right now.");
    show(data.url, audit(data.html), data.truncated);
    status.textContent = "";
  } catch (error) {
    status.textContent =
      error.message || "The check is unavailable right now.";
  } finally {
    button.disabled = false;
  }
});
