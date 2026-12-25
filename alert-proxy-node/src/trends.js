// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const store = require('./store');
const lib = require('./lib');
const archive = require('./archive');
const { communityOfCity } = require('./locations');
const { describePlace } = require('./forecastPlaces');
const { isSeparate } = require('./separateCities');

const PEAKS_KEY = 'dailyPeaks';
const BACKFILL_KEY = 'historyBackfill';
const BACKFILL_COMPLETE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const TODAY_CACHE_TTL_MS = 30 * 1000;

let peaks = null;
let todayCache = null;

function currentPeaks() {
    const today = lib.kyivDateKey(new Date());
    if (!peaks) peaks = store.get(PEAKS_KEY);
    if (!peaks || peaks.date !== today) peaks = { date: today, alertPeak: 0, threatPeak: 0, kyivAlertPeak: 0 };
    return peaks;
}

function recordAlertCount(count) {
    const state = currentPeaks();
    if (count > state.alertPeak) {
        state.alertPeak = count;
        store.put(PEAKS_KEY, state);
    }
}

function recordThreatCount(count) {
    const state = currentPeaks();
    if (count > state.threatPeak) {
        state.threatPeak = count;
        store.put(PEAKS_KEY, state);
    }
}

function recordKyivAlertCount(count) {
    const state = currentPeaks();
    if (count > (state.kyivAlertPeak || 0)) {
        state.kyivAlertPeak = count;
        store.put(PEAKS_KEY, state);
    }
}

const KYIV_ZONE_RAIONS = ['Бучанський район', 'Броварський район', 'Бориспільський район', 'Обухівський район', 'Фастівський район', 'Вишгородський район'];

function kyivDayStartMs(now) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map((p) => [p.type, p.value]));
    return now - ((Number(parts.hour) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 - (now % 1000);
}

function kyivZoneMembers(title) {
    if (title === 'м. Київ') return ['city'];
    if (title === 'Київська область') return KYIV_ZONE_RAIONS;
    return KYIV_ZONE_RAIONS.includes(title) ? [title] : [];
}

function kyivZonePeakFromArchive(rows, fromMs, now) {
    const spans = rows
        .map((row) => ({ start: Math.max(Date.parse(row.started_at), fromMs), end: row.finished_at ? Date.parse(row.finished_at) : now, members: kyivZoneMembers(row.location_title) }))
        .filter((span) => span.members.length && Number.isFinite(span.start) && span.end > span.start && span.start <= now);
    let max = 0;
    for (const { start } of spans) {
        const active = new Set();
        spans.forEach((span) => {
            if (span.start <= start && span.end > start) span.members.forEach((member) => active.add(member));
        });
        if (active.size > max) max = active.size;
    }
    return max;
}

function backfillKyivAlertPeak(now = Date.now()) {
    const fromMs = kyivDayStartMs(now);
    recordKyivAlertCount(kyivZonePeakFromArchive(archive.getAlertsActiveSince(new Date(fromMs).toISOString()), fromMs, now));
}

function getDailyPeaks() {
    const state = currentPeaks();
    return { date: state.date, alertPeak: state.alertPeak, threatPeak: state.threatPeak, kyivAlertPeak: state.kyivAlertPeak || 0 };
}

function markBackfillDone() {
    store.put(BACKFILL_KEY, { completedAt: Date.now() });
}

function isBackfillComplete() {
    const state = store.get(BACKFILL_KEY);
    return Boolean(state && Date.now() - state.completedAt < BACKFILL_COMPLETE_MAX_AGE_MS);
}

function computeToday() {
    const today = lib.kyivDateKey(new Date());
    const dayBefore = lib.kyivDateKey(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const alerts = archive
        .getAlertsFromDay(dayBefore)
        .filter((alert) => {
            if (alert.deleted_at || !alert.started_at) return false;
            const startedDay = lib.kyivDateKey(new Date(alert.started_at));
            if (startedDay === today) return true;
            if (startedDay > today) return false;
            return !alert.finished_at || lib.kyivDateKey(new Date(alert.finished_at)) === today;
        });

    const byHour = Array.from({ length: 24 }, () => 0);
    const byOblast = new Map();
    alerts.forEach((alert) => {
        const startedToday = lib.kyivDateKey(new Date(alert.started_at)) === today;
        byHour[startedToday ? lib.kyivHour(alert.started_at) : 0]++;
        if (alert.location_oblast) byOblast.set(alert.location_oblast, (byOblast.get(alert.location_oblast) || 0) + 1);
    });

    return { date: today, alerts, byHour, byOblast };
}

function concernsPlaces(uids) {
    const places = uids.map((uid) => describePlace(uid, isSeparate));
    const regionNames = new Set(places.map((place) => place.stateName).filter(Boolean));
    const alertUids = new Set(places.filter((place) => !place.stateName).flatMap((place) => place.alertUids));
    return (alert) => !communityOfCity(alert.location_uid) && (regionNames.has(alert.location_oblast) || alertUids.has(String(alert.location_uid)));
}

function getTodayStats(monitoredUids) {
    if (!todayCache || Date.now() - todayCache.at >= TODAY_CACHE_TTL_MS || todayCache.data.date !== lib.kyivDateKey(new Date())) {
        todayCache = { at: Date.now(), data: computeToday() };
    }
    const { date, alerts, byHour, byOblast } = todayCache.data;

    const byLocation = new Map();
    alerts.filter(concernsPlaces(monitoredUids || [])).forEach((alert) => {
        const label = alert.location_title || String(alert.location_uid);
        byLocation.set(label, (byLocation.get(label) || 0) + 1);
    });

    const complete = isBackfillComplete();
    return {
        date,
        total: alerts.length,
        byHour,
        byOblast: Array.from(byOblast, ([oblast, count]) => ({ oblast, count })).sort((a, b) => b.count - a.count),
        byMonitoredLocation: Array.from(byLocation, ([location, count]) => ({ location, count })).sort((a, b) => b.count - a.count),
        complete,
        warmupEtaMinutes: complete ? 0 : 15,
        source: 'alerts.in.ua',
    };
}

module.exports = { recordAlertCount, recordThreatCount, recordKyivAlertCount, backfillKyivAlertPeak, kyivZonePeakFromArchive, getDailyPeaks, markBackfillDone, isBackfillComplete, getTodayStats };
