import { revision, json } from "./revision.mjs";
import { check } from "./check.mjs";

// The build injects an exact asset inventory with hashes for the two large downloads.
const files = SEARCHFIELD_FILES;
const releases = SEARCHFIELD_DOWNLOADS;
const reply = (text, status) => new Response(text, { status });
const hex = (bytes) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
async function upload(request, env, name) {
  const release = releases[name];
  if (!release || request.method !== "PUT") return reply("Not found", 404);
  if (!env.RELEASES) return reply("Storage is unavailable", 503);
  // Only the exact bytes of an artifact compiled into this release can be written.
  if (Number(request.headers.get("Content-Length")) !== release.size)
    return reply("Incorrect file size", 400);
  const body = await request.arrayBuffer();
  if (
    body.byteLength !== release.size ||
    hex(await crypto.subtle.digest("SHA-256", body)) !== release.hash
  )
    return reply("Incorrect checksum", 422);
  await env.RELEASES.put(release.hash, body);
  return new Response(null, { status: 204 });
}
// Pages are revalidated on every visit; images and fonts change rarely, and
// scripts and styles keep a short life because their names carry no version.
function cachePolicy(item) {
  if (item.name) return "private, no-cache";
  if (/^(image|font|video)\//.test(item.type))
    return "public, max-age=604800, stale-while-revalidate=86400";
  if (/^text\/(css|javascript)/.test(item.type))
    return "public, max-age=3600, stale-while-revalidate=86400";
  return "public, max-age=0, must-revalidate";
}
function fileResponse(request, item, load, found = 200) {
  const headers = {
    "Content-Type": item.type,
    "Content-Length": String(item.size),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cache-Control": cachePolicy(item),
  };
  if (item.name)
    headers["Content-Disposition"] = 'attachment; filename="' + item.name + '"';
  const range = request.headers.get("Range");
  let start = 0,
    end = item.size - 1,
    status = found;
  if (range && found === 200) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!parts || (!parts[1] && !parts[2]))
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + item.size },
      });
    start = parts[1]
      ? Number(parts[1])
      : Math.max(0, item.size - Number(parts[2]));
    end =
      parts[1] && parts[2]
        ? Math.min(Number(parts[2]), item.size - 1)
        : item.size - 1;
    if (start > end || start >= item.size)
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": "bytes */" + item.size },
      });
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + item.size;
    headers["Content-Length"] = String(end - start + 1);
    status = 206;
  }
  if (request.method === "HEAD") return new Response(null, { status, headers });
  return load(start, end).then((body) =>
    body
      ? new Response(body, { status, headers })
      : reply("Download unavailable", 503),
  );
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/revision") {
      // Hosted behind a signed-in gateway unless SUGGESTIONS is "public", where
      // revision.mjs checks each visitor and caps them by address instead.
      if (
        request.method === "POST" &&
        env.SUGGESTIONS !== "public" &&
        !request.headers.get("oai-authenticated-user-id")
      )
        return json(
          { error: "Sign in to SearchfieldSEO to request a revision." },
          401,
        );
      return revision(request, env);
    }
    if (path === "/api/check") return check(request);
    if (path === "/go/audit") {
      // Buy buttons ping this address when clicked. The log line is the count.
      if (request.method !== "POST") return reply("Not found", 404);
      const from = new URL(request.url).searchParams.get("from") || "";
      console.log(
        JSON.stringify({ event: "buy-click", from: from.slice(0, 40) }),
      );
      return new Response(null, { status: 204 });
    }
    if (path.startsWith("/api/release-download/"))
      // Uploads rely on the gateway's sign-in, so a public deployment has none.
      return env.SUGGESTIONS === "public"
        ? reply("Not found", 404)
        : upload(request, env, path.slice("/api/release-download/".length));
    if (!["GET", "HEAD"].includes(request.method))
      return reply("Method not allowed", 405);
    const key = path === "/" ? "/index.html" : path;
    const name = key.split("/").pop();
    if (key === "/downloads/" + name && Object.hasOwn(releases, name)) {
      const item = releases[name];
      return fileResponse(
        request,
        item,
        async (start, end) =>
          (
            await env.RELEASES?.get(item.hash, {
              range: { offset: start, length: end - start + 1 },
            })
          )?.body,
      );
    }
    const item = files[key] || files[key.replace(/\/$/, "") + ".html"];
    const bytes = (entry) => async (start, end) =>
      Uint8Array.from(atob(entry.data), (char) => char.charCodeAt(0)).subarray(
        start,
        end + 1,
      );
    if (!item) {
      const missing = files["/404.html"];
      return missing
        ? fileResponse(request, missing, bytes(missing), 404)
        : reply("Page not found", 404);
    }
    return fileResponse(request, item, bytes(item));
  },
};
