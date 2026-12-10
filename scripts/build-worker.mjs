import { build } from "esbuild";
import { createHash } from "node:crypto";
import { readdir, readFile, mkdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const dist = join(root, "dist"),
  files = {},
  downloads = {};
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".woff2": "font/woff2",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".csv": "text/csv; charset=utf-8",
  ".zip": "application/zip",
};
for (const directory of ["", "assets", "downloads"]) {
  for (const entry of await readdir(join(dist, directory), {
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const type = types[extname(entry.name)];
    if (!type) throw Error("Unknown public file type: " + entry.name);
    const bytes = await readFile(join(dist, directory, entry.name));
    if (type === "application/zip") {
      downloads[entry.name] = {
        name: entry.name,
        type,
        size: bytes.length,
        hash: createHash("sha256").update(bytes).digest("hex"),
      };
    } else {
      files["/" + [directory, entry.name].filter(Boolean).join("/")] = {
        type,
        size: bytes.length,
        data: bytes.toString("base64"),
      };
    }
  }
}
for (const name of [
  "searchfield-self-host.zip",
  "searchfield-repository.zip",
]) {
  if (!downloads[name])
    throw Error("Build the release downloads before packaging the worker.");
}
await mkdir(join(dist, "server"), { recursive: true });
await build({
  entryPoints: [join(root, "server/worker.mjs")],
  outfile: join(dist, "server/index.js"),
  platform: "browser",
  format: "esm",
  target: "es2022",
  bundle: true,
  minify: true,
  legalComments: "inline",
  define: {
    SEARCHFIELD_FILES: JSON.stringify(files),
    SEARCHFIELD_DOWNLOADS: JSON.stringify(downloads),
  },
});
