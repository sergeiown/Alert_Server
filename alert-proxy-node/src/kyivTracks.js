// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const SOURCE_URL = process.env.KYIV_SOURCE_URL || '';
const TRACKS_POLL_MS = 5 * 1000;
const FEED_POLL_MS = 15 * 1000;
const FETCH_TIMEOUT_MS = 4 * 1000;
const STALE_MS = 90 * 1000;

const state = {
    tracks: null,
    feed: [],
    fetchedAt: 0,
    feedFetchedAt: 0,
    error: null,
    sourceStale: true,
    health: null,
    body: null,
    builtAt: 0,
    reserveSince: null,
    peak: { date: null, max: 0 },
};

const kyivDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(date);

const PEAK_KEY = 'kyivTracksPeak';

function savePeak() {
    try {
        require('./store').put(PEAK_KEY, state.peak);
    } catch (error) {
        log(`peak not saved: ${error.message}`);
    }
}

function notePeak(count, now) {
    const day = kyivDay(new Date(now));
    if (state.peak.date !== day) state.peak = { date: day, max: 0 };
    if (count > state.peak.max) {
        state.peak.max = count;
        savePeak();
    }
}

function kyivDayStartMs(now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map((p) => [p.type, p.value]));
    return now - ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 - (now % 1000);
}

const isAdvisory = (t) => Boolean(t.advisory) || Boolean(t.areaOnly) || t.positionQuality === 'area' || t.positionQuality === 'none';
const isNoPlace = (t) => Boolean(t.softAnchor || t.noPlace);
const isStrategic = (t) => Boolean(t.category && t.category.key === 'strategic_bomber');

function visibleOnMap(t) {
    if (!t || isStrategic(t)) return false;
    const drawn = isNoPlace(t) ? t.lifecycle === 'confirmed' && !t.doubt : (t.lifecycle === 'confirmed' || Boolean(t.confirmedAt)) && !isAdvisory(t);
    return drawn || (isAdvisory(t) && (t.sourceCount ?? 1) >= 2);
}

function peakFromHistory(records, fromMs, toMs) {
    const edges = [];
    for (const record of records) {
        if (!record || record.kind !== 'published') continue;
        if (record.track && !visibleOnMap(record.track)) continue;
        const start = Date.parse(record.firstFix || (record.track && record.track.confirmedAt));
        const end = Date.parse(record.closedAt);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= fromMs || start >= toMs) continue;
        edges.push([Math.max(start, fromMs), 1], [Math.min(end, toMs), -1]);
    }
    edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let current = 0;
    let max = 0;
    for (const [, step] of edges) {
        current += step;
        if (current > max) max = current;
    }
    return max;
}

async function restorePeak() {
    const now = Date.now();
    const today = kyivDay(new Date(now));
    try {
        const saved = require('./store').get(PEAK_KEY);
        if (saved && saved.date === today && saved.max > state.peak.max) state.peak = { date: today, max: saved.max };
    } catch (error) {
        log(`peak not restored: ${error.message}`);
    }
    try {
        const fromMs = kyivDayStartMs(now);
        const days = [...new Set([new Date(fromMs).toISOString().slice(0, 10), new Date(now).toISOString().slice(0, 10)])];
        const records = (await Promise.all(days.map((day) => getJson(`/history/${day}`).then((data) => data.tracks || []).catch(() => [])))).flat();
        const fromHistory = peakFromHistory(records, fromMs, now);
        if (state.peak.date !== today) state.peak = { date: today, max: 0 };
        if (fromHistory > state.peak.max) {
            state.peak.max = fromHistory;
            savePeak();
        }
    } catch (error) {
        log(`peak history not read: ${error.message}`);
    }
}

let tracksTimer = null;
let feedTimer = null;

function log(message) {
    console.log(`[kyiv] ${message}`);
}

const pick = (obj, keys) => {
    const out = {};
    for (const key of keys) if (obj && obj[key] !== undefined) out[key] = obj[key];
    return out;
};

const TRACK_KEYS = ['id', 'ref', 'type', 'region', 'district', 'locality', 'lat', 'lon', 'heading', 'uncertaintyKm', 'positionQuality', 'lifecycle', 'status', 'updatedAt', 'confirmedAt', 'createdAt', 'count', 'jet', 'isGroup', 'groupSize', 'groupPart', 'groupCount', 'altitudeM', 'altitudeLevel', 'altitudeTrend', 'weaponClass', 'weaponName', 'origin', 'sourceCount', 'independentSources', 'softAnchor', 'noPlace', 'destination', 'forecast', 'zone', 'areaOnly', 'advisory'];

function cleanTrack(t) {
    const track = pick(t, TRACK_KEYS);
    track.fixes = Array.isArray(t.fixes) ? t.fixes.map((f) => pick(f, ['t', 'lat', 'lon', 'uncertaintyKm'])) : [];
    if (t.motion) track.motion = pick(t.motion, ['speedKmh', 'speedBasis', 'headingDeg', 'headingSource', 'state', 'displacementKm']);
    if (t.estimatedNow) track.estimatedNow = pick(t.estimatedNow, ['lat', 'lon', 'ageSec', 'factor', 'moved']);
    if (t.category) track.category = pick(t.category, ['key', 'family', 'model', 'flags']);
    if (t.scope) track.scope = pick(t.scope, ['reason', 'distanceKm']);
    if (t.doubt) track.doubt = pick(t.doubt, ['quietMinutes']);
    return track;
}

const cleanWarning = (w) => pick(w, ['type', 'origin', 'firstAt', 'lastAt', 'sourceCount', 'circle']);

const FEED_KEYS = ['id', 'at', 'kind', 'state', 'noPlace', 'sources', 'ref', 'category', 'count', 'place', 'motion', 'side', 'etaMin', 'warnType', 'weapon', 'origin', 'launch', 'launchCount', 'etaKyiv', 'etaAt', 'launchAt', 'carriers'];
const cleanFeedItem = (item) => pick(item, FEED_KEYS);

async function getJson(pathname) {
    const response = await fetch(`${SOURCE_URL}${pathname}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

function sourceUsable(now = Date.now()) {
    if (!state.tracks || now - state.fetchedAt > STALE_MS) return false;
    if (state.sourceStale) return false;
    return !(state.health && state.health.level === 'bad');
}

function currentUsable(now = Date.now()) {
    const usable = sourceUsable(now);
    if (usable) state.reserveSince = null;
    else if (state.reserveSince === null) state.reserveSince = now;
    return usable;
}

function rebuild() {
    const now = Date.now();
    const usable = currentUsable(now);
    const t = state.tracks || {};
    const payload = {
        source: usable ? 'primary' : 'reserve',
        updatedAt: t.updatedAt || null,
        fetchedAt: state.fetchedAt ? new Date(state.fetchedAt).toISOString() : null,
        tracks: usable ? (t.published || []).map(cleanTrack) : [],
        warnings: usable ? (t.warnings || []).map(cleanWarning) : [],
        lostIds: usable ? t.lostIds || [] : [],
        feed: usable ? state.feed.map(cleanFeedItem) : [],
        peakToday: usable && state.peak.date === kyivDay(new Date(now)) ? state.peak.max : null,
    };
    state.body = JSON.stringify(payload);
    state.builtAt = now;
}

async function pollTracks() {
    try {
        const data = await getJson('/tracks');
        state.tracks = data;
        notePeak(Array.isArray(data.published) ? data.published.filter(visibleOnMap).length : 0, Date.now());
        state.sourceStale = Boolean(data.stale);
        state.health = data.health || null;
        state.fetchedAt = Date.now();
        if (state.error) log('source is back');
        state.error = null;
    } catch (error) {
        if (!state.error) log(`tracks fetch failed: ${error.message}`);
        state.error = error.message;
    }
    rebuild();
}

async function pollFeed() {
    try {
        const data = await getJson('/feed');
        state.feed = Array.isArray(data.items) ? data.items : [];
        state.feedFetchedAt = Date.now();
        rebuild();
    } catch (error) {
        if (!state.error) log(`feed fetch failed: ${error.message}`);
    }
}

function start() {
    if (tracksTimer) return;
    if (!SOURCE_URL) {
        log('no source configured, Kyiv data stays on the backup source');
        rebuild();
        return;
    }
    restorePeak();
    pollTracks();
    pollFeed();
    tracksTimer = setInterval(pollTracks, TRACKS_POLL_MS);
    feedTimer = setInterval(pollFeed, FEED_POLL_MS);
    tracksTimer.unref?.();
    feedTimer.unref?.();
}

function getResponse() {
    if (!state.body || Date.now() - state.builtAt > TRACKS_POLL_MS * 3) rebuild();
    return { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: state.body };
}

function getStatusInfo() {
    const now = Date.now();
    const usable = currentUsable(now);
    return {
        configured: Boolean(SOURCE_URL),
        source: usable ? 'primary' : 'reserve',
        reserveForSec: usable ? null : Math.round((now - state.reserveSince) / 1000),
        fetchedAgoSec: state.fetchedAt ? Math.round((now - state.fetchedAt) / 1000) : null,
        error: state.error,
        sourceStale: state.sourceStale,
        health: state.health ? state.health.level : null,
        tracks: state.tracks && Array.isArray(state.tracks.published) ? state.tracks.published.length : 0,
        tracksPeakToday: state.peak.date === kyivDay(new Date(now)) ? state.peak.max : 0,
    };
}

function getPublicResponse() {
    const result = getResponse();
    return { ...result, headers: { ...result.headers, 'X-Content-Type-Options': 'nosniff' } };
}

module.exports = { start, getResponse, getPublicResponse, getStatusInfo, cleanTrack, cleanWarning, cleanFeedItem, _state: state, _rebuild: rebuild, _peakFromHistory: peakFromHistory, _kyivDayStartMs: kyivDayStartMs };
