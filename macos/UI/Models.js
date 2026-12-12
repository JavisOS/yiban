(() => {
  "use strict";

  const endpoints = {
    openai: "https://api.openai.com/v1/models",
    anthropic: "https://api.anthropic.com/v1/models",
    deepseek: "https://api.deepseek.com/models",
    gemini: "https://generativelanguage.googleapis.com/v1beta/models"
  };

  async function list({ provider, baseUrl, apiKey }, { fetcher = nativeFetch, signal } = {}) {
    if (typeof apiKey !== "string" || !/^[!-~]{1,2048}$/.test(apiKey)) {
      throw new Error("请检查 API 密钥。");
    }
    const anthropic = provider === "anthropic" || provider === "relay-anthropic";
    const gemini = provider === "gemini";
    const headers = { Accept: "application/json" };
    if (anthropic) {
      headers["x-api-key"] = apiKey;
      headers["anthropic-version"] = provider === "anthropic" ? "2026-10-21" : "2023-06-01";
    } else if (gemini) {
      headers["x-goog-api-key"] = apiKey;
    } else {
      headers.Authorization = "Bearer " + apiKey;
    }

    let url;
    if (provider === "relay-openai" || provider === "relay-anthropic") {
      const completionEndpoint = await resolveRelayEndpoint(baseUrl, provider, { fetcher, signal });
      const suffix = anthropic ? "/messages" : "/chat/completions";
      url = new URL(completionEndpoint);
      url.pathname = url.pathname.slice(0, -suffix.length) + "/models";
    } else if (Object.hasOwn(endpoints, provider)) {
      url = new URL(endpoints[provider]);
    } else {
      throw new Error("请选择 API 接口类型。");
    }

    const models = new Set();
    const cursors = new Set();
    for (let page = 0; page < 25; page++) {
      signal?.throwIfAborted();
      let response;
      try {
        response = await fetcher(url.href, { method: "GET", headers, redirect: "manual", signal });
      } catch {
        signal?.throwIfAborted();
        throw new Error("无法连接 API 获取模型列表，可以手动输入模型 ID。");
      }
      signal?.throwIfAborted();
      if (response.redirected || (response.status >= 300 && response.status < 400)) {
        throw new Error("模型列表接口返回了跳转，请使用服务商提供的最终 HTTPS 地址。");
      }
      if (!response.ok) {
        if ([401, 403].includes(response.status)) throw new Error("API 拒绝读取模型列表，请检查密钥或权限。");
        if ([404, 405, 501].includes(response.status)) throw new Error("此接口未提供模型列表，可以手动输入模型 ID。");
        if (response.status === 429) throw new Error("获取模型列表达到速率限制，请稍后重试。");
        throw new Error("服务商暂时无法返回模型列表，可以手动输入模型 ID。");
      }
      const data = await response.json().catch(() => null);
      signal?.throwIfAborted();
      const entries = gemini ? data?.models : data?.data;
      if (!Array.isArray(entries) || data.error != null) {
        throw new Error("服务商返回的模型列表格式不兼容，可以手动输入模型 ID。");
      }
      for (const entry of entries) {
        let id = entry?.id;
        if (gemini) {
          if (typeof entry?.name !== "string" || !entry.name.startsWith("models/") ||
              !Array.isArray(entry.supportedGenerationMethods) || !entry.supportedGenerationMethods.includes("generateContent")) continue;
          id = entry.name.slice("models/".length);
        }
        if (typeof id === "string" && /^[a-z\d][a-z\d._:\/-]{0,159}$/i.test(id)) {
          models.add(id);
        }
      }
      const hasMore = gemini ? Boolean(data.nextPageToken) : anthropic && data.has_more === true;
      if (!hasMore) return [...models].sort();
      const cursor = gemini ? data.nextPageToken : data.last_id ?? entries.at(-1)?.id;
      if (typeof cursor !== "string" || !cursor || cursor.length > 8192 || cursors.has(cursor)) break;
      cursors.add(cursor);
      url.searchParams.set(gemini ? "pageToken" : "after_id", cursor);
    }
    throw new Error("服务商返回的模型列表分页异常，可以手动输入模型 ID。");
  }

  window.yibanModels = { list };
})();
