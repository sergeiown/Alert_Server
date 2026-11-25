// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'users-active-'));
const users = require('../src/users');

function check(name, fn) {
    fn();
    console.log(`PASS: ${name}`);
}

check('a connected client is counted for today even without a new request', () => {
    users.markActive('connected-since-yesterday', '6.1.1');
    users.markActive('connected-since-yesterday', '6.1.1');
    users.markActive('no-version', null);
    users.markActive('bad-version', 'x y z!');
    const stats = users.getStats(1, 1);
    assert.strictEqual(stats.totals.today, 1);
    assert.strictEqual(stats.totals.allTime, 1);
});

check('marking a client active does not inflate its request counter', () => {
    const entry = users.getUserList().find((user) => user.version === '6.1.1');
    assert.ok(entry);
    assert.strictEqual(entry.requests, 0);
});
