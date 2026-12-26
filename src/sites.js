(() => {
  'use strict';

  const PROTECTED_SELECTOR = [
    'iframe',
    'canvas',
    'video',
    'audio',
    'embed',
    'object',
    'input',
    'textarea',
    'select',
    'details[open]',
    '[contenteditable="true"]',
    '[contenteditable="plaintext-only"]',
    '[role="application"]',
  ].join(',');

  const ADAPTERS = Object.freeze({
    gemini: Object.freeze({
      id: 'gemini',
      messageSelector: 'user-query, model-response',
      protectedSelector: PROTECTED_SELECTOR,
      minMessages: 16,
      keepLatest: 4,
    }),
    chatgpt: Object.freeze({
      id: 'chatgpt',
      messageSelector: [
        'article[data-turn-id]',
        '[data-testid^="conversation-turn-"]',
        'div[data-message-author-role]',
      ].join(','),
      protectedSelector: PROTECTED_SELECTOR,
      minMessages: 16,
      keepLatest: 4,
    }),
  });

  const HOSTS = Object.freeze({
    'gemini.google.com': ADAPTERS.gemini,
    'chatgpt.com': ADAPTERS.chatgpt,
    'chat.openai.com': ADAPTERS.chatgpt,
  });

  function findAdapter(hostname) {
    return HOSTS[String(hostname).toLowerCase()] || null;
  }

  globalThis.ChatScrollLiteSites = Object.freeze({ findAdapter });
})();
