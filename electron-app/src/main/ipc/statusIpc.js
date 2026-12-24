// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, nativeImage } = require('electron');
const settingsStore = require('../services/settingsStore');
const { getResourcePath } = require('../services/appPaths');
const { getRegionOverviews } = require('../services/regionOverview');
const { overviewState } = require('../services/overviewState');
const { getFocusNames } = require('../services/locationFilter');
const { openLiveMapWindowAtRegion } = require('../windows/liveMapWindow');

function registerStatusIpc() {
    ipcMain.handle('status:getState', () => ({ ...overviewState(), language: settingsStore.getSettings().language }));

    ipcMain.handle('app:getIcon', () =>
        nativeImage.createFromPath(getResourcePath('icons', 'app-icon-256.png')).toDataURL()
    );

    ipcMain.handle('status:openRegionOnMap', (event, uid) => openLiveMapWindowAtRegion(getFocusNames(uid)));

    ipcMain.handle('status:getOverview', () => getRegionOverviews(settingsStore.getSettings().language));
}

module.exports = { registerStatusIpc };
