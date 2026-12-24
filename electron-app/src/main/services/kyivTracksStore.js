// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { logEvent } = require('./logger');
const { getLiveMapWindow } = require('../windows/liveMapWindow');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch, describeError } = require('./proxyConfig');
const { processKyivFeed } = require('./launchNotifier');
const { pollDelayMs } = require('./kyivPollDelay');

const POLL_MS = 5000;
const POLL_SLACK_MS = 500;
const KEEP_LAST_MS = 30 * 1000;
const EMPTY = { source: 'reserve', updatedAt: null, tracks: [], warnings: [], lostIds: [], feed: [] };

let latest = EMPTY;
let timer = null;
let lastError = '';
let lastOkAt = 0;
let lastAttemptAt = 0;
let failures = 0;
let waitMs = { open: 0, background: 0 };
let started = false;
let lastLogged = null;
let lastLoggedAt = 0;
const LOG_MIN_INTERVAL_MS = 60 * 1000;

function maybeLogUpdate() {
    const count = Array.isArray(latest.tracks) ? latest.tracks.length : 0;
    const key = `${latest.source}|${count}`;
    if (key === lastLogged || Date.now() - lastLoggedAt < LOG_MIN_INTERVAL_MS) return;
    lastLogged = key;
    lastLoggedAt = Date.now();
    const text = latest.source === 'primary' ? `Update (Kyiv monitoring): ${count} active threats` : 'Update (Kyiv monitoring): unavailable - Neptun backup in use';
    logEvent(text, 'NETWORK');
}

function getClientKey() {
    try {
        return loadLocalConfig().alertProxyClientKey || '';
    } catch (err) {
        return '';
    }
}

function publish() {
    const win = getLiveMapWindow();
    if (win && win.webContents && !win.webContents.isDestroyed()) win.webContents.send('liveMap:kyivUpdated', latest);
}

async function poll() {
    try {
        await pollOnce();
    } catch (error) {
        logEvent(`Kyiv monitoring: ${describeError(error)}`, 'NETWORK');
    }
    timer = setTimeout(poll, POLL_MS);
}

async function pollOnce(force = false) {
    const win = getLiveMapWindow();
    const mapOpen = Boolean(win && win.webContents && !win.webContents.isDestroyed());
    if (!force && Date.now() - lastAttemptAt < (mapOpen ? waitMs.open : waitMs.background) - POLL_SLACK_MS) return;
    lastAttemptAt = Date.now();
    const key = getClientKey();
    if (key) {
        try {
            const response = await proxyFetch(`${PROXY_URL}/kyiv/tracks`, { headers: { 'X-Client-Key': key, 'X-Client-Version': getClientVersion() } });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = await response.json();
            latest = { ...EMPTY, ...data };
            lastOkAt = Date.now();
            failures = 0;
            if (lastError) logEvent('Kyiv monitoring: connection restored', 'NETWORK');
            lastError = '';
            maybeLogUpdate();
            if (latest.source === 'primary') processKyivFeed(latest.feed);
        } catch (error) {
            failures += 1;
            const text = describeError(error);
            if (text !== lastError) logEvent(`Kyiv monitoring: ${text}`, 'NETWORK');
            lastError = text;
            if (Date.now() - lastOkAt > KEEP_LAST_MS) latest = EMPTY;
        }
        waitMs = { open: pollDelayMs({ mapOpen: true, failures }), background: pollDelayMs({ mapOpen: false, failures }) };
        publish();
    }
}

function startKyivTracksTracking() {
    if (started) return;
    started = true;
    poll();
}

async function getLatestKyivTracks() {
    if (Date.now() - lastOkAt > POLL_MS) {
        try {
            await pollOnce(true);
        } catch (error) {
            logEvent(`Kyiv monitoring: ${describeError(error)}`, 'NETWORK');
        }
    }
    return latest;
}

function peekKyivTracks() {
    return latest;
}

module.exports = { startKyivTracksTracking, getLatestKyivTracks, peekKyivTracks };
