import { json } from "./revision.mjs";

// Fetches one public web page for the free homepage check and returns its HTML.
// The browser runs the audit; this only reads the page on the visitor's behalf.
const LIMIT = 1000000;
const PER_MINUTE = 6;
const BLOCKED_ENDINGS =
  /\.(local|localhost|internal|intranet|lan|home|corp|test|invalid|example|onion|arpa)$/;
const fail = (error, status = 400) => json({ error }, status);

// Accepts only an ordinary public address: http or https, a real domain name,
// the default port, no sign-in details and never this site itself.
export function target(raw, self) {
  let text = String(raw || "").trim();
  if (!text || text.length > 2000) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = "https://" + text;
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!["http:", "https:"].includes(url.protocol)) return null;
  if (url.username || url.password || url.port) return null;
  if (host.startsWith("[") || /^[\d.]+$/.test(host)) return null;
  if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host)) return null;
  if (BLOCKED_ENDINGS.test(host)) return null;
  if (self && (host === self || host.endsWith("." + self))) return null;
  url.hash = "";
  return url;
}

// A small per-address throttle kept in the edge cache. It is approximate, which
// is enough to stop one visitor from using the check as a bulk fetcher.
async function allowed(request) {
  if (typeof caches === "undefined" || !caches.default) return true;
  const who = request.headers.get("CF-Connecting-IP") || "unknown";
  const minute = Math.floor(Date.now() / 60000);
  const key = new Request(
    "https://throttle.invalid/" + encodeURIComponent(who) + "/" + minute,
  );
  const seen = Number(await (await caches.default.match(key))?.text()) || 0;
  if (seen >= PER_MINUTE) return false;
  await caches.default.put(
    key,
    new Response(String(seen + 1), {
      headers: { "Cache-Control": "max-age=120" },
    }),
  );
  return true;
}

async function limitedHtml(response) {
  const reader = response.body?.getReader();
  if (!reader) return { html: "", truncated: false };
  const parts = [];
  let size = 0,
    truncated = false;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (size + value.length > LIMIT) {
      parts.push(value.subarray(0, LIMIT - size));
      truncated = true;
      await reader.cancel();
      break;
    }
    parts.push(value);
    size += value.length;
  }
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  return { html: new TextDecoder().decode(bytes), truncated };
}

export async function check(request, fetcher = fetch) {
  if (request.method !== "GET") return fail("Not found", 404);
  const here = new URL(request.url);
  const self = here.hostname.toLowerCase();
  let url = target(here.searchParams.get("url"), self);
  if (!url)
    return fail(
      "Enter a public web address, such as example.com. Addresses with a port, a sign-in or a private network name can’t be checked.",
    );
  if (!(await allowed(request)))
    return fail("That is a lot of checks in one minute. Try again shortly.", 429);
  try {
    let response;
    // Redirects are followed by hand so every hop is held to the same rules.
    for (let hop = 0; ; hop++) {
      response = await fetcher(url.href, {
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers: {
          "User-Agent":
            "SearchfieldSEO-PageCheck/1.0 (+https://searchfieldseo.com/homepage-check.html)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      if (response.status < 300 || response.status >= 400) break;
      const next = response.headers.get("Location");
      await response.body?.cancel();
      const to = next && target(new URL(next, url).href, self);
      if (!to || hop >= 4)
        return fail("The page redirects somewhere that can’t be checked.", 422);
      url = to;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return fail(
        "The page answered with status " +
          response.status +
          ". Check the address, or paste the page’s HTML into the page audit instead.",
        422,
      );
    }
    if (!/html/i.test(response.headers.get("Content-Type") || "")) {
      await response.body?.cancel();
      return fail("That address is not a web page.", 422);
    }
    const { html, truncated } = await limitedHtml(response);
    return json({ url: url.href, html, truncated });
  } catch {
    return fail(
      "The page could not be reached in time. Check the address and try again.",
      504,
    );
  }
}
