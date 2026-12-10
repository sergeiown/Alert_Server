// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { sanitizeThreat } = require('../src/neptunSanity');

const altitudeMisread = { id: 'a', type: 'uav', title: 'Група БпЛА (200+)', count: 200, locality: 'Київ' };
const fixed = sanitizeThreat(altitudeMisread);
assert.strictEqual(fixed.count, 1);
assert.strictEqual(fixed.title, 'БпЛА');
assert.strictEqual(fixed.locality, 'Київ');
assert.strictEqual(altitudeMisread.count, 200);

const realGroup = { id: 'b', title: 'Група БпЛА (12)', count: 12 };
assert.strictEqual(sanitizeThreat(realGroup), realGroup);
const atLimit = { id: 'c', title: 'Група БпЛА (50)', count: 50 };
assert.strictEqual(sanitizeThreat(atLimit), atLimit);
const single = { id: 'd', title: 'БпЛА', count: 1 };
assert.strictEqual(sanitizeThreat(single), single);
const noCount = { id: 'e', title: 'Ракета' };
assert.strictEqual(sanitizeThreat(noCount), noCount);

console.log('PASS: implausible Neptun group counts are dropped, real groups stay');
