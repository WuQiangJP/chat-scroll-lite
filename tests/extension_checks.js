'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const PROFILE = path.join('/tmp', `csl-ext-${process.pid}`);
const CHROME = process.env.CHROME_BIN;
const ATTRIBUTE = 'data-chat-scroll-lite';

if (!CHROME || !fs.existsSync(CHROME)) {
  console.error('BLOCKED: set CHROME_BIN to an installed Chromium-based browser.');
  process.exit(2);
}
if (typeof WebSocket !== 'function') {
  console.error('BLOCKED: this Node.js runtime does not provide the built-in WebSocket client.');
  process.exit(2);
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

function mockHtml(rawUrl) {
  const url = new URL(rawUrl);
  const style = `
    <style>
      body { margin: 0; font-family: sans-serif; }
      main { width: 720px; margin: 0 auto; }
      article, user-query, model-response {
        display: block; box-sizing: border-box; margin: 18px 0;
        padding: 20px; border: 1px solid #aaa;
      }
      .block { height: 24px; margin: 8px; background: #dde3ea; }
    </style>`;

  if (url.hostname === 'chatgpt.com') {
    const count = url.pathname.includes('short') ? 10 : 20;
    const turns = Array.from({ length: count }, (_, index) => `
      <article data-turn-id="${index}" style="min-height:${140 + (index % 5) * 55}px">
        <div data-message-author-role="user"><div class="block"></div></div>
        <div data-message-author-role="assistant"><div class="block"></div></div>
      </article>`).join('');
    return `<!doctype html><html><head>${style}</head><body><main id="conversation">${turns}</main></body></html>`;
  }

  const pairs = Array.from({ length: 12 }, (_, index) => `
    <user-query style="min-height:${100 + (index % 3) * 30}px"><div class="block"></div></user-query>
    <model-response style="min-height:${260 + (index % 4) * 70}px">
      <div class="block"></div>${index === 2 ? '<input aria-label="mock-control">' : ''}
    </model-response>`).join('');
  return `<!doctype html><html><head>${style}</head><body><main id="conversation">${pairs}</main></body></html>`;
}

class CdpClient {
  constructor(socket) {
    this.socket = socket;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.eventError = null;

    socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        clearTimeout(pending.timer);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result || {});
        return;
      }
      if (message.method) {
        for (const listener of this.listeners.get(message.method) || []) {
          Promise.resolve(listener(message)).catch((error) => {
            this.eventError = error;
          });
        }
      }
    });
  }

  static async connect(url) {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', () => reject(new Error('CDP WebSocket connection failed')), { once: true });
    });
    return new CdpClient(socket);
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) || [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    this.socket.send(JSON.stringify(payload));

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command timed out: ${method}`));
      }, 15000);
      this.pending.set(id, { resolve, reject, timer });
    });
  }

  close() {
    this.socket.close();
  }
}

async function evaluate(cdp, sessionId, expression) {
  const response = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  }, sessionId);
  if (response.exceptionDetails) {
    throw new Error(JSON.stringify(response.exceptionDetails));
  }
  return response.result ? response.result.value : undefined;
}

async function waitForExpression(cdp, sessionId, expression, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    if (cdp.eventError) throw cdp.eventError;
    try {
      if (await evaluate(cdp, sessionId, expression)) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(100);
  }
  throw new Error(`Timed out: ${label}${lastError ? ` (${lastError.message})` : ''}`);
}

async function waitForExtensionId() {
  const preferenceFiles = ['Secure Preferences', 'Preferences']
    .map((name) => path.join(PROFILE, 'Default', name));
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    for (const preferencesPath of preferenceFiles) {
      try {
        const preferences = JSON.parse(fs.readFileSync(preferencesPath, 'utf8'));
        const settings = preferences.extensions && preferences.extensions.settings;
        for (const [id, entry] of Object.entries(settings || {})) {
          if (entry.manifest && entry.manifest.name === 'Chat Scroll Lite') return id;
          if (entry.path === ROOT || entry.path === fs.realpathSync(ROOT)) return id;
        }
      } catch {
        // Chrome may still be writing one of the fresh test profile files.
      }
    }
    await sleep(100);
  }
  throw new Error('Unable to locate the loaded test extension ID');
}

async function attachPage(cdp, targetId) {
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  return sessionId;
}

async function printDiagnostics(cdp, page, stats) {
  try {
    const version = await cdp.send('Browser.getVersion');
    console.error('Browser product:', version.product, version.userAgent);
  } catch (error) {
    console.error('Unable to read browser version:', error.message);
  }
  try {
    const state = await evaluate(cdp, page, `({
      href: location.href,
      readyState: document.readyState,
      chatGptTurns: document.querySelectorAll('article').length,
      geminiUnits: document.querySelectorAll('user-query, model-response').length,
      optimizedCount: document.querySelectorAll('[${ATTRIBUTE}]').length,
    })`);
    console.error('Page state:', JSON.stringify(state));
  } catch (error) {
    console.error('Unable to read page state:', error.message);
  }
  console.error('Fetch counters:', JSON.stringify(stats));
  const entries = [];
  for (const name of ['Secure Preferences', 'Preferences']) {
    try {
      const preferences = JSON.parse(fs.readFileSync(path.join(PROFILE, 'Default', name), 'utf8'));
      const settings = preferences.extensions && preferences.extensions.settings;
      for (const [id, entry] of Object.entries(settings || {})) {
        entries.push({ id, path: entry.path, state: entry.state, location: entry.location,
          name: entry.manifest && entry.manifest.name });
      }
    } catch {
      // Profile files may not exist or may still be locked.
    }
  }
  console.error('Extension profile entries:', JSON.stringify(entries));
}

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  fs.mkdirSync(path.join(PROFILE, 'tmp'), { recursive: true });

  const chromeArgs = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-sync',
    '--disable-crash-reporter',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-address=127.0.0.1',
    '--remote-debugging-port=0',
    '--host-resolver-rules=MAP gemini.google.com 127.0.0.1, MAP chatgpt.com 127.0.0.1, MAP chat.openai.com 127.0.0.1',
    `--user-data-dir=${PROFILE}`,
    `--disable-extensions-except=${ROOT}`,
    `--load-extension=${ROOT}`,
    'about:blank',
  ];

  const chrome = spawn(CHROME, chromeArgs, {
    stdio: ['ignore', 'ignore', 'pipe'],
    env: {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: PROFILE,
      XDG_CONFIG_HOME: path.join(PROFILE, 'config'),
      XDG_CACHE_HOME: path.join(PROFILE, 'cache'),
      TMPDIR: path.join(PROFILE, 'tmp'),
      LANG: 'C.UTF-8',
      ...(process.env.LD_LIBRARY_PATH ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH } : {}),
      ...(process.env.FONTCONFIG_FILE ? { FONTCONFIG_FILE: process.env.FONTCONFIG_FILE } : {}),
    },
  });

  let cdp;
  let pageForDiagnostics;
  let chromeLog = '';
  const fetchStats = { paused: 0, fulfilled: 0 };
  try {
    const debuggerUrl = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Chrome startup timed out: ${chromeLog}`)), 20000);
      chrome.stderr.on('data', (chunk) => {
        chromeLog = `${chromeLog}${chunk.toString()}`.slice(-20000);
        const match = chromeLog.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match) {
          clearTimeout(timer);
          resolve(match[1]);
        }
      });
      chrome.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited before startup (${code}): ${chromeLog}`));
      });
    });

    cdp = await CdpClient.connect(debuggerUrl);
    cdp.on('Fetch.requestPaused', async (message) => {
      fetchStats.paused += 1;
      const body = Buffer.from(mockHtml(message.params.request.url)).toString('base64');
      await cdp.send('Fetch.fulfillRequest', {
        requestId: message.params.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body,
      }, message.sessionId);
      fetchStats.fulfilled += 1;
    });

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    pageForDiagnostics = await attachPage(cdp, targetId);
    const page = pageForDiagnostics;
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: 'https://chatgpt.com/*', requestStage: 'Request' },
        { urlPattern: 'https://gemini.google.com/*', requestStage: 'Request' },
      ],
    }, page);

    await cdp.send('Page.navigate', { url: 'https://chatgpt.com/c/long' }, page);
    await waitForExpression(cdp, page,
      `document.querySelectorAll('article[data-turn-id]').length === 20 && document.querySelectorAll('[${ATTRIBUTE}="auto"]').length === 16`,
      'ChatGPT production threshold and tail protection');
    assert.equal(await evaluate(cdp, page,
      `Array.from(document.querySelectorAll('article')).slice(-4).every((turn) => !turn.hasAttribute('${ATTRIBUTE}'))`), true);
    assert.equal(await evaluate(cdp, page,
      `getComputedStyle(document.querySelector('[${ATTRIBUTE}="auto"]')).contentVisibility`), 'auto');
    console.log('PASS: actual extension loaded; ChatGPT defaults and computed CSS verified');

    const extensionId = await waitForExtensionId();
    const popupTarget = await cdp.send('Target.createTarget', {
      url: `chrome-extension://${extensionId}/src/popup.html`,
    });
    const popup = await attachPage(cdp, popupTarget.targetId);
    await waitForExpression(cdp, popup,
      `document.readyState === 'complete' && document.getElementById('enabled') && document.getElementById('enabled').checked`,
      'popup default enabled state');

    await evaluate(cdp, popup, `document.getElementById('enabled').click(); true`);
    await waitForExpression(cdp, page,
      `document.querySelectorAll('[${ATTRIBUTE}]').length === 0`,
      'popup disable clears optimization');
    await evaluate(cdp, popup, `document.getElementById('enabled').click(); true`);
    await waitForExpression(cdp, page,
      `document.querySelectorAll('[${ATTRIBUTE}="auto"]').length === 16`,
      'popup re-enable restores optimization');
    await cdp.send('Target.closeTarget', { targetId: popupTarget.targetId });
    console.log('PASS: real popup storage disable/re-enable round trip');

    await evaluate(cdp, page, `
      const turn = document.createElement('article');
      turn.dataset.turnId = 'dynamic';
      document.getElementById('conversation').appendChild(turn);
      true;
    `);
    await waitForExpression(cdp, page,
      `document.querySelectorAll('article').length === 21 && document.querySelectorAll('[${ATTRIBUTE}="auto"]').length === 17`,
      'dynamic ChatGPT growth');
    console.log('PASS: dynamic message recalculation with production tail');

    await cdp.send('Page.navigate', { url: 'https://chatgpt.com/c/short' }, page);
    await waitForExpression(cdp, page,
      `document.readyState === 'complete' && document.querySelectorAll('article').length === 10 && document.querySelectorAll('[${ATTRIBUTE}]').length === 0`,
      'short ChatGPT conversation remains untouched');
    console.log('PASS: short conversation remains untouched');

    await cdp.send('Page.navigate', { url: 'https://gemini.google.com/app/mock' }, page);
    await waitForExpression(cdp, page,
      `document.querySelectorAll('user-query, model-response').length === 24 && document.querySelectorAll('[${ATTRIBUTE}="auto"]').length === 19`,
      'Gemini production defaults and rich-turn protection');
    assert.equal(await evaluate(cdp, page,
      `Array.from(document.querySelectorAll('user-query, model-response')).slice(-4).every((turn) => !turn.hasAttribute('${ATTRIBUTE}'))`), true);
    assert.equal(await evaluate(cdp, page,
      `document.querySelector('model-response input').closest('model-response').hasAttribute('${ATTRIBUTE}')`), false);
    console.log('PASS: Gemini defaults, rich-turn exclusion and tail protection');

    console.log('PASS: all real-extension offline integration checks completed');
  } catch (error) {
    await printDiagnostics(cdp, pageForDiagnostics, fetchStats);
    throw error;
  } finally {
    if (cdp) {
      try {
        await cdp.send('Browser.close');
      } catch {
        // Fall through to process cleanup.
      }
      cdp.close();
    }
    if (chrome.exitCode === null) {
      chrome.kill('SIGTERM');
      await Promise.race([
        new Promise((resolve) => chrome.once('exit', resolve)),
        sleep(2000),
      ]);
      if (chrome.exitCode === null) chrome.kill('SIGKILL');
    }
    fs.rmSync(PROFILE, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(`FAIL: ${error.stack || error.message}`);
  process.exitCode = 1;
});
