// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, app, clipboard, shell, nativeImage } = require('electron');
const { logEvent } = require('../services/logger');
const { getResourcePath } = require('../services/appPaths');
const { checkForUpdatesNow } = require('../services/updater');
const { readUrgentPermission } = require('../services/windowsToastPolicy');
const { openLink } = require('../services/externalLinks');

function registerSystemIpc() {
    ipcMain.handle('system:getLoginItem', () => app.getLoginItemSettings().openAtLogin);
    ipcMain.handle('system:setLoginItem', (event, openAtLogin) => {
        app.setLoginItemSettings({ openAtLogin });
        logEvent(`Run at startup ${openAtLogin ? 'enabled' : 'disabled'}`, 'INFO');
        return app.getLoginItemSettings().openAtLogin;
    });
    ipcMain.handle('system:copyToClipboard', (event, text) => {
        clipboard.writeText(text);
    });
    ipcMain.handle('system:checkForUpdates', () => checkForUpdatesNow());
    ipcMain.handle('system:getVersion', () => app.getVersion());
    ipcMain.handle('system:openExternal', (event, url) => openLink(url));
    ipcMain.handle('system:getUrgentStatus', () => readUrgentPermission());
    ipcMain.handle('system:openNotificationSettings', () => shell.openExternal('ms-settings:notifications'));
    ipcMain.handle('system:getAboutIcon', () =>
        nativeImage.createFromPath(getResourcePath('icons', 'app-icon-256.png')).resize({ width: 96, height: 96 }).toDataURL()
    );
}

module.exports = { registerSystemIpc };
