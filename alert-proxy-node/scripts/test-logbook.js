// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'logbook-'));
const logbook = require('../src/logbook');

const empty = logbook.getCounts();
assert.strictEqual(empty.lastErrorId, null);
assert.strictEqual(empty.lastWarnId, null);

logbook.install();
console.warn('[test] first warning');
console.error('[test] first error');
console.warn('[test] second warning');

const counts = logbook.getCounts();
const events = logbook.getEvents({ limit: 10 });
const newest = (level) => Math.max(...events.filter((e) => e.level === level).map((e) => e.id));
assert.strictEqual(counts.lastErrorId, newest('error'));
assert.strictEqual(counts.lastWarnId, newest('warn'));
assert.ok(counts.lastWarnId > counts.lastErrorId);
console.log('PASS: log counts carry the newest error and warning ids');
