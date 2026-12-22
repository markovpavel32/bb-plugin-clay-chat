// Opens BB's native send options menu (Queue / Save draft / Send later) via
// right-click on desktop and long-press on touch, mirroring Telegram. Works both
// when the chevron trigger is visible and when a theme such as Ryadom Clay
// hides it with `display: none`.

const SEND_MENU_SELECTOR = "[data-promptbox-send-menu]";
const TRIGGER_SELECTORS = [
  ':scope > button[aria-label="Send options"]',
  ':scope > button[aria-haspopup="menu"]',
] as const;
const ANCHOR_ATTR = "data-clay-send-menu-anchor";

const LONG_PRESS_MS = 450;
const LONG_PRESS_MOVE_PX = 10;
const SUPPRESS_CLICK_MS = 800;
const OPEN_CHECK_TIMEOUT_MS = 1000;

interface PendingPress {
  pointerId: number;
  startX: number;
  startY: number;
  menuEl: HTMLElement;
  trigger: HTMLButtonElement;
  timerId: number;
}

function findTrigger(menuEl: HTMLElement): HTMLButtonElement | null {
  for (const selector of TRIGGER_SELECTORS) {
    const button = menuEl.querySelector<HTMLButtonElement>(selector);
    if (button) return button;
  }
  return null;
}

function isTriggerEnabled(trigger: HTMLButtonElement): boolean {
  return !trigger.disabled && trigger.getAttribute("aria-disabled") !== "true";
}

function isTriggerOpen(trigger: HTMLElement): boolean {
  return (
    trigger.getAttribute("aria-expanded") === "true" ||
    trigger.getAttribute("data-state") === "open"
  );
}

function dispatchOpenTrigger(trigger: HTMLButtonElement): void {
  trigger.focus({ preventScroll: true });

  // Enter opens Radix, Base UI, Headless UI, and react-aria menu triggers
  // without triggering a native button click that could double-toggle.
  const keyEvent = new KeyboardEvent("keydown", {
    key: "Enter",
    code: "Enter",
    bubbles: true,
    cancelable: true,
  });
  trigger.dispatchEvent(keyEvent);
  if (keyEvent.defaultPrevented) return;

  window.requestAnimationFrame(() => {
    if (!trigger.isConnected || isTriggerOpen(trigger)) return;
    if (typeof PointerEvent === "function") {
      const pointerEvent = new PointerEvent("pointerdown", {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: 1,
        pointerType: "mouse",
        isPrimary: true,
      });
      trigger.dispatchEvent(pointerEvent);
      if (pointerEvent.defaultPrevented) return;
    }
    window.requestAnimationFrame(() => {
      if (!trigger.isConnected || isTriggerOpen(trigger)) return;
      trigger.click();
    });
  });
}

export function mountSendMenu(signal: AbortSignal): () => void {
  const anchorCleanups = new Map<HTMLElement, () => void>();
  let pendingPress: PendingPress | null = null;
  let suppressedMenu: HTMLElement | null = null;
  let suppressTimerId: number | null = null;

  const clearPendingPress = (): void => {
    if (!pendingPress) return;
    window.clearTimeout(pendingPress.timerId);
    pendingPress = null;
  };

  const clearSuppressedClick = (): void => {
    suppressedMenu = null;
    if (suppressTimerId !== null) {
      window.clearTimeout(suppressTimerId);
      suppressTimerId = null;
    }
  };

  const suppressNextClick = (menuEl: HTMLElement): void => {
    clearSuppressedClick();
    suppressedMenu = menuEl;
    suppressTimerId = window.setTimeout(clearSuppressedClick, SUPPRESS_CLICK_MS);
  };

  const releaseAnchor = (menuEl: HTMLElement): void => {
    const cleanup = anchorCleanups.get(menuEl);
    if (!cleanup) return;
    anchorCleanups.delete(menuEl);
    cleanup();
  };

  const pruneDisconnectedAnchors = (): void => {
    for (const [menuEl] of anchorCleanups) {
      if (!menuEl.isConnected) {
        releaseAnchor(menuEl);
      }
    }
  };

  const ensureVisibleAnchor = (menuEl: HTMLElement, trigger: HTMLButtonElement): void => {
    pruneDisconnectedAnchors();
    if (getComputedStyle(trigger).display !== "none" && !menuEl.hasAttribute(ANCHOR_ATTR)) {
      return;
    }

    releaseAnchor(menuEl);
    menuEl.setAttribute(ANCHOR_ATTR, "true");
    // Flush layout so menu positioning reads the send button rect instead of 0x0.
    void trigger.getBoundingClientRect();

    let sawOpen = isTriggerOpen(trigger);
    let safetyTimer: number | null = window.setTimeout(() => {
      safetyTimer = null;
      if (!sawOpen && !isTriggerOpen(trigger)) {
        releaseAnchor(menuEl);
      }
    }, OPEN_CHECK_TIMEOUT_MS);

    const observer = new MutationObserver(() => {
      if (!trigger.isConnected) {
        releaseAnchor(menuEl);
        return;
      }
      if (isTriggerOpen(trigger)) {
        sawOpen = true;
        if (safetyTimer !== null) {
          window.clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        return;
      }
      if (sawOpen) {
        releaseAnchor(menuEl);
      }
    });
    observer.observe(trigger, {
      attributes: true,
      attributeFilter: ["aria-expanded", "data-state"],
    });

    anchorCleanups.set(menuEl, () => {
      observer.disconnect();
      if (safetyTimer !== null) {
        window.clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      menuEl.removeAttribute(ANCHOR_ATTR);
    });
  };

  const openSendMenu = (menuEl: HTMLElement, trigger: HTMLButtonElement): void => {
    if (!isTriggerEnabled(trigger)) return;
    if (isTriggerOpen(trigger)) return;
    ensureVisibleAnchor(menuEl, trigger);
    dispatchOpenTrigger(trigger);
  };

  const resolveMenuTarget = (target: EventTarget | null): {
    menuEl: HTMLElement;
    trigger: HTMLButtonElement;
  } | null => {
    if (!(target instanceof Element)) return null;
    const menuEl = target.closest<HTMLElement>(SEND_MENU_SELECTOR);
    if (!menuEl) return null;
    const trigger = findTrigger(menuEl);
    if (!trigger || !isTriggerEnabled(trigger)) return null;
    return { menuEl, trigger };
  };

  const onContextMenu = (event: MouseEvent): void => {
    const resolved = resolveMenuTarget(event.target);
    if (!resolved) return;
    event.preventDefault();
    event.stopPropagation();
    if (pendingPress) {
      suppressNextClick(resolved.menuEl);
      clearPendingPress();
    }
    openSendMenu(resolved.menuEl, resolved.trigger);
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType !== "touch" || !event.isPrimary) return;
    const resolved = resolveMenuTarget(event.target);
    if (!resolved) return;
    clearPendingPress();
    const { menuEl, trigger } = resolved;
    const timerId = window.setTimeout(() => {
      pendingPress = null;
      suppressNextClick(menuEl);
      navigator.vibrate?.(10);
      openSendMenu(menuEl, trigger);
    }, LONG_PRESS_MS);
    pendingPress = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      menuEl,
      trigger,
      timerId,
    };
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!pendingPress || event.pointerId !== pendingPress.pointerId) return;
    const dx = event.clientX - pendingPress.startX;
    const dy = event.clientY - pendingPress.startY;
    if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_PX) {
      clearPendingPress();
    }
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (!pendingPress || event.pointerId !== pendingPress.pointerId) return;
    clearPendingPress();
  };

  const onClick = (event: MouseEvent): void => {
    if (!suppressedMenu || !(event.target instanceof Element)) return;
    const menuEl = event.target.closest<HTMLElement>(SEND_MENU_SELECTOR);
    if (menuEl !== suppressedMenu) return;
    event.preventDefault();
    event.stopPropagation();
    clearSuppressedClick();
  };

  document.addEventListener("contextmenu", onContextMenu, { capture: true, signal });
  document.addEventListener("pointerdown", onPointerDown, { capture: true, signal });
  document.addEventListener("pointermove", onPointerMove, { capture: true, signal });
  document.addEventListener("pointerup", onPointerEnd, { capture: true, signal });
  document.addEventListener("pointercancel", onPointerEnd, { capture: true, signal });
  document.addEventListener("click", onClick, { capture: true, signal });

  const dispose = (): void => {
    clearPendingPress();
    clearSuppressedClick();
    for (const cleanup of Array.from(anchorCleanups.values())) {
      cleanup();
    }
    anchorCleanups.clear();
  };

  signal.addEventListener("abort", dispose, { once: true });
  return dispose;
}
