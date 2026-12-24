// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const path = require('path');
const { pathToFileURL } = require('url');
const { BrowserWindow, ipcMain } = require('electron');
const { logEvent } = require('./logger');

let windowPromise = null;
let nextId = 1;
const pending = new Map();

const WINDOW_LOST = 'sound window closed';
const NO_ANSWER = 'sound window did not answer';
const PLAYBACK_LIMIT_MS = 60 * 1000;

function ensureWindow() {
    if (windowPromise) return windowPromise;
    windowPromise = new Promise((resolve) => {
        const win = new BrowserWindow({
            show: false,
            width: 1,
            height: 1,
            skipTaskbar: true,
            webPreferences: {
                preload: path.join(__dirname, '..', '..', 'preload', 'soundPreload.js'),
                contextIsolation: true,
                sandbox: true,
                autoplayPolicy: 'no-user-gesture-required',
                backgroundThrottling: false,
            },
        });
        win.on('closed', () => {
            windowPromise = null;
            const interrupted = Array.from(pending.values());
            pending.clear();
            interrupted.forEach((done) => done(new Error(WINDOW_LOST)));
        });
        const discard = (reason) => {
            logEvent(`Sound window restarted: ${reason}`, 'WARNING');
            if (!win.isDestroyed()) win.destroy();
        };
        win.webContents.on('render-process-gone', (event, details) => discard(details.reason));
        win.webContents.on('did-fail-load', (event, code, description) => discard(description || code));
        win.webContents.once('did-finish-load', () => resolve(win));
        win.loadFile(path.join(__dirname, '..', '..', 'renderer', 'sound', 'index.html'));
    });
    return windowPromise;
}

ipcMain.on('sound:ended', (event, id, error) => {
    const done = pending.get(id);
    if (!done) return;
    pending.delete(id);
    done(error ? new Error(String(error)) : null);
});

function play(filePath, volume, done) {
    let id = null;
    let finished = false;
    let attemptsLeft = 2;
    let limit = null;

    const finish = (err) => {
        if (finished) return;
        clearTimeout(limit);
        pending.delete(id);
        if (err && err.message === WINDOW_LOST && attemptsLeft > 0) {
            start();
            return;
        }
        finished = true;
        done(err);
    };

    function start() {
        attemptsLeft -= 1;
        id = nextId++;
        const attempt = id;
        pending.set(id, finish);
        limit = setTimeout(() => {
            attemptsLeft = 0;
            finish(new Error(NO_ANSWER));
            ensureWindow().then((win) => !win.isDestroyed() && win.destroy());
        }, PLAYBACK_LIMIT_MS);
        ensureWindow().then((win) => {
            if (finished || attempt !== id || win.isDestroyed()) return;
            win.webContents.send('sound:play', { id, url: pathToFileURL(filePath).href, volume: Math.max(0, Math.min(1, volume)) });
        });
    }

    start();
    return {
        kill() {
            if (finished) return;
            ensureWindow().then((win) => {
                if (!win.isDestroyed()) win.webContents.send('sound:stop', id);
            });
            attemptsLeft = 0;
            finish(null);
        },
    };
}

function warmUp() {
    ensureWindow().catch((err) => logEvent(`Sound window error: ${err.message}`, 'ERROR'));
}

module.exports = { play, warmUp };
