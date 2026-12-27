// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const NOW = Date.parse('2026-12-27T16:05:00+02:00');
const HOUR = 60 * 60 * 1000;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'info-notify-'));
const settings = { language: 'Ukrainian', visualNotificationsEnabled: true, weatherNotifyEnabled: false, weatherNotifyLevel: 3, outageNotifyEnabled: false, outageNotifyMinutes: 30, outagePicks: null };
const toasts = [];
const opened = [];
let weather = null;
let outages = null;
let requests = 0;
let recent = false;
const names = { 31: ['м. Київ', 'Kyiv City'], 14: ['Київська область', 'Kyivska Region'] };

const stubs = {
    settingsStore: { getSettings: () => settings },
    regionsStore: { getSelectedUids: () => ['31'] },
    serverClock: { now: () => NOW },
    logger: { logEvent: () => {} },
    appPaths: { getUserDataFile: (file) => path.join(dir, file) },
    weatherStore: { getWarnings: async () => ((requests += 1), weather) },
    outageStore: { getOutages: async () => ((requests += 1), outages) },
    monitoredOblasts: { getMonitoredOblasts: () => [{ uid: 31 }, { uid: 14 }] },
    locationFilter: { getLocationLookup: () => new Map(Object.entries(names).map(([uid, [name, lat]]) => [uid, { name, lat }])) },
    notifier: { notifyWithMap: async (options) => toasts.push(options), isAlertActivityRecent: () => recent },
    infoWindow: { openInfoWindow: (tab) => opened.push(tab) },
};
const load = Module._load;
Module._load = function (request, parent, isMain) {
    const stub = stubs[path.basename(request)];
    return stub && parent && /main[\\/]services/.test(parent.filename) ? stub : load.call(this, request, parent, isMain);
};

const weatherNotifier = require('../src/main/services/weatherNotifier');
const outageNotifier = require('../src/main/services/outageNotifier');
const warning = (changes) => ({ level: 3, type: 1, from: NOW + HOUR, to: NOW + 9 * HOUR, uids: [31], mountains: false, ...changes });
const pick = (list, known, now = NOW, level = 3) => {
    const found = weatherNotifier.pickNew(list, [31, 14], level, known, now);
    weatherNotifier.remember(found, known, now);
    return found;
};

(async () => {
    const known = new Map();
    assert.strictEqual(pick([warning({ level: 2 }), warning({ uids: [27] }), warning({ mountains: true }), warning({ to: NOW - 1 })], known).length, 0);
    assert.strictEqual(pick([warning()], known).length, 1);
    assert.strictEqual(pick([warning({ to: NOW + 20 * HOUR })], known).length, 0);
    assert.strictEqual(pick([warning({ level: 4 })], known).length, 1);
    assert.strictEqual(pick([warning()], known).length, 0);
    assert.deepStrictEqual(pick([warning({ uids: [14, 31] })], known)[0].uids, [14]);
    assert.strictEqual(pick([warning({ type: 2 })], known).length, 1);
    assert.strictEqual(pick([warning({ from: NOW + 30 * HOUR, to: NOW + 40 * HOUR })], known).length, 1);
    const long = new Map();
    pick([warning({ to: NOW + 30 * HOUR })], long);
    assert.strictEqual(pick([warning({ to: NOW + 30 * HOUR })], long, NOW + 25 * HOUR).length, 0);
    assert.strictEqual(pick([warning({ to: NOW + 50 * HOUR })], long, NOW + 25 * HOUR).length, 1);

    weather = { warningsAt: NOW, warnings: [warning()] };
    await weatherNotifier.check();
    assert.strictEqual(requests, 0);
    settings.weatherNotifyEnabled = true;
    recent = true;
    await weatherNotifier.check();
    assert.strictEqual(toasts.length, 0);
    recent = false;
    weather.warningsAt = NOW - 2 * HOUR;
    await weatherNotifier.check();
    assert.strictEqual(toasts.length, 0);
    weather.warningsAt = NOW;
    await weatherNotifier.check();
    await weatherNotifier.check();
    assert.strictEqual(toasts.length, 1);
    assert.strictEqual(toasts[0].title, 'Сильний вітер: помаранчевий рівень');
    assert.deepStrictEqual(toasts[0].bodyLines, ['м. Київ', 'Сьогодні, 17:05 - завтра, 01:05']);
    assert.strictEqual(toasts[0].silent, true);
    toasts[0].onClick();
    const many = weatherNotifier.describe([1, 2, 3, 4].map((type) => warning({ type })), 'English', NOW);
    assert.strictEqual(many.title, 'Weather warnings: 4');
    assert.deepStrictEqual(many.bodyLines, ['Strong wind: Kyiv City', 'Snow and ice: Kyiv City', 'Thunderstorm: Kyiv City and 1 more']);

    const region = (changes) => ({ uid: 31, limited: false, checkedAt: NOW, emergency: null, days: [{ date: '2026-12-27', queues: { '12.1': [[0, 60, 'off'], [990, 1440, 'off']], '1.1': [[980, 1000, 'maybe']] } }, { date: '2026-12-28', queues: { '12.1': [[0, 90, 'off']] } }], ...changes });
    const picks = [{ uid: 31, queue: '12.1' }];
    const find = (entry, now = NOW, wanted = picks, seen = new Map()) => outageNotifier.findUpcoming([entry], wanted, 30, seen, now);
    assert.deepStrictEqual(find(region()), [{ key: '31:12.1:2026-12-27:990', uid: 31, queue: '12.1', from: 990, to: 1530, left: 25 }]);
    assert.strictEqual(find(region(), NOW - 10 * 60 * 1000).length, 0);
    assert.strictEqual(find(region(), NOW + 25 * 60 * 1000).length, 0);
    assert.strictEqual(find(region(), NOW, [{ uid: 31, queue: '1.1' }]).length, 0);
    assert.strictEqual(find(region(), NOW, [...picks, ...picks]).length, 1);
    assert.strictEqual(find(region({ checkedAt: NOW - 2 * HOUR })).length, 0);
    assert.strictEqual(find(region({ emergency: { partial: false } })).length, 0);
    const night = region({ checkedAt: Date.parse('2026-12-27T23:40:00+02:00'), days: [{ date: '2026-12-27', queues: { '12.1': [] } }, { date: '2026-12-28', queues: { '12.1': [[0, 90, 'off']] } }] });
    assert.strictEqual(find(night, Date.parse('2026-12-27T23:45:00+02:00'))[0].key, '31:12.1:2026-12-28:0');

    outages = { regions: [region()] };
    const before = requests;
    settings.outageNotifyEnabled = true;
    await outageNotifier.check();
    assert.strictEqual(requests, before);
    settings.outagePicks = picks;
    await outageNotifier.check();
    await outageNotifier.check();
    assert.strictEqual(toasts.length, 2);
    assert.strictEqual(toasts[1].title, 'Відключення світла через 25 хв');
    assert.deepStrictEqual(toasts[1].bodyLines, ['м. Київ, черга 12.1: 16:30-01:30 за графіком']);
    const crowd = outageNotifier.describe(['1.1', '2.1', '3.1', '4.1', '5.1'].map((queue) => ({ uid: 31, queue, from: 990, to: 1080, left: 25 })), 'English');
    assert.strictEqual(crowd.bodyLines.length, 3);
    assert.ok(crowd.bodyLines[2].includes('3.1') && crowd.bodyLines[2].endsWith('and 2 more'));
    toasts[1].onClick();
    assert.deepStrictEqual(opened, ['weather', 'outages']);
    console.log('info notifications: ok');
})();
