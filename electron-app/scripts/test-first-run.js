// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-run-'));
const file = (name) => path.join(dir, name);
let app = {};
const services = path.join(__dirname, '..', 'src/main/services');
const { importLegacyConfig } = require('../src/main/migration/importLegacyConfig');
const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
    if (request === 'electron') return { app };
    if (request === './appPaths') return { getUserDataFile: file, getResourcePath: (...parts) => path.join(__dirname, '..', 'resources', ...parts) };
    if (request === './logger' && parent && /(settingsStore|regionsStore|firstRun)\.js$/.test(parent.filename)) return { logEvent: () => {} };
    return originalLoad.call(this, request, parent, isMain);
};
const fresh = (name) => {
    ['settingsStore.js', 'systemLanguage.js', 'logger.js', 'regionsStore.js', 'firstRun.js'].forEach((module) => delete require.cache[path.join(services, module)]);
    return require(path.join(services, name));
};
const system = (languages, country) => ({ getPreferredSystemLanguages: () => languages, getLocaleCountryCode: () => country });
const clean = () => fs.readdirSync(dir).forEach((name) => fs.rmSync(file(name)));
const check = (name, fn) => {
    clean();
    fn();
    console.log(`ok - ${name}`);
};

check('the first run speaks the language of the system', () => {
    [
        [['uk-UA', 'en-US'], 'UA', 'Ukrainian'],
        [['en-US', 'uk'], 'US', 'Ukrainian'],
        [['ru-RU'], 'UA', 'Ukrainian'],
        [['en-US'], 'US', 'English'],
        [['pl-PL'], 'PL', 'English'],
        [[], '', 'English'],
    ].forEach(([languages, country, expected]) => {
        clean();
        app = system(languages, country);
        const store = fresh('settingsStore.js');
        assert.strictEqual(store.getSettings().language, expected, languages.join());
        assert.strictEqual(store.wasFirstRun(), true);
        assert.strictEqual(JSON.parse(fs.readFileSync(file('settings.json'), 'utf8')).language, expected);
    });
});

check('a system that does not answer means English', () => {
    app = { getPreferredSystemLanguages: () => { throw new Error('no'); } };
    assert.strictEqual(fresh('settingsStore.js').getSettings().language, 'English');
});

check('those who already use the app keep their language', () => {
    app = system(['uk-UA'], 'UA');
    fs.writeFileSync(file('settings.json'), JSON.stringify({ language: 'English' }));
    const store = fresh('settingsStore.js');
    assert.strictEqual(store.getSettings().language, 'English');
    assert.strictEqual(store.wasFirstRun(), false);
});

const saved = () => JSON.parse(fs.readFileSync(file('settings.json'), 'utf8'));
const start = () => {
    const firstRun = fresh('firstRun.js');
    const settingsStore = require(path.join(services, 'settingsStore.js'));
    const regionsStore = require(path.join(services, 'regionsStore.js'));
    importLegacyConfig(file('nothing here'), { settingsStore, regionsStore });
    return { firstRun, settingsStore, regionsStore };
};

check('a new install is met by the first run window until it is finished', () => {
    app = system(['uk-UA'], 'UA');
    start();
    const { firstRun } = start();
    assert.strictEqual(firstRun.isPending(), true);
    assert.deepStrictEqual(firstRun.route('home', 'home'), { view: 'firstRun', finished: false });
    assert.deepStrictEqual(firstRun.route('home', 'status'), { view: 'firstRun', finished: false });
    assert.deepStrictEqual(firstRun.route('status', 'firstRun'), { view: 'status', finished: false });
    assert.deepStrictEqual(firstRun.route('home', 'firstRun'), { view: 'home', finished: true });

    firstRun.finish();
    assert.strictEqual(saved().firstRunPending, false);
    assert.strictEqual(start().firstRun.isPending(), false);
    assert.deepStrictEqual(firstRun.route('home', 'status'), { view: 'home', finished: false });
});

check('those who update never see the first run window unless they ask for it', () => {
    fs.writeFileSync(file('settings.json'), JSON.stringify({ language: 'Ukrainian', updateIntervalMigrated: true }));
    const { firstRun } = start();
    assert.strictEqual(firstRun.isPending(), false);
    firstRun.repeatIfAsked(['app.exe']);
    assert.strictEqual(firstRun.isPending(), false);
    firstRun.repeatIfAsked(['app.exe', '--first-run']);
    assert.strictEqual(firstRun.isPending(), true);
});

check('Kyiv is watched only while nothing else is chosen', () => {
    app = system(['uk-UA'], 'UA');
    const { firstRun, regionsStore } = start();
    assert.deepStrictEqual(regionsStore.getSelectedUids(), [31]);
    const choose = (uids) => {
        regionsStore.setSelectedUids(firstRun.acceptChoice(uids));
        return [regionsStore.getSelectedUids(), firstRun.chosenRegions()];
    };
    assert.deepStrictEqual(firstRun.chosenRegions(), []);
    assert.deepStrictEqual(choose([22]), [[22], [22]]);
    assert.deepStrictEqual(choose([22, 31]), [[22, 31], [22, 31]]);
    assert.deepStrictEqual(choose([31]), [[31], [31]]);
    assert.deepStrictEqual(choose([]), [[31], []]);
    firstRun.finish();
    assert.deepStrictEqual(firstRun.chosenRegions(), [31]);
    regionsStore.flush();
});

const LOG = 'alert_server_log.csv';
const quietly = (fn) => {
    const { log } = console;
    console.log = () => {};
    try {
        fn();
    } finally {
        console.log = log;
    }
};

check('the log starts with a header, survives deletion and keeps old entries', () => {
    const { logEvent } = fresh('logger.js');
    quietly(() => logEvent('first'));
    assert.match(fs.readFileSync(file(LOG), 'utf8'), /^sep=,\r?\nDate,Time,Level,Event\r?\n.+,INFO,first\r?\n$/);
    fs.rmSync(file(LOG));
    quietly(() => logEvent('second', 'ERROR'));
    assert.match(fs.readFileSync(file(LOG), 'utf8'), /^sep=,\r?\nDate,Time,Level,Event\r?\n.+,ERROR,second\r?\n$/);

    fs.writeFileSync(file(LOG), 'Date,Time,Event\n2026-01-01,00:00:00,old\n');
    const again = fresh('logger.js');
    quietly(() => again.logEvent('third'));
    const lines = fs.readFileSync(file(LOG), 'utf8').split(/\r?\n/).filter(Boolean);
    assert.deepStrictEqual(lines.slice(0, 3), ['sep=,', 'Date,Time,Level,Event', '2026-01-01,00:00:00,old']);
});

check('a log over a megabyte loses its oldest quarter in one go', () => {
    const { logEvent } = fresh('logger.js');
    const row = (i) => `2026-12-25,00:00:00,INFO,${String(i).padStart(6, '0')} ${'x'.repeat(80)}`;
    const rows = Array.from({ length: 10000 }, (_, i) => row(i));
    fs.writeFileSync(file(LOG), ['sep=,', 'Date,Time,Level,Event', ...rows].join('\r\n') + '\r\n');
    quietly(() => logEvent('newest'));
    const lines = fs.readFileSync(file(LOG), 'utf8').split(/\r?\n/).filter(Boolean);
    assert.strictEqual(lines.length, 2 + 7500 + 1);
    assert.strictEqual(lines[2], row(2500));
    assert.match(lines.at(-1), /newest$/);
    assert.ok(fs.statSync(file(LOG)).size < 1024 * 1024);
});

fs.rmSync(dir, { recursive: true, force: true });
