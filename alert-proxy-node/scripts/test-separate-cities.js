// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'separate-cities-'));

const archive = require('../src/archive');
const { db } = require('../src/store');
const { getLocationLookup, communityOfCity, cityOfCommunity, isAbroad, countsOnItsOwn } = require('../src/locations');
const { isSeparate, separateInside } = require('../src/separateCities');
const { describePlace } = require('../src/forecastPlaces');
const { getTodayStats } = require('../src/trends');

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CITY = '926';
const NEIGHBOUR = '931';
const DISTRICT = '98';
const REGION = '17';
const lookup = getLocationLookup();
const regionName = lookup.get(String(lookup.get(CITY).stateUid)).name;

const realNow = Date.now;
const start = realNow();
let clock = start;
Date.now = () => clock;

let nextId = 1;
function alert(uid, startMs, { minutes = 30, type = 'air_raid' } = {}) {
    const place = lookup.get(communityOfCity(uid) || uid);
    archive.upsertMany([
        {
            id: `t-${nextId++}`,
            location_uid: uid,
            location_title: place.name,
            location_oblast: regionName,
            location_type: place.type,
            alert_type: type,
            started_at: new Date(startMs).toISOString(),
            finished_at: minutes === null ? null : new Date(startMs + minutes * 60 * 1000).toISOString(),
        },
    ]);
}
const clear = () => db.exec('DELETE FROM alert_events');
const later = () => (clock += 11 * 60 * 1000);
const logged = [];
const realLog = console.log;
console.log = (line) => (String(line).startsWith('[separate-cities]') ? logged.push(line) : realLog(line));
const repeat = (count, fn) => Array.from({ length: count }, (_, i) => fn(i));

function check(name, fn) {
    clear();
    later();
    fn();
    console.log(`PASS: ${name}`);
}

check('the directory agrees with the places used here', () => {
    assert.strictEqual(String(lookup.get(CITY).districtUid), DISTRICT);
    assert.strictEqual(String(lookup.get(NEIGHBOUR).districtUid), DISTRICT);
    assert.strictEqual(String(lookup.get(CITY).stateUid), REGION);
    assert.strictEqual(cityOfCommunity(CITY), '5926');
    assert.strictEqual(communityOfCity('5926'), CITY);
    assert.strictEqual(communityOfCity('14'), null);
});

check('a city with alerts of its own is separate, its neighbours are not', () => {
    repeat(20, (i) => alert(DISTRICT, clock - (i + 1) * 12 * HOUR_MS));
    repeat(6, (i) => alert(CITY, clock - (i + 1) * 36 * HOUR_MS));
    assert.strictEqual(isSeparate(CITY), true);
    assert.strictEqual(isSeparate(NEIGHBOUR), false);
    assert.deepStrictEqual(separateInside(DISTRICT), [CITY, '5926']);
    assert.deepStrictEqual(separateInside('149'), []);
});

check('a change of the list is logged once', () => {
    repeat(6, (i) => alert(CITY, clock - (i + 1) * HOUR_MS));
    isSeparate(CITY);
    logged.length = 0;
    later();
    isSeparate(CITY);
    assert.deepStrictEqual(logged, []);
    clear();
    later();
    isSeparate(CITY);
    isSeparate(CITY);
    assert.deepStrictEqual(logged, ['[separate-cities] alerted on their own: none']);
});

check('a short test of the new alerts does not cut the communities off their district', () => {
    repeat(20, (i) => alert(DISTRICT, clock - (i + 1) * 12 * HOUR_MS));
    repeat(2, (i) => alert(NEIGHBOUR, clock - (i + 1) * HOUR_MS));
    assert.strictEqual(isSeparate(NEIGHBOUR), false);
});

check('when the alerts of the city stop coming, the district covers it again', () => {
    repeat(8, (i) => alert(CITY, clock - 5 * DAY_MS - i * HOUR_MS));
    repeat(14, (i) => alert(DISTRICT, clock - (i + 1) * 2 * HOUR_MS));
    assert.strictEqual(isSeparate(CITY), true);
    alert(DISTRICT, clock - HOUR_MS);
    later();
    assert.strictEqual(isSeparate(CITY), false);
    assert.deepStrictEqual(separateInside(DISTRICT), []);
});

check('a long alert that is still on in the city keeps it separate', () => {
    repeat(5, (i) => alert(CITY, clock - 6 * DAY_MS - i * HOUR_MS));
    alert(CITY, clock - 5 * DAY_MS, { minutes: null });
    repeat(30, (i) => alert(DISTRICT, clock - (i + 1) * HOUR_MS));
    assert.strictEqual(isSeparate(CITY), true);
});

check('only air raid alerts decide', () => {
    repeat(10, (i) => alert(CITY, clock - (i + 1) * HOUR_MS, { type: 'artillery_shelling' }));
    assert.strictEqual(isSeparate(CITY), false);
});

check('a community follows its district, a separate city only its own alerts, a city is the same place as its community', () => {
    assert.deepStrictEqual(describePlace(CITY).alertUids, [CITY, REGION, DISTRICT]);
    const separate = describePlace(CITY, (uid) => uid === CITY);
    assert.deepStrictEqual(separate.alertUids, [CITY, REGION]);
    const city = describePlace('5926', (uid) => uid === CITY);
    assert.deepStrictEqual({ ...city, uid: CITY }, separate);
    assert.strictEqual(city.uid, '5926');
});

check('the alerts of the day are counted for a region, a community and a city', () => {
    repeat(6, (i) => alert(CITY, clock - DAY_MS * 3 - i * HOUR_MS));
    const minuteAgo = start - 60 * 1000;
    alert(DISTRICT, minuteAgo, { minutes: null });
    alert(CITY, minuteAgo, { minutes: null });
    alert('5926', minuteAgo, { minutes: null });
    const listed = (uids) => {
        clock += 31 * 1000;
        return Object.fromEntries(getTodayStats(uids).byMonitoredLocation.map(({ location, count }) => [location, count]));
    };
    const district = lookup.get(DISTRICT).name;
    const city = lookup.get(CITY).name;
    assert.deepStrictEqual(listed([REGION]), { [district]: 1, [city]: 1 });
    assert.deepStrictEqual(listed([DISTRICT]), { [district]: 1, [city]: 1 });
    assert.deepStrictEqual(listed([NEIGHBOUR]), { [district]: 1 });
    assert.deepStrictEqual(listed([CITY]), { [city]: 1 });
    assert.deepStrictEqual(listed(['5926']), { [city]: 1 });
    assert.deepStrictEqual(listed(['14']), {});
    assert.deepStrictEqual(listed([]), {});
    const today = getTodayStats([]);
    assert.strictEqual(today.total, 2);
    assert.strictEqual(today.byHour.reduce((sum, count) => sum + count, 0), 2);
    assert.deepStrictEqual(today.byOblast, [{ oblast: regionName, count: 2 }]);
});

check('a city that repeats its community and a place abroad are left out of the count, everything of ours is in', () => {
    const at = (location_uid, location_oblast) => ({ location_uid, location_oblast });
    assert.strictEqual(countsOnItsOwn(at('5926', regionName)), false);
    assert.strictEqual(isAbroad(at('5926', regionName)), false);
    assert.strictEqual(isAbroad(at('775002', 'Область Мекка')), true);
    assert.strictEqual(countsOnItsOwn(at('775002', 'Область Мекка')), false);
    assert.strictEqual(countsOnItsOwn(at('775002', null)), true);
    assert.strictEqual(countsOnItsOwn(at('88888', regionName)), true);
    [CITY, DISTRICT, REGION, '29', '30', '31'].forEach((uid) => assert.strictEqual(countsOnItsOwn(at(uid, null)), true, uid));
    lookup.forEach((place, uid) => assert.strictEqual(countsOnItsOwn(at(uid, place.name)), !communityOfCity(uid), uid));
});

check('an unreadable archive leaves every community with its district', () => {
    repeat(6, (i) => alert(CITY, clock - (i + 1) * HOUR_MS));
    assert.strictEqual(isSeparate(CITY), true);
    db.exec('ALTER TABLE alert_events RENAME TO alert_events_away');
    const realError = console.error;
    console.error = () => {};
    later();
    assert.strictEqual(isSeparate(CITY), false);
    console.error = realError;
    db.exec('ALTER TABLE alert_events_away RENAME TO alert_events');
});

Date.now = realNow;
db.close();
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
