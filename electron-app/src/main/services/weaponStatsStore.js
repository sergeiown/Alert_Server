// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { logEvent } = require('./logger');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, proxyFetch, describeError } = require('./proxyConfig');
const { createSourceLog } = require('./sourceLog');

const REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;

const sourceLog = createSourceLog('Weapon stats (Kaggle)');

let cached = null;
let running = null;
let timer = null;

async function load() {
    const { alertProxyClientKey } = loadLocalConfig();
    if (!alertProxyClientKey) return true;

    try {
        const response = await proxyFetch(`${PROXY_URL}/weapon-stats`, {
            headers: { 'X-Client-Key': alertProxyClientKey },
        });
        if (!response.ok) throw new Error(`status ${response.status}`);

        const data = await response.json();
        if (!data || !data.dateRange || !data.totals || !Array.isArray(data.byCategory) || !Array.isArray(data.monthly)) throw new Error('unexpected response');

        cached = data;
        sourceLog.ok();
        logEvent(`Weapon stats updated (Kaggle): through ${cached.dateRange.to}`, 'NETWORK');
        return true;
    } catch (err) {
        sourceLog.fail(describeError(err));
        return false;
    }
}

function refresh() {
    if (running) return running;
    clearTimeout(timer);
    running = load().then((done) => {
        running = null;
        timer = setTimeout(refresh, done ? REFRESH_INTERVAL_MS : RETRY_MS);
    });
    return running;
}

async function getLatestWeaponStats() {
    if (!cached) await refresh();
    return cached;
}

module.exports = { startWeaponStatsRefresh: refresh, getLatestWeaponStats };
