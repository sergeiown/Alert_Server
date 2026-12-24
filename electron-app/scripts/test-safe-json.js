// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readJson, writeJson, hasJson } = require('../src/main/services/safeJson');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'safe-json-'));
const file = path.join(dir, 'regions.json');
const valid = (data) => Array.isArray(data.selectedUids);

assert.deepStrictEqual(readJson(file, valid), { state: 'missing', data: null });
assert.strictEqual(hasJson(file), false);

writeJson(file, { selectedUids: [31, 14] });
assert.deepStrictEqual(readJson(file, valid), { state: 'ok', data: { selectedUids: [31, 14] } });
assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['regions.json', 'regions.json.bak']);

for (const damage of ['', '{"selectedUids": [31', '\0\0\0\0', '{"other": 1}', 'null']) {
    fs.writeFileSync(file, damage);
    const isValid = (data) => Boolean(data) && valid(data);
    assert.deepStrictEqual(readJson(file, isValid), { state: 'restored', data: { selectedUids: [31, 14] } }, JSON.stringify(damage));
}
fs.rmSync(file);
assert.strictEqual(readJson(file, valid).state, 'restored');
assert.strictEqual(hasJson(file), true);

fs.writeFileSync(file, 'x');
fs.writeFileSync(`${file}.bak`, 'y');
assert.deepStrictEqual(readJson(file, valid), { state: 'broken', data: null });

fs.rmSync(`${file}.bak`);
fs.writeFileSync(file, JSON.stringify({ selectedUids: [5] }));
readJson(file, valid);
assert.ok(fs.existsSync(`${file}.bak`));
fs.rmSync(dir, { recursive: true, force: true });
console.log('PASS: damaged files are restored from the copy, a lost one is reported');
