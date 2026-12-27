// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { parseWarnings, parseConditions, conditionsUrl, AREA_UIDS } = require('../src/weatherParse');
const tree = require('../resources/locations.json');

const info = (language, description, area, from, to, level = 2, type = 4) => ({
    language,
    description,
    onset: from,
    expires: to,
    area: [{ areaDesc: area }],
    parameter: [{ valueName: 'awareness_level', value: `${level}; x` }, { valueName: 'awareness_type', value: `${type}; x` }],
});
const alert = (area, from, to, extra = {}) => ({
    alert: { status: 'Actual', msgType: 'Alert', sent: '2026-12-27T13:45:17+02:00', info: [info('en-GB', 'Fog.', area, from, to, extra.level, extra.type), info('uk-UA', 'Туман.', 'в областях', from, to, extra.level, extra.type)], ...extra.alert },
});
const NOW = Date.parse('2026-12-27T18:00:00+02:00');
const parse = (...warnings) => parseWarnings({ warnings }, NOW);

const split = parse(
    alert('Kyiv oblast and city, Lviv oblast', '2026-12-27T13:45:17+02:00', '2026-12-28T00:00:00+02:00'),
    alert('Kyiv oblast and city, Lviv oblast', '2026-12-27T13:44:03+02:00', '2026-12-28T00:00:00+02:00'),
    alert('Kyiv oblast and city, Lviv oblast', '2026-12-28T00:00:00+02:00', '2026-12-28T08:00:00+02:00')
).warnings;
assert.strictEqual(split.length, 1);
assert.deepStrictEqual(split[0].uids, [14, 27, 31]);
assert.strictEqual(split[0].to, Date.parse('2026-12-28T08:00:00+02:00'));

const partly = parse(
    alert('Kyiv city, Lviv oblast', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00'),
    alert('Lviv oblast', '2026-12-28T08:00:00+02:00', '2026-12-28T20:00:00+02:00')
).warnings;
assert.deepStrictEqual(partly.map((w) => w.uids), [[27], [31]]);

assert.strictEqual(parse(alert('Lviv oblast', '2026-12-26T00:00:00+02:00', '2026-12-26T08:00:00+02:00')).warnings.length, 0);
assert.strictEqual(parse(alert('Port of Odessa', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00')).warnings.length, 0);
assert.strictEqual(parse(alert('Lviv oblast', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00', { alert: { msgType: 'Cancel' } })).warnings.length, 0);
assert.deepStrictEqual(parse(alert('New oblast', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00')).unknownAreas, ['New oblast']);
assert.strictEqual(parse(alert('Carpathians mountain', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00')).warnings[0].mountains, true);
const bothPlaces = parse(alert('Lviv oblast, Carpathians mountain', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00')).warnings;
assert.deepStrictEqual(bothPlaces.map((w) => [w.mountains, w.uids]), [[false, [27]], [true, [11, 13, 26]]]);
const worst = parse(alert('Lviv oblast', '2026-12-27T20:00:00+02:00', '2026-12-28T08:00:00+02:00'), alert('Lviv oblast', '2026-12-28T20:00:00+02:00', '2026-12-29T08:00:00+02:00', { level: 4, type: 1 })).warnings;
assert.deepStrictEqual(worst.map((w) => w.level), [4, 2]);
assert.throws(() => parseWarnings({}), /shape/);

const points = require('../resources/weatherPoints.json');
const { createConditions, DAILY_LIMIT } = require('../src/conditions');

const stateUids = new Set(tree.states.map((state) => state.uid));
Object.values(AREA_UIDS).flat().forEach((uid) => assert.ok(stateUids.has(uid), `uid ${uid}`));
tree.states.forEach((state) => {
    const uids = [state.uid, ...state.districts.flatMap((district) => [district.uid, ...district.communities.map((community) => community.uid)])];
    uids.forEach((uid) => assert.ok(points[uid] && points[uid][2] && points[uid][0] > 44 && points[uid][0] < 53 && points[uid][1] > 22 && points[uid][1] < 41, `point ${uid}`));
});

const place = { current: { weather_code: 45, temperature_2m: -2, is_day: 0 }, daily: { weather_code: [45, 3], temperature_2m_min: [-4, -3], temperature_2m_max: [0, 1], wind_gusts_10m_max: [7, 9], precipitation_probability_max: [10, null] } };
assert.strictEqual(parseConditions(place, ['31'])[0].tomorrow.rainChance, null);
assert.throws(() => parseConditions([place], ['31', '4']), /shape/);
assert.ok(conditionsUrl([[50.45, 30.52]]).includes('Kyiv'));

async function checkConditions() {
    let clock = Date.parse('2026-12-27T10:00:00Z');
    let failing = false;
    const asked = [];
    const conditions = createConditions({
        now: () => clock,
        warn: () => {},
        fetchJson: async (url) => {
            const count = new URL(url).searchParams.get('latitude').split(',').length;
            asked.push(count);
            if (failing) throw new Error('down');
            return count === 1 ? place : Array(count).fill(place);
        },
    });
    const [{ items: first }] = await Promise.all([conditions.get(['31', '154', '5154', '999999']), conditions.get(['31'])]);
    assert.deepStrictEqual(first.map((c) => c.uid), [31, 154, 5154]);
    assert.deepStrictEqual(asked, [2]);
    await conditions.get(['31']);
    assert.strictEqual(asked.length, 1);

    clock += 60 * 60 * 1000;
    failing = true;
    assert.strictEqual((await conditions.get(['31'])).items[0].at, clock - 60 * 60 * 1000);
    await conditions.get(['31']);
    assert.strictEqual(asked.length, 2);
    clock += 3 * 60 * 60 * 1000;
    assert.deepStrictEqual(await conditions.get(['31']), { items: [], waiting: false });

    failing = false;
    clock += 24 * 60 * 60 * 1000;
    const before = asked.length;
    const everything = Object.keys(points);
    for (let round = 0; round < 12; round += 1) {
        for (let i = 0; i < everything.length; i += 60) await conditions.get(everything.slice(i, i + 60));
        clock += 50 * 60 * 1000;
    }
    assert.ok(asked.slice(before).reduce((sum, count) => sum + count, 0) <= DAILY_LIMIT);
    const busy = asked.length;
    const popular = everything.slice(0, 400);
    clock += 24 * 60 * 60 * 1000;
    for (let round = 0; round < 7 * 24 * 4; round += 1) {
        for (let i = 0; i < popular.length; i += 50) {
            const { items } = await conditions.get(popular.slice(i, i + 50));
            assert.strictEqual(items.length, 50);
        }
        clock += 15 * 60 * 1000;
    }
    assert.ok(asked.slice(busy).reduce((sum, count) => sum + count, 0) <= 7 * DAILY_LIMIT);

    const { MAP_UIDS } = require('../src/weather');
    assert.ok(MAP_UIDS.every((uid) => points[uid]) && new Set(MAP_UIDS.map((uid) => points[uid].join())).size === MAP_UIDS.length);
    assert.strictEqual((await conditions.get(MAP_UIDS)).items.length, MAP_UIDS.length);

    let answer = null;
    const slow = createConditions({ waitMs: 20, fetchJson: () => new Promise((resolve) => { answer = resolve; }) });
    assert.deepStrictEqual(await slow.get(['31']), { items: [], waiting: true });
    answer(place);
    assert.strictEqual((await slow.get(['31'])).items.length, 1);
}

checkConditions().then(
    () => console.log('weather: ok'),
    (err) => {
        console.error(err);
        process.exit(1);
    }
);
