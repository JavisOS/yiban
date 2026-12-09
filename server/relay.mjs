const relaySuffixes = new Map([
  ["relay-openai", "/chat/completions"],
  ["relay-anthropic", "/messages"],
]);

const blockedHostSuffixes = [
  "localhost", "local", "internal", "lan", "corp", "home", "home.arpa",
  "invalid", "example", "test", "onion", "alt",
  "chatgpt.site", "chatgpt-team.site", "openai.org",
  "cloudflareaccess.com", "cloudflare-gateway.com", "workers.cloudflare.net",
];

class RelayEndpointError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function publicHostname(value) {
  const hostname = typeof value === "string" ? value.toLowerCase().replace(/\.$/, "") : "";
  const labels = hostname.split(".");
  if (hostname.length > 253 || labels.length < 2 || !/[a-z]/.test(labels.at(-1)) ||
      labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      blockedHostSuffixes.some((suffix) => hostname === suffix || hostname.endsWith("." + suffix))) {
    throw new RelayEndpointError("请输入可公开访问的中转 API 域名。");
  }
  return hostname;
}

export function relayEndpoint(baseUrl, provider) {
  const suffix = relaySuffixes.get(provider);
  if (!suffix) throw new RelayEndpointError("请选择中转 API 格式。");

  const value = typeof baseUrl === "string" ? baseUrl.trim() : "";
  const authority = value.match(/^https:\/\/([^\/]+)/i)?.[1];
  if (!authority || value.length > 2048 || /[?#\\\s\u0000-\u001f\u007f]/u.test(value) || authority.includes("@")) {
    throw new RelayEndpointError("请输入 HTTPS 中转地址，地址中不要包含用户名、密码、查询参数或片段。");
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new RelayEndpointError("中转 API 地址格式不正确。");
  }
  if (url.port) throw new RelayEndpointError("中转 API 地址须使用默认 HTTPS 端口 443。");
  url.hostname = publicHostname(url.hostname);
  const path = url.pathname.replace(/\/+$/, "");
  if (path.endsWith(suffix)) url.pathname = path;
  else if ([...relaySuffixes.values()].some((other) => path.endsWith(other))) {
    throw new RelayEndpointError("中转地址的接口路径与所选 API 格式不匹配。");
  } else {
    url.pathname = (path || "/v1") + suffix;
  }
  return url.href;
}

function publicIPv4(value) {
  if (typeof value !== "string" || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return false;
  const [a, b, c, d] = value.split(".").map(Number);
  if ([a, b, c, d].some((octet) => octet > 255)) return false;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (
      (b === 0 && (c === 0 || c === 2)) ||
      (b === 88 && c === 99) ||
      b === 168
    )) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}

function publicIPv6(value) {
  if (typeof value !== "string" || !value.includes(":") || !/^[a-f0-9:.]+$/i.test(value)) return false;
  let hostname;
  try {
    hostname = new URL("https://[" + value + "]").hostname.slice(1, -1);
  } catch {
    return false;
  }
  const [first, second = ""] = hostname.split(":");
  const major = parseInt(first, 16);
  const minor = parseInt(second || "0", 16);
  return major >= 0x2000 && major < 0x4000 &&
    !(major === 0x2001 && (minor < 0x0200 || minor === 0x0db8)) &&
    major !== 0x2002 && !(major === 0x3fff && minor < 0x1000);
}

async function publicAddressRecords(hostname, kind, fetcher, signal) {
  const expectedType = kind === "A" ? 1 : 28;
  const queried = new Set();

  // The recursive resolver usually includes addresses after the CNAME records.
  // A response containing only an alias can require another DNS query.
  while (!queried.has(hostname) && queried.size < 4) {
    queried.add(hostname);
    const query = new URL("https://cloudflare-dns.com/dns-query");
    query.searchParams.set("name", hostname);
    query.searchParams.set("type", kind);

    let response;
    let data;
    try {
      signal?.throwIfAborted();
      response = await fetcher(query.href, {
        headers: { Accept: "application/dns-json" },
        redirect: "manual",
        signal,
      });
      if (!response.ok || response.redirected) throw new Error();
      data = await response.json();
    } catch {
      signal?.throwIfAborted();
      throw new RelayEndpointError("暂时无法确认中转域名，请重试。", 502);
    }
    if (data?.Status === 3) throw new RelayEndpointError("找不到中转 API 域名，请检查地址。");
    if (data?.Status !== 0 || data.TC || (data.Answer != null && !Array.isArray(data.Answer))) {
      throw new RelayEndpointError("暂时无法确认中转域名，请重试。", 502);
    }
    const answers = data.Answer ?? [];
    if (answers.length > 64) throw new RelayEndpointError("无法确认中转域名的解析结果。");
    const aliases = new Map();
    const finalNames = new Set();
    for (const record of answers) {
      if (record?.type === 5) {
        aliases.set(publicHostname(record.name), publicHostname(record.data));
      } else if (record?.type === 1 || record?.type === 28) {
        const valid = record.type === 1 ? publicIPv4(record.data) : publicIPv6(record.data);
        if (!valid) throw new RelayEndpointError("中转域名必须解析到可公开访问的 IP 地址。");
        if (record.type === expectedType) finalNames.add(publicHostname(record.name));
      }
    }

    let final = hostname;
    const followed = new Set();
    while (aliases.has(final) && !followed.has(final)) {
      followed.add(final);
      final = aliases.get(final);
    }
    if (followed.has(final)) throw new RelayEndpointError("中转域名的 DNS 别名存在循环。");
    if (finalNames.has(final)) return true;
    if (final === hostname) return false;
    hostname = final;
  }
  throw new RelayEndpointError("无法确认中转域名的 DNS 别名。");
}

export async function resolveRelayEndpoint(baseUrl, provider, { fetcher = fetch, signal } = {}) {
  const endpoint = relayEndpoint(baseUrl, provider);
  const { hostname } = new URL(endpoint);
  const [ipv4, ipv6] = await Promise.all([
    publicAddressRecords(hostname, "A", fetcher, signal),
    publicAddressRecords(hostname, "AAAA", fetcher, signal),
  ]);
  if (!ipv4 && !ipv6) throw new RelayEndpointError("中转域名没有可用的公网 IP 地址。");
  return endpoint;
}
