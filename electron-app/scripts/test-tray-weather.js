// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const Module = require('node:module');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const NOW = Date.parse('2026-12-27T20:00:00Z');
let asked = 0;
let answer = null;
let predictions = [];
let shown = null;
let degraded = false;
let regions = [{ uid: 31, name: 'м. Київ' }, { uid: 14, name: 'Київська область' }];
const settings = { language: 'Ukrainian' };
const tray = { setToolTip: (text) => (shown = text), setImage: () => {}, setContextMenu: () => {}, on: () => {} };
const image = { resize: () => image, isEmpty: () => false };
const stubs = {
    electron: {
        Tray: function Tray() { return tray; },
        Menu: { buildFromTemplate: () => ({}) },
        Notification: class { show() {} },
        app: { isPackaged: false, getAppPath: () => path.join(__dirname, '..') },
        nativeImage: { createFromPath: () => image },
        nativeTheme: { on: () => {}, shouldUseDarkColors: false },
        screen: { getPrimaryDisplay: () => ({ scaleFactor: 1 }), on: () => {} },
    },
    './settingsStore': { getSettings: () => settings },
    './serverClock': { now: () => NOW },
    './regionOverview': { getMonitoredRegions: () => regions },
    './locationFilter': { getAncestorUids: (uid) => (String(uid) === '77' ? ['14'] : []) },
    './weatherStore': { getWeather: async () => { asked += 1; return answer; } },
    './systemTheme': { systemUsesDarkColors: () => false, onSystemThemeChange: () => {}, start: () => {} },
    './forecast': { formatDuration: (ms) => `${Math.floor(ms / 3600000)}г ${Math.round((ms % 3600000) / 60000)}хв` },
    './forecastWatcher': { getUpcomingPredictions: () => predictions },
    './alertState': { getAlertSourcesStatus: () => ({ degraded }) },
    './logger': { logEvent: () => {} },
};
const load = Module._load;
Module._load = (request, parent, ...rest) => (request in stubs ? stubs[request] : /windows\/\w+Window$/.test(request) ? {} : load(request, parent, ...rest));

(async () => {
    const { weatherText, skyKey } = require('../src/main/services/trayWeather');
    const { skyOf } = await import(pathToFileURL(path.join(__dirname, '../src/renderer/shared/weatherIcon.js')).href);
    for (let code = 0; code <= 99; code += 1) assert.strictEqual(skyKey(code) || 'infoSkyUnknown', skyOf(code)[1], String(code));

    const data = { now: NOW, conditions: [{ uid: 31, now: { temperature: -1.2, code: 3 } }, { uid: 14, now: { temperature: 2.6, code: 61 } }] };
    assert.strictEqual(weatherText(31, 'Ukrainian', data, NOW), '-1°, хмарно');
    assert.strictEqual(weatherText('77', 'English', data, NOW), '+3°, rain');
    assert.strictEqual(weatherText(9, 'Ukrainian', data, NOW), '');
    assert.strictEqual(weatherText(31, 'Ukrainian', data, NOW + 3 * 3600000), '');
    assert.strictEqual(weatherText(31, 'Ukrainian', null, NOW), '');

    const { createTray, updateTrayState, setNoDataState, refreshTrayLanguage } = require('../src/main/services/tray');
    createTray();
    refreshTrayLanguage();
    assert.strictEqual(shown, 'Alert Server');
    predictions = [{ uid: 31, name: 'м. Київ', predictedAt: Date.now() + 181 * 60000 }];
    updateTrayState(0, 0, null);
    assert.strictEqual(shown, 'м. Київ тривога за прогнозом можлива через 3г 1хв');
    answer = data;
    updateTrayState(0, 0, null);
    await new Promise((resolve) => setImmediate(resolve));
    const realNow = Date.now;
    Date.now = () => realNow() + 21 * 60000;
    predictions = [{ uid: 31, name: 'м. Київ', predictedAt: Date.now() + 181 * 60000 }];
    updateTrayState(0, 0, null);
    await new Promise((resolve) => setImmediate(resolve));
    assert.strictEqual(shown, 'м. Київ (-1°, хмарно) тривога за прогнозом можлива через 3г 1хв');
    updateTrayState(0, 90, null);
    assert.ok(shown.startsWith('м. Київ (-1°, хмарно) тривога за прогнозом можлива'));
    predictions[0].name = 'Дуже довга назва громади в дуже довгому районі області';
    updateTrayState(0, 90, null);
    assert.ok(!shown.includes('хмарно'));
    predictions = [{ uid: 31, name: 'м. Київ', predictedAt: Date.now() - 5 * 60000 }];
    updateTrayState(0, 0, null);
    assert.strictEqual(shown, 'м. Київ (-1°, хмарно) тривога за прогнозом можлива найближчим часом');
    predictions = [];
    updateTrayState(0, 0, null);
    assert.strictEqual(shown, 'м. Київ (-1°, хмарно) тривоги немає');
    updateTrayState(2, 2, 'red');
    assert.strictEqual(shown, 'Активних тривог у ваших локаціях: 2');
    degraded = true;
    updateTrayState(0, 0, null);
    assert.ok(shown.startsWith('Alert Server\n'));
    degraded = false;
    setNoDataState(true);
    assert.strictEqual(shown, 'Немає даних про тривоги');
    setNoDataState(false);
    refreshTrayLanguage();
    assert.strictEqual(shown, 'Alert Server');
    regions = [];
    updateTrayState(0, 0, null);
    assert.strictEqual(shown, 'Alert Server');
    assert.ok(asked <= 3);
    console.log('tray weather: ok');
    process.exit(0);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
