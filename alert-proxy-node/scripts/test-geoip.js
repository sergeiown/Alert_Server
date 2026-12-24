// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoip-test-'));
process.env.DATA_DIR = dir;
const file = path.join(dir, 'geoip', 'dbip-country-lite.csv.gz');
fs.mkdirSync(path.dirname(file), { recursive: true });
const write = (rows) => fs.writeFileSync(file, zlib.gzipSync(rows.join('\n')));
write(['1.0.0.0,1.0.0.255,AU', '5.248.0.0,5.248.255.255,UA', '2001:db8::,2001:db8::ffff,DE', '2a00:1450::,2a00:1450:ffff:ffff:ffff:ffff:ffff:ffff,US']);

const geoip = require('../src/geoip');

(async () => {
    assert.strictEqual(geoip.lookup('1.0.0.1'), null);
    fs.utimesSync(file, new Date('2026-12-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z'));
    await geoip.load();
    assert.strictEqual(geoip.getStatusInfo().ranges, 4);
    assert.strictEqual(geoip.lookup('1.0.0.1'), 'AU');
    assert.strictEqual(geoip.lookup('5.248.227.216'), 'UA');
    assert.strictEqual(geoip.lookup('::ffff:5.248.1.1'), 'UA');
    assert.strictEqual(geoip.lookup('8.8.8.8'), null);
    assert.strictEqual(geoip.lookup('2001:db8::1'), 'DE');
    assert.strictEqual(geoip.lookup('2001:db8::1:0'), null);
    assert.strictEqual(geoip.lookup('2a00:1450:4001:81b::200e'), 'US');
    console.log('PASS: lookups work for IPv4 and IPv6');

    const before = new Date('2026-12-01T00:00:00Z');
    write(['1.0.0.0,1.0.0.255,NZ']);
    fs.utimesSync(file, before, before);
    await geoip.load();
    assert.strictEqual(geoip.lookup('1.0.0.1'), 'AU');
    fs.utimesSync(file, new Date(), new Date(before.getTime() + 60000));
    await geoip.load();
    assert.strictEqual(geoip.lookup('1.0.0.1'), 'NZ');
    console.log('PASS: an unchanged file is not parsed again, a new one is');
    fs.rmSync(dir, { recursive: true, force: true });
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
