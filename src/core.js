(() => {
  'use strict';

  const ATTRIBUTE = 'data-chat-scroll-lite';
  const DEFAULTS = Object.freeze({
    minMessages: 16,
    keepLatest: 4,
    scanDelay: 200,
  });

  function createOptimizer(adapter, overrides = {}) {
    if (!adapter || !adapter.messageSelector || !adapter.protectedSelector) {
      throw new TypeError('A complete site adapter is required.');
    }

    const config = {
      minMessages: overrides.minMessages ?? adapter.minMessages ?? DEFAULTS.minMessages,
      keepLatest: overrides.keepLatest ?? adapter.keepLatest ?? DEFAULTS.keepLatest,
      scanDelay: overrides.scanDelay ?? DEFAULTS.scanDelay,
    };

    let running = false;
    let observer = null;
    let timer = null;
    let optimized = new Set();
    let scanCount = 0;
    let lastMessageCount = 0;

    function getMessages() {
      const selector = adapter.messageSelector;
      const matches = Array.from(document.querySelectorAll(selector));

      return matches.filter((message) => {
        const parent = message.parentElement;
        return !parent || !parent.closest(selector);
      });
    }

    function clearOptimized() {
      for (const message of optimized) {
        message.removeAttribute(ATTRIBUTE);
      }
      optimized = new Set();

      document.querySelectorAll(`[${ATTRIBUTE}]`).forEach((message) => {
        message.removeAttribute(ATTRIBUTE);
      });
    }

    function isProtected(message, selectionAnchor) {
      const activeElement = document.activeElement;
      if (activeElement && message.contains(activeElement)) {
        return true;
      }
      if (selectionAnchor && message.contains(selectionAnchor)) {
        return true;
      }
      return Boolean(message.querySelector(adapter.protectedSelector));
    }

    function scan() {
      if (!running) {
        return;
      }

      scanCount += 1;
      const messages = getMessages();
      lastMessageCount = messages.length;

      if (messages.length < config.minMessages) {
        clearOptimized();
        return;
      }

      const selection = document.getSelection();
      const selectionAnchor = selection && !selection.isCollapsed
        ? selection.anchorNode
        : null;
      const cutoff = Math.max(0, messages.length - config.keepLatest);
      const next = new Set();

      for (let index = 0; index < cutoff; index += 1) {
        const message = messages[index];
        if (!isProtected(message, selectionAnchor)) {
          next.add(message);
        }
      }

      for (const message of optimized) {
        if (!next.has(message)) {
          message.removeAttribute(ATTRIBUTE);
        }
      }
      for (const message of next) {
        if (!optimized.has(message) || message.getAttribute(ATTRIBUTE) !== 'auto') {
          message.setAttribute(ATTRIBUTE, 'auto');
        }
      }

      optimized = next;
    }

    function schedule(delay = config.scanDelay) {
      if (!running) {
        return;
      }
      if (timer !== null) {
        clearTimeout(timer);
      }
      timer = setTimeout(() => {
        timer = null;
        scan();
      }, delay);
    }

    function start() {
      if (running) {
        return;
      }
      running = true;
      const target = document.body || document.documentElement;
      if (target) {
        observer = new MutationObserver(() => schedule());
        observer.observe(target, { childList: true, subtree: true });
      }
      schedule(0);
    }

    function stop() {
      running = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      clearOptimized();
      lastMessageCount = 0;
    }

    return Object.freeze({
      start,
      stop,
      refresh: () => schedule(0),
      getState: () => ({
        running,
        optimizedCount: optimized.size,
        lastMessageCount,
        scanCount,
      }),
    });
  }

  globalThis.ChatScrollLiteCore = Object.freeze({ createOptimizer });
})();
