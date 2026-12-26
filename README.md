<p>
  <img src="icons/icon-128.png" alt="Chat Scroll Lite icon" width="88">
</p>

# Chat Scroll Lite

**English** | [日本語](README.ja.md)

[![CI](https://github.com/WuQiangJP/chat-scroll-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/WuQiangJP/chat-scroll-lite/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue.svg)](manifest.json)
[![Chrome 105+](https://img.shields.io/badge/Chrome-105%2B-4285F4.svg)](https://developer.chrome.com/docs/extensions/get-started)

A lightweight Manifest V3 extension that reduces off-screen rendering work in long Gemini and ChatGPT conversations. It uses native browser CSS containment and does not modify conversation data or model context.

## Features

- Targets Gemini and ChatGPT web pages.
- Activates only after at least 16 message units are detected.
- Keeps the latest 4 message units under native rendering.
- Skips messages containing canvases, media, iframes, form controls, editable areas, or the active focus.
- Adds a reversible data attribute and applies `content-visibility: auto` through a local stylesheet.
- Provides a single local enable/disable switch.
- Uses no background process, third-party runtime dependency, analytics, or remote code.

The extension does not delete messages, intercept network traffic, read conversation text, change API responses, or accelerate model generation.

## Verification status

This is an experimental source release. The following checks have been completed:

- 6 core behavior tests using Node.js built-in modules.
- 20 offline DOM and computed-CSS assertions in Chrome.
- 5 integration groups with the actual extension loaded in Chrome, including the popup storage switch, production defaults, dynamic messages, short conversations, and site adapters.
- Manifest, permission, icon, archive, and sensitive-pattern checks.

The following areas are **not yet verified**:

- Compatibility with current production Gemini and ChatGPT pages.
- Scrolling stability and interaction behavior in real long conversations.
- Performance improvements on real accounts and devices.

Offline integration success is not evidence of a real-world performance gain.

## Install from source

Use a desktop Chromium-based browser with Manifest V3 and `content-visibility` support.

1. Open **Code → Download ZIP** and extract the archive.
2. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Select the extracted directory containing `manifest.json`.
6. Reload any open Gemini or ChatGPT tabs.

The extension is enabled by default. Click its toolbar icon to toggle optimization. There is no store listing or automatic update channel.

## Supported targets

- `https://gemini.google.com/*`
- `https://chatgpt.com/*`
- `https://chat.openai.com/*`

Site updates may change message containers. If a selector becomes invalid, the intended fallback is no optimization rather than a broad page-wide match.

## Permissions and privacy

The only extension permission is `storage`, in addition to access to the target sites listed above. Settings are stored locally. No conversation content is read, saved, or transmitted by the extension.

## Development and tests

```bash
python3 tests/static_checks.py
node --test tests/core_checks.js
python3 tests/browser_checks.py
CHROME_BIN=/path/to/chrome node tests/extension_checks.js
```

`browser_checks.py` uses `BROWSER_BIN` when set. `extension_checks.js` uses `CHROME_BIN` and serves mock responses through the Chrome DevTools Protocol. The integration test does not sign in to or interact with real accounts.

Browser profiles are short-lived temporary directories and are removed after each test. See `tests/REAL_SITE_CHECKS.md` for the remaining manual validation procedure.

## Limitations

- Estimated intrinsic heights may cause scroll-position changes and require real-site testing.
- CSS containment does not remove the site's JavaScript state or all memory usage.
- A site with its own conversation virtualization may see little additional benefit.
- Mobile applications and mobile browser layouts are not supported by this release.

## License

MIT. See `LICENSE`.

This project is unofficial and is not affiliated with or endorsed by Google or OpenAI. Product names are used only to describe compatibility targets.
