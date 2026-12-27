// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('alertServerLiveMap', {
    getStrings: () => ipcRenderer.invoke('i18n:getStrings'),
    getConnectionState: () => ipcRenderer.invoke('connection:get'),
    onConnectionChange: (callback) => ipcRenderer.on('connection:changed', (event, state) => callback(state)),
    reportOnline: (online) => ipcRenderer.send('connection:report', online),
    getSettings: () => ipcRenderer.invoke('settings:get'),
    getBaseMapUrl: () => ipcRenderer.invoke('liveMap:getBaseMapUrl'),
    isDataLoaded: () => ipcRenderer.invoke('liveMap:isDataLoaded'),
    getActiveAlertCount: () => ipcRenderer.invoke('liveMap:getActiveAlertCount'),
    getDailyPeaks: () => ipcRenderer.invoke('liveMap:getDailyPeaks'),
    getAlertedRegions: () => ipcRenderer.invoke('liveMap:getAlertedRegions'),
    onRegionsUpdated: (callback) => ipcRenderer.on('liveMap:regionsUpdated', () => callback()),
    getOccupiedTerritory: () => ipcRenderer.invoke('liveMap:getOccupiedTerritory'),
    getWeather: () => ipcRenderer.invoke('liveMap:getWeather'),
    getThreats: () => ipcRenderer.invoke('liveMap:getThreats'),
    getThreatsConfirmedAt: () => ipcRenderer.invoke('liveMap:getThreatsConfirmedAt'),
    getClockOffset: () => ipcRenderer.invoke('liveMap:getClockOffset'),
    onThreatsUpdated: (callback) => ipcRenderer.on('liveMap:threatsUpdated', (event, threats) => callback(threats)),
    getKyivTracks: () => ipcRenderer.invoke('liveMap:getKyivTracks'),
    onKyivTracksUpdated: (callback) => ipcRenderer.on('liveMap:kyivUpdated', (event, data) => callback(data)),
    takeScreenshot: () => ipcRenderer.invoke('liveMap:takeScreenshot'),
    openExternal: (url) => ipcRenderer.invoke('system:openExternal', url),
    onForceKyivMode: (callback) => ipcRenderer.on('liveMap:forceKyivMode', () => callback()),
    onFocusRegion: (callback) => ipcRenderer.on('liveMap:focusRegion', (event, names) => callback(names)),
    consumePendingFocusRegion: () => ipcRenderer.invoke('liveMap:consumePendingFocusRegion'),
    consumePendingKyivMode: () => ipcRenderer.invoke('liveMap:consumePendingKyivMode'),
});
