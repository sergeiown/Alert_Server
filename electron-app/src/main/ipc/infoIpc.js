// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain } = require('electron');
const { getLatestWeaponStats } = require('../services/weaponStatsStore');
const { getLatestTodayStats } = require('../services/todayStatsStore');
const { getThreatTrends } = require('../services/threatTrendsStore');
const { getWeather } = require('../services/weatherStore');
const { getOutages } = require('../services/outageStore');
const { getAuthorities } = require('../services/authorityStore');
const { findAddress, getHouseQueues } = require('../services/outageAddress');
const { getMonitoredOblasts, getOblastNames } = require('../services/monitoredOblasts');
const { getMonitoredRegions } = require('../services/regionOverview');
const { openNotifySettings, takeInfoTab } = require('../windows/infoWindow');
const settingsStore = require('../services/settingsStore');
const regionsStore = require('../services/regionsStore');

const MAX_OUTAGE_PICKS = 12;

function registerInfoIpc() {
    ipcMain.handle('info:getWeather', async () => {
        const regions = getMonitoredRegions(settingsStore.getSettings().language);
        return { weather: await getWeather(regions.map((region) => region.uid)), regions, oblasts: getMonitoredOblasts(), names: getOblastNames() };
    });
    ipcMain.handle('info:getOutages', async () => ({
        outages: await getOutages(),
        picks: settingsStore.getSettings().outagePicks,
        mine: getMonitoredOblasts().map((oblast) => oblast.uid),
        names: getOblastNames(),
    }));
    ipcMain.handle('info:setOutagePicks', (event, picks) => {
        if (!Array.isArray(picks) || picks.length > MAX_OUTAGE_PICKS) return;
        const valid = picks.every((pick) => pick && Number.isInteger(pick.uid) && /^(\d{1,2}\.\d)?$/.test(pick.queue));
        if (valid) settingsStore.updateSetting('outagePicks', picks.map(({ uid, queue }) => ({ uid, queue })));
    });
    ipcMain.handle('info:getAuthorities', async () => ({ authorities: await getAuthorities(), mine: getMonitoredOblasts().map((oblast) => oblast.uid), names: getOblastNames() }));
    ipcMain.handle('info:openNotifySettings', (event, tab) => {
        openNotifySettings(String(tab));
    });
    ipcMain.handle('info:takeTab', () => takeInfoTab());
    ipcMain.handle('info:findAddress', (event, uid, path, text) => findAddress(uid, path, text));
    ipcMain.handle('info:getHouseQueues', (event, uid, path) => getHouseQueues(uid, path));
    ipcMain.handle('trends:getWeaponStats', () => getLatestWeaponStats());
    ipcMain.handle('trends:getThreatTrends', (event, days) => getThreatTrends(Number.isFinite(days) ? days : undefined));
    ipcMain.handle('trends:getTodayStats', () => getLatestTodayStats(regionsStore.getSelectedUids()));
}

module.exports = { registerInfoIpc };
