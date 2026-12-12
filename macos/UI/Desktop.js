"use strict";
const bridge = window.webkit.messageHandlers.desktop;
const request = (action, args = {}) => bridge.postMessage({action, ...args});
const desktopStore = {
  getItem(key) {
    return window.prompt("load", key);
  },
  setItem(key, value) {
    if (window.prompt(key, value) !== "saved") throw new Error("无法写入本机文件");
  }
};

async function cancellable(action, args, signal) {
  signal?.throwIfAborted();
  const id = crypto.randomUUID();
  const cancel = () => request("cancel", {id});
  signal?.addEventListener("abort", cancel, {once:true});
  try {
    return await request(action, {...args, id});
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
}

window.duoyuTranslate = {
  availability: direction => request("status", {direction}),
  async translate(text, direction, {signal} = {}) {
    const parts = text.split(/(\r\n|\n|\r)/);
    const lines = [];
    let fence = "";
    for (let i = 0; i < parts.length; i += 2) {
      const line = parts[i];
      const marker = line.match(/^[\t ]*(`{3,}|~{3,})([^\r\n]*)$/);
      if (fence) {
        if (marker && marker[1].startsWith(fence) && !marker[2].trim()) fence = "";
      } else if (marker) {
        fence = marker[1];
      } else if (line.trim()) {
        const [, before, body, after] = line.match(/^([\t ]*(?:(?:#{1,6}|[-+*>]|\d+[.)])[\t ]+)?)(.*?)([\t ]*)$/s);
        if (body) lines.push({i, before, body, after});
      }
    }
    if (!lines.length) return text;
    const translated = await cancellable("translate", {direction, lines:lines.map(l => l.body)}, signal);
    lines.forEach(({i,before,after}, index) => { parts[i] = before + translated[index] + after; });
    return parts.join("");
  }
};

async function nativeFetch(url, options) {
  const {method = "GET", headers, body = "", signal} = options;
  const response = await cancellable("https", {url, method, headers, body}, signal);
  return new Response(response.body, {status:response.status});
}

window.yibanCredentialStorage = {
  forAccount() {
    return {
      load: scope => request("loadKey", {scope}),
      save: (scope, apiKey) => request("saveKey", {scope, apiKey}),
      refresh: (scope, id) => request("refreshKey", {scope, id}),
      clear: () => request("clearKey")
    };
  }
};
