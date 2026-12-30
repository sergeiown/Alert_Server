// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const MAP = path.join(__dirname, '..', 'src', 'renderer', 'liveMap');
const load = (name) => import(pathToFileURL(path.join(MAP, name)).href);

global.window = { alertServerLiveMap: { getAlertedRegions: async () => ({ oblasts: [], raions: [], kyivRaions: [] }) }, matchMedia: () => ({ matches: false }) };
global.setInterval = () => 0;

const region = (name, alertLevel, startedAt) => ({ name, alertLevel, startedAt });

(async () => {
    const { alertsByOblast, alertAt, calmPlaces } = await load('mapSummary.js');
    const alerts = {
        oblasts: [region('Луганська область', 'red', '2022-04-04T16:45:39Z'), region('м. Київ', 'yellow', '2026-12-30T08:00:00Z')],
        raions: [region('Дніпровський район', 'yellow', '2026-12-30T09:00:00Z'), region('Синельниківський район', 'red', '2026-12-30T07:00:00Z')],
    };
    const groups = alertsByOblast(alerts);
    assert.deepStrictEqual(groups.map((entry) => [entry.name, entry.whole, entry.raions, entry.red]), [
        ['Дніпропетровська', false, 2, true],
        ['Луганська', true, 0, true],
        ['Київ', true, 0, false],
    ]);
    console.log('PASS: alerts are grouped by oblast, red first, then the newest');

    const { OBLAST_BORDERS } = await load('oblastBorders.js');
    const { RAION_OBLAST } = await load('raionOblastMap.js');
    const every = Object.keys(OBLAST_BORDERS);
    const whole = (names) => alertsByOblast({ oblasts: names.map((name) => region(name, 'red', '2026-12-30T08:00:00Z')), raions: [] });
    assert.strictEqual(calmPlaces(groups), null);
    assert.deepStrictEqual(calmPlaces(whole(every)), []);
    assert.deepStrictEqual(calmPlaces(whole(every.filter((name) => name !== 'Львівська'))), [{ name: 'Львівська', partial: false }]);
    const raions = Object.keys(RAION_OBLAST).filter((name) => RAION_OBLAST[name] === 'Сумська').map((name) => region(`${name} район`, 'yellow', '2026-12-30T08:00:00Z'));
    assert.strictEqual(alertsByOblast({ oblasts: [], raions })[0].whole, true);
    assert.strictEqual(alertsByOblast({ oblasts: [], raions: raions.slice(1) })[0].whole, false);
    console.log('PASS: with an alert almost everywhere the list names the calm places');

    assert.deepStrictEqual(alertAt([48.35, 35.0], alerts), { kind: 'raion', name: 'Дніпровський', level: 'yellow' });
    assert.strictEqual(alertAt([49.84, 24.03], alerts), null);
    assert.deepStrictEqual(alertAt([48.57, 39.3], alerts), { kind: 'oblast', name: 'Луганська', level: 'red' });
    console.log('PASS: a close view knows the alert of the place in the middle of the map');
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
