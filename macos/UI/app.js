(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const byId = (id) => document.getElementById(id);
  const storageKey = "yiban-chat-v1";
  const categoryDefaults = ["工作", "学习", "写作", "编程", "日常", "未分类"];
  const directionButtons = [...document.querySelectorAll("[data-direction]")];
  const composer = byId("composer");
  const composerDock = composer.parentElement;
  const workspace = composerDock.parentElement;
  const workspaceHeader = $(".workspace-header");
  const sourceInput = byId("source-text");
  const conversationDialog = byId("conversation-dialog");
  const deleteDialog = byId("delete-dialog");
  const timeline = byId("timeline");
  const controllerByChat = new Map();
  const openedOriginals = new Set();
  const errors = new Map();
  const svgPaths = {
    brand: '<path d="M3 5h13a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8l-4 3v-3H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M18 9h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-4-3h-4a2 2 0 0 1-2-2v-2M6 10h7M9.5 7v6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
    chat: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.2-3.2A7.5 7.5 0 1 1 20 11.5Z"/><path d="M9 11.5h7"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.9.4c0 1.7-2.5 2.2-2.5 3.8m0 3h.01"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    shield: '<path d="M12 21c4-2 7-5.1 7-9V6l-7-3-7 3v6c0 3.9 3 7 7 9Z"/><path d="m9 12 2 2 4-4"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    layers: '<rect x="6" y="3.5" width="14" height="14" rx="2"/><path d="M16 21H5a2 2 0 0 1-2-2V8"/>',
    edit: '<path d="m15 5 4 4M5 15l10.7-10.7a2.8 2.8 0 0 1 4 4L9 19l-5 1z"/>',
    trash: '<path d="M4 6h16m-9-3h2m-7 3 1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13m-8 4v6m4-6v6"/>',
    note: '<path d="M5 5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM8 9h8m-8 4h8m-8 4h4"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>',
    sparkle: '<path d="M12 3c.7 5.6 3.4 8.3 9 9-5.6.7-8.3 3.4-9 9-.7-5.6-3.4-8.3-9-9 5.6-.7 8.3-3.4 9-9Z"/>',
    user: '<circle cx="12" cy="8" r="3.25"/><path d="M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/>',
    translate: '<path d="M3 6h12M9 3v3m4 0c-.8 4.8-4.8 8.8-10 10m2-7c1.4 2.9 4 5 7 6m2 5 4-10 4 10m-6.9-3h5.8"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
    collapse: '<path d="M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    settings: '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="8" cy="6" r="2" fill="white"/><circle cx="15" cy="12" r="2" fill="white"/><circle cx="10" cy="18" r="2" fill="white"/>'
  };
  const labels = {
    "en-zh": { source: "英文原文", target: "翻译成中文", sourceLanguage: "en", outputLanguage: "zh-CN" },
    "zh-en": { source: "中文原文", target: "翻译成英文", sourceLanguage: "zh-CN", outputLanguage: "en" },
    "en-only": { source: "我的英文原文", target: "保存记录", sourceLanguage: "en", outputLanguage: "en" }
  };
  const engineLabels = {
    available: "本机翻译就绪",
    downloadable: "首次需下载语言包",
    downloading: "正在下载语言包",
    unsupported: "系统翻译不可用",
    unavailable: "翻译引擎不可用",
    checking: "检测翻译引擎"
  };
  const hourFormat = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const dateFormat = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric" });

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function fillIcon(element, name) {
    element.classList.add("icon");
    element.setAttribute("aria-hidden", "true");
    element.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' + svgPaths[name] + "</svg>";
    return element;
  }

  function icon(name) {
    return fillIcon(node("span"), name);
  }

  function fillIcons(container) {
    for (const element of container.querySelectorAll("[data-icon]")) fillIcon(element, element.dataset.icon);
  }

  function id() {
    return globalThis.crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function makeChat(title = "", category = "未分类", ai = "Claude") {
    return { id: id(), title, category, ai, updated: Date.now(), messages: [], drafts: {}, direction: "en-zh" };
  }

  function readData() {
    try {
      const raw = desktopStore.getItem(storageKey);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return Array.isArray(data.chats) ? data : null;
    } catch {
      return null;
    }
  }

  let data = readData();
  const dataWasLoaded = Boolean(data?.chats.length);
  let activeId = data?.activeId;
  let filter = "";
  let editingId = null;
  let pendingDelete = null;
  let toastTimer;
  let engineCheck = 0;
  let editorResizeFrame = 0;
  let storageWriteFailed = false;
  if (!data?.chats.length) {
    const first = makeChat();
    data = { activeId: first.id, chats: [first] };
    activeId = first.id;
  }

  function currentChat() {
    return data.chats.find((chat) => chat.id === activeId) ?? data.chats[0];
  }

  function persist(change) {
    const latest = storageWriteFailed ? null : readData();
    if (latest?.chats.length) data = latest;
    change(data);
    data.activeId = activeId;
    try {
      desktopStore.setItem(storageKey, JSON.stringify(data));
      storageWriteFailed = false;
      byId("storage-state").textContent = "对话保存在这台 Mac 上";
    } catch {
      storageWriteFailed = true;
      byId("storage-state").textContent = "存储不可用，请导出对话";
    }
  }

  function titleFor(chat) {
    return chat.title || "新对话";
  }

  function categoryNames() {
    const used = data.chats.filter((chat) => chat.category !== "未分类" || chat.messages.length || chat.title).map((chat) => chat.category);
    return [...new Set(used)];
  }

  function button(text, className, iconName) {
    const element = node("button", className);
    element.type = "button";
    if (iconName) element.append(icon(iconName));
    element.append(document.createTextNode(text));
    return element;
  }

  const recentButton = byId("recent-button");
  const filters = byId("filters");

  function positionFilters() {
    const rect = recentButton.getBoundingClientRect();
    filters.style.left = rect.left + 3 + "px";
    filters.style.top = rect.bottom + 4 + "px";
    filters.style.width = Math.min(280, byId("sidebar").clientWidth - 16) + "px";
    filters.style.maxHeight = Math.min(340, innerHeight - rect.bottom - 16) + "px";
  }

  function buildFilters() {
    const categories = [...new Set(data.chats.map(chat => chat.category || "未分类"))];
    const choices = ["", ...categories].map(category => {
      const option = button(category || "全部对话", "filter-choice");
      option.setAttribute("aria-pressed", String(filter === category));
      option.title = option.textContent;
      option.addEventListener("click", () => {
        filter = category;
        filters.hidePopover();
        updateSidebar();
        byId("conversations").scrollTop = 0;
        recentButton.focus({preventScroll:true});
      });
      return option;
    });
    filters.replaceChildren(...choices);
  }

  filters.addEventListener("beforetoggle", event => {
    const open = event.newState === "open";
    recentButton.setAttribute("aria-expanded", String(open));
    if (open) {
      buildFilters();
      positionFilters();
    }
  });
  filters.addEventListener("toggle", () => {
    if (filters.matches(":popover-open")) filters.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  });
  filters.addEventListener("keydown", event => {
    const items = [...filters.children];
    const index = items.indexOf(document.activeElement);
    const targets = {ArrowDown:index+1, ArrowUp:index-1, Home:0, End:items.length-1};
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    items[(targets[event.key]+items.length)%items.length].focus();
  });
  new ResizeObserver(() => {
    if (filters.matches(":popover-open")) positionFilters();
  }).observe(byId("sidebar"));

  function updateSidebar() {
    if (filter && !data.chats.some(chat => (chat.category || "未分类") === filter)) filter = "";
    byId("recent-label").textContent = filter || "最近对话";
    if (filters.matches(":popover-open")) buildFilters();
    const query = byId("search").value.trim().toLocaleLowerCase();
    const chats = [...data.chats].sort((a, b) => b.updated - a.updated).filter((chat) => {
      if (filter && filter !== (chat.category || "未分类")) return false;
      if (!query) return true;
      return [titleFor(chat), chat.category, chat.ai].some((value) => value.toLocaleLowerCase().includes(query))
        || chat.messages.some(({ source, translation }) =>
          source.toLocaleLowerCase().includes(query) || translation?.toLocaleLowerCase().includes(query));
    });
    const list = byId("conversations");
    list.replaceChildren();
    if (!chats.length) list.append(node("p", "sidebar-empty", "没有找到对话"));
    for (const chat of chats) {
      const item = button("", "conversation-button");
      if (chat.id === activeId) item.setAttribute("aria-current", "page");
      item.title = titleFor(chat);
      item.append(node("span", "conversation-title", titleFor(chat)));
      item.addEventListener("click", () => chooseChat(chat.id));
      list.append(item);
    }
  }

  function updateHeading(chat) {
    byId("conversation-heading").textContent = titleFor(chat);
    byId("conversation-category-name").textContent = chat.category;
    byId("conversation-category").setAttribute("aria-label", "更改分类，当前为" + chat.category);
    byId("ai-direction-label").textContent = chat.ai + " 来信";
    byId("export-chat").disabled = chat.messages.length === 0;
    document.title = titleFor(chat) + " · Claude译伴";
  }

  function paintTimeline(chat, scroll) {
    const container = byId("timeline-content");
    container.replaceChildren();
    if (!chat.messages.length) {
      const fragment = byId("empty-template").content.cloneNode(true);
      fillIcons(fragment);
      fragment.querySelector(".sample-button").addEventListener("click", showExample);
      container.append(fragment);
    }
    let day;
    for (const message of chat.messages) {
      const date = dateFormat.format(message.created);
      if (date !== day) {
        day = date;
        container.append(node("div", "date-separator", day));
      }
      container.append(makeMessage(message, chat.ai));
    }
    if (scroll) timeline.scrollTop = timeline.scrollHeight;
  }

  function makeMessage(message, aiName) {
    const isAI = message.direction === "en-zh";
    const isRecord = message.direction === "en-only";
    const entry = node("article", "message");
    entry.dataset.role = isAI ? "ai" : "me";
    const avatar = node("span", "avatar");
    avatar.append(icon(isAI ? "sparkle" : "user"));
    const content = node("div", "message-content");
    const meta = node("div", "message-meta");
    const time = node("time", "", hourFormat.format(message.created));
    time.dateTime = new Date(message.created).toISOString();
    meta.append(node("strong", "", isAI ? aiName : "我"), time);
    const card = node("div", "message-card");
    const text = isRecord ? message.source : window.yibanMarkdown.repairTranslation(message.translation ?? message.source);
    const displayText = node("div", "translated-text");
    displayText.lang = labels[message.direction].outputLanguage;
    window.yibanMarkdown.render(displayText, text);
    const language = node("div", "message-language", isRecord ? "英文原文" : isAI ? "中文译文" : "ENGLISH");
    const actions = node("div", "message-actions");
    const copy = button(isRecord ? "复制英文" : "复制译文", "message-copy", "copy");
    copy.addEventListener("click", () => copyText(text, isRecord ? "英文已复制" : "译文已复制"));
    actions.append(copy);
    card.append(language, displayText, actions);
    if (!isRecord) {
      const original = node("details", "original-details");
      original.open = openedOriginals.has(message.id);
      const toggle = node("summary", "original-toggle", labels[message.direction].source);
      toggle.prepend(icon("chevron"));
      const source = node("div", "original-text");
      source.lang = labels[message.direction].sourceLanguage;
      window.yibanMarkdown.render(source, message.source);
      original.append(toggle, source);
      original.addEventListener("toggle", () => {
        if (original.open) openedOriginals.add(message.id);
        else openedOriginals.delete(message.id);
      });
      card.append(original);
    }
    content.append(meta, card);
    entry.append(avatar, content);
    return entry;
  }

  function render(scroll = false) {
    const chat = currentChat();
    activeId = chat.id;
    updateSidebar();
    updateHeading(chat);
    paintTimeline(chat, scroll);
    loadComposer(chat);
  }

  function scheduleEditorResize() {
    if (editorResizeFrame) return;
    editorResizeFrame = requestAnimationFrame(() => {
      editorResizeFrame = 0;
      const inputScroll = sourceInput.scrollTop;
      const atLatestMessage = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight <= 4;
      const controlsHeight = composerDock.offsetHeight - sourceInput.offsetHeight;
      // Reserve room for the conversation, including its padding.
      const available = workspace.clientHeight - workspaceHeader.offsetHeight - controlsHeight - 48;
      composer.style.setProperty("--editor-available-height", Math.max(0, available) + "px");
      sourceInput.style.height = "auto";
      sourceInput.style.height = sourceInput.scrollHeight + "px";
      sourceInput.scrollTop = inputScroll;
      if (atLatestMessage) timeline.scrollTop = timeline.scrollHeight;
    });
  }

  function toggleEditorSize() {
    const expanded = composer.dataset.editorExpanded !== "true";
    composer.dataset.editorExpanded = String(expanded);
    byId("editor-size-toggle").setAttribute("aria-expanded", String(expanded));
    byId("editor-size-label").textContent = expanded ? "收起编辑" : "展开编辑";
    fillIcon(byId("editor-size-icon"), expanded ? "collapse" : "expand");
    scheduleEditorResize();
  }

  function loadComposer(chat) {
    const direction = chat.direction;
    const isRecord = direction === "en-only";
    byId("input-label").textContent = labels[direction].source;
    sourceInput.lang = labels[direction].sourceLanguage;
    sourceInput.placeholder = isRecord
      ? "粘贴或写下你的英文回复…"
      : direction === "en-zh" ? "粘贴 " + chat.ai + " 的英文回复…" : "写下你想回复的中文…";
    const draft = chat.drafts[direction] ?? "";
    if (sourceInput.value !== draft) {
      sourceInput.value = draft;
      sourceInput.scrollTop = 0;
    }
    fillIcon(byId("submit-icon"), isRecord ? "note" : "translate");
    byId("shortcut-label").textContent = isRecord ? "保存" : "翻译";
    byId("dock-note").textContent = isRecord
      ? "英文原文会保存到当前对话"
      : "译文和原文会一起保存 · 点「复制译文」即可粘贴回 AI";
    for (const tab of directionButtons) tab.setAttribute("aria-pressed", String(tab.dataset.direction === direction));
    updateSubmit();
    refreshEngine(direction);
  }

  function updateSubmit() {
    const chat = currentChat();
    const pending = controllerByChat.get(chat.id);
    const status = byId("inline-status");
    const error = errors.get(chat.id);
    sourceInput.readOnly = Boolean(pending);
    for (const tab of directionButtons) tab.disabled = Boolean(pending);
    byId("translate-button").disabled = Boolean(pending) || !sourceInput.value.trim();
    byId("translate-label").textContent = pending ? "翻译中…" : labels[chat.direction].target;
    byId("cancel-translation").hidden = !pending;
    status.hidden = !pending && !error;
    status.dataset.kind = error ? "error" : "progress";
    status.textContent = pending?.progress ?? error ?? "";
    scheduleEditorResize();
  }

  async function refreshEngine(direction) {
    const check = ++engineCheck;
    const engine = byId("engine-state");
    engine.hidden = direction === "en-only";
    if (engine.hidden) return;
    const { state, label } = await window.yibanTranslation.status(direction);
    if (check !== engineCheck) return;
    engine.dataset.engine = state;
    byId("engine-label").textContent = label ?? engineLabels[state] ?? engineLabels.unavailable;
    scheduleEditorResize();
  }

  function chooseChat(chatId) {
    activeId = chatId;
    if (!dataWasLoaded) persist(() => {});
    render(true);
  }

  function promptForChat(chat, focusId = "title-field") {
    editingId = chat?.id ?? null;
    byId("dialog-heading").textContent = chat ? "编辑对话" : "新建对话";
    byId("save-chat").textContent = chat ? "保存修改" : "创建对话";
    byId("title-field").value = chat?.title ?? "";
    const categoryField = byId("category-field");
    categoryField.value = chat?.category ?? filter;
    byId("ai-field").value = chat?.ai ?? currentChat().ai;
    const suggestions = [...new Set([...categoryDefaults, ...categoryNames()])];
    byId("category-suggestions").replaceChildren(...suggestions.map((category) => {
      const choice = button(category, "category-chip");
      choice.setAttribute("aria-pressed", String(category === categoryField.value));
      choice.addEventListener("click", () => {
        categoryField.value = category;
        updateCategorySuggestions();
      });
      return choice;
    }));
    conversationDialog.showModal();
    const field = byId(focusId);
    field.focus();
    field.select();
  }

  function updateCategorySuggestions() {
    const selected = byId("category-field").value.trim();
    for (const option of byId("category-suggestions").children) {
      option.setAttribute("aria-pressed", String(option.textContent === selected));
    }
  }

  function saveChat(event) {
    event.preventDefault();
    const title = byId("title-field").value.trim();
    const category = byId("category-field").value.trim() || "未分类";
    const ai = byId("ai-field").value.trim() || "Claude";
    const editing = editingId;
    persist((latest) => {
      const existing = latest.chats.find((chat) => chat.id === editing);
      if (existing) Object.assign(existing, { title, category, ai, updated: Date.now() });
      else if (!editing) {
        const created = makeChat(title, category, ai);
        latest.chats.push(created);
        activeId = created.id;
      }
    });
    if (filter && category !== filter) filter = "";
    conversationDialog.close();
    render(true);
    sourceInput.focus();
  }

  function deleteChat() {
    const chatId = pendingDelete;
    controllerByChat.get(chatId)?.controller.abort();
    errors.delete(chatId);
    persist((latest) => {
      latest.chats = latest.chats.filter((chat) => chat.id !== chatId);
      if (!latest.chats.length) latest.chats.push(makeChat());
      if (activeId === chatId) {
        const sorted = [...latest.chats].sort((a, b) => b.updated - a.updated);
        const next = sorted.find((chat) => chat.category === filter) ?? sorted[0];
        if (filter && next.category !== filter) filter = "";
        activeId = next.id;
      }
    });
    deleteDialog.close();
    render(true);
    announce("对话已删除");
  }

  function showExample() {
    persist((latest) => {
      let example = latest.chats.find((chat) => chat.example);
      if (!example) {
        example = makeChat("示例 · 优化写作提示词", "写作");
        example.example = true;
        const now = Date.now();
        example.messages = [
          { id: id(), direction: "en-zh", created: now - 120000, source: "A useful writing prompt gives me three things: who will read it, what they should take away, and what tone you want. Could you share a bit about your audience?", translation: "一条好用的写作提示词会交代三件事：谁会读、希望他们读完记住什么，以及你想要什么语气。能简单说说你的读者是谁吗？" },
          { id: id(), direction: "zh-en", created: now - 60000, source: "读者是刚入职的同事。我想用轻松一点的语气，给他们三个第一周就能用上的建议。", translation: "The readers are new colleagues. I’d like to keep the tone conversational and give them three tips they can put into practice in their first week." }
        ];
        latest.chats.push(example);
      }
      activeId = example.id;
      filter = "";
    });
    render(true);
  }

  function saveMessage(chatId, direction, source, translation) {
    const created = Date.now();
    persist((latest) => {
      const chat = latest.chats.find((item) => item.id === chatId);
      if (!chat) return;
      chat.messages.push({ id: id(), direction, source, translation, created });
      if (!chat.title) {
        const topic = window.yibanMarkdown.previewText(source) || source.trim();
        const characters = Array.from(topic);
        chat.title = characters.slice(0, 32).join("") + (characters.length > 32 ? "…" : "");
      }
      if (chat.drafts[direction] === source) delete chat.drafts[direction];
      chat.updated = created;
    });
    if (activeId !== chatId) {
      updateSidebar();
      return;
    }
    render(true);
    if (activeId === chatId) {
      announce(direction === "en-only" ? "英文原文已保存" : direction === "zh-en" ? "英文译文已生成，可复制" : "中文译文已保存");
    }
  }

  async function submitMessage(event) {
    event.preventDefault();
    const chat = currentChat();
    const direction = chat.direction;
    const source = sourceInput.value;
    if (!source.trim() || controllerByChat.has(chat.id)) return;
    if (direction === "en-only") {
      saveMessage(chat.id, direction, source);
      sourceInput.focus();
      return;
    }
    const job = {
      controller: new AbortController(),
      progress: window.yibanTranslation.usesAPI() ? "正在调用 API 翻译…" : "正在准备翻译…"
    };
    errors.delete(chat.id);
    controllerByChat.set(chat.id, job);
    updateSubmit();
    try {
      const result = await window.yibanTranslation.translate(source, direction, {
        signal: job.controller.signal,
        onProgress(ratio) {
          job.progress = ratio >= 1 ? "语言包已就绪，正在翻译…" : "正在下载语言包 · " + Math.round(ratio * 100) + "%";
          if (activeId === chat.id) updateSubmit();
        }
      });
      job.controller.signal.throwIfAborted();
      saveMessage(chat.id, direction, source, result);
    } catch (error) {
      if (!job.controller.signal.aborted) {
        if (error.code === "api-key-required" && activeId === chat.id) await window.yibanTranslation.open();
        else errors.set(chat.id, error.message || "翻译暂时失败，请重试。");
      }
    } finally {
      controllerByChat.delete(chat.id);
      if (activeId === chat.id) {
        updateSubmit();
        refreshEngine(currentChat().direction);
      }
    }
  }

  function announce(message) {
    const toast = byId("toast");
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.hidden = false;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
  }

  async function copyText(text, message) {
    try {

      await request("copy", {text});
    } catch {
      const selected = document.activeElement;
      const scratch = node("textarea", "clipboard-fallback");
      scratch.value = text;
      const dialog = selected?.closest("dialog[open]");
      (dialog ?? document.body).append(scratch);
      scratch.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch {
        // Browsers can disallow the legacy clipboard command.
      }
      scratch.remove();
      selected?.focus();
      if (!copied) {
        announce("复制受限，请手动选择文字");
        return;
      }
    }
    announce(message);
  }

  function exportChat() {
    const chat = currentChat();
    if (!chat.messages.length) return;
    const lines = ["# " + titleFor(chat), "", "分类：" + chat.category, ""];
    for (const message of chat.messages) {
      const isAI = message.direction === "en-zh";
      lines.push(
        "## " + (isAI ? chat.ai : "我") + " · " + dateFormat.format(message.created) + " " + hourFormat.format(message.created),
        "",
        "### " + labels[message.direction].source,
        "",
        message.source,
        ""
      );
      if (message.direction !== "en-only") {
        lines.push(isAI ? "### 中文译文" : "### 英文译文", "", window.yibanMarkdown.repairTranslation(message.translation ?? ""), "");
      }
    }
    const filename = (titleFor(chat).replace(/[\\/:*?"<>|]/g, "_") || "Claude译伴对话") + ".md";
    request("export", {filename, text:lines.join("\n")})
      .then(saved => { if (saved) announce("对话已导出"); })
      .catch(() => announce("导出失败，请检查保存位置"));
  }

  fillIcons(document);
  if (location.protocol.startsWith("http") && !["localhost", "127.0.0.1"].includes(location.hostname)) byId("copy-page").hidden = false;
  byId("new-chat").addEventListener("click", () => promptForChat(null));
  byId("edit-chat").addEventListener("click", () => promptForChat(currentChat()));
  byId("conversation-category").addEventListener("click", () => promptForChat(currentChat(), "category-field"));
  byId("category-field").addEventListener("input", updateCategorySuggestions);
  byId("export-chat").addEventListener("click", exportChat);
  byId("search").addEventListener("input", updateSidebar);
  new ResizeObserver(scheduleEditorResize).observe(workspace);
  byId("conversation-form").addEventListener("submit", saveChat);
  byId("delete-chat").addEventListener("click", () => {
    const chat = currentChat();
    pendingDelete = chat.id;
    byId("delete-detail").textContent = "确定删除「" + titleFor(chat) + "」及其中的所有消息？";
    deleteDialog.showModal();
  });
  byId("confirm-delete").addEventListener("click", deleteChat);
  for (const element of document.querySelectorAll("[data-close]")) element.addEventListener("click", () => byId(element.dataset.close).close());
  byId("engine-help").addEventListener("click", () => byId("help-dialog").showModal());
  for (const trigger of ["translation-settings", "engine-state"]) {
    byId(trigger).addEventListener("click", window.yibanTranslation.open);
  }
  document.addEventListener("translationchange", (event) => {
    errors.delete(activeId);
    updateSubmit();
    refreshEngine(currentChat().direction);
    if (event.detail?.notice) announce(event.detail.notice);
  });
  byId("copy-page").addEventListener("click", () => copyText(location.href, "页面链接已复制"));
  composer.addEventListener("submit", submitMessage);
  byId("editor-size-toggle").addEventListener("click", toggleEditorSize);
  window.addEventListener("resize", scheduleEditorResize);
  byId("cancel-translation").addEventListener("click", () => controllerByChat.get(activeId)?.controller.abort());
  for (const tab of directionButtons) {
    tab.addEventListener("click", () => {
      if (tab.dataset.direction === currentChat().direction) return;
      errors.delete(activeId);
      persist((latest) => {
        const chat = latest.chats.find((item) => item.id === activeId);
        if (chat) chat.direction = tab.dataset.direction;
      });
      loadComposer(currentChat());
      sourceInput.focus();
    });
  }
  sourceInput.addEventListener("input", () => {
    const value = sourceInput.value;
    const direction = currentChat().direction;
    errors.delete(activeId);
    persist((latest) => {
      const chat = latest.chats.find((item) => item.id === activeId);
      if (chat) chat.drafts[direction] = value;
    });
    updateSubmit();
  });
  sourceInput.addEventListener("keydown", (event) => {
    // Some browsers report the IME's commit keystroke outside the composition range.
    if (event.key !== "Enter" || event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!event.repeat && !byId("translate-button").disabled) composer.requestSubmit();
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey || storageWriteFailed) return;
    const latest = readData();
    if (!latest?.chats.length) return;
    data = latest;
    render();
  });
  if (!dataWasLoaded) persist(() => {});
  render(true);
})();
