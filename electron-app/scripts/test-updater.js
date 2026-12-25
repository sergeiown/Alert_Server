// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const { EventEmitter } = require('events');
const Module = require('module');
const path = require('path');

const calls = { toasts: [], tooltips: [], logs: [], windows: 0, failures: [], installs: 0, statuses: [] };
let language = 'English';
let policy = 'optional';
let choice = 'install';
let windowIsOpen = true;
let downloadResult = () => Promise.resolve([]);
let checkResult = () => Promise.resolve(null);

const autoUpdater = Object.assign(new EventEmitter(), {
    downloadUpdate: () => downloadResult(),
    checkForUpdates: () => checkResult(),
    quitAndInstall: () => {
        calls.installs++;
    },
});

class Notification {
    constructor(options) {
        this.options = options;
    }
    show() {
        calls.toasts.push(this.options);
    }
}

const mocks = {
    'electron-updater': { autoUpdater },
    electron: { app: { getVersion: () => '6.2.4' }, Notification },
    './logger': { logEvent: (message) => calls.logs.push(message) },
    './settingsStore': { getSettings: () => ({ language, updateCheckIntervalHours: 1 }) },
    './tray': { setTemporaryTooltip: (text) => calls.tooltips.push(text), clearTemporaryTooltip: () => calls.tooltips.push(null) },
    './alertState': { getLatestMatchedAlerts: () => [] },
    '../windows/updatePromptWindow': { askToUpdate: async () => choice },
    './updatePolicy': { fetchPolicy: async () => null, resolveMode: () => ({ kind: policy }), decideOnAlert: () => 'proceed' },
    './releaseHighlights': { extractHighlights: () => [] },
    '../windows/updateProgressWindow': {
        openUpdateProgressWindow: () => {
            calls.windows++;
            windowIsOpen = true;
        },
        setUpdateProgress: () => {},
        setUpdateStatus: (text) => calls.statuses.push(text),
        showUpdateFailure: (title, body) => {
            if (!windowIsOpen) return false;
            calls.failures.push({ title, body });
            return true;
        },
    },
};
const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
    if (parent && /services[\\/]updater\.js$/.test(parent.filename) && Object.hasOwn(mocks, request)) return mocks[request];
    return originalLoad.call(this, request, parent, isMain);
};

const realSetTimeout = global.setTimeout;
global.setTimeout = (fn) => realSetTimeout(fn, 0);
let quietTick = null;
global.setInterval = (fn) => {
    quietTick = fn;
    return 1;
};
global.clearInterval = () => {};

const { checkForUpdatesNow } = require(path.join(__dirname, '..', 'src/main/services/updater.js'));
const settle = () => new Promise((resolve) => realSetTimeout(resolve, 15));
const offer = async () => {
    autoUpdater.emit('update-available', { version: '6.2.5', releaseNotes: '' });
    await settle();
};
const fail = (message) => () => {
    const error = new Error(message);
    autoUpdater.emit('error', error);
    return Promise.reject(error);
};
const reset = () => Object.assign(calls, { toasts: [], tooltips: [], logs: [], windows: 0, failures: [], installs: 0, statuses: [] });

const unhandled = [];
process.on('unhandledRejection', (reason) => unhandled.push(reason));

(async () => {
    downloadResult = fail('net::ERR_CONNECTION_RESET');
    await offer();
    assert.strictEqual(calls.windows, 1);
    assert.strictEqual(calls.failures.length, 1);
    assert.match(calls.failures[0].title, /did not go through/);
    assert.deepStrictEqual(calls.toasts, []);
    assert.strictEqual(calls.logs.filter((line) => /ERR_CONNECTION_RESET/.test(line)).length, 1);
    console.log('ok - a confirmed download that fails is explained in its window');

    reset();
    language = 'Ukrainian';
    downloadResult = () => {
        windowIsOpen = false;
        return fail('net::ERR_FAILED')();
    };
    await offer();
    assert.deepStrictEqual(calls.failures, []);
    assert.strictEqual(calls.toasts.length, 1);
    assert.strictEqual(calls.toasts[0].title, 'Оновити не вдалося');
    console.log('ok - when the window was closed the explanation comes as a notification, in the chosen language');

    reset();
    policy = 'silent';
    downloadResult = fail('net::ERR_FAILED');
    await offer();
    assert.deepStrictEqual([calls.windows, calls.failures.length, calls.toasts.length], [0, 0, 0]);
    console.log('ok - a silent download that fails stays silent');

    reset();
    policy = 'optional';
    windowIsOpen = true;
    downloadResult = () => {
        const error = Object.assign(new Error('New version 6.2.5 is not signed by the application owner: no signature'), { code: 'ERR_UPDATER_INVALID_SIGNATURE' });
        autoUpdater.emit('error', error);
        return Promise.reject(error);
    };
    await offer();
    assert.match(calls.failures[0].body, /не пройшов перевірку підпису/);
    assert.deepStrictEqual([calls.failures.length, calls.installs], [1, 0]);
    assert.strictEqual(await autoUpdater.verifyUpdateCodeSignature(['any name'], __filename), 'not a Windows program');
    console.log('ok - a file that is not signed by us is never installed, and the reason is told');

    reset();
    policy = 'optional';
    let finish;
    downloadResult = () => new Promise((resolve) => {
        finish = resolve;
    });
    await offer();
    checkResult = fail('net::ERR_NAME_NOT_RESOLVED');
    autoUpdater.emit('error', new Error('net::ERR_NAME_NOT_RESOLVED'));
    await offer();
    assert.deepStrictEqual([calls.windows, calls.failures.length], [1, 0]);
    assert.deepStrictEqual(await checkForUpdatesNow(), { status: 'busy' });
    console.log('ok - a failed background check does not disturb a running download');

    autoUpdater.emit('download-progress', { percent: 45.4 });
    assert.strictEqual(calls.tooltips.at(-1), 'Alert Server: завантаження оновлення 45%');
    language = 'English';
    autoUpdater.emit('download-progress', { percent: 46 });
    assert.strictEqual(calls.tooltips.at(-1), 'Alert Server: downloading update 46%');
    autoUpdater.emit('update-downloaded', { version: '6.2.5' });
    finish([]);
    await settle();
    assert.strictEqual(calls.statuses.at(-1), 'Downloaded, installing...');
    assert.strictEqual(calls.toasts.at(-1).body, 'Update 6.2.5 has been downloaded. The app will restart to install it.');
    assert.strictEqual(calls.installs, 1);
    console.log('ok - progress and completion speak the language of the interface');

    autoUpdater.emit('error', new Error('spawn UNKNOWN'));
    assert.strictEqual(calls.failures.length, 1);
    assert.strictEqual(calls.tooltips.at(-1), null);
    checkResult = () => Promise.resolve({ isUpdateAvailable: false });
    assert.deepStrictEqual(await checkForUpdatesNow(), { status: 'upToDate' });
    console.log('ok - an installer that cannot start is explained and the next check works');

    reset();
    policy = 'silent';
    downloadResult = () => Promise.resolve([]);
    await offer();
    autoUpdater.emit('update-downloaded', { version: '6.2.5' });
    for (let i = 0; i < 5; i++) quietTick();
    await settle();
    assert.strictEqual(calls.installs, 1);
    autoUpdater.emit('error', new Error('spawn UNKNOWN'));
    assert.deepStrictEqual(calls.failures, []);
    reset();
    await offer();
    assert.strictEqual(calls.logs.some((line) => /downloading silently/.test(line)), true);
    console.log('ok - a silent installation that fails is tried again later without a word');

    checkResult = fail('net::ERR_INTERNET_DISCONNECTED');
    await require('timers/promises').setTimeout(20);
    assert.deepStrictEqual(unhandled, []);
    console.log('ok - no failure is left unhandled');
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
