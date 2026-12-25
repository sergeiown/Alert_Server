// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { Timeline, HORIZONS_HOURS, HOUR_MS, DAY_MS, LONG_ALERT_MS } = require('../src/forecastTimeline');
const { FEATURES, describeCountry, surroundingsOf, describeMoment, usualShare, sigmoid } = require('../src/forecastPredictor');
const { describePlace } = require('../src/forecastPlaces');
const { readAlerts } = require('../src/forecastModel');
const { getLocationLookup } = require('../src/locations');
const states = require('../resources/states.json');

const MODEL_PATH = path.join(__dirname, '..', 'resources', 'forecast-model.json');
const WARMUP_DAYS = 30;
const TEST_WEEKS = 7;
const RIDGE = 30;
const FITTED_HOURS = [1, 2, 3, 6, 12];
const MIN_WAVES = 20;

function readArguments() {
    const args = process.argv.slice(2);
    const valueOf = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
    return {
        dbPath: valueOf('--db', path.join(__dirname, '..', 'data', 'alert-proxy.sqlite')),
        from: valueOf('--from', '2026-08-31'),
        to: valueOf('--to', null),
        out: args.includes('--write') ? MODEL_PATH : valueOf('--out', null),
    };
}

function loadUnits(dbPath, fromMs, toMs) {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const rows = db
        .prepare("SELECT location_uid, location_oblast, alert_type, started_at, finished_at FROM alert_events WHERE alert_type = 'air_raid' AND deleted_at IS NULL AND started_at BETWEEN ? AND ?")
        .all(new Date(fromMs - LONG_ALERT_MS).toISOString(), new Date(toMs).toISOString());
    db.close();
    const byState = new Map();
    const byLocation = new Map();
    const push = (map, key, row) => (map.has(key) ? map.get(key).push(row) : map.set(key, [row]));
    rows.forEach((row) => {
        push(byState, row.location_oblast, row);
        push(byLocation, String(row.location_uid), row);
    });
    const places = [...Object.keys(states), ...[...getLocationLookup()].filter(([, info]) => info.type === 'district').map(([uid]) => uid)].map((uid) => describePlace(uid));
    const units = new Map();
    places.forEach((place) => {
        const placeRows = place.stateName ? byState.get(place.stateName) || [] : place.alertUids.flatMap((uid) => byLocation.get(uid) || []);
        const timeline = new Timeline(readAlerts(placeRows), fromMs, toMs);
        if (timeline.waves.length >= MIN_WAVES) units.set(place.uid, { uid: place.uid, timeline, place });
    });
    return units;
}

function latestAlertMs(dbPath) {
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const { latest } = db.prepare('SELECT MAX(started_at) AS latest FROM alert_events').get();
    db.close();
    return Date.parse(latest);
}

function collectMoments(units, fromMs, toMs) {
    const regions = new Map([...units].filter(([uid]) => states[uid]).map(([uid, unit]) => [uid, unit.timeline]));
    const moments = [];
    let step = 0;
    for (let at = fromMs + WARMUP_DAYS * DAY_MS + HOUR_MS / 2; at <= toMs - DAY_MS; at += HOUR_MS) {
        const country = describeCountry(regions, at);
        const withDistricts = step++ % 3 === 0;
        units.forEach(({ uid, timeline, place }) => {
            if (!states[uid] && !withDistricts) return;
            if (timeline.stateAt(at).active) return;
            const surroundings = surroundingsOf(country, place);
            moments.push({ uid, at, kind: place.kind, untilNext: timeline.untilNextAfter(at), rows: HORIZONS_HOURS.map((hours, h) => describeMoment(timeline, at, h, surroundings)), usual: HORIZONS_HOURS.map((hours, h) => usualShare(timeline, at, h)) });
        });
    }
    return moments;
}

function solve(matrix) {
    const size = matrix.length;
    for (let i = 0; i < size; i++) {
        let pivot = i;
        for (let row = i + 1; row < size; row++) if (Math.abs(matrix[row][i]) > Math.abs(matrix[pivot][i])) pivot = row;
        [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
        for (let row = 0; row < size; row++) {
            if (row === i || !matrix[row][i]) continue;
            const factor = matrix[row][i] / matrix[i][i];
            for (let column = i; column <= size; column++) matrix[row][column] -= factor * matrix[i][column];
        }
    }
    return matrix.map((row, i) => row[size] / row[i]);
}

function fit(moments, h) {
    const size = FEATURES.length;
    const horizonMs = HORIZONS_HOURS[h] * HOUR_MS;
    const prior = FEATURES.map((name) => (name === 'usual' ? 1 : 0));
    let weights = [...prior];
    for (let round = 0; round < 25; round++) {
        const matrix = Array.from({ length: size }, () => new Float64Array(size + 1));
        moments.forEach(({ rows, untilNext }) => {
            const row = rows[h];
            let value = 0;
            for (let i = 0; i < size; i++) value += row[i] * weights[i];
            const share = sigmoid(value);
            const spread = Math.max(1e-6, share * (1 - share));
            const error = (untilNext <= horizonMs ? 1 : 0) - share;
            for (let i = 0; i < size; i++) {
                matrix[i][size] += error * row[i];
                for (let j = i; j < size; j++) matrix[i][j] += spread * row[i] * row[j];
            }
        });
        for (let i = 0; i < size; i++) {
            for (let j = 0; j < i; j++) matrix[i][j] = matrix[j][i];
            matrix[i][size] -= RIDGE * (weights[i] - prior[i]);
            matrix[i][i] += RIDGE;
        }
        const change = solve(matrix);
        weights = weights.map((weight, i) => weight + change[i]);
        if (Math.max(...change.map(Math.abs)) < 1e-7) break;
    }
    return weights;
}

const shareOf = (row, weights) => sigmoid(row.reduce((sum, value, i) => sum + value * weights[i], 0));

function scoreByWeeks(moments, toMs) {
    const horizons = FITTED_HOURS.map((hours) => HORIZONS_HOURS.indexOf(hours));
    const result = horizons.map(() => ({ usual: 0, model: 0, count: 0 }));
    const bins = Array.from({ length: 10 }, () => ({ said: 0, happened: 0, count: 0 }));
    for (let week = TEST_WEEKS; week >= 1; week--) {
        const start = toMs - DAY_MS - week * 7 * DAY_MS;
        const past = moments.filter((moment) => moment.at < start - DAY_MS);
        const next = moments.filter((moment) => moment.at >= start && moment.at < start + 7 * DAY_MS);
        horizons.forEach((h, i) => {
            const weights = fit(past, h);
            next.forEach((moment) => {
                const happened = moment.untilNext <= HORIZONS_HOURS[h] * HOUR_MS ? 1 : 0;
                const share = shareOf(moment.rows[h], weights);
                result[i].usual += (moment.usual[h] - happened) ** 2;
                result[i].model += (share - happened) ** 2;
                result[i].count++;
                if (HORIZONS_HOURS[h] !== 3) return;
                const bin = bins[Math.min(9, Math.floor(share * 10))];
                bin.said += share;
                bin.happened += happened;
                bin.count++;
            });
        });
    }
    console.log('hours', 'usual share'.padStart(12), 'model'.padStart(8), 'moments'.padStart(9));
    result.forEach(({ usual, model, count }, i) => console.log(String(FITTED_HOURS[i]).padEnd(5), (usual / count).toFixed(4).padStart(12), (model / count).toFixed(4).padStart(8), String(count).padStart(9)));
    console.log('3 hours: said, happened');
    bins.filter((bin) => bin.count).forEach((bin) => console.log(`${((100 * bin.said) / bin.count).toFixed(0).padStart(5)}% ${((100 * bin.happened) / bin.count).toFixed(0).padStart(5)}%  n=${bin.count}`));
}

function main() {
    const { dbPath, from, to, out } = readArguments();
    const fromMs = Date.parse(`${from}T00:00:00Z`);
    const toMs = to ? Date.parse(`${to}T00:00:00Z`) : latestAlertMs(dbPath);
    const units = loadUnits(dbPath, fromMs, toMs);
    const moments = collectMoments(units, fromMs, toMs);
    const model = { trainedFrom: from, trainedTo: new Date(toMs).toISOString().slice(0, 10), features: FEATURES, region: {}, district: {} };
    ['region', 'district'].forEach((kind) => {
        const list = moments.filter((moment) => moment.kind === kind);
        console.log(`\n${kind}: ${new Set(list.map((moment) => moment.uid)).size} places, every week is predicted only from the weeks before it, mean squared error`);
        scoreByWeeks(list, toMs);
        FITTED_HOURS.forEach((hours) => (model[kind][hours] = fit(list, HORIZONS_HOURS.indexOf(hours)).map((weight) => Number(weight.toFixed(4)))));
    });
    if (out) {
        fs.writeFileSync(out, `${JSON.stringify(model, null, 2).replace(/\[\s+([^\]]*?)\s+\]/g, (all, inner) => `[${inner.replace(/\s+/g, ' ')}]`)}\n`);
        console.log(`\nwritten ${out}`);
    }
}

main();
