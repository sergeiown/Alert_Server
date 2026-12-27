// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alertServerInfo', {
    getStrings: () => ipcRenderer.invoke('i18n:getStrings'),
    getConnectionState: () => ipcRenderer.invoke('connection:get'),
    onConnectionChange: (callback) => ipcRenderer.on('connection:changed', (event, state) => callback(state)),
    reportOnline: (online) => ipcRenderer.send('connection:report', online),
    getSettings: () => ipcRenderer.invoke('settings:get'),
    getWeather: () => ipcRenderer.invoke('info:getWeather'),
    openNotifySettings: (tab) => ipcRenderer.invoke('info:openNotifySettings', tab),
    takeTab: () => ipcRenderer.invoke('info:takeTab'),
    onShowTab: (callback) => ipcRenderer.on('info:showTab', (event, tab) => callback(tab)),
    getAuthorities: () => ipcRenderer.invoke('info:getAuthorities'),
    getOutages: () => ipcRenderer.invoke('info:getOutages'),
    setOutagePicks: (picks) => ipcRenderer.invoke('info:setOutagePicks', picks),
    findAddress: (uid, path, text) => ipcRenderer.invoke('info:findAddress', uid, path, text),
    getHouseQueues: (uid, path) => ipcRenderer.invoke('info:getHouseQueues', uid, path),
    openExternal: (url) => ipcRenderer.invoke('system:openExternal', url),
    getWeaponStats: () => ipcRenderer.invoke('trends:getWeaponStats'),
    getThreatTrends: (days) => ipcRenderer.invoke('trends:getThreatTrends', days),
    getTodayStats: () => ipcRenderer.invoke('trends:getTodayStats'),
});
