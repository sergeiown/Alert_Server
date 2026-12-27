// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alertServerStatus', {
    getOverview: () => ipcRenderer.invoke('status:getOverview'),
    getWeather: () => ipcRenderer.invoke('status:getWeather'),
    getState: () => ipcRenderer.invoke('status:getState'),
    openRegionOnMap: (uid) => ipcRenderer.invoke('status:openRegionOnMap', uid),
    openLiveMap: () => ipcRenderer.invoke('hub:navigate', 'liveMap'),
    getStrings: () => ipcRenderer.invoke('i18n:getStrings'),
    getConnectionState: () => ipcRenderer.invoke('connection:get'),
    onConnectionChange: (callback) => ipcRenderer.on('connection:changed', (event, state) => callback(state)),
    reportOnline: (online) => ipcRenderer.send('connection:report', online),
    onRefresh: (callback) => ipcRenderer.on('refresh', callback),
});
