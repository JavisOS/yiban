(() => {
  "use strict";

  const preferenceKey = "yiban-translation-settings-v1";
  const providers = {
    "relay-openai": { label: "中转 · OpenAI", defaultModel: "", relay: true },
    "relay-anthropic": { label: "中转 · Anthropic", defaultModel: "", relay: true },
    openai: { label: "OpenAI", defaultModel: "gpt-6-luna" },
    anthropic: { label: "Anthropic", defaultModel: "claude-haiku-5-5" },
    deepseek: { label: "DeepSeek", defaultModel: "deepseek-flash" },
    gemini: { label: "Gemini", defaultModel: "gemini-4-hydrogen" }
  };
  const byId = (id) => document.getElementById(id);
  const dialog = byId("settings-dialog");
  const form = byId("settings-form");
  const modes = [...form.querySelectorAll('[name="engine-mode"]')];
  const providerField = byId("api-provider");
  const urlField = byId("api-url");
  const modelField = byId("api-model");
  const keyField = byId("api-key");
  const rememberField = byId("remember-api-key");
  const forgetButton = byId("forget-api-key");
  const saveButton = byId("save-settings");
  const testButton = byId("test-api");
  const account = document.querySelector('meta[name="yiban-credential-account"]')?.content;
  const vault = account ? window.yibanCredentialStorage?.forAccount(account) : null;

  let settings = { mode: "local", provider: "relay-openai", baseUrl: "", model: "", rememberKey: true };
  try {
    const saved = JSON.parse(desktopStore.getItem(preferenceKey));
    if (saved && Object.hasOwn(providers, saved.provider)) {
      settings = {
        mode: saved.mode === "api" ? "api" : "local",
        provider: saved.provider,
        baseUrl: typeof saved.baseUrl === "string" ? saved.baseUrl : "",
        model: typeof saved.model === "string" ? saved.model : "",
        rememberKey: saved.rememberKey !== false
      };
    }
  } catch {
    // The defaults work when browser storage is unavailable.
  }

  let sessionCredential = null;
  let knownScope = null;
  let saving = false;
  let testController = null;

  function showResult(message, state = "") {
    const result = byId("settings-result");
    result.textContent = message;
    result.dataset.kind = state;
    result.hidden = !message;
  }

  function formMode() {
    return modes.find((input) => input.checked).value;
  }

  function credentialScope({ provider, baseUrl }) {
    if (!providers[provider]?.relay) return JSON.stringify([provider, ""]);
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
      return JSON.stringify([provider, url.origin + url.pathname.replace(/\/+$/, "")]);
    } catch {
      return null;
    }
  }

  async function credentialFor(configuration, scope = credentialScope(configuration)) {
    if (!scope) return null;
    if (sessionCredential?.scope === scope) return sessionCredential;
    if (!configuration.rememberKey) return null;
    try { return await vault?.load(scope) ?? null; }
    catch { return null; }
  }

  async function refresh(credential, scope) {
    if (!credential?.id) return;
    try { await vault.refresh(scope, credential.id); }
    catch { /* A storage error cannot invalidate a successful translation. */ }
  }

  function persistSettings() {
    try { desktopStore.setItem(preferenceKey, JSON.stringify(settings)); }
    catch { /* Settings still work for this page. */ }
  }

  function notifyChange(notice) {
    document.dispatchEvent(new CustomEvent("translationchange", { detail: { notice } }));
  }

  function updateFields({ resetModel = false } = {}) {
    const isAPI = formMode() === "api";
    const provider = providers[providerField.value];
    const wrapper = byId("api-fields");
    wrapper.disabled = !isAPI;
    wrapper.hidden = !isAPI;
    byId("api-url-field").hidden = !provider.relay;
    urlField.disabled = !provider.relay;
    urlField.required = provider.relay;
    if (resetModel) modelField.value = settings.provider === providerField.value ? settings.model : "";
    modelField.placeholder = provider.defaultModel || "填写中转商提供的模型 ID";
    const hasKey = knownScope && knownScope === credentialScope({ provider: providerField.value, baseUrl: urlField.value });
    keyField.placeholder = hasKey
      ? "已设置，留空则继续使用"
      : "粘贴你的 API 密钥";
    forgetButton.hidden = !hasKey;
    testButton.hidden = !isAPI;
  }

  async function open() {
    const configuration = settings;
    for (const mode of modes) mode.checked = mode.value === settings.mode;
    providerField.value = settings.provider;
    urlField.value = settings.baseUrl;
    modelField.value = settings.model;
    keyField.value = "";
    rememberField.checked = settings.rememberKey;
    knownScope = null;
    showResult("");
    updateFields();
    if (!dialog.open) dialog.showModal();
    const scope = credentialScope(configuration);
    const credential = await credentialFor(configuration, scope);
    if (configuration !== settings || !dialog.open) return;
    knownScope = credential ? scope : null;
    updateFields();
    if (!credential && formMode() === "api" && !keyField.value && document.activeElement !== rememberField) keyField.focus();
  }

  async function apiFormValues() {
    const provider = providerField.value;
    const baseUrl = providers[provider].relay ? urlField.value.trim() : "";
    const scope = credentialScope({ provider, baseUrl });
    if (!scope) throw new Error("请填写中转商提供的 HTTPS 地址，可包含接口路径。");
    const model = modelField.value.trim() || providers[provider].defaultModel;
    if (!model) throw new Error("请填写中转商提供的模型 ID。");
    const typedKey = keyField.value.trim();
    const saved = !typedKey && scope === credentialScope(settings) ? await credentialFor(settings, scope) : null;
    const key = typedKey || saved?.apiKey;
    if (!key) throw new Error("请填写 API 密钥。");
    return { config: { provider, baseUrl, model, apiKey: key }, scope, saved };
  }

  async function translateAPI(config, text, direction, signal) {
    const options = {signal, fetcher:nativeFetch};
    const endpoint = config.provider.startsWith("relay-")
      ? await resolveRelayEndpoint(config.baseUrl, config.provider, options) : undefined;
    return translateWithProvider({...config, endpoint, text, direction}, options);
  }

  function stopTest() {
    testController?.abort();
    testController = null;
    testButton.disabled = false;
  }

  for (const input of modes) input.addEventListener("change", () => {
    stopTest();
    showResult("");
    updateFields();
  });
  providerField.addEventListener("change", () => {
    stopTest();
    showResult("");
    keyField.value = "";
    urlField.value = settings.provider === providerField.value ? settings.baseUrl : "";
    updateFields({ resetModel: true });
  });
  for (const field of [urlField, modelField, keyField]) field.addEventListener("input", () => {
    stopTest();
    showResult("");
    if (field === urlField) updateFields();
  });
  dialog.addEventListener("close", () => {
    keyField.value = "";
    stopTest();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    saveButton.disabled = true;
    stopTest();
    try {
      const mode = formMode();
      let notice;
      if (mode === "api") {
        const rememberKey = rememberField.checked;
        const { config, scope, saved } = await apiFormValues();
        let stored = null;
        if (rememberKey && vault) {
          try { stored = saved?.id ? saved : await vault.save(scope, config.apiKey); }
          catch { /* Saving settings can fall back to a page-only key if browser storage fails. */ }
        } else if (!rememberKey && vault) {
          const previous = saved?.id ? saved : await credentialFor(settings);
          try { await vault.clear(); }
          catch {
            if (previous?.id) throw new Error("应用无法清除已保存的密钥。请重试，或在钥匙串中删除密钥。");
          }
        }
        if (rememberKey && !stored) notice = "应用未能保存密钥，本次启动仍可使用。";
        sessionCredential = stored ? null : { scope, apiKey: config.apiKey };
        settings = { mode, provider: config.provider, baseUrl: config.baseUrl, model: config.model, rememberKey: Boolean(stored) };
      } else {
        settings = { ...settings, mode };
      }
      persistSettings();
      notifyChange(notice);
      dialog.close();
    } catch (error) {
      showResult(error.message, "error");
    } finally {
      saving = false;
      saveButton.disabled = false;
    }
  });
  forgetButton.addEventListener("click", async () => {
    if (saving) return;
    saving = true;
    saveButton.disabled = true;
    stopTest();
    try {
      await vault?.clear();
      sessionCredential = null;
      knownScope = null;
      keyField.value = "";
      updateFields();
      showResult("已清除密钥。", "success");
      notifyChange();
    } catch {
      if (sessionCredential) {
        sessionCredential = null;
        knownScope = null;
        keyField.value = "";
        updateFields();
        notifyChange();
      }
      showResult("应用未能访问保存的密钥。", "error");
    } finally {
      saving = false;
      saveButton.disabled = false;
    }
  });
  testButton.addEventListener("click", async () => {
    if (saving || testController || !form.reportValidity()) return;
    const controller = new AbortController();
    testController = controller;
    testButton.disabled = true;
    showResult("正在发送测试句…");
    try {
      const { config, scope, saved } = await apiFormValues();
      controller.signal.throwIfAborted();
      const result = await translateAPI(config, "Could you give me a quick example?", "en-zh", controller.signal);
      await refresh(saved, scope);
      if (testController === controller) showResult("连接成功 · " + result, "success");
    } catch (error) {
      if (!controller.signal.aborted) showResult(error.message, "error");
    } finally {
      if (testController === controller) stopTest();
    }
  });

  window.yibanTranslation = {
    open,
    requiresKey: async () => settings.mode === "api" && !(await credentialFor(settings)),
    usesAPI: () => settings.mode === "api",
    async status(direction) {
      if (settings.mode === "api") {
        const configuration = settings;
        const credential = await credentialFor(configuration);
        return {
          state: credential ? "api" : "api-key",
          label: credential ? "API · " + providers[configuration.provider].label : "API · 待填密钥"
        };
      }
      const state = await window.duoyuTranslate?.availability(direction) ?? "unsupported";
      return { state };
    },
    async translate(text, direction, options) {
      const configuration = settings;
      if (configuration.mode === "local") {
        if (!window.duoyuTranslate) throw new Error("翻译组件未加载。请刷新页面后重试。");
        return window.duoyuTranslate.translate(text, direction, options);
      }
      const scope = credentialScope(configuration);
      const credential = await credentialFor(configuration, scope);
      options?.signal?.throwIfAborted();
      if (!credential) {
        const error = new Error("请先在翻译设置填写 API 密钥。");
        error.code = "api-key-required";
        throw error;
      }
      const { provider, baseUrl, model } = configuration;
      const result = await translateAPI({ provider, baseUrl, model, apiKey: credential.apiKey }, text, direction, options?.signal);
      await refresh(credential, scope);
      return result;
    }
  };
})();
