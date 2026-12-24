// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { resolveOverviewState } = require('../src/main/services/overviewStateCore');
const { pollDelayMs } = require('../src/main/services/kyivPollDelay');
const { isSafeLink } = require('../src/main/services/externalLinks');

const base = { selectedCount: 2, dataLoaded: true, available: true, offline: false };
assert.strictEqual(resolveOverviewState(base), 'ok');
assert.strictEqual(resolveOverviewState({ ...base, dataLoaded: false }), 'waiting');
assert.strictEqual(resolveOverviewState({ ...base, available: false }), 'noData');
assert.strictEqual(resolveOverviewState({ ...base, offline: true }), 'noData');
assert.strictEqual(resolveOverviewState({ ...base, dataLoaded: false, offline: true }), 'noData');
assert.strictEqual(resolveOverviewState({ ...base, selectedCount: 0, offline: true }), 'noRegions');
console.log('PASS: calm is shown only with fresh data and selected regions');

const steps = (mapOpen) => [0, 1, 2, 3, 4, 9].map((failures) => pollDelayMs({ mapOpen, failures, random: () => 0 }) / 1000);
assert.deepStrictEqual(steps(true), [5, 5, 10, 20, 20, 20]);
assert.deepStrictEqual(steps(false), [30, 30, 60, 120, 120, 120]);
assert.strictEqual(pollDelayMs({ mapOpen: false, failures: 1, random: () => 1 }), 39000);
console.log('PASS: polling slows down during an outage');

['https://github.com/x', 'https://alerts.in.ua'].forEach((url) => assert.strictEqual(isSafeLink(url), true, url));
['http://x.ua', 'file:///C:/Windows/System32/calc.exe', 'ms-settings:x', 'javascript:alert(1)', '', undefined, 'github.com'].forEach((url) => assert.strictEqual(isSafeLink(url), false, String(url)));
console.log('PASS: only https links leave the app');
