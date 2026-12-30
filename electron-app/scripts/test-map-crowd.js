// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const MAP = path.join(__dirname, '..', 'src', 'renderer', 'liveMap');
const load = (name) => import(pathToFileURL(path.join(MAP, name)).href);
const box = (left, top, width, height, extra = {}) => ({ left, top, right: left + width, bottom: top + height, ...extra });

global.L = { LayerGroup: { extend: (proto) => proto } };

(async () => {
    const { fitLabels, overlap } = await load('crowd.js');
    const { placeAll } = await load('weatherLayer.js');

    const threat = box(100, 100, 30, 30);
    const [quiet, alerted] = fitLabels([box(0, 0, 60, 12, { rank: 1, fixed: true }), box(20, 2, 60, 12, { rank: 0, fixed: true })], []);
    assert.strictEqual(alerted, 0);
    assert.strictEqual(quiet, null);
    console.log('PASS: when two names collide, the oblast under alert keeps its name');

    assert.strictEqual(fitLabels([box(95, 105, 40, 12, { rank: 0, fixed: true })], [threat])[0], null);
    const [moved] = fitLabels([box(95, 95, 40, 12, { rank: 0 })], [threat]);
    assert.strictEqual(moved, -12);
    console.log('PASS: a name never lies under a threat, it moves by one line or goes away');

    const chip = box(100, 105, 30, 14);
    const [near] = placeAll([chip], [], 5.25, true, [threat]);
    assert.ok(near.hidden || overlap(near.moved, threat, 0) === 0);
    const walls = [box(0, 0, 400, 400)];
    assert.strictEqual(placeAll([chip], walls, 5.25, true, [])[0].hidden, true);
    assert.strictEqual(placeAll([chip], [], 5.25, true, [])[0].hidden, false);
    assert.strictEqual(placeAll([chip], [], 10, false, [box(0, 0, 400, 400)])[0].hidden, true);
    console.log('PASS: weather without a free place is hidden, also on a computer when it would cover a threat');
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
