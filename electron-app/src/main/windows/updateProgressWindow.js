// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const path = require('path');
const { lockSelection } = require('../services/selectionLock');
const { BrowserWindow } = require('electron');

const PROGRESS_SIZE = { width: 360, height: 240 };
const FAILURE_SIZE = { width: 380, height: 250 };

let updateProgressWindow = null;
let pageReady = null;

function openUpdateProgressWindow() {
    if (updateProgressWindow) updateProgressWindow.destroy();

    const win = new BrowserWindow({
        ...PROGRESS_SIZE,
        resizable: false,
        alwaysOnTop: true,
        title: 'Alert Server',
        icon: path.join(__dirname, '..', '..', '..', 'resources', 'icons', 'app-icon-256.png'),
        webPreferences: {
            preload: path.join(__dirname, '..', '..', 'preload', 'updateProgressPreload.js'),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
        },
    });

    updateProgressWindow = win;
    win.setMenuBarVisibility(false);
    lockSelection(win.webContents);
    pageReady = win.loadFile(path.join(__dirname, '..', '..', 'renderer', 'updateProgress', 'index.html')).catch(() => {});

    win.on('closed', () => {
        if (updateProgressWindow === win) updateProgressWindow = null;
    });
}

function send(channel, payload) {
    const win = updateProgressWindow;
    if (!win) return;
    pageReady.then(() => {
        if (!win.isDestroyed()) win.webContents.send(channel, payload);
    });
}

function setUpdateProgress(percent) {
    send('update:progress', percent);
}

function setUpdateStatus(text) {
    send('update:status', text);
}

function showUpdateFailure(title, body) {
    if (!updateProgressWindow) return false;
    updateProgressWindow.setSize(FAILURE_SIZE.width, FAILURE_SIZE.height);
    send('update:failed', { title, body });
    return true;
}

module.exports = { openUpdateProgressWindow, setUpdateProgress, setUpdateStatus, showUpdateFailure };
