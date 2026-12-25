// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');
const { getUserDataFile } = require('./appPaths');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch } = require('./proxyConfig');
const settingsStore = require('./settingsStore');
const { logEvent } = require('./logger');
const { openLink } = require('./externalLinks');
const { t } = require('../../i18n/i18n');

const FIRST_CHECK_MS = 90 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;
const RETRY_WHEN_BUSY_MS = 10 * 60 * 1000;
const RETRY_AFTER_FAILURE_MS = 5 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;
const SEEN_FILE = 'server_notices_seen.json';
const SEEN_MAX = 50;

let timer = null;
let showing = false;

function readSeen() {
    try {
        const list = JSON.parse(fs.readFileSync(getUserDataFile(SEEN_FILE), 'utf-8'));
        return Array.isArray(list) ? list : [];
    } catch (err) {
        return [];
    }
}

function markSeen(id) {
    const list = readSeen().filter((item) => item !== id);
    list.push(id);
    try {
        fs.writeFileSync(getUserDataFile(SEEN_FILE), JSON.stringify(list.slice(-SEEN_MAX)));
    } catch (err) {
        logEvent(`Server notice: could not remember ${id}: ${err.message}`, 'ERROR');
    }
}

async function fetchNotice() {
    const { alertProxyClientKey } = loadLocalConfig();
    if (!alertProxyClientKey) throw new Error('no client key');
    const response = await proxyFetch(`${PROXY_URL}/client-notice`, {
        headers: { 'X-Client-Key': alertProxyClientKey, 'X-Client-Version': getClientVersion() },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    return data && data.notice && typeof data.notice.id === 'string' ? data.notice : null;
}

function pick(value, english) {
    if (!value) return '';
    return (english ? value.en : value.uk) || value.uk || value.en || '';
}

async function show(notice) {
    const { language } = settingsStore.getSettings();
    const english = language === 'English';
    const link = typeof notice.link === 'string' && notice.link.startsWith('https://') ? notice.link : null;
    const buttons = [
        link ? { id: 'link', label: pick(notice.linkLabel, english) || t('serverNoticeOpenLink', language) } : null,
        { id: 'close', label: t('dialogClose', language), primary: true },
    ].filter(Boolean);
    markSeen(notice.id);
    logEvent(`Server notice shown: ${notice.id}`, 'INFO');
    const choice = await require('../windows/messageWindow').showMessage({
        title: t('serverNoticeWindowTitle', language),
        message: pick(notice.title, english),
        detail: pick(notice.body, english),
        buttons,
        cancelId: 'close',
    });
    if (choice === 'link' && link) openLink(link);
}

function schedule(ms, atStartup = false) {
    clearTimeout(timer);
    timer = setTimeout(() => check(atStartup), ms);
    if (typeof timer.unref === 'function') timer.unref();
}

function isBadMoment(atStartup) {
    const choosingRegions = require('../windows/hubWindow').currentState().view === 'firstRun';
    return choosingRegions || (!atStartup && require('./notifier').getActiveCount() > 0);
}

async function check(atStartup = false) {
    let next = CHECK_EVERY_MS;
    try {
        const notice = await fetchNotice();
        if (notice && !showing && !readSeen().includes(notice.id)) {
            if (isBadMoment(atStartup)) {
                next = RETRY_WHEN_BUSY_MS;
            } else {
                showing = true;
                show(notice).finally(() => {
                    showing = false;
                });
            }
        }
    } catch (err) {
        schedule(RETRY_AFTER_FAILURE_MS, atStartup);
        return;
    }
    schedule(next);
}

function startServerNotices() {
    if (!timer) schedule(FIRST_CHECK_MS, true);
}

module.exports = { startServerNotices };
