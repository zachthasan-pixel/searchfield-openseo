// Calls only this installation's two read-only OpenSEO tools.
export function liveSearchConsole(token) {
  let id = 0,
    version = "2025-03-26",
    session = "";
  async function call(method, params, notification = false) {
    const headers = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: "Bearer " + token,
    };
    if (method !== "initialize") headers["MCP-Protocol-Version"] = version;
    if (session) headers["Mcp-Session-Id"] = session;
    const request = { jsonrpc: "2.0", method, params };
    if (!notification) request.id = ++id;
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 30000);
    try {
      const r = await fetch("/mcp", {
        method: "POST",
        headers,
        body: JSON.stringify(request),
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
      });
      if (!r.ok)
        throw Error(
          r.status === 401 || r.status === 403
            ? "This installation did not accept that OpenSEO key."
            : "The OpenSEO server returned HTTP " + r.status + ".",
        );
      session = r.headers.get("Mcp-Session-Id") || session;
      if (notification) return;
      const reply = await r.json();
      if (reply.error)
        throw Error(
          reply.error.message ||
            "The OpenSEO server could not complete the request.",
        );
      return reply.result;
    } finally {
      clearTimeout(timer);
    }
  }
  async function tool(name, args) {
    const r = await call("tools/call", { name, arguments: args });
    if (r.isError || r.structuredContent?.ok === false)
      throw Error(
        r.content?.find((x) => x.type === "text")?.text ||
          "Check the project’s Search Console connection.",
      );
    return r.structuredContent;
  }
  return {
    async projects() {
      const r = await call("initialize", {
        protocolVersion: version,
        capabilities: {},
        clientInfo: { name: "SearchfieldSEO", version: "1.0.0" },
      });
      version = r.protocolVersion;
      await call("notifications/initialized", {}, true);
      return (await tool("list_projects", {})).projects;
    },
    async queries(projectId) {
      return tool("get_search_console_performance", {
        projectId,
        dimensions: ["query"],
        dateRange: "last_28_days",
        rowLimit: 500,
      });
    },
  };
}
