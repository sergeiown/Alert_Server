// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { Timeline, HORIZONS_HOURS, HOUR_MS, DAY_MS } = require('../src/forecastTimeline');
const { FEATURES, describeCountry, surroundingsOf, predictShares, timeUntilShare, usualShare, wavesPerDay } = require('../src/forecastPredictor');
const { describePlace } = require('../src/forecastPlaces');
const { readAlerts, collapseWaves, timelineOf, computeStats } = require('../src/forecastModel');
const weights = require('../resources/forecast-model.json');
const states = require('../resources/states.json');
const neighbours = require('../resources/neighbours.json');

const MINUTE_MS = 60 * 1000;
const NOW = Date.parse('2026-12-10T12:30:00Z');

function run(name, fn) {
    try {
        fn();
        console.log(`PASS: ${name}`);
    } catch (err) {
        console.error(`FAIL: ${name}`);
        console.error(err.message);
        process.exitCode = 1;
    }
}

const near = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not close to ${expected}`);
const row = (startMs, minutes, type = 'air_raid') => ({
    alert_type: type,
    started_at: new Date(startMs).toISOString(),
    finished_at: minutes === null ? null : new Date(startMs + minutes * MINUTE_MS).toISOString(),
});
const every = (hours, days, minutes = 30, lastMs = NOW - 2 * HOUR_MS, type = 'air_raid') =>
    Array.from({ length: Math.floor((days * 24) / hours) }, (_, i) => row(lastMs - i * hours * HOUR_MS, minutes, type));
const calmCountry = () => describeCountry(new Map(Object.keys(states).map((uid) => [uid, timelineOf(readAlerts(every(6, 32)), NOW)])), NOW);
const statsOf = (rows, uid = '14', country = calmCountry(), nowMs = NOW) => {
    const alerts = readAlerts(rows);
    const place = describePlace(uid);
    return computeStats(alerts, collapseWaves(alerts), nowMs, surroundingsOf(country, place), weights[place.kind]);
};
const airRaid = (stats) => stats.typeBreakdown.find((entry) => entry.type === 'air_raid');

run('alerts of one type within three minutes are one wave, other types stay separate', () => {
    const alerts = readAlerts([row(NOW, 10), row(NOW + MINUTE_MS, 10), row(NOW + 2 * MINUTE_MS, 10, 'artillery_shelling'), row(NOW + 10 * MINUTE_MS, 10)]);
    assert.strictEqual(collapseWaves(alerts).length, 3);
});

run('alerts are sorted and rows without a start time are dropped', () => {
    const alerts = readAlerts([row(NOW, 10), { alert_type: 'air_raid', started_at: null, finished_at: null }, row(NOW - DAY_MS, null)]);
    assert.deepStrictEqual(alerts.map((alert) => alert.startMs), [NOW - DAY_MS, NOW]);
    assert.strictEqual(alerts[0].endMs, Infinity);
});

run('overlapping alerts make one busy period and the next start is counted after it', () => {
    const timeline = new Timeline(readAlerts([row(NOW, 60), row(NOW + 30 * MINUTE_MS, 60), row(NOW + 5 * HOUR_MS, 10)]), NOW, NOW + DAY_MS);
    assert.strictEqual(timeline.stateAt(NOW + 80 * MINUTE_MS).active, true);
    assert.deepStrictEqual(timeline.stateAt(NOW + 2 * HOUR_MS), { active: false, sinceMs: 30 * MINUTE_MS });
    assert.strictEqual(timeline.untilNextAfter(NOW + 2 * HOUR_MS), 3 * HOUR_MS);
});

run('an alert that nobody ever closed stops counting as active after two days', () => {
    const timeline = timelineOf(readAlerts([row(NOW - 40 * HOUR_MS, null)]), NOW);
    assert.strictEqual(timeline.stateAt(NOW).active, true);
    const stuck = timelineOf(readAlerts([row(NOW - 5 * DAY_MS, null)]), NOW);
    assert.strictEqual(stuck.stateAt(NOW).active, false);
});

run('the usual share matches a steady rhythm: an alert every six hours', () => {
    const timeline = timelineOf(readAlerts(every(6, 32, 1)), NOW);
    near(usualShare(timeline, NOW, HORIZONS_HOURS.indexOf(3)), 0.5, 0.03, 'three hours out of six');
    assert.ok(usualShare(timeline, NOW, HORIZONS_HOURS.indexOf(6)) > 0.95);
    near(wavesPerDay(timeline, NOW), 4, 0.1, 'waves a day');
});

run('without weights the shares are the usual ones', () => {
    const timeline = timelineOf(readAlerts(every(9, 32)), NOW);
    const shares = predictShares(timeline, NOW, null, null);
    shares.forEach((share, h) => near(share, usualShare(timeline, NOW, h), 0.003, `${HORIZONS_HOURS[h]} h`));
});

run('shares never go down as the horizon grows', () => {
    const country = calmCountry();
    [every(2, 32), every(9, 32), every(100, 32), [row(NOW - 20 * DAY_MS, 30)]].forEach((rows) => {
        ['14', '31', '39'].forEach((uid) => {
            const place = describePlace(uid);
            const shares = predictShares(timelineOf(readAlerts(rows), NOW), NOW, surroundingsOf(country, place), weights[place.kind]);
            shares.forEach((share, h) => assert.ok(share > 0 && share < 1 && (h === 0 || share >= shares[h - 1]), shares.join(' ')));
        });
    });
});

run('the time until a share is read between the horizons and beyond the last one', () => {
    const shares = HORIZONS_HOURS.map((hours) => 1 - Math.exp(-hours / 10));
    near(timeUntilShare(shares, 0.5) / HOUR_MS, 10 * Math.LN2, 0.01, 'median');
    near(timeUntilShare(shares, 0.05) / HOUR_MS, -10 * Math.log(0.95), 0.01, 'inside the first hour');
    near(timeUntilShare(shares, 0.95) / HOUR_MS, -10 * Math.log(0.05), 0.01, 'after a day');
});

run('the shipped weights cover both kinds of places and every feature', () => {
    assert.deepStrictEqual(weights.features, FEATURES);
    ['region', 'district'].forEach((kind) => {
        assert.deepStrictEqual(Object.keys(weights[kind]), ['1', '2', '3', '6', '12']);
        Object.values(weights[kind]).forEach((list) => assert.ok(list.length === FEATURES.length && list.every(Number.isFinite)));
    });
});

run('neighbours are mutual and point at real regions', () => {
    Object.entries(neighbours).forEach(([uid, list]) =>
        list.forEach((other) => {
            assert.ok(states[other], `${other} is not a region`);
            assert.ok(neighbours[other].includes(uid), `${uid} and ${other} are not mutual`);
        })
    );
});

run('a place is covered by the alerts of everything around and inside it', () => {
    const region = describePlace('14');
    assert.strictEqual(region.stateName, states['14']);
    assert.strictEqual(region.kind, 'region');

    const community = describePlace('564');
    assert.deepStrictEqual(community.alertUids, ['564', '12', '149']);
    assert.strictEqual(community.parentUid, '12');

    const district = describePlace('149');
    assert.ok(district.alertUids.includes('12') && district.alertUids.includes('564'));
    assert.ok(describePlace('5351').alertUids.includes('47'));
    assert.deepStrictEqual(describePlace('999999').alertUids, ['999999']);
});

run('the capital is a city inside its region: the region is the parent, not a neighbour', () => {
    const kyiv = describePlace('31');
    assert.strictEqual(kyiv.kind, 'district');
    assert.strictEqual(kyiv.parentUid, '14');
    assert.ok(!kyiv.neighbours.includes('31') && kyiv.neighbours.length > 0);
});

run('no alerts in the last month means no forecast', () => {
    assert.strictEqual(statsOf([]), null);
    assert.strictEqual(statsOf([row(NOW - 40 * DAY_MS, 30)]), null);
});

run('the answer keeps every field the released apps read', () => {
    const stats = statsOf([...every(5, 60), ...every(48, 30, 15, NOW - 9 * HOUR_MS, 'artillery_shelling')]);
    assert.deepStrictEqual(Object.keys(stats).sort(), ['avgGapMs', 'count', 'lastAlertDurationMs', 'mostCommonBucket', 'mostCommonWeekdays', 'perDay', 'sinceLastMs', 'todayWeekday', 'typeBreakdown']);
    assert.ok(['night', 'morning', 'day', 'evening'].includes(stats.mostCommonBucket));
    assert.strictEqual(stats.todayWeekday, 4);
    near(stats.perDay, 5.3, 0.1, 'per day');
    assert.strictEqual(stats.sinceLastMs, 90 * MINUTE_MS);
    assert.strictEqual(stats.lastAlertDurationMs, 30 * MINUTE_MS);
    stats.typeBreakdown.forEach((entry) => {
        assert.deepStrictEqual(Object.keys(entry).sort(), ['count', 'expectedToday', 'gapRange', 'percent', 'probabilityToday', 'projectedNextMs', 'type']);
        assert.ok(Number.isFinite(entry.projectedNextMs) && entry.projectedNextMs > 0);
        assert.ok(entry.gapRange.low <= entry.projectedNextMs && entry.projectedNextMs <= entry.gapRange.high);
        assert.strictEqual(entry.projectedNextMs % (5 * MINUTE_MS), 0);
    });
    assert.deepStrictEqual(stats.typeBreakdown.map((entry) => entry.type), ['air_raid', 'artillery_shelling']);
});

run('a long calm in a busy region lowers the forecast instead of raising it', () => {
    const fresh = airRaid(statsOf(every(1.5, 32, 20, NOW - 40 * MINUTE_MS)));
    const calm = airRaid(statsOf(every(1.5, 32, 20, NOW - 20 * HOUR_MS)));
    assert.ok(calm.probabilityToday < fresh.probabilityToday, `${calm.probabilityToday} against ${fresh.probabilityToday}`);
    assert.ok(calm.projectedNextMs > fresh.projectedNextMs);
});

run('alerts in the neighbouring regions raise the forecast', () => {
    const busy = new Map(Object.keys(states).map((uid) => [uid, timelineOf(readAlerts([...every(6, 32), ...(neighbours['14'].includes(uid) ? [row(NOW - 10 * MINUTE_MS, null)] : [])]), NOW)]));
    const quiet = airRaid(statsOf(every(6, 32)));
    const alarmed = airRaid(statsOf(every(6, 32), '14', describeCountry(busy, NOW)));
    assert.ok(alarmed.probabilityToday > quiet.probabilityToday + 0.1, `${alarmed.probabilityToday} against ${quiet.probabilityToday}`);
});

run('neighbours do not touch the forecast of shelling', () => {
    const shelling = every(20, 32, 15, NOW - 3 * HOUR_MS, 'artillery_shelling');
    const busy = describeCountry(new Map(Object.keys(states).map((uid) => [uid, timelineOf(readAlerts([...every(6, 32), row(NOW - 10 * MINUTE_MS, null)]), NOW)])), NOW);
    assert.deepStrictEqual(statsOf(shelling).typeBreakdown, statsOf(shelling, '14', busy).typeBreakdown);
});

run('while an alert lasts the forecast counts from its end, as if it ended now', () => {
    const stats = statsOf([...every(6, 32), row(NOW - 20 * MINUTE_MS, null)]);
    assert.strictEqual(stats.sinceLastMs, null);
    assert.strictEqual(stats.lastAlertDurationMs, null);
    assert.ok(Number.isFinite(airRaid(stats).projectedNextMs));
});

run('the last alert is the one that ended last, not the one that started last', () => {
    const stats = statsOf([row(NOW - 5 * HOUR_MS, 270), row(NOW - 4 * HOUR_MS, 20)]);
    assert.strictEqual(stats.sinceLastMs, 30 * MINUTE_MS);
    assert.strictEqual(stats.lastAlertDurationMs, 270 * MINUTE_MS);
});

run('the expected number a day is halfway between the last week and the last day', () => {
    near(airRaid(statsOf(every(3, 32, 20))).expectedToday, 8, 0.2, 'steady rhythm');
    near(airRaid(statsOf(every(3, 32, 20, NOW - 25 * HOUR_MS))).expectedToday, 3.4, 0.2, 'a silent day after a steady week');
});

if (process.exitCode) {
    console.error('\nSome forecast model tests failed.');
} else {
    console.log('\nAll forecast model tests passed.');
}
