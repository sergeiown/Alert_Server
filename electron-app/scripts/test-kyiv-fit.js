// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const FILE = path.join(__dirname, '..', 'src', 'renderer', 'liveMap', 'kyivFit.js');
const box = (left, top, right, bottom) => ({ left, top, right, bottom });

(async () => {
    const { bestArea } = await import(pathToFileURL(FILE).href);

    assert.deepStrictEqual(bestArea({ x: 1440, y: 740 }, [box(1140, 10, 1430, 94), box(1140, 112, 1430, 170)]), box(0, 0, 1440, 740));
    console.log('PASS: small panels in the corner of a wide window do not move the city');

    const side = bestArea({ x: 940, y: 860 }, [box(754, 10, 930, 40), box(650, 48, 940, 850)]);
    assert.strictEqual(side.right, 638);
    assert.strictEqual(side.bottom, 860);
    console.log('PASS: an open feed on the right leaves the city to its left');

    const below = bestArea({ x: 390, y: 650 }, [box(180, 10, 380, 40), box(56, 48, 380, 240)]);
    assert.deepStrictEqual(below, box(0, 252, 390, 650));
    console.log('PASS: on an upright phone the city goes below the feed');

    assert.deepStrictEqual(bestArea({ x: 390, y: 400 }, [box(56, 10, 380, 380)]), box(0, 0, 390, 400));
    console.log('PASS: without any sensible room the city keeps the whole window');
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
