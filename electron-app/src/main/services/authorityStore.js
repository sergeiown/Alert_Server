// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { logEvent } = require('./logger');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch, describeError } = require('./proxyConfig');

const CACHE_TTL_MS = 5 * 60 * 1000;
const ERROR_LOG_COOLDOWN_MS = 10 * 60 * 1000;

let cached = null;
let fetchedAt = 0;
let lastErrorLoggedAt = 0;

async function getAuthorities() {
    if (cached && Date.now() - fetchedAt < CACHE_TTL_MS) return cached;
    const { alertProxyClientKey } = loadLocalConfig();
    if (!alertProxyClientKey) return null;

    try {
        const response = await proxyFetch(`${PROXY_URL}/authorities`, {
            headers: { 'X-Client-Key': alertProxyClientKey, 'X-Client-Version': getClientVersion() },
        });
        if (!response.ok) throw new Error(`status ${response.status}`);
        const data = await response.json();
        if (!data || !Array.isArray(data.messages)) throw new Error('unexpected response');
        cached = data;
        fetchedAt = Date.now();
    } catch (err) {
        if (Date.now() - lastErrorLoggedAt >= ERROR_LOG_COOLDOWN_MS) {
            lastErrorLoggedAt = Date.now();
            logEvent(`Official messages fetch failed: ${describeError(err)}`, 'NETWORK');
        }
    }
    return cached;
}

module.exports = { getAuthorities };
