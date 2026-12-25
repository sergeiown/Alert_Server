// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const Module = require('module');
const path = require('path');

const sockets = [];
const logs = [];
const timers = new Map();
let timerId = 0;

class FakeSocket {
    constructor(url) {
        this.url = url;
        this.handlers = {};
        sockets.push(this);
    }
    addEventListener(event, handler) {
        (this.handlers[event] = this.handlers[event] || []).push(handler);
    }
    emit(event, payload) {
        (this.handlers[event] || []).forEach((handler) => handler(payload));
    }
    close() {
        this.closed = true;
    }
}
global.WebSocket = FakeSocket;

const realSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms) => {
    timers.set(++timerId, { fn, ms });
    return timerId;
};
global.clearTimeout = (id) => timers.delete(id);
global.setInterval = () => 0;
global.clearInterval = () => {};
const fire = (min, max) => {
    const [id, timer] = [...timers].find(([, { ms }]) => ms >= min && ms <= max) || [];
    if (!timer) return false;
    timers.delete(id);
    timer.fn();
    return true;
};
const RECONNECT = [2500, 90000];
const HEARTBEAT = [120000, 120000];

const mocks = {
    './logger': { logEvent: (message) => logs.push(message) },
    './outageLog': { createOutageLog: () => ({ fail: (message) => logs.push(message), recover: (message) => logs.push(message) }) },
    '../windows/liveMapWindow': { getLiveMapWindow: () => null },
    './localConfig': { loadLocalConfig: () => ({ alertProxyClientKey: 'test-key' }) },
    './installId': { getInstallId: () => 'install-id' },
    './proxyConfig': {
        PROXY_URL: 'https://example.test',
        PROXY_WS_URL: 'wss://example.test',
        getClientVersion: () => '6.2.5',
        proxyFetch: async () => ({ ok: false, status: 503 }),
        fetchWithTimeout: async () => ({ ok: false, status: 503 }),
        describeError: (error) => error.message,
    },
};
const originalLoad = Module._load;
Module._load = function patched(request, parent, isMain) {
    if (parent && /neptunThreatsStore\.js$/.test(parent.filename) && Object.hasOwn(mocks, request)) return mocks[request];
    return originalLoad.call(this, request, parent, isMain);
};

const store = require(path.join(__dirname, '..', 'src/main/services/neptunThreatsStore.js'));
const last = () => sockets.at(-1);
const isDirect = (socket) => !socket.url.startsWith('wss://example.test');
const snapshot = { data: JSON.stringify({ type: 'snapshot', data: { threats: [] } }) };
const check = (name, fn) => {
    fn();
    console.log(`ok - ${name}`);
};

store.startNeptunThreatsTracking();
last().emit('open');
last().emit('message', snapshot);

check('waking up opens a fresh connection at once', () => {
    const before = last();
    store.reconnectNeptunThreats();
    assert.notStrictEqual(last(), before);
    assert.strictEqual(before.closed, true);
    assert.strictEqual(isDirect(last()), false);
});

check('while the network is still coming up the client keeps trying the same server', () => {
    last().emit('close', { code: 1006 });
    assert.ok(fire(...RECONNECT));
    assert.strictEqual(isDirect(last()), false);
    last().emit('close', { code: 1006 });
    assert.ok(fire(...RECONNECT));
    assert.strictEqual(isDirect(last()), false);
    last().emit('open');
    last().emit('message', snapshot);
});

check('the late close of an old connection does not switch off the watch of the new one', () => {
    const old = last();
    store.reconnectNeptunThreats();
    last().emit('open');
    old.emit('close', { code: 1006 });
    const watched = sockets.length;
    assert.ok(fire(...HEARTBEAT));
    assert.strictEqual(sockets.length, watched + 1);
    last().emit('open');
    last().emit('message', snapshot);
});

check('a drop and two failed attempts after it switch the client to the direct connection', () => {
    last().emit('close', { code: 1006 });
    for (let i = 0; i < 2; i++) {
        assert.ok(fire(...RECONNECT));
        assert.strictEqual(isDirect(last()), false, `attempt ${i + 1}`);
        last().emit('close', { code: 1006 });
    }
    assert.ok(fire(2500, 7500), 'the direct attempt comes soon');
    assert.strictEqual(isDirect(last()), true);
});

check('the time of the last confirmation follows the source, not only the connection', () => {
    const minutesAgo = () => Math.round((Date.now() - store.getThreatsConfirmedAt()) / 60000);
    const say = (message) => last().emit('message', { data: JSON.stringify(message) });
    say({ type: 'snapshot', data: { threats: [] } });
    assert.strictEqual(minutesAgo(), 0);
    say({ type: 'heartbeat', sourceAgeMs: 12 * 60000 });
    assert.strictEqual(minutesAgo(), 12);
    say({ type: 'heartbeat', sourceAgeMs: null });
    assert.strictEqual(minutesAgo(), 12);
    say({ type: 'heartbeat' });
    assert.strictEqual(minutesAgo(), 0);
});

global.setTimeout = realSetTimeout;
process.exit(0);
