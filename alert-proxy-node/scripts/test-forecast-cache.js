// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const path = require('node:path');

let archiveCalls = 0;
let countryCalls = 0;
const archivePath = path.join(__dirname, '..', 'src', 'archive.js');
require.cache[archivePath] = {
    id: archivePath,
    filename: archivePath,
    loaded: true,
    exports: {
        getPlaceAlerts: () => {
            archiveCalls += 1;
            return [];
        },
        getAirRaidsSince: () => {
            countryCalls += 1;
            return [];
        },
        getAirRaidCounts: () => [],
        countAirRaidsAfter: () => 0,
    },
};

const forecast = require('../src/forecast');

async function check(name, fn) {
    await fn();
    console.log(`PASS: ${name}`);
}

const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;

async function main() {
    await check('the same set of regions is computed once and then served from the cache', async () => {
        archiveCalls = 0;
        const first = await forecast.getForecastsJson(['31', '28']);
        const second = await forecast.getForecastsJson(['31', '28']);
        assert.strictEqual(first, second);
        assert.strictEqual(archiveCalls, 2);
        assert.strictEqual(countryCalls, 1);
    });

    await check('the order of the regions and duplicates do not change the cache entry', async () => {
        archiveCalls = 0;
        const body = await forecast.getForecastsJson(['28', '31', '31']);
        assert.strictEqual(archiveCalls, 0);
        const parsed = JSON.parse(body);
        assert.deepStrictEqual(Object.keys(parsed.forecasts).sort(), ['28', '31']);
    });

    await check('a new region is computed on its own and the others stay cached', async () => {
        archiveCalls = 0;
        await forecast.getForecastsJson(['31', '28', '14']);
        assert.strictEqual(archiveCalls, 1);
    });

    await check('a big request lets other work run between the regions', async () => {
        clock += 5 * 60 * 1000 + 1000;
        let turns = 0;
        const counter = setInterval(() => (turns += 1), 0);
        await forecast.getForecastsJson(Array.from({ length: 200 }, (_, i) => String(1000 + i)));
        clearInterval(counter);
        assert.ok(turns > 0);
    });

    await check('after five minutes the forecast is computed again', async () => {
        archiveCalls = 0;
        clock += 5 * 60 * 1000 + 1000;
        countryCalls = 0;
        await forecast.getForecastsJson(['31', '28']);
        assert.strictEqual(archiveCalls, 2);
        assert.strictEqual(countryCalls, 1);
    });

    Date.now = realNow;
    console.log('done');
    process.exit(0);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
