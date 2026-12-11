import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { resolveRelayEndpoint } from "../../server/relay.mjs";

const modelCode = await readFile(new URL("../UI/Models.js", import.meta.url), "utf8");
const window = {};
runInNewContext(modelCode, { window, URL, resolveRelayEndpoint });
const { list } = window.yibanModels;
const apiKey = "fixture-key";

test("official model lists use the corresponding endpoint and authorization", async () => {
  const providers = [
    ["openai", "https://api.openai.com/v1/models", "Authorization", "Bearer " + apiKey],
    ["deepseek", "https://api.deepseek.com/models", "Authorization", "Bearer " + apiKey],
    ["anthropic", "https://api.anthropic.com/v1/models", "x-api-key", apiKey],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/models", "x-goog-api-key", apiKey]
  ];
  for (const [provider, endpoint, header, value] of providers) {
    const result = await list({ provider, apiKey }, { fetcher: async (url, options) => {
      assert.equal(url, endpoint);
      assert.equal(options.headers[header], value);
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "manual");
      if (provider === "gemini") return Response.json({ models: [
        { name: "models/sample", supportedGenerationMethods: ["generateContent"] },
        { name: "models/embedding", supportedGenerationMethods: ["embedContent"] }
      ] });
      return Response.json({ data: [{ id: "sample" }, { id: "sample" }, { id: "invalid model id" }] });
    } });
    assert.deepEqual([...result], ["sample"]);
  }
});

test("model pages use same endpoint and ignore duplicate IDs", async () => {
  for (const provider of ["anthropic", "gemini"]) {
    const gemini = provider === "gemini";
    let pages = 0;
    const result = await list({ provider, apiKey }, { fetcher: async (url) => {
      const expected = pages++ === 0 ? null : "id + token";
      assert.equal(new URL(url).searchParams.get(gemini ? "pageToken" : "after_id"), expected);
      const ids = expected ? ["second", "first"] : ["first"];
      return gemini ? Response.json({
        models: ids.map(id => ({ name: `models/${id}`, supportedGenerationMethods: ["generateContent"] })),
        nextPageToken: expected ? undefined : "id + token"
      }) : Response.json({ data: ids.map(id => ({ id })), has_more: !expected, last_id: "id + token" });
    } });
    assert.deepEqual([...result], ["first", "second"]);
    assert.equal(pages, 2);
  }
});

test("relay uses the validated path and omits the key from DNS requests", async () => {
  for (const [provider, suffix] of [["relay-openai", "chat/completions"], ["relay-anthropic", "messages"]]) {
    let requests = 0;
    const baseUrl = "https://relay.yiban-demo.net/private/v1/" + suffix;
    const result = await list({ provider, baseUrl, apiKey }, { fetcher: async (url, options) => {
      const location = new URL(url);
      if (location.hostname === "cloudflare-dns.com") {
        assert.equal(options.headers.Authorization, undefined);
        assert.equal(options.headers["x-api-key"], undefined);
        const type = location.searchParams.get("type");
        const Answer = type === "A" ? [{ name: "relay.yiban-demo.net.", type: 1, data: "8.8.8.8" }] : [];
        return Response.json({ Status: 0, Answer });
      }
      requests++;
      assert.equal(url, "https://relay.yiban-demo.net/private/v1/models");
      if (provider === "relay-openai") assert.equal(options.headers.Authorization, "Bearer " + apiKey);
      else assert.equal(options.headers["x-api-key"], apiKey);
      return Response.json({ data: [{ id: "relay-model" }] });
    } });
    assert.equal(requests, 1);
    assert.deepEqual([...result], ["relay-model"]);
  }
});

test("model list errors use local text and abort discards the response", async () => {
  const configuration = { provider: "openai", apiKey };
  for (const [status, message] of [[302, /跳转/], [404, /手动输入模型 ID/], [401, /检查密钥/]]) {
    await assert.rejects(list(configuration, {
      fetcher: async () => new Response(apiKey, { status })
    }), error => message.test(error.message) && !error.message.includes(apiKey));
  }
  const controller = new AbortController();
  await assert.rejects(list(configuration, { signal: controller.signal, fetcher: async () => {
    controller.abort();
    return Response.json({ data: [{ id: "too-late" }] });
  } }), { name: "AbortError" });
});

test("settings can load before a model is entered, discard stale results, and save the selected model", async () => {
  class Element {
    value = "";
    dataset = {};
    listeners = new Map();
    children = [];
    addEventListener(type, handler) { this.listeners.set(type, handler); }
    emit(type) { return this.listeners.get(type)?.({ preventDefault() {} }); }
    focus() {}
    append(fragment) { this.children.push(...fragment.children); }
    replaceChildren(...children) { this.children = children; }
    get selectedIndex() { return this.children.findIndex(child => child.value === this.value); }
    set selectedIndex(index) { this.value = this.children[index]?.value ?? ""; }
    showModal() { this.open = true; }
    close() { this.open = false; this.emit("close"); }
  }
  const elements = new Map();
  function field(id) {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  }
  const modes = [Object.assign(new Element(), { value: "local" }), Object.assign(new Element(), { value: "api" })];
  field("settings-form").querySelectorAll = () => modes;
  let preferences = {
    mode: "api", provider: "relay-openai", baseUrl: "https://previous.example.net/v1", model: "", rememberKey: true
  };
  const requests = [];
  const browser = {
    yibanCredentialStorage: { forAccount: () => ({
      load: async () => ({ id: "saved", apiKey }),
      save: async (_scope, supplied) => ({ id: "replacement", apiKey: supplied })
    }) },
    yibanModels: { list: (configuration, { signal }) => new Promise(resolve => requests.push({ configuration, signal, resolve })) }
  };
  const settingsCode = await readFile(new URL("../UI/settings.js", import.meta.url), "utf8");
  runInNewContext(settingsCode, {
    window: browser, URL, AbortController, CustomEvent,
    Option: class { constructor(_name, value) { this.value = value; } },
    document: {
      getElementById: field,
      querySelector: () => ({ content: "desktop-test" }),
      dispatchEvent() {},
      createDocumentFragment: () => ({ children: [], append(option) { this.children.push(option); } })
    },
    desktopStore: { getItem: () => JSON.stringify(preferences), setItem: (_key, value) => { preferences = JSON.parse(value); } }
  });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  await browser.yibanTranslation.open();
  await tick();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].configuration.model, "");

  const address = field("api-url");
  const key = field("api-key");
  address.value = "";
  address.emit("input");
  assert.equal(requests[0].signal.aborted, true);
  key.value = "new-fixture-key";
  key.emit("input");
  key.emit("change");
  assert.equal(requests.length, 1);
  address.value = "https://current.example.net/v1";
  address.emit("input");
  address.emit("change");
  await tick();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].configuration.baseUrl, address.value);
  assert.equal(requests[1].configuration.apiKey, key.value);
  requests[1].resolve(["new-model"]);
  requests[0].resolve(["stale-model"]);
  await tick();
  const picker = field("api-models");
  assert.equal(picker.hidden, false);
  assert.deepEqual(picker.children.map(child => child.value), ["", "new-model"]);
  picker.value = "new-model";
  picker.emit("change");
  await field("settings-form").emit("submit");
  assert.equal(preferences.model, "new-model");
  assert.equal(picker.hidden, true);
});
