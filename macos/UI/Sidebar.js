(() => {
  const shell = document.querySelector(".app-shell");
  const sidebar = document.getElementById("sidebar");
  const handle = document.getElementById("sidebar-resizer");
  const timeline = document.getElementById("timeline");
  const {width, hidden} = JSON.parse(window.prompt("sidebar", "") || '{"width":250,"hidden":false}');
  let preferred = width;
  let drag = null;
  const limit = () => Math.min(420, Math.max(190, window.innerWidth - 480));
  function layout(value) {
    const atEnd = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 5;
    const size = Math.min(limit(), Math.max(190, Math.round(value)));
    shell.style.setProperty("--side-width", size + "px");
    handle.setAttribute("aria-valuemax", limit());
    handle.setAttribute("aria-valuenow", size);
    if (atEnd) timeline.scrollTop = timeline.scrollHeight;
    return size;
  }
  function commit(value) {
    preferred = layout(value);
    request("sidebarWidth", {width:preferred});
  }
  window.showSidebar = visible => {
    if (!visible) document.getElementById("filters").hidePopover();
    if (!visible && (sidebar.contains(document.activeElement) || handle === document.activeElement)) {
      document.getElementById("source-text").focus({preventScroll:true});
    }
    sidebar.hidden = handle.hidden = !visible;
    shell.dataset.collapsed = String(!visible);
    layout(preferred);
  };
  window.showSidebar(!hidden);
  window.addEventListener("resize", () => layout(preferred));
  handle.addEventListener("pointerdown", event => {
    if (event.button !== 0 || drag) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    drag = {id:event.pointerId, x:event.clientX, start:sidebar.offsetWidth};
    shell.classList.add("resizing");
  });
  handle.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    layout(drag.start + event.clientX - drag.x);
  });
  function endDrag(event) {
    if (drag?.id !== event.pointerId) return;
    const {start,x} = drag;
    drag = null;
    shell.classList.remove("resizing");
    if (event.type === "pointerup" && event.clientX !== x) commit(start + event.clientX - x);
    else layout(preferred);
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) handle.addEventListener(type, endDrag);
  handle.addEventListener("dblclick", () => commit(250));
  handle.addEventListener("keydown", event => {
    const step = event.shiftKey ? 32 : 8;
    const targets = {ArrowLeft:sidebar.offsetWidth-step, ArrowRight:sidebar.offsetWidth+step, Home:190, End:limit(), Enter:250};
    if (!Object.hasOwn(targets,event.key)) return;
    event.preventDefault();
    commit(targets[event.key]);
  });
})();
