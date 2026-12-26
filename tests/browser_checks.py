#!/usr/bin/env python3
"""Run the offline behavior fixture with an installed Chromium-based browser."""

from __future__ import annotations

import html
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / 'tests/fixture.html'


def find_browser() -> str | None:
    configured = os.environ.get('BROWSER_BIN')
    if configured:
        return configured
    for name in ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome']:
        path = shutil.which(name)
        if path:
            return path
    return None


def main() -> int:
    browser = find_browser()
    if not browser:
        print('BLOCKED: no Chromium-based browser found. Set BROWSER_BIN to run offline behavior checks.')
        return 2

    with tempfile.TemporaryDirectory(prefix='csl-fixture-', dir='/tmp') as profile:
        command = [
            browser,
            '--headless=new',
            '--no-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-crash-reporter',
            '--no-first-run',
            '--no-default-browser-check',
            f'--user-data-dir={profile}',
            '--virtual-time-budget=4000',
            '--dump-dom',
            FIXTURE.as_uri(),
        ]
        environment = {
            'PATH': os.environ.get('PATH', '/usr/local/bin:/usr/bin:/bin'),
            'HOME': profile,
            'TMPDIR': profile,
            'LANG': 'C.UTF-8',
        }
        for name in ['LD_LIBRARY_PATH', 'FONTCONFIG_FILE', 'FONTCONFIG_PATH']:
            if os.environ.get(name):
                environment[name] = os.environ[name]
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=45,
            env=environment,
        )
    status = re.search(r'data-test-status="(pass|fail)"', result.stdout)

    if result.returncode == 0 and status and status.group(1) == 'pass':
        print('PASS: offline ChatGPT and Gemini behavior checks')
        match = re.search(r'<pre id="results">(.*?)</pre>', result.stdout, re.DOTALL)
        if match:
            print(html.unescape(re.sub(r'<[^>]+>', '', match.group(1))))
        return 0

    print('FAIL: offline behavior checks did not pass.', file=sys.stderr)
    print(result.stdout[-4000:], file=sys.stderr)
    error_lines = result.stderr.splitlines()
    fatal_index = next((index for index, line in enumerate(error_lines)
                        if 'FATAL:' in line or 'Check failed:' in line or 'Received signal' in line), None)
    if fatal_index is not None:
        start = max(0, fatal_index - 8)
        end = min(len(error_lines), fatal_index + 12)
        print('\n'.join(error_lines[start:end]), file=sys.stderr)
    print(result.stderr[-2000:], file=sys.stderr)
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
