(() => {
  'use strict';

  const adapter = globalThis.ChatScrollLiteSites.findAdapter(location.hostname);
  if (!adapter) {
    return;
  }

  const optimizer = globalThis.ChatScrollLiteCore.createOptimizer(adapter);

  function applySetting(enabled) {
    if (enabled) {
      optimizer.start();
    } else {
      optimizer.stop();
    }
  }

  if (!globalThis.chrome || !chrome.storage || !chrome.storage.local) {
    applySetting(true);
    return;
  }

  chrome.storage.local.get({ enabled: true }, (items) => {
    if (chrome.runtime.lastError) {
      applySetting(true);
      return;
    }
    applySetting(items.enabled !== false);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.enabled) {
      applySetting(changes.enabled.newValue !== false);
    }
  });
})();
