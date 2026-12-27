// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { createSourceLog } = require('./sourceLog');
const { loadLocalConfig } = require('./localConfig');
const { PROXY_URL, getClientVersion, proxyFetch, describeError } = require('./proxyConfig');

const CACHE_TTL_MS = 5 * 60 * 1000;

const sourceLog = createSourceLog('Weather');

let cached = null;
let cachedUids = '';
let fetchedAt = 0;
let mapCached = null;
let mapFetchedAt = 0;

async function request(path) {
    const { alertProxyClientKey } = loadLocalConfig();
    if (!alertProxyClientKey) return null;

    try {
        const response = await proxyFetch(`${PROXY_URL}${path}`, {
            headers: { 'X-Client-Key': alertProxyClientKey, 'X-Client-Version': getClientVersion() },
        });
        if (!response.ok) throw new Error(`status ${response.status}`);
        const data = await response.json();
        if (!data || !(Array.isArray(data.items) || (Array.isArray(data.warnings) && Array.isArray(data.conditions)))) throw new Error('unexpected response');
        sourceLog.ok();
        if (data.warningsAt) sourceLog.update('MeteoAlarm warnings', `${data.warnings.length} active`);
        return data;
    } catch (err) {
        sourceLog.fail(describeError(err));
        return null;
    }
}

async function getWeather(regionUids) {
    const uids = regionUids.join(',');
    if (uids !== cachedUids) cached = null;
    if (cached && Date.now() - fetchedAt < CACHE_TTL_MS) return cached;
    const data = await request(`/weather?uids=${encodeURIComponent(uids)}`);
    if (data) {
        if (data.conditions.length) sourceLog.update('Open-Meteo weather', `${data.conditions.length} monitored places`);
        cached = data;
        cachedUids = uids;
        fetchedAt = data.waiting ? 0 : Date.now();
    }
    return cached;
}

function getWarnings() {
    return request('/weather?uids=');
}

async function getMapWeather() {
    if (mapCached && Date.now() - mapFetchedAt < CACHE_TTL_MS) return mapCached;
    const data = await request('/map/weather');
    if (data) {
        if (data.items.length) sourceLog.update('Open-Meteo weather map', `${data.items.length} cities`);
        mapCached = data;
        mapFetchedAt = data.waiting ? 0 : Date.now();
    }
    return data;
}

module.exports = { getWeather, getWarnings, getMapWeather };
