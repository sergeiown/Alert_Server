// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const MAP = path.join(__dirname, '..', 'src', 'renderer', 'liveMap');
const load = (name) => import(pathToFileURL(path.join(MAP, name)).href);
const minutes = (value) => value * 60 * 1000;

let offset = 0;
let refresh = null;
global.window = { alertServerLiveMap: { getClockOffset: () => Promise.resolve(offset) } };
global.setInterval = (fn) => {
    refresh = fn;
    return 0;
};

(async () => {
    const { threatsStateAt } = await load('threatsFreshness.js');
    const now = Date.now();
    assert.deepStrictEqual(threatsStateAt(now - minutes(1), now - minutes(60), now), {});
    assert.deepStrictEqual(threatsStateAt(now - minutes(7), now - minutes(60), now), { since: now - minutes(7) });
    console.log('ok - threat data that nobody confirmed for more than five minutes is marked');

    assert.deepStrictEqual(threatsStateAt(null, now - minutes(0.5), now), { missing: false });
    assert.deepStrictEqual(threatsStateAt(null, now - minutes(2), now), { missing: true });
    console.log('ok - no answer at all is told apart from a quiet sky');

    const { clockNow } = await load('clock.js');
    const difference = () => Math.round((clockNow() - Date.now()) / 1000);
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    await settle();
    assert.strictEqual(difference(), 0);
    offset = 1200;
    refresh();
    await settle();
    assert.strictEqual(difference(), 0);
    offset = -minutes(4);
    refresh();
    await settle();
    assert.strictEqual(difference(), -240);
    console.log('ok - the map counts by the clock of the server when the clock of the computer is wrong');
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
