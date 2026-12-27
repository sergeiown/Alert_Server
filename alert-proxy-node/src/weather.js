// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { parseWarnings } = require('./weatherParse');
const { createConditions } = require('./conditions');
const { createSourceState } = require('./sourceState');
const POINTS = require('../resources/weatherPoints.json');

const WARNINGS_URL = 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-ukraine';
const WARNINGS_INTERVAL_MS = 10 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20 * 1000;
const MAP_UIDS = ['31', '22', '18', '9', '27', '28', '12', '4', '29', '25', '17', '16', '3', '19', '10', '20', '5', '11', '15', '23', '24', '26', '13', '21', '8', '46', '52'];

const warnings = { items: [], updatedAt: null };
const warningsSource = createSourceState('[weather] MeteoAlarm');

async function fetchJson(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.json();
}

const conditions = createConditions({ fetchJson });

async function refreshWarnings() {
    const { warnings: items, unknownAreas } = parseWarnings(await fetchJson(WARNINGS_URL));
    if (unknownAreas.length) console.warn(`[weather] unknown areas: ${unknownAreas.join('; ')}`);
    Object.assign(warnings, { items, updatedAt: Date.now() });
    warningsSource.ok();
}

function start() {
    const run = async () => {
        let next = WARNINGS_INTERVAL_MS;
        try {
            await refreshWarnings();
        } catch (err) {
            warningsSource.fail(err.message);
            next = RETRY_MS;
        }
        conditions.prune();
        setTimeout(run, next).unref();
    };
    run();
}

async function getResponse(uids) {
    const { items, waiting } = await conditions.get(uids);
    const now = Date.now();
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({
            now,
            warnings: warnings.items.filter((item) => item.to > now),
            warningsAt: warnings.updatedAt,
            conditions: items,
            waiting,
        }),
    };
}

async function getMapResponse() {
    const { items, waiting } = await conditions.get(MAP_UIDS);
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': waiting || !items.length ? 'no-store' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' },
        body: JSON.stringify({
            items: items.map(({ uid, at, now }) => ({ uid, lat: POINTS[uid][0], lng: POINTS[uid][1], code: now.code, temperature: now.temperature, day: now.day, at })),
            waiting,
        }),
    };
}

function getStatusInfo() {
    const now = Date.now();
    return { warnings: { ...warningsSource.describe(), active: warnings.items.filter((item) => item.to > now).length }, conditions: conditions.getStatusInfo() };
}

module.exports = { start, getStatusInfo, refreshWarnings, getResponse, getMapResponse, MAP_UIDS };
