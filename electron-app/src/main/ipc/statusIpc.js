// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, nativeImage } = require('electron');
const settingsStore = require('../services/settingsStore');
const { getResourcePath } = require('../services/appPaths');
const { getRegionOverviews, getMonitoredRegions } = require('../services/regionOverview');
const { getWeather } = require('../services/weatherStore');
const { overviewState } = require('../services/overviewState');
const serverClock = require('../services/serverClock');
const { getFocusNames } = require('../services/locationFilter');
const { openLiveMapWindowAtRegion } = require('../windows/liveMapWindow');

const WEATHER_STALE_MS = 2 * 60 * 60 * 1000;

function registerStatusIpc() {
    ipcMain.handle('status:getState', () => ({ ...overviewState(), language: settingsStore.getSettings().language }));

    ipcMain.handle('app:getIcon', () =>
        nativeImage.createFromPath(getResourcePath('icons', 'app-icon-256.png')).toDataURL()
    );

    ipcMain.handle('status:openRegionOnMap', (event, uid) => openLiveMapWindowAtRegion(getFocusNames(uid)));

    ipcMain.handle('status:getWeather', async () => {
        const regions = getMonitoredRegions(settingsStore.getSettings().language);
        const data = regions.length ? await getWeather(regions.map((region) => region.uid)) : null;
        if (!data || serverClock.now() - data.now > WEATHER_STALE_MS) return null;
        return { conditions: data.conditions, waiting: Boolean(data.waiting) };
    });

    ipcMain.handle('status:getOverview', () => getRegionOverviews(settingsStore.getSettings().language));
}

module.exports = { registerStatusIpc };
