// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const path = require('path');
const Module = require('module');

let version = '6.3.0';
let firstRun = false;
let settings = {};
let shown = [];

const electron = {
    app: { getVersion: () => version },
    Notification: class {
        constructor(options) {
            this.options = options;
        }
        show() {
            shown.push(this.options);
        }
    },
};
const store = {
    getSettings: () => settings,
    wasFirstRun: () => firstRun,
    updateSetting: (key, value) => {
        settings[key] = value;
    },
};
const load = Module._load;
Module._load = function (request, ...rest) {
    if (request === 'electron') return electron;
    if (request === './settingsStore') return store;
    if (request === './logger') return { logEvent: () => {} };
    return load.call(this, request, ...rest);
};
const { announceUpdate } = require(path.join(__dirname, '../src/main/services/updateNotice.js'));

function start(lastVersion, extra = {}) {
    shown = [];
    settings = { lastVersion, language: 'Ukrainian', visualNotificationsEnabled: true, ...extra };
    announceUpdate();
    assert.strictEqual(settings.lastVersion, version);
    return shown;
}

assert.deepStrictEqual(start('6.2.9'), [{ title: 'Alert Server', body: 'Оновлено до версії 6.3.0', silent: true }]);
announceUpdate();
assert.strictEqual(shown.length, 1);
assert.strictEqual(start('').length, 1);
assert.strictEqual(start('6.3.0').length, 0);
assert.strictEqual(start('6.4.0').length, 0);
assert.strictEqual(start('6.2.9', { visualNotificationsEnabled: false }).length, 0);
assert.strictEqual(start('6.2.9', { language: 'English' })[0].body, 'Updated to version 6.3.0');
firstRun = true;
assert.strictEqual(start('').length, 0);

console.log('update notice: ok');
