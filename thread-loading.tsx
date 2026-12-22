import { useEffect, useRef } from "react";
import { useBbContext } from "@get-bb/plugin-sdk/app";
import "./loading.css";

const LOAD_TIMEOUT_MS = 8000;
const SIDEBAR_ROOT_SELECTOR = '[data-sidebar="sidebar"]';
const ROW_ATTR = "data-sidebar-thread-id";
const ROW_SELECTOR = `a[${ROW_ATTR}]`;

function activeTranscript() {
  // A single pane can be unfocused while the sidebar has focus.
  const panes = document.querySelectorAll("[data-split-pane-id]");
  const pane = panes.length === 1 ? panes[0] :
    document.querySelector('[data-split-pane-id][data-focused="true"]');
  if (panes.length > 1 && !pane) return null;
  return (pane ?? document).querySelector<HTMLElement>(
    "[data-thread-window]:not([data-surface-tone]) [data-page-scroll-viewport]",
  );
}

// A switch can replace the whole pane, briefly leave no viewport, or mount
// an empty viewport before BB commits the messages. Re-resolve on each
// transition frame, and never rely on the departing pane surviving.
function watchThreadSwitches(currentId: () => string | null) {
  let frame = 0;
  let timeout: number | undefined;
  let switchingTo: string | null = null;
  let covered: HTMLElement | null = null;
  let detach: (() => void) | undefined;

  function clearCover() {
    detach?.();
    detach = undefined;
    covered = null;
  }
  function clear() {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    switchingTo = null;
    clearCover();
  }

  function cover(view: HTMLElement) {
    const footer = view.querySelector<HTMLElement>(":scope > div > [data-scroll-footer]");
    const content = footer?.previousElementSibling;
    if (!footer || !content || !view.parentElement) return;
    const node = document.createElement("div");
    node.setAttribute("data-scope-thread-skeleton", "");
    node.setAttribute("role", "status");
    node.setAttribute("aria-label", "Загрузка сообщений");
    for (let i = 0; i < 15; i++) node.append(document.createElement("i"));
    const resize = () => {
      node.style.height = Math.max(0, view.clientHeight - footer.offsetHeight) + "px";
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(view);
    observer.observe(footer);
    content.setAttribute("data-scope-pending-messages", "");
    view.after(node);
    covered = view;
    detach = () => {
      observer.disconnect();
      content.removeAttribute("data-scope-pending-messages");
      node.remove();
    };
  }

  function start(old: HTMLElement | null, target: string | null) {
    clear();
    switchingTo = target;
    const started = performance.now();
    let emptySince = 0;
    const check = () => {
      const view = activeTranscript();
      if (view !== covered) clearCover();
      const elapsed = performance.now() - started;
      if (!view) {
        // The native route placeholder may have replaced both panes.
        if (elapsed < 1500) frame = requestAnimationFrame(check);
        else clear();
        return;
      }
      if (view !== old) {
        const messages = view.querySelector(":scope > div > [data-scroll-footer]")?.previousElementSibling;
        const timeline = messages?.querySelector("[data-timeline-row-list]");
        if (timeline && timeline.getAttribute("aria-busy") !== "true") {
          if (switchingTo === currentId() && switchingTo && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            timeline.animate([{ opacity: .7 }, { opacity: 1 }], { duration: 120, easing: "ease-out" });
          }
          if (switchingTo === currentId()) switchingTo = null;
          return clear();
        }
        if (messages?.querySelector('.text-destructive, [role="alert"]')) return clear();
        // Empty threads have no timeline. Leave BB's loader in charge if
        // it appears, but keep our placeholder until then.
        if (!emptySince) emptySince = performance.now();
        if (messages?.querySelector('[role="status"][aria-label="Loading thread"]') ||
            (!timeline && performance.now() - emptySince > 600)) return clear();
      } else if (document.querySelectorAll('[data-split-pane-id]').length > 1 && old.closest('[data-split-pane-id][data-focused="false"]')) {
        return clear();
      }
      if (covered !== view) cover(view);
      frame = requestAnimationFrame(check);
    };
    timeout = window.setTimeout(clear, LOAD_TIMEOUT_MS);
    check();
  }

  function onClick(event: MouseEvent) {
    if (event.button !== 0 || event.detail > 1 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
    const link = event.target.closest(`${SIDEBAR_ROOT_SELECTOR} ${ROW_SELECTOR}`);
    const id = link?.getAttribute(ROW_ATTR);
    if (!link || !id || link.getAttribute("target") === "_blank") return;
    if (id === currentId()) { switchingTo = null; return clear(); }
    start(activeTranscript(), id);
  }


  document.addEventListener("click", onClick, true);
  return {
    onRoute(id: string | null) {
      if (id && switchingTo && switchingTo !== id) return;
      if (id) start(null, id);
      else clear();
    },
    dispose() {
      document.removeEventListener("click", onClick, true);
      clear();
    },
  };
}

export function ThreadLoading() {
  const { threadId } = useBbContext();
  const threadRef = useRef(threadId);
  const transition = useRef<ReturnType<typeof watchThreadSwitches> | null>(null);
  useEffect(() => {
    const watcher = watchThreadSwitches(() => threadRef.current);
    transition.current = watcher;
    return () => {
      watcher.dispose();
      transition.current = null;
    };
  }, []);
  useEffect(() => {
    if (threadRef.current === threadId) return;
    threadRef.current = threadId;
    transition.current?.onRoute(threadId);
  }, [threadId]);

  return null;
}
