// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { describe, contractProblems, emptyMemory, learn } = require('../src/sourceShape');
const { SOURCES, textLines, uidTableLines, regionLines } = require('../src/sourceSpecs');

function check(name, fn) {
    fn();
    console.log(`PASS: ${name}`);
}

const SAMPLES = {
    alertsinua: {
        alerts: [
            { id: 1, location_uid: '16', location_title: 'Луганська область', location_type: 'oblast', alert_type: 'air_raid', started_at: '2022-04-04T16:45:39.000Z', alert_level: 'red', threats: [{ threat_type: 'uav', level: 'red' }] },
            { id: 2, location_uid: '98', location_title: 'Нікопольський район', location_type: 'raion', alert_type: 'air_raid', started_at: '2026-12-25T01:00:00.000Z', alert_level: 'red', threats: [] },
        ],
    },
    'alertsinua-history': { alerts: [{ id: 1, location_uid: '16', alert_type: 'air_raid', started_at: '2026-12-01T00:00:00.000Z' }] },
    ukrainealarm: [
        { regionId: '16', regionType: 'State', activeAlerts: [{ type: 'AIR', lastUpdate: '2026-12-25T01:00:00Z', activeAlertLevels: [{ alertLevel: 'Red', reason: 'x' }] }] },
        { regionId: '9999', regionType: 'State', activeAlerts: null },
    ],
    'ukrainealarm-webhook': { headers: { 'x-webhook-key-id': 'k' }, body: { regionId: 16, alarmType: 'AIR', createdAt: '2026-12-25T01:00:00Z', status: 'Activate', activeAlertLevels: [] } },
    'ukrainealarm-history': [{ regionId: '16', startDate: '2026-12-25T01:00:00Z', duration: '00:10:00', alertType: 'AIR' }],
    'neptun-alerts': { oblasts: [{ name: 'Київська область', level: 'red', reasons: ['uav'] }], raions: [{ name: 'Бучанський район', oblast: 'Київська область', level: 'red' }] },
    'neptun-threats': { threats: [{ id: 'a', type: 'shahed', lat: 50, lon: 30, updatedAt: '2026-12-25T01:00:00Z', status: 'active' }] },
    'neptun-stream': { upsert: { type: 'shahed', status: 'active' } },
    deepstate: { type: 'FeatureCollection', features: [{ geometry: { type: 'Polygon', coordinates: [[[30, 50]]] } }] },
    kaggle: { attacks: [{ time_start: '2026-12-01', model: 'Shahed-136', launched: '10', destroyed: '9', status_data: '' }], models: [{ model: 'Shahed-136', category: 'UAV' }] },
};

const copyOf = (value) => JSON.parse(JSON.stringify(value));
const problemsOf = (name, sample) => contractProblems(describe(sample, SOURCES[name].values), SOURCES[name]);

check('every source has a sample that meets its contract', () => {
    assert.deepStrictEqual(Object.keys(SAMPLES).sort(), Object.keys(SOURCES).sort());
    Object.entries(SAMPLES).forEach(([name, sample]) => assert.deepStrictEqual(problemsOf(name, sample), [], name));
});

check('a required field that is gone from one record is noticed in every source', () => {
    Object.entries(SOURCES).forEach(([name, { required = {} }]) => {
        Object.keys(required).forEach((target) => {
            const sample = copyOf(SAMPLES[name]);
            const steps = target.split('.').flatMap((step) => (step.endsWith('[]') ? [step.slice(0, -2), '[]'] : [step])).filter(Boolean);
            const field = steps.pop();
            const holder = steps.reduce((value, step) => (step === '[]' ? value.find((item) => item && Object.keys(item).length) : value[step]), sample);
            assert.ok(field in holder, `${name}: ${target}`);
            delete holder[field];
            const [problem] = problemsOf(name, sample);
            assert.deepStrictEqual([problem.path, problem.problem], [target, 'missing'], `${name}: ${target}`);
        });
    });
});

check('a changed type and a changed answer as a whole are noticed', () => {
    const renamed = copyOf(SAMPLES.alertsinua);
    renamed.alerts[1].started_at = 1766624400;
    assert.deepStrictEqual(problemsOf('alertsinua', renamed), [{ path: 'alerts[].started_at', problem: 'type', found: 'number', expected: 'string' }]);
    assert.deepStrictEqual(problemsOf('alertsinua', []), [{ path: '', problem: 'type', found: 'array', expected: 'object' }]);
    assert.deepStrictEqual(problemsOf('ukrainealarm', { regions: [] }), [{ path: '', problem: 'type', found: 'object', expected: 'array' }]);
});

check('an answer with no alerts at all meets the contract', () => {
    assert.deepStrictEqual(problemsOf('alertsinua', { alerts: [] }), []);
    assert.deepStrictEqual(problemsOf('ukrainealarm', []), []);
    assert.deepStrictEqual(problemsOf('neptun-threats', { threats: [] }), []);
});

const VALUES = SOURCES.alertsinua.values;
const taught = () => {
    const memory = emptyMemory(0);
    learn(memory, describe(SAMPLES.alertsinua, VALUES), 1);
    return memory;
};
const newsAfter = (change) => {
    const sample = copyOf(SAMPLES.alertsinua);
    change(sample);
    return learn(taught(), describe(sample, VALUES), 2);
};

check('the same shape brings no news', () => {
    assert.deepStrictEqual(newsAfter(() => {}), []);
    assert.deepStrictEqual(newsAfter((sample) => (sample.alerts = [])), []);
});

check('a new field, type, value and a field that is sometimes absent are news once', () => {
    assert.deepStrictEqual(newsAfter((s) => (s.alerts[0].speed = 5)), [{ kind: 'field', path: 'alerts[].speed', value: 'number' }]);
    assert.deepStrictEqual(newsAfter((s) => (s.alerts[0].alert_level = null)), [{ kind: 'type', path: 'alerts[].alert_level', value: 'null' }]);
    assert.deepStrictEqual(newsAfter((s) => (s.alerts[0].alert_level = 'purple')), [{ kind: 'value', path: 'alerts[].alert_level', value: 'purple' }]);
    assert.deepStrictEqual(newsAfter((s) => delete s.alerts[0].alert_level), [{ kind: 'missing', path: 'alerts[].alert_level', value: '1/2' }]);

    const memory = taught();
    const sample = copyOf(SAMPLES.alertsinua);
    delete sample.alerts[0].alert_level;
    sample.alerts[0].speed = 5;
    assert.strictEqual(learn(memory, describe(sample, VALUES), 2).length, 2);
    assert.deepStrictEqual(learn(memory, describe(sample, VALUES), 3), []);
    assert.deepStrictEqual(learn(memory, describe(SAMPLES.alertsinua, VALUES), 4), []);
});

check('a field that first came in part of the records is not expected everywhere', () => {
    const memory = taught();
    const sample = copyOf(SAMPLES.alertsinua);
    sample.alerts.forEach((alert) => (alert.note = 'x'));
    learn(memory, describe(sample, VALUES), 2);
    assert.strictEqual(memory.fields['alerts[].note'].always, false);
    assert.strictEqual(memory.fields['alerts[].id'].always, true);
});

check('names from the object prototype are ordinary names', () => {
    const sample = JSON.parse('{"alerts":[{"id":1,"constructor":"a","alert_level":"toString"}]}');
    const memory = emptyMemory(0);
    learn(memory, describe(sample, VALUES), 1);
    assert.ok(Object.hasOwn(memory.fields, 'alerts[].constructor'));
    assert.deepStrictEqual(Object.keys(memory.values['alerts[].alert_level']), ['toString']);
    assert.deepStrictEqual(learn(memory, describe(sample, VALUES), 2), []);
});

check('the memory of one source does not grow without a limit', () => {
    const memory = emptyMemory(0);
    const wide = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`f${i}`, i]));
    learn(memory, describe(wide), 1);
    assert.strictEqual(Object.keys(memory.fields).length, 400);
    const varied = { alerts: Array.from({ length: 1000 }, (_, i) => ({ alert_level: `level ${i}` })) };
    learn(memory, describe(varied, VALUES), 2);
    assert.strictEqual(Object.keys(memory.values['alerts[].alert_level']).length, 150);
    assert.strictEqual(describe({ alerts: [{ alert_level: 'x'.repeat(500) }] }, VALUES).values.get('alerts[].alert_level').values().next().value.length, 120);
});

check('pages are compared by their visible text and directories by code and name', () => {
    assert.deepStrictEqual(textLines('<style>a{}</style><h1>Умови&nbsp;API</h1><script>track(1)</script><p>1 &lt; 2 &amp;\n  3</p>'), ['Умови API', '1 < 2 & 3']);
    assert.deepStrictEqual(uidTableLines('Довідник\n\n,,\nUID,Назва,Тип\n31,м. Київ,місто\n8,"Волинська, область",область\nразом,2,\n'), ['31 м. Київ', '8 Волинська, область']);
    const regions = { states: [{ regionId: '4', regionName: 'Вінницька область', regionChildIds: [{ regionId: '36', regionName: 'Вінницький район', regionChildIds: [] }] }, { regionId: '3', regionName: 'Хмельницька область' }] };
    assert.deepStrictEqual(regionLines(JSON.stringify(regions)), ['3 Хмельницька область', '4 Вінницька область', '36 Вінницький район']);
});
