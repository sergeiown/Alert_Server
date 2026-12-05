// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { withView, getView } = require('./hubWindow');

let pendingKyivMode = false;
let pendingFocusNames = null;

function openLiveMapWindow() {
    return withView('liveMap');
}

function getLiveMapWindow() {
    return getView('liveMap');
}

function openLiveMapWindowInKyivMode() {
    const view = withView('liveMap');

    if (!view || view.webContents.isLoading()) {
        pendingKyivMode = true;
    } else {
        view.webContents.send('liveMap:forceKyivMode');
    }

    return view;
}

function openLiveMapWindowAtRegion(names) {
    const view = withView('liveMap');

    if (!view || view.webContents.isLoading()) {
        pendingFocusNames = names;
    } else {
        view.webContents.send('liveMap:focusRegion', names);
    }

    return view;
}

function consumePendingFocusRegion() {
    const value = pendingFocusNames;
    pendingFocusNames = null;
    return value;
}

function consumePendingKyivMode() {
    const value = pendingKyivMode;
    pendingKyivMode = false;
    return value;
}

module.exports = {
    openLiveMapWindow,
    getLiveMapWindow,
    openLiveMapWindowInKyivMode,
    openLiveMapWindowAtRegion,
    consumePendingKyivMode,
    consumePendingFocusRegion,
};
