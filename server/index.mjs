import { assets } from "./assets.mjs";
import { resolveRelayEndpoint } from "./relay.mjs";
import { translateWithProvider } from "./translate.mjs";

const maxRequestBytes = 100 * 1024;

function json(status, data) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}

async function readRequest(request) {
  if (Number(request.headers.get("content-length")) > maxRequestBytes || !request.body) return null;
  const reader = request.body.getReader();
  try {
    let bytes = 0;
    let raw = "";
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(raw + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxRequestBytes) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function translate(request, url) {
  if (request.method !== "POST") return json(405, { error: "请使用页面上的翻译按钮。" });
  const account = request.headers.get("oai-authenticated-user-id");
  if (!account) return json(401, { error: "请先登录译伴的私有网页。" });
  if (request.headers.get("origin") !== url.origin) return json(403, { error: "请在译伴页面内提交翻译。" });
  const pageAccount = request.headers.get("x-yiban-credential-account");
  if (pageAccount !== null && pageAccount !== encodeURIComponent(account)) {
    return json(403, { error: "当前登录账号已变化，请刷新页面后重试。" });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return json(415, { error: "翻译请求格式不正确。" });
  }

  const input = await readRequest(request);
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return json(400, { error: "翻译请求格式不正确，或原文过长。" });
  }
  const { provider, baseUrl, model, apiKey, text, direction } = input;
  const timeout = AbortSignal.timeout(50_000);
  const signal = AbortSignal.any([request.signal, timeout]);
  try {
    let endpoint;
    if (provider === "relay-openai" || provider === "relay-anthropic") {
      endpoint = await resolveRelayEndpoint(baseUrl, provider, { signal });
    }
    const translation = await translateWithProvider({ provider, model, apiKey, text, direction, endpoint }, { signal });
    return json(200, { translation });
  } catch (error) {
    if (timeout.aborted) return json(504, { error: "API 响应超时。请稍后重试或缩短原文。" });
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599) {
      return json(error.status, { error: error.message });
    }
    return json(502, { error: "API 翻译暂时失败，请稍后重试。" });
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/translate") return translate(request, url);
    const assetPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const asset = assets.get(assetPath);
    if (!asset || !["GET", "HEAD"].includes(request.method)) {
      return new Response("Not found", { status: 404 });
    }
    const [contentType, contents] = asset;
    const html = assetPath === "/index.html";
    const account = html ? encodeURIComponent(request.headers.get("oai-authenticated-user-id") ?? "") : "";
    const body = html ? contents.replace('name="yiban-credential-account" content=""',
      `name="yiban-credential-account" content="${account}"`) : contents;
    return new Response(request.method === "HEAD" ? null : body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": html ? "private, no-store" : "no-cache",
        "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer"
      }
    });
  }
};
