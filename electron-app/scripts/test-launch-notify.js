// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launch-notify-'));
const SERVICE = path.join(__dirname, '..', 'src', 'main', 'services', 'launchNotifier.js');
let now = 0;
const shown = [];
const stubs = {
    './settingsStore': { getSettings: () => ({ visualNotificationsEnabled: true, launchNotifyEnabled: true, language: 'Ukrainian', notifyProfile: null }) },
    './appPaths': { getUserDataFile: (name) => path.join(dir, name) },
    './logger': { logEvent() {} },
    './serverClock': { now: () => now },
    './notifyProfile': { resolve: () => ({ emergency: false, ms: 0 }) },
    './notifier': { notifyWithMap: async (options) => shown.push(options), closeToastsFor() {} },
    '../windows/liveMapWindow': { openLiveMapWindowInKyivMode() {} },
};
const load = Module._load;
Module._load = (request, parent, ...rest) => (parent && parent.filename === SERVICE && stubs[request] ? stubs[request] : load(request, parent, ...rest));

const start = () => {
    delete require.cache[SERVICE];
    shown.length = 0;
    return require(SERVICE);
};
const at = (time) => Date.parse(`2026-12-30T${time}:00Z`);
const launch = (over = {}) => ({ id: 'n_1', kind: 'warning', weapon: 'missile', state: 'active', launch: true, launchCount: 50, launchAt: '2026-12-30T05:05:00.000Z', at: '2026-12-30T08:16:46.000Z', etaKyiv: '09:35', etaAt: '2026-12-30T07:35:00.000Z', ...over });
const firstSeen = (time, item) => {
    fs.rmSync(path.join(dir, 'launch_seen.json'), { force: true });
    now = at(time);
    start().processKyivFeed([item]);
    return shown.length;
};

assert.strictEqual(firstSeen('08:26', launch()), 0);
console.log('PASS: a start after the arrival time shows nothing, even if channels still mention the launch');

assert.strictEqual(firstSeen('07:00', launch({ at: '2026-12-30T06:59:00.000Z' })), 1);
console.log('PASS: a start before the arrival time shows the launch');

const noEta = { etaKyiv: null, etaAt: null };
assert.strictEqual(firstSeen('05:10', launch({ ...noEta, at: '2026-12-30T05:09:00.000Z' })), 1);
assert.strictEqual(firstSeen('06:30', launch({ ...noEta, at: '2026-12-30T06:29:00.000Z' })), 0);
console.log('PASS: without an arrival time the age is counted from the launch, not from the last mention');

fs.rmSync(path.join(dir, 'launch_seen.json'), { force: true });
const service = start();
now = at('05:06');
service.processKyivFeed([launch({ ...noEta, at: '2026-12-30T05:05:30.000Z' })]);
now = at('06:49');
service.processKyivFeed([launch({ at: '2026-12-30T06:49:00.000Z' })]);
service.processKyivFeed([launch({ at: '2026-12-30T06:55:00.000Z' })]);
assert.strictEqual(shown.length, 2);
console.log('PASS: a running app shows the launch and then the arrival time once');

assert.strictEqual(firstSeen('08:20', launch({ etaAt: undefined, launchAt: undefined })), 1);
assert.strictEqual(firstSeen('08:40', launch({ etaAt: undefined, launchAt: undefined })), 0);
console.log('PASS: an answer without the new fields works as before');

fs.rmSync(dir, { recursive: true, force: true });
