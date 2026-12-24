// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { HORIZONS_HOURS, HOUR_MS, DAY_MS } = require('./forecastTimeline');

const USUAL_DAYS = 30;
const WEEK_DAYS = 7;
const MIN_SHARE = 0.002;
const USUAL_PRIOR_HOURS = 6;
const WEEK_PRIOR_HOURS = 24;
const POOL_PRIOR_HOURS = 10;
const MIN_WAVES_PER_DAY = 0.1;
const MIN_CALM_MS = 5 * 60 * 1000;
const MAX_CALM_MS = 3 * DAY_MS;
const FEATURES = ['bias', 'usual', 'week', 'hour', 'day', 'quarter', 'calm', 'near', 'nearFresh', 'country', 'parent'];

const clampShare = (share) => Math.min(1 - MIN_SHARE, Math.max(MIN_SHARE, share));
const logit = (share) => Math.log(share / (1 - share));
const sigmoid = (value) => 1 / (1 + Math.exp(-value));
const average = (values) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);

function describeCountry(timelines, nowMs) {
    const regions = new Map();
    const pool = HORIZONS_HOURS.map(() => ({ hits: 0, hours: 0, hourHits: 0, hourHours: 0 }));
    timelines.forEach((timeline, uid) => {
        const active = timeline.stateAt(nowMs).active ? 1 : 0;
        const fresh = timeline.wavesBetween(nowMs - HOUR_MS, nowMs) ? 1 : 0;
        regions.set(uid, { active: active - timeline.activeShare(nowMs, USUAL_DAYS), fresh: fresh - timeline.freshShare(nowMs, USUAL_DAYS) });
        pool.forEach((sums, h) => {
            const all = timeline.hits(nowMs, USUAL_DAYS, h);
            const around = timeline.hitsAroundHour(nowMs, USUAL_DAYS, h);
            sums.hits += all.hits;
            sums.hours += all.hours;
            sums.hourHits += around.hits;
            sums.hourHours += around.hours;
        });
    });
    const half = POOL_PRIOR_HOURS / 2;
    return {
        regions,
        activeSurplus: [...regions.values()].reduce((sum, region) => sum + region.active, 0),
        hourShift: pool.map(
            ({ hits, hours, hourHits, hourHours }) =>
                logit(clampShare((hourHits + half) / (hourHours + POOL_PRIOR_HOURS))) - logit(clampShare((hits + half) / (hours + POOL_PRIOR_HOURS)))
        ),
    };
}

function surroundingsOf(country, place) {
    const known = place.neighbours.map((neighbour) => country.regions.get(neighbour)).filter(Boolean);
    const own = country.regions.get(place.uid);
    const parent = country.regions.get(place.parentUid);
    return {
        hourShift: country.hourShift,
        near: average(known.map((region) => region.active)),
        nearFresh: average(known.map((region) => region.fresh)),
        country: (country.activeSurplus - (own ? own.active : 0)) / 10,
        parent: parent ? parent.active : 0,
    };
}

function usualShare(timeline, nowMs, h) {
    const { hits, hours } = timeline.hits(nowMs, USUAL_DAYS, h);
    const byWaves = 1 - Math.exp((-wavesPerDay(timeline, nowMs) * HORIZONS_HOURS[h]) / 24);
    return clampShare((hits + USUAL_PRIOR_HOURS * byWaves) / (hours + USUAL_PRIOR_HOURS));
}

function wavesPerDay(timeline, nowMs) {
    return timeline.wavesBetween(nowMs - USUAL_DAYS * DAY_MS, nowMs) / USUAL_DAYS;
}

function describeMoment(timeline, nowMs, h, surroundings) {
    const usual = usualShare(timeline, nowMs, h);
    const week = timeline.hits(nowMs, WEEK_DAYS, h);
    const weekShare = clampShare((week.hits + WEEK_PRIOR_HOURS * usual) / (week.hours + WEEK_PRIOR_HOURS));
    const perDay = wavesPerDay(timeline, nowMs);
    const calmMs = Math.min(MAX_CALM_MS, Math.max(MIN_CALM_MS, timeline.stateAt(nowMs).sinceMs));
    return [
        1,
        logit(usual),
        logit(weekShare) - logit(usual),
        surroundings.hourShift[h],
        Math.log1p(timeline.wavesBetween(nowMs - DAY_MS, nowMs)) - Math.log1p(perDay),
        Math.log1p(timeline.wavesBetween(nowMs - 6 * HOUR_MS, nowMs)) - Math.log1p(perDay / 4),
        Math.log((calmMs / DAY_MS) * Math.max(MIN_WAVES_PER_DAY, perDay)),
        surroundings.near,
        surroundings.nearFresh,
        surroundings.country,
        surroundings.parent,
    ];
}

function predictShares(timeline, nowMs, surroundings, weights) {
    let share = 0;
    let usualBefore = 0;
    return HORIZONS_HOURS.map((hours, h) => {
        const row = weights && weights[hours];
        const usual = usualShare(timeline, nowMs, h);
        const next = row
            ? sigmoid(describeMoment(timeline, nowMs, h, surroundings).reduce((sum, value, i) => sum + value * row[i], 0))
            : 1 - ((1 - share) * (1 - usual)) / (1 - usualBefore);
        usualBefore = usual;
        share = clampShare(Math.max(share, next));
        return share;
    });
}

function timeUntilShare(shares, share) {
    const target = -Math.log(1 - share);
    let previousHazard = 0;
    let previousHours = 0;
    for (let h = 0; h < shares.length; h++) {
        const hazard = -Math.log(1 - shares[h]);
        if (hazard >= target) {
            const part = (target - previousHazard) / (hazard - previousHazard);
            return (previousHours + part * (HORIZONS_HOURS[h] - previousHours)) * HOUR_MS;
        }
        previousHazard = hazard;
        previousHours = HORIZONS_HOURS[h];
    }
    return (previousHours + ((target - previousHazard) * previousHours) / previousHazard) * HOUR_MS;
}

module.exports = { FEATURES, describeCountry, surroundingsOf, describeMoment, predictShares, timeUntilShare, usualShare, wavesPerDay, sigmoid };
