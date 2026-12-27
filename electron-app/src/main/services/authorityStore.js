// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { createSourceLog } = require('./sourceLog');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch, describeError } = require('./proxyConfig');

const CACHE_TTL_MS = 5 * 60 * 1000;

const sourceLog = createSourceLog('Official messages');

let cached = null;
let fetchedAt = 0;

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
        sourceLog.ok();
        sourceLog.update('Official messages', `${data.messages.length} active`);
        cached = data;
        fetchedAt = Date.now();
    } catch (err) {
        sourceLog.fail(describeError(err));
    }
    return cached;
}

module.exports = { getAuthorities };
