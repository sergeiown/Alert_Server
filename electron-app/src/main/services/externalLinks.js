// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { app, shell } = require('electron');
const { logEvent } = require('./logger');
const settingsStore = require('./settingsStore');

function isSafeLink(url) {
    try {
        return new URL(String(url)).protocol === 'https:';
    } catch (err) {
        return false;
    }
}

function openLink(url) {
    if (!isSafeLink(url)) {
        logEvent(`Link not opened: only https addresses are allowed (${String(url).slice(0, 80)})`, 'WARNING');
        return false;
    }
    shell.openExternal(url);
    return true;
}

function tellPageLanguage(contents) {
    const code = settingsStore.getSettings().language === 'English' ? 'en' : 'uk';
    contents.executeJavaScript(`document.documentElement.lang = '${code}'; true`).catch(() => {});
}

function guardNavigation() {
    app.on('web-contents-created', (event, contents) => {
        contents.on('will-navigate', (details) => details.preventDefault());
        contents.setWindowOpenHandler(() => ({ action: 'deny' }));
        contents.on('will-attach-webview', (details) => details.preventDefault());
        contents.on('dom-ready', () => tellPageLanguage(contents));
    });
}

module.exports = { isSafeLink, openLink, guardNavigation };
