// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { mock } = require('node:test');
const Module = require('node:module');

const stubs = { './archive': { recordThreats() {} }, './trends': { recordThreatCount() {} }, './sourceWatch': { observe() {} }, './perfStats': { timed: (_, fn) => fn() } };
const load = Module._load;
Module._load = (request, parent, ...rest) => (parent && /neptun\.js$/.test(parent.filename) && stubs[request] ? stubs[request] : load(request, parent, ...rest));
console.log = ((print) => (line, ...rest) => (String(line).startsWith('[neptun]') ? undefined : print(line, ...rest)))(console.log);

mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-30T08:32:00Z') });

const opened = [];
class FakeSocket extends EventTarget {
    constructor() {
        super();
        opened.push(this);
    }

    close() {}
}
global.WebSocket = FakeSocket;

let threats = [{ id: 'a', updatedAt: '2026-12-30T08:31:00Z', type: 'uav', lat: 50, lon: 30 }];
let polls = 0;
global.fetch = async (url) => {
    if (String(url).endsWith('/threats')) polls += 1;
    return { ok: true, status: 200, json: async () => ({ threats }), text: async () => JSON.stringify({ oblasts: [], raions: [] }) };
};
const settle = () => new Promise((resolve) => setImmediate(resolve));
const pass = async (seconds) => {
    for (let i = 0; i < seconds; i += 1) {
        mock.timers.tick(1000);
        await settle();
    }
};
const say = (socket, message) => socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));

(async () => {
    const neptun = require('../src/neptun');
    const sent = [];
    neptun.acceptSocket({ send: (raw) => sent.push(JSON.parse(raw)) });
    neptun.start();
    await settle();
    opened[0].dispatchEvent(new Event('open'));
    say(opened[0], { type: 'snapshot', data: { threats } });
    polls = 0;
    for (let i = 0; i < 4; i += 1) {
        await pass(14);
        say(opened[0], { type: 'heartbeat' });
    }
    assert.ok(polls <= 1, 'a live stream needs one plain request a minute');
    assert.strictEqual(opened.length, 1);
    console.log('PASS: a stream with heartbeats stays connected');

    await pass(46);
    assert.strictEqual(neptun.getStatusInfo().stream.connected, false);
    assert.strictEqual(opened.length, 2);
    console.log('PASS: 45 seconds of silence mean a lost stream');

    polls = 0;
    sent.length = 0;
    await pass(60);
    assert.ok(polls >= 3 && polls <= 5, `plain requests go every 15 seconds, got ${polls}`);
    assert.ok(neptun.getThreatsAgeMs() < 20000);
    assert.strictEqual(sent.filter((m) => m.type === 'snapshot').length, 0);
    threats = [...threats, { id: 'b', updatedAt: '2026-12-30T08:36:00Z', type: 'uav', lat: 51, lon: 31 }];
    await pass(16);
    assert.strictEqual(sent.filter((m) => m.type === 'snapshot').length, 1);
    console.log('PASS: without the stream threats stay fresh and clients get only real changes');
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
