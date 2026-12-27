// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { showHub, getView, openSettingsAt } = require('./hubWindow');

let requestedTab = null;

function openInfoWindow(tab = null) {
    const loaded = getView('info');
    if (tab && loaded) loaded.webContents.send('info:showTab', tab);
    else requestedTab = tab;
    return showHub('info');
}

function openNotifySettings(tab) {
    requestedTab = tab;
    return openSettingsAt('notifications');
}

function takeInfoTab() {
    const tab = requestedTab;
    requestedTab = null;
    return tab;
}

module.exports = { openInfoWindow, openNotifySettings, takeInfoTab };
