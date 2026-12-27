// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { createSourceState } = require('../src/sourceState');

let clock = 1000000;
const warnings = [];
const notes = [];
const source = createSourceState('[outages] A', { now: () => clock, warn: (text) => warnings.push(text), info: (text) => notes.push(text) });

assert.deepStrictEqual(source.describe(), { okAgeMs: null, failingMs: null, error: null });
source.ok();
assert.deepStrictEqual(notes, []);
clock += 1000;
source.fail('status 500');
clock += 10 * 60000;
source.fail('status 500');
assert.deepStrictEqual(warnings, ['[outages] A: status 500']);
assert.deepStrictEqual(source.describe(), { okAgeMs: 601000, failingMs: 600000, error: 'status 500' });
clock += 60000;
source.fail('timeout');
assert.strictEqual(warnings.length, 2);
assert.strictEqual(source.describe().failingMs, 660000);
source.ok();
assert.deepStrictEqual(notes, ['[outages] A: works again after 11 min']);
assert.deepStrictEqual(source.describe(), { okAgeMs: 0, failingMs: null, error: null });
console.log('source state: ok');
