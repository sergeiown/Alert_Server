// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { setImmediate: letOthersRun } = require('node:timers/promises');
const archive = require('./archive');
const lib = require('./lib');
const { describePlace } = require('./forecastPlaces');
const { isSeparate } = require('./separateCities');
const { describeCountry, surroundingsOf } = require('./forecastPredictor');
const { readAlerts, collapseWaves, timelineOf, computeStats, RECENT_MS } = require('./forecastModel');
const weights = require('../resources/forecast-model.json');
const states = require('../resources/states.json');

const DAY_MS = 24 * 60 * 60 * 1000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const COUNTRY_TTL_MS = 2 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const BATCH_CACHE_MAX_ENTRIES = 200;
const MAX_BATCH = 300;

const uidByState = new Map(Object.entries(states).map(([uid, name]) => [name, uid]));
const cache = new Map();
const batchCache = new Map();
let country = null;

function countryNow(nowMs) {
    if (country && Math.abs(nowMs - country.at) < COUNTRY_TTL_MS) return country.data;

    const rowsByRegion = new Map();
    archive.getAirRaidsSince([...uidByState.keys()], new Date(nowMs - RECENT_MS).toISOString()).forEach((row) => {
        const uid = uidByState.get(row.location_oblast);
        if (!rowsByRegion.has(uid)) rowsByRegion.set(uid, []);
        rowsByRegion.get(uid).push(row);
    });
    const timelines = new Map([...rowsByRegion].map(([uid, rows]) => [uid, timelineOf(readAlerts(rows), nowMs)]));
    country = { at: nowMs, data: describeCountry(timelines, nowMs) };
    return country.data;
}

function averageDuration(waves) {
    return waves.length ? waves.reduce((sum, wave) => sum + wave.endMs - wave.startMs, 0) / waves.length : null;
}

function durationStats(waves, nowMs) {
    return [...new Set(waves.map((wave) => wave.type))].map((type) => {
        const finished = waves.filter((wave) => wave.type === type && Number.isFinite(wave.endMs) && wave.endMs >= wave.startMs);
        const last24h = finished.filter((wave) => nowMs - wave.startMs <= DAY_MS);
        return {
            type,
            avgDurationLast24hMs: averageDuration(last24h),
            avgDurationAllTimeMs: averageDuration(finished),
            countLast24h: last24h.length,
            countAllTime: finished.length,
            oldestStartedAt: finished.length ? new Date(finished[0].startMs).toISOString() : null,
        };
    });
}

function countAllTime(waves, nowMs) {
    const byType = {};
    waves.forEach(({ type }) => (byType[type] = (byType[type] || 0) + 1));
    const today = lib.kyivDateKey(new Date(nowMs));
    const todayCount = waves.filter((wave) => nowMs - wave.startMs < 2 * DAY_MS && lib.kyivDateKey(new Date(wave.startMs)) === today).length;
    return { allTime: { total: waves.length, byType }, todayCount };
}

function compute(uid) {
    const nowMs = Date.now();
    const place = describePlace(uid, isSeparate);
    const alerts = readAlerts(archive.getPlaceAlerts(place));
    const waves = collapseWaves(alerts);

    return {
        uid: place.uid,
        generatedAt: new Date(nowMs).toISOString(),
        source: 'alerts.in.ua',
        alertCount: alerts.length,
        stats: computeStats(alerts, waves, nowMs, surroundingsOf(countryNow(nowMs), place), weights[place.kind]),
        ...countAllTime(waves, nowMs),
        durations: durationStats(waves, nowMs),
    };
}

function getForecast(uid) {
    const key = String(uid);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

    const data = compute(key);
    if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
    cache.set(key, { at: Date.now(), data });
    return data;
}

async function getForecastsJson(uids) {
    const unique = Array.from(new Set(uids.map(String))).slice(0, MAX_BATCH).sort();
    const key = unique.join(',');
    const cached = batchCache.get(key);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.body;

    const forecasts = {};
    for (const uid of unique) {
        forecasts[uid] = getForecast(uid);
        await letOthersRun();
    }
    const body = JSON.stringify({ forecasts });
    if (batchCache.size >= BATCH_CACHE_MAX_ENTRIES) batchCache.clear();
    batchCache.set(key, { at: Date.now(), body });
    return body;
}

module.exports = { getForecast, getForecastsJson };
