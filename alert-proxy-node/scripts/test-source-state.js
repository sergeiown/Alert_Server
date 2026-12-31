// Copyright (c) 2024-2027 Serhii I. Myshko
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
source.fail('timeout');
assert.deepStrictEqual(source.describe(), { okAgeMs: 601000, failingMs: 600000, error: 'timeout' });
source.ok();
assert.deepStrictEqual([warnings, notes], [[], []]);
assert.deepStrictEqual(source.describe(), { okAgeMs: 0, failingMs: null, error: null });

source.fail('status 500');
clock += 59 * 60000;
source.fail('status 500');
assert.deepStrictEqual(warnings, []);
clock += 60000;
source.fail('timeout');
clock += 10 * 60000;
source.fail('status 500');
assert.deepStrictEqual(warnings, ['[outages] A: no data for 60 min, timeout']);
source.ok();
assert.deepStrictEqual(notes, ['[outages] A: works again after 70 min']);
source.fail('status 500');
source.ok();
assert.deepStrictEqual([warnings.length, notes.length], [1, 1]);
console.log('source state: ok');
