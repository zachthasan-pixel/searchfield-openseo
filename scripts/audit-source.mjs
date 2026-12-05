import { parse } from "parse5";
export function audit(source) {
  if (!source.trim() || !/<[a-z][\s\S]*>/i.test(source))
    throw Error(
      "Paste HTML source or choose an HTML file before running the audit.",
    );
  if (source.length > 2000000)
    throw Error("Use a page source smaller than 2 MB.");
  const nodes = [];
  const pending = [parse(source)];
  while (pending.length) {
    const n = pending.pop();
    if (n.namespaceURI === "http://www.w3.org/1999/xhtml") nodes.push(n);
    for (let i = (n.childNodes?.length || 0) - 1; i >= 0; i--)
      pending.push(n.childNodes[i]);
  }
  const all = (t) => nodes.filter((n) => n.tagName === t),
    attr = (n, k) => n?.attrs?.find((a) => a.name === k)?.value ?? "",
    txt = (n) =>
      n
        ? (n.childNodes || [])
            .map((c) => (c.nodeName === "#text" ? c.value : txt(c)))
            .join("")
            .trim()
        : "";
  const inHead = (n) => n.parentNode?.tagName === "head";
  const meta = (n) =>
      attr(
        all("meta").find((m) => inHead(m) && attr(m, "name").trim().toLowerCase() === n),
        "content",
      ).trim(),
    title = txt(all("title").find(inHead)),
    desc = meta("description"),
    h1 = all("h1"),
    canonical = attr(
      all("link").find((l) =>
        inHead(l) && attr(l, "rel").toLowerCase().split(/\s+/).includes("canonical"),
      ),
      "href",
    ).trim(),
    images = all("img"),
    missing = images.filter(
      (n) => !n.attrs.some((a) => a.name === "alt"),
    ).length;
  const items = [];
  const add = (name, ok, detail) => items.push({ name, ok, detail });
  add(
    "Page title",
    !!title,
    title || "Add a descriptive title inside the head.",
  );
  add(
    "Meta description",
    !!desc,
    desc || "Write a short summary that explains what readers will find.",
  );
  add(
    "Primary heading",
    h1.length === 1 && !!txt(h1[0]),
    h1.length === 1
      ? txt(h1[0]) || "Give the H1 visible text."
      : "Found " + h1.length + " H1 elements. Review the main page heading.",
  );
  add(
    "Canonical link",
    !!canonical,
    canonical || "Specify the preferred URL if this page has duplicates.",
  );
  add(
    "Document language",
    !!attr(all("html")[0], "lang").trim(),
    attr(all("html")[0], "lang") || "Add a lang attribute to the HTML element.",
  );
  add(
    "Mobile viewport",
    /width\s*=\s*device-width/i.test(meta("viewport")),
    meta("viewport") || "Add a viewport meta tag for mobile screens.",
  );
  add(
    "Image alt attributes",
    !missing,
    missing
      ? missing +
          " of " +
          images.length +
          " images lack an alt attribute. Add descriptive text or an empty alt for decoration."
      : images.length
        ? "All " + images.length + " images include an alt attribute."
        : "No images found.",
  );
  const robots = all("meta")
    .filter(m => ["robots", "googlebot"].includes(attr(m, "name").trim().toLowerCase()))
    .map(m => attr(m, "content").trim()).filter(Boolean).join(", ");
  add(
    "Indexing directive",
    !/(?:^|[,\s])(noindex|none)(?:$|[,\s])/i.test(robots),
    robots || "No restrictive Google Search robots meta directive found in this HTML.",
  );
  return { title: title || "Untitled page", items };
}
