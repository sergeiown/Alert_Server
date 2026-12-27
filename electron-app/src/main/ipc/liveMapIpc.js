// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, clipboard } = require('electron');
const { getResourcePath } = require('../services/appPaths');
const { getLatestTotalAlertCount, getLatestAlertedRegions, isDataLoaded } = require('../services/alertState');
const { getLatestOccupiedTerritory } = require('../services/occupiedTerritoryStore');
const { getLatestThreats, getThreatsConfirmedAt } = require('../services/neptunThreatsStore');
const { getLatestKyivTracks } = require('../services/kyivTracksStore');
const { getMapWeather } = require('../services/weatherStore');
const { getDailyPeaks } = require('../services/dailyPeakStore');
const { alertTypeName } = require('../services/alertTypes');
const { consumePendingKyivMode, consumePendingFocusRegion } = require('../windows/liveMapWindow');
const serverClock = require('../services/serverClock');
const settingsStore = require('../services/settingsStore');
const { logEvent } = require('../services/logger');

function withAlertTypeName(entries, language) {
    return entries.map((entry) => ({
        ...entry,
        alertTypeName: entry.alertType ? alertTypeName(entry.alertType, language) : null,
        threats: (entry.threats || []).map((threat) => ({
            level: threat.level,
            description: threat.description || (threat.alertType ? alertTypeName(threat.alertType, language) : null),
        })),
    }));
}

const SCREENSHOT_THUMBNAIL_WIDTH = 240;

function registerLiveMapIpc() {
    ipcMain.handle('liveMap:getBaseMapUrl', () => {
        const filePath = getResourcePath('icons', 'ukraine_live_map.svg').replace(/\\/g, '/');
        return `file://${filePath}`;
    });

    ipcMain.handle('liveMap:isDataLoaded', () => isDataLoaded());

    ipcMain.handle('liveMap:getActiveAlertCount', () => getLatestTotalAlertCount());

    ipcMain.handle('liveMap:getDailyPeaks', () => getDailyPeaks());

    ipcMain.handle('liveMap:getAlertedRegions', () => {
        const { language } = settingsStore.getSettings();
        const { oblasts, raions, kyivRaions } = getLatestAlertedRegions();
        return {
            oblasts: withAlertTypeName(oblasts, language),
            raions: withAlertTypeName(raions, language),

            kyivRaions: kyivRaions || [],
        };
    });

    ipcMain.handle('liveMap:getOccupiedTerritory', () => getLatestOccupiedTerritory());

    ipcMain.handle('liveMap:getWeather', () => getMapWeather());

    ipcMain.handle('liveMap:getThreats', () => getLatestThreats());

    ipcMain.handle('liveMap:getThreatsConfirmedAt', () => getThreatsConfirmedAt());

    ipcMain.handle('liveMap:getClockOffset', () => serverClock.getOffsetMs());

    ipcMain.handle('liveMap:getKyivTracks', () => getLatestKyivTracks());

    ipcMain.handle('liveMap:consumePendingKyivMode', () => consumePendingKyivMode());
    ipcMain.handle('liveMap:consumePendingFocusRegion', () => consumePendingFocusRegion());

    ipcMain.handle('liveMap:takeScreenshot', async (event) => {
        try {
            const image = await event.sender.capturePage();
            clipboard.writeImage(image);
            const { width } = image.getSize();
            const thumbnail = image.resize({ width: Math.min(SCREENSHOT_THUMBNAIL_WIDTH, width) }).toDataURL();
            return { ok: true, thumbnail };
        } catch (err) {
            logEvent(`Live map screenshot failed: ${err.message}`, 'ERROR');
            return false;
        }
    });
}

module.exports = { registerLiveMapIpc };
