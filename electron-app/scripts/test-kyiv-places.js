// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const FILE = path.join(__dirname, '..', 'src', 'renderer', 'liveMap', 'kyivPlaces.js');

(async () => {
    const { alongAngle, BRIDGES, PLACES } = await import(pathToFileURL(FILE).href);

    for (const [from, to] of [[{ x: 0, y: 0 }, { x: 10, y: 3 }], [{ x: 10, y: 3 }, { x: 0, y: 0 }], [{ x: 0, y: 0 }, { x: -1, y: 20 }], [{ x: 0, y: 20 }, { x: 1, y: 0 }]]) {
        const angle = alongAngle(from, to);
        assert.ok(angle > -90 && angle <= 90, `${angle}`);
    }
    assert.strictEqual(Math.round(alongAngle({ x: 0, y: 0 }, { x: 10, y: 3 })), Math.round(alongAngle({ x: 10, y: 3 }, { x: 0, y: 0 })));
    console.log('PASS: a bridge name never stands upside down');

    const near = ([lat, lng]) => lat > 50.25 && lat < 50.65 && lng > 30.2 && lng < 31;
    assert.ok(BRIDGES.every((bridge) => bridge.uk && bridge.en && near(bridge.from) && near(bridge.to)));
    assert.ok(PLACES.every((place) => place.uk && place.en && near(place.at)));
    const names = [...BRIDGES, ...PLACES].map((place) => place.uk);
    assert.strictEqual(new Set(names).size, names.length);
    assert.ok(!names.some((name) => /ТЕЦ|підстанц/i.test(name)));
    console.log('PASS: every place is around Kyiv, has both names and no power plants are marked');
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
