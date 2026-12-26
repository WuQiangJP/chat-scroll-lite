(() => {
  'use strict';

  const checkbox = document.getElementById('enabled');
  const status = document.getElementById('status');

  chrome.storage.local.get({ enabled: true }, (items) => {
    if (chrome.runtime.lastError) {
      status.textContent = 'Unable to read settings.';
      checkbox.disabled = true;
      return;
    }
    checkbox.checked = items.enabled !== false;
  });

  checkbox.addEventListener('change', () => {
    const enabled = checkbox.checked;
    checkbox.disabled = true;
    status.textContent = '';

    chrome.storage.local.set({ enabled }, () => {
      checkbox.disabled = false;
      if (chrome.runtime.lastError) {
        checkbox.checked = !enabled;
        status.textContent = 'Could not save the setting. Try again.';
      }
    });
  });
})();
