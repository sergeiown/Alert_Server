// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { logEvent } = require('./logger');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch, describeError } = require('./proxyConfig');

const CACHE_TTL_MS = 5 * 60 * 1000;
const ERROR_LOG_COOLDOWN_MS = 10 * 60 * 1000;

let cached = null;
let cachedUids = '';
let fetchedAt = 0;
let lastErrorLoggedAt = 0;

async function request(uids) {
    const { alertProxyClientKey } = loadLocalConfig();
    if (!alertProxyClientKey) return null;

    try {
        const response = await proxyFetch(`${PROXY_URL}/weather?uids=${encodeURIComponent(uids)}`, {
            headers: { 'X-Client-Key': alertProxyClientKey, 'X-Client-Version': getClientVersion() },
        });
        if (!response.ok) throw new Error(`status ${response.status}`);
        const data = await response.json();
        if (!data || !Array.isArray(data.warnings) || !Array.isArray(data.conditions)) throw new Error('unexpected response');
        return data;
    } catch (err) {
        if (Date.now() - lastErrorLoggedAt >= ERROR_LOG_COOLDOWN_MS) {
            lastErrorLoggedAt = Date.now();
            logEvent(`Weather fetch failed: ${describeError(err)}`, 'NETWORK');
        }
        return null;
    }
}

async function getWeather(regionUids) {
    const uids = regionUids.join(',');
    if (uids !== cachedUids) cached = null;
    if (cached && Date.now() - fetchedAt < CACHE_TTL_MS) return cached;
    const data = await request(uids);
    if (data) {
        cached = data;
        cachedUids = uids;
        fetchedAt = data.waiting ? 0 : Date.now();
    }
    return cached;
}

function getWarnings() {
    return request('');
}

module.exports = { getWeather, getWarnings };
