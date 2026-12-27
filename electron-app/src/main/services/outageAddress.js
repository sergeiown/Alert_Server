// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { logEvent } = require('./logger');
const { createAddressSearch } = require('./outageAddressCore');

const TIMEOUT_MS = 20 * 1000;
const HEADERS = { 'User-Agent': 'outage-schedule-reader/1.0', Accept: 'application/json' };

async function fetchJson(url) {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.json();
}

const search = createAddressSearch(fetchJson);

async function guarded(action) {
    try {
        return await action();
    } catch (err) {
        logEvent(`Outage queue lookup failed: ${err.name === 'TimeoutError' ? 'timeout' : /^(status \d+|unexpected list)$/.test(err.message) ? err.message : 'no connection'}`, 'NETWORK');
        return null;
    }
}

module.exports = {
    findAddress: (uid, path, text) => guarded(() => search.find(uid, path, text)),
    getHouseQueues: (uid, path) => guarded(() => search.queues(uid, path)),
};
