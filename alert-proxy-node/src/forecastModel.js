// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { Timeline, HORIZONS_HOURS, HOUR_MS, DAY_MS, WAVE_MS, LONG_ALERT_MS } = require('./forecastTimeline');
const { predictShares, timeUntilShare } = require('./forecastPredictor');

const AIR_RAID = 'air_raid';
const WINDOW_DAYS = 30;
const PATTERN_WINDOW_DAYS = 90;
const TIMELINE_DAYS = WINDOW_DAYS + 1;
const RECENT_MS = TIMELINE_DAYS * DAY_MS + LONG_ALERT_MS;
const WEEK_DAYS = 7;
const PROBABILITY_HOURS = 3;
const NEXT_ALERT_SHARE = 0.5;
const RANGE_LOW_SHARE = 0.25;
const RANGE_HIGH_SHARE = 0.75;
const TIME_STEP_MS = 5 * 60 * 1000;

const partsFormat = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', weekday: 'short', hour: '2-digit', hourCycle: 'h23' });
const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const MAX_CACHED_HOURS = 100000;
const partsCache = new Map();

function kyivParts(ms) {
    const key = Math.floor(ms / HOUR_MS);
    let parts = partsCache.get(key);
    if (!parts) {
        const formatted = partsFormat.formatToParts(new Date(key * HOUR_MS));
        parts = {
            weekday: WEEKDAY_INDEX[formatted.find((part) => part.type === 'weekday').value],
            hour: Number(formatted.find((part) => part.type === 'hour').value),
        };
        if (partsCache.size > MAX_CACHED_HOURS) partsCache.clear();
        partsCache.set(key, parts);
    }
    return parts;
}

function readAlerts(rows) {
    return rows
        .map((row) => ({ type: row.alert_type || 'unknown', startMs: Date.parse(row.started_at), endMs: row.finished_at ? Date.parse(row.finished_at) : Infinity }))
        .filter((alert) => Number.isFinite(alert.startMs))
        .sort((a, b) => a.startMs - b.startMs);
}

function collapseWaves(alerts) {
    const lastStart = new Map();
    return alerts.filter(({ type, startMs }) => {
        if (lastStart.has(type) && startMs - lastStart.get(type) <= WAVE_MS) return false;
        lastStart.set(type, startMs);
        return true;
    });
}

function timelineOf(alerts, nowMs) {
    return new Timeline(alerts, nowMs - TIMELINE_DAYS * DAY_MS, nowMs);
}

function countBy(list, keyOf) {
    const counts = new Map();
    list.forEach((item) => counts.set(keyOf(item), (counts.get(keyOf(item)) || 0) + 1));
    return counts;
}

function bucketOf(ms) {
    const { hour } = kyivParts(ms);
    if (hour < 6) return 'night';
    if (hour < 12) return 'morning';
    return hour < 18 ? 'day' : 'evening';
}

function describeHabits(waves, nowMs) {
    const fromMs = nowMs - PATTERN_WINDOW_DAYS * DAY_MS;
    const recent = waves.filter((wave) => wave.startMs >= fromMs);
    const byBucket = countBy(recent, (wave) => bucketOf(wave.startMs));
    const byWeekday = countBy(recent, (wave) => kyivParts(wave.startMs).weekday);

    const daysSeen = [0, 0, 0, 0, 0, 0, 0];
    for (let at = fromMs; at < nowMs; at += HOUR_MS) daysSeen[kyivParts(at).weekday] += 1 / 24;
    const rates = daysSeen.map((days, weekday) => (byWeekday.get(weekday) || 0) / Math.max(1, days));
    const highest = Math.max(...rates);

    return {
        mostCommonBucket: ['night', 'morning', 'day', 'evening'].reduce((best, bucket) => ((byBucket.get(bucket) || 0) > (byBucket.get(best) || 0) ? bucket : best)),
        mostCommonWeekdays: rates.flatMap((rate, weekday) => (rate > 0 && rate === highest ? [weekday] : [])),
        todayWeekday: kyivParts(nowMs).weekday,
    };
}

function describeLast(alerts, nowMs) {
    const ongoing = alerts.some((alert) => alert.endMs > nowMs && nowMs - alert.startMs < LONG_ALERT_MS);
    const ended = alerts.filter((alert) => alert.endMs <= nowMs);
    if (ongoing || !ended.length) return { sinceLastMs: null, lastAlertDurationMs: null };
    const last = ended.reduce((latest, alert) => (alert.endMs > latest.endMs ? alert : latest));
    return { sinceLastMs: nowMs - last.endMs, lastAlertDurationMs: Math.max(0, last.endMs - last.startMs) };
}

function expectedPerDay(timeline, nowMs) {
    const weekPace = timeline.wavesBetween(nowMs - WEEK_DAYS * DAY_MS, nowMs) / WEEK_DAYS;
    return (weekPace + timeline.wavesBetween(nowMs - DAY_MS, nowMs)) / 2;
}

const roundTime = (ms) => Math.max(1, Math.round(ms / TIME_STEP_MS)) * TIME_STEP_MS;

function forecastType(alerts, nowMs, surroundings, weights) {
    const timeline = timelineOf(alerts, nowMs);
    const shares = predictShares(timeline, nowMs, surroundings, weights);
    const low = roundTime(timeUntilShare(shares, RANGE_LOW_SHARE));
    const high = roundTime(timeUntilShare(shares, RANGE_HIGH_SHARE));
    return {
        projectedNextMs: roundTime(timeUntilShare(shares, NEXT_ALERT_SHARE)),
        probabilityToday: shares[HORIZONS_HOURS.indexOf(PROBABILITY_HOURS)],
        expectedToday: expectedPerDay(timeline, nowMs),
        gapRange: low < high ? { low, high } : null,
    };
}

function computeStats(alerts, waves, nowMs, surroundings, airRaidWeights) {
    const windowWaves = waves.filter((wave) => wave.startMs >= nowMs - WINDOW_DAYS * DAY_MS);
    if (!windowWaves.length) return null;

    const count = windowWaves.length;
    const recentAlerts = alerts.filter((alert) => alert.startMs >= nowMs - RECENT_MS);
    const typeBreakdown = [...countBy(windowWaves, (wave) => wave.type)]
        .sort((a, b) => b[1] - a[1])
        .map(([type, typeCount]) => ({
            type,
            count: typeCount,
            percent: Math.round((typeCount / count) * 100),
            ...forecastType(recentAlerts.filter((alert) => alert.type === type), nowMs, surroundings, type === AIR_RAID ? airRaidWeights : null),
        }));

    return {
        count,
        perDay: count / WINDOW_DAYS,
        avgGapMs: count > 1 ? (windowWaves[count - 1].startMs - windowWaves[0].startMs) / (count - 1) : null,
        ...describeHabits(waves, nowMs),
        typeBreakdown,
        ...describeLast(recentAlerts, nowMs),
    };
}

module.exports = { readAlerts, collapseWaves, timelineOf, computeStats, RECENT_MS };
