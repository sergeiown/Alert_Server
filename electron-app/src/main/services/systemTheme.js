// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { execFile } = require('child_process');
const { nativeTheme } = require('electron');

const PERSONALIZE_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize';
const RECHECK_MS = 5 * 60 * 1000;

let systemDark = null;
let started = false;
const listeners = new Set();

function readSystemDark() {
    return new Promise((resolve) => {
        execFile('reg', ['query', PERSONALIZE_KEY, '/v', 'SystemUsesLightTheme'], { windowsHide: true, timeout: 5000 }, (error, stdout) => {
            const match = !error && /SystemUsesLightTheme\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(String(stdout));
            resolve(match ? parseInt(match[1], 16) === 0 : null);
        });
    });
}

async function refresh() {
    const value = await readSystemDark();
    if (value === null || value === systemDark) return systemDark;
    systemDark = value;
    listeners.forEach((listener) => listener(value));
    return value;
}

function start() {
    if (started || process.platform !== 'win32') return;
    started = true;
    refresh();
    nativeTheme.on('updated', refresh);
    setInterval(refresh, RECHECK_MS).unref();
}

function systemUsesDarkColors() {
    return systemDark === null ? nativeTheme.shouldUseDarkColors : systemDark;
}

function onSystemThemeChange(listener) {
    listeners.add(listener);
}

module.exports = { start, refresh, systemUsesDarkColors, onSystemThemeChange };
