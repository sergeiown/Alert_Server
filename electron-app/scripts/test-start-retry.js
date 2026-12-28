// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const Module = require('node:module');

const MINUTE = 60 * 1000;
const timers = [];
const log = [];
let online = false;
let requests = 0;
const stats = { dateRange: { from: '2022-09-28', to: '2026-12-25' }, totals: {}, byCategory: [], monthly: [] };
const answer = async (body) => {
    requests += 1;
    if (!online) throw new Error('offline');
    return { ok: true, status: 200, headers: { get: () => '20261228' }, json: async () => body };
};
const stubs = {
    './logger': { logEvent: (message) => log.push(message) },
    './localConfig': { loadLocalConfig: () => ({ alertProxyClientKey: 'key' }) },
    './proxyConfig': {
        PROXY_URL: '',
        getClientVersion: () => '0',
        describeError: (err) => err.message,
        proxyFetch: (url) => answer(url.includes('weapon') ? stats : { type: 'FeatureCollection' }),
        fetchWithTimeout: () => answer({}),
    },
};
const load = Module._load;
Module._load = (request, parent, ...rest) => (request in stubs ? stubs[request] : load(request, parent, ...rest));
global.setTimeout = (run, ms) => timers.push({ run, ms });
global.clearTimeout = () => {};

const weapons = require('../src/main/services/weaponStatsStore');
const occupied = require('../src/main/services/occupiedTerritoryStore');

(async () => {
    await weapons.startWeaponStatsRefresh();
    assert.strictEqual(timers.pop().ms, 2 * MINUTE);
    assert.strictEqual(await weapons.getLatestWeaponStats(), null);
    const retry = timers.pop();
    online = true;
    await retry.run();
    assert.strictEqual(timers.pop().ms, 24 * 60 * MINUTE);
    const before = requests;
    assert.strictEqual(await weapons.getLatestWeaponStats(), stats);
    assert.strictEqual(requests, before);
    assert.ok(log.some((line) => line.includes('restored')));

    online = false;
    await occupied.startOccupiedTerritoryRefresh();
    const next = timers.pop();
    assert.strictEqual(next.ms, 2 * MINUTE);
    online = true;
    await next.run();
    assert.strictEqual(occupied.getLatestOccupiedTerritory().date, '20261228');
    assert.strictEqual(timers.pop().ms, 30 * MINUTE);
    online = false;
    await occupied.startOccupiedTerritoryRefresh();
    assert.strictEqual(timers.pop().ms, 30 * MINUTE);
    console.log('start retry: ok');
})();
