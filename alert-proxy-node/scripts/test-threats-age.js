// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'threats-age-'));

const realNow = Date.now;
let shiftMs = 0;
Date.now = () => realNow() + shiftMs;

const timers = [];
const realSetTimeout = global.setTimeout;
const realSetInterval = global.setInterval;
global.setTimeout = (fn, ms, ...args) => {
    const timer = realSetTimeout(() => {}, 0);
    timers.push({ fn: () => fn(...args), ms, timer });
    return timer;
};
global.setInterval = (fn, ms) => {
    timers.push({ fn, ms, repeats: true });
    return realSetInterval(() => {}, 1e9).unref();
};
const runTimers = (ms) => timers.filter((entry) => entry.ms === ms).forEach((entry) => {
    if (!entry.repeats) timers.splice(timers.indexOf(entry), 1);
    entry.fn();
});
const settle = () => new Promise((resolve) => realSetTimeout(resolve, 20));

let answer = () => ({ ok: true, json: async () => ({ threats: [] }), text: async () => '{"oblasts":[],"raions":[]}' });
global.fetch = async () => answer();

let stream = null;
global.WebSocket = class {
    constructor() {
        this.listeners = {};
        stream = this;
    }
    addEventListener(name, listener) {
        this.listeners[name] = listener;
    }
    close() {}
    emit(name, event = {}) {
        if (this.listeners[name]) this.listeners[name](event);
    }
};

const neptun = require('../src/neptun');
const POLL_MS = 60 * 1000;
const HEARTBEAT_MS = 30 * 1000;
const minutes = (value) => value * 60 * 1000;
const ageInMinutes = () => Math.round(neptun.getThreatsAgeMs() / minutes(1));

(async () => {
    assert.strictEqual(neptun.getThreatsAgeMs(), null);
    neptun.start();
    await settle();
    assert.strictEqual(ageInMinutes(), 0);
    console.log('PASS: the age of the threat list is unknown until the source answers');

    answer = () => ({ ok: false, status: 503 });
    shiftMs += minutes(7);
    runTimers(POLL_MS);
    await settle();
    assert.strictEqual(ageInMinutes(), 7);
    answer = () => ({ ok: true, json: async () => ({ error: 'maintenance' }), text: async () => '{}' });
    runTimers(POLL_MS);
    await settle();
    assert.strictEqual(ageInMinutes(), 7);
    console.log('PASS: errors and answers without a list do not make it younger');

    const received = [];
    neptun.acceptSocket({ send: (raw) => received.push(JSON.parse(raw)) });
    runTimers(HEARTBEAT_MS);
    const heartbeat = received.find((message) => message.type === 'heartbeat');
    assert.strictEqual(Math.round(heartbeat.sourceAgeMs / minutes(1)), 7);
    console.log('PASS: connected programs learn the age with every heartbeat');

    stream.emit('message', { data: '{"type":"ping"}' });
    assert.strictEqual(ageInMinutes(), 0);
    shiftMs += minutes(3);
    answer = () => ({ ok: true, json: async () => ({ threats: [] }), text: async () => '{"oblasts":[],"raions":[]}' });
    assert.strictEqual(ageInMinutes(), 3);
    runTimers(POLL_MS);
    await settle();
    assert.strictEqual(ageInMinutes(), 0);
    console.log('PASS: any message of the stream and any proper answer confirm the list');
    process.exit(0);
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
