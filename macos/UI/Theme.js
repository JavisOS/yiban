(() => {
  const root = document.documentElement;
  const picker = document.getElementById("appearance");
  const system = matchMedia("(prefers-color-scheme: dark)");
  function render() {
    root.dataset.theme = picker.value === "system" ? (system.matches ? "dark" : "classic") : picker.value;
  }
  window.applyTheme = value => {
    picker.value = value;
    render();
  };
  window.applyTheme(window.prompt("appearance", "") || "classic");
  system.addEventListener("change", render);
  picker.addEventListener("change", () => {
    render();
    request("appearance", {value:picker.value});
  });
})();

(() => {
  const bodySize = document.getElementById("body-size");
  const uiSize = document.getElementById("ui-size");
  const timeline = document.getElementById("timeline");
  const dialog = document.getElementById("type-dialog");
  const root = document.documentElement;
  function apply(size, scale) {
    const bottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 6;
    bodySize.value = size;
    uiSize.value = scale;
    bodySize.nextElementSibling.value = bodySize.value + " px";
    uiSize.nextElementSibling.value = uiSize.value + "%";
    root.style.setProperty("--body-size", bodySize.value + "px");
    root.style.fontSize = uiSize.value + "%";
    if (bottom) timeline.scrollTop = timeline.scrollHeight;
    window.dispatchEvent(new Event("resize"));
  }
  function save(size, scale) {
    apply(size, scale);
    request("typeSize", {size:bodySize.valueAsNumber,scale:uiSize.valueAsNumber});
  }
  const initial = JSON.parse(window.prompt("typeSize","") || "[17,100]");
  apply(...initial);
  for (const field of [bodySize,uiSize]) {
    field.addEventListener("input", () => save(bodySize.value,uiSize.value));
  }
  document.getElementById("open-type").addEventListener("click", () => {
    if (!document.querySelector("dialog[open]")) dialog.showModal();
  });
  document.getElementById("reset-type").addEventListener("click", () => save(17,100));
  window.adjustReadingSize = delta => save(delta ? bodySize.valueAsNumber + delta : 17, uiSize.value);
})();
