// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alertServer', {
    getStrings: () => ipcRenderer.invoke('i18n:getStrings'),
    getSettings: () => ipcRenderer.invoke('settings:get'),
    setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
    getRegionTree: () => ipcRenderer.invoke('regions:getTree'),
    getMapSvg: () => ipcRenderer.invoke('regions:getMapSvg'),
    getSelectedRegions: () => ipcRenderer.invoke('firstRun:getRegions'),
    setSelectedRegions: (uids) => ipcRenderer.invoke('firstRun:setRegions', uids),
    getLoginItem: () => ipcRenderer.invoke('system:getLoginItem'),
    setLoginItem: (openAtLogin) => ipcRenderer.invoke('system:setLoginItem', openAtLogin),
    testSound: () => ipcRenderer.invoke('sound:test'),
    onSoundTestEnded: (callback) => ipcRenderer.on('sound:testEnded', () => callback()),
    finish: () => ipcRenderer.invoke('firstRun:finish'),
    getConnectionState: () => ipcRenderer.invoke('connection:get'),
    onConnectionChange: (callback) => ipcRenderer.on('connection:changed', (event, state) => callback(state)),
    reportOnline: (online) => ipcRenderer.send('connection:report', online),
});
