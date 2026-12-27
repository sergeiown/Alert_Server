// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { createSourceLog } = require('../src/main/services/sourceLog');

const lines = [];
let time = 0;
const source = createSourceLog('Weather', { log: (message) => lines.push(message), now: () => time });

source.ok();
source.update('MeteoAlarm warnings', '4 active');
source.update('MeteoAlarm warnings', '4 active');
source.update('Open-Meteo weather map', '27 cities');
source.update('MeteoAlarm warnings', '3 active');
assert.deepStrictEqual(lines, ['Update (MeteoAlarm warnings): 4 active', 'Update (Open-Meteo weather map): 27 cities', 'Update (MeteoAlarm warnings): 3 active']);
console.log('ok - an update is written only when it changes');

lines.length = 0;
source.fail('status 500');
time += 60000;
source.fail('status 500');
time += 30000;
source.ok();
source.ok();
assert.deepStrictEqual(lines, ['Weather: fetch failed: status 500', 'Weather: restored after 2 attempts in 90 s']);
console.log('ok - a failure and the recovery are written once');
