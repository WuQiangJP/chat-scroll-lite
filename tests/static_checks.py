#!/usr/bin/env python3
"""Dependency-free structural and security checks for the extension source."""

from __future__ import annotations

import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_HOSTS = [
    'https://gemini.google.com/*',
    'https://chatgpt.com/*',
    'https://chat.openai.com/*',
]
EXPECTED_FILES = [
    'manifest.json',
    'src/core.js',
    'src/sites.js',
    'src/content.js',
    'src/optimizer.css',
    'src/popup.html',
    'src/popup.css',
    'src/popup.js',
    'tests/fixture.html',
    'tests/fixture.js',
    'tests/core_checks.js',
    'tests/extension_checks.js',
    'icons/icon-16.png',
    'icons/icon-32.png',
    'icons/icon-48.png',
    'icons/icon-128.png',
]

checks: list[str] = []
skips: list[str] = []


def require(condition: bool, label: str) -> None:
    if not condition:
        raise AssertionError(label)
    checks.append(label)


def main() -> int:
    try:
        for relative in EXPECTED_FILES:
            require((ROOT / relative).is_file(), f'exists: {relative}')

        manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
        require(manifest.get('manifest_version') == 3, 'uses Manifest V3')
        require(manifest.get('permissions') == ['storage'], 'only storage permission is declared')
        require(manifest.get('host_permissions') == EXPECTED_HOSTS, 'host permissions are restricted to approved sites')
        require('background' not in manifest, 'no background process is declared')
        require('externally_connectable' not in manifest, 'no external messaging surface is declared')

        scripts = manifest.get('content_scripts', [])
        require(len(scripts) == 1, 'exactly one content-script entry is declared')
        require(scripts[0].get('matches') == EXPECTED_HOSTS, 'content scripts use the approved site list')
        require(scripts[0].get('js') == ['src/core.js', 'src/sites.js', 'src/content.js'], 'content-script load order is valid')
        require(scripts[0].get('css') == ['src/optimizer.css'], 'only the optimizer stylesheet is injected')

        for entry in scripts:
            for relative in entry.get('js', []) + entry.get('css', []):
                require((ROOT / relative).is_file(), f'manifest reference resolves: {relative}')
        require((ROOT / manifest['action']['default_popup']).is_file(), 'popup reference resolves')

        expected_icon_sizes = {'16', '32', '48', '128'}
        require(set(manifest.get('icons', {})) == expected_icon_sizes, 'extension icon sizes are complete')
        require(set(manifest['action'].get('default_icon', {})) == expected_icon_sizes, 'toolbar icon sizes are complete')
        for size in sorted(expected_icon_sizes, key=int):
            for icon_path in [manifest['icons'][size], manifest['action']['default_icon'][size]]:
                data = (ROOT / icon_path).read_bytes()
                require(data[:8] == b'\x89PNG\r\n\x1a\n', f'PNG signature is valid: {icon_path}')
                width, height = struct.unpack('>II', data[16:24])
                require((width, height) == (int(size), int(size)), f'PNG dimensions match manifest: {icon_path}')

        forbidden_source = {
            r'\bfetch\s*\(': 'fetch call',
            r'\bXMLHttpRequest\b': 'XHR usage',
            r'\bWebSocket\b': 'WebSocket usage',
            r'\bEventSource\b': 'EventSource usage',
            r'\bsendBeacon\b': 'beacon usage',
            r'\beval\s*\(': 'eval usage',
            r'\bnew\s+Function\b': 'dynamic Function usage',
            r'\bimport\s*\(': 'dynamic import',
            r'chrome\.(?:tabs|scripting|cookies|webRequest)': 'unapproved Chrome API',
            r'\bdocument\.write\s*\(': 'document.write usage',
        }
        forbidden_dom = {
            r'\.(?:innerHTML|outerHTML|innerText|textContent)\b': 'message content access',
            r'\.(?:remove|removeChild|replaceChild|replaceChildren)\s*\(': 'DOM removal or replacement',
        }

        for relative in ['src/core.js', 'src/sites.js', 'src/content.js', 'src/popup.js']:
            source = (ROOT / relative).read_text(encoding='utf-8')
            for pattern, label in forbidden_source.items():
                require(not re.search(pattern, source), f'{relative}: no {label}')

        for relative in ['src/core.js', 'src/sites.js', 'src/content.js']:
            source = (ROOT / relative).read_text(encoding='utf-8')
            for pattern, label in forbidden_dom.items():
                require(not re.search(pattern, source), f'{relative}: no {label}')

        core = (ROOT / 'src/core.js').read_text(encoding='utf-8')
        require('new MutationObserver(() => schedule())' in core, 'mutation callback cannot receive schedule delay arguments')
        require('childList: true, subtree: true' in core, 'observer does not watch attribute or text mutations')
        require('characterData' not in core, 'observer avoids streaming text mutation storms')

        css = (ROOT / 'src/optimizer.css').read_text(encoding='utf-8')
        require('content-visibility: auto' in css, 'off-screen rendering optimization is present')
        require('contain-intrinsic-height: auto 480px' in css, 'remembered intrinsic height is configured')
        require(css.count('[') == 1, 'stylesheet is limited to the optimizer attribute')

        for relative in ['src/popup.html', 'tests/fixture.html']:
            html = (ROOT / relative).read_text(encoding='utf-8')
            refs = re.findall(r'(?:src|href)="([^"]+)"', html)
            for ref in refs:
                require(not ref.startswith(('http:', 'https:', '//')), f'{relative}: no remote resource {ref}')
                target = (ROOT / relative).parent / ref
                require(target.resolve().is_file(), f'{relative}: local reference resolves: {ref}')

        node = shutil.which('node') or shutil.which('nodejs')
        if node:
            for script in sorted((ROOT / 'src').glob('*.js')) + sorted((ROOT / 'tests').glob('*.js')):
                subprocess.run([node, '--check', str(script)], check=True, capture_output=True, text=True)
            checks.append('JavaScript syntax checked with Node.js')
        else:
            skips.append('JavaScript syntax engine unavailable; run Node.js checks separately')

        print(f'PASS: {len(checks)} checks passed; SKIP: {len(skips)}')
        for label in checks:
            print(f'  PASS: {label}')
        for label in skips:
            print(f'  SKIP: {label}')
        return 0
    except (AssertionError, KeyError, json.JSONDecodeError, subprocess.CalledProcessError) as error:
        print(f'FAIL: {error}', file=sys.stderr)
        if isinstance(error, subprocess.CalledProcessError):
            print(error.stderr, file=sys.stderr)
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
