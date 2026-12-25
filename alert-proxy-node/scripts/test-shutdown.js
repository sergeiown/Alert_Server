// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'shutdown-'));
process.env.CLIENT_KEY = 'test-key';
const WebSocket = require('ws');
const { attachWebSockets } = require('../src/ws');
const { installShutdown } = require('../src/shutdown');
const { db } = require('../src/store');

console.log = ((log) => (line, ...rest) => (String(line).startsWith('[shutdown]') ? undefined : log(line, ...rest)))(console.log);

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

async function run({ closeSockets, connect, steps, graceMs }) {
    const server = http.createServer((req, res) => res.end('ok'));
    const webSockets = attachWebSockets(server);
    const port = await listen(server);
    const client = await connect(port);
    const done = [];
    let exits = 0;
    const startedAt = Date.now();
    await new Promise((resolve) => {
        const { stop } = installShutdown({
            server,
            closeSockets: closeSockets || webSockets.closeAll,
            graceMs,
            steps: steps(done),
            exit: (code) => {
                exits += 1;
                done.push(`exit ${code}`);
                resolve();
            },
        });
        stop('SIGTERM');
        stop('SIGTERM');
    });
    const tookMs = Date.now() - startedAt;
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.closeAllConnections();
    return { done, exits, tookMs, client };
}

const connect = (port) =>
    new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws-merged?k=test-key`, { headers: { 'X-Client-Key': 'test-key' } });
        const client = { ws, code: null };
        ws.on('close', (code) => (client.code = code));
        ws.on('open', () => resolve(client));
        ws.on('error', reject);
    });

(async () => {
    const polite = await run({
        connect,
        graceMs: 5000,
        steps: (done) => [
            ['users', () => done.push('users')],
            ['database', () => done.push('database')],
        ],
    });
    assert.deepStrictEqual(polite.done, ['users', 'database', 'exit 0']);
    assert.strictEqual(polite.exits, 1);
    assert.strictEqual(polite.client.code, 1012);
    assert.ok(polite.tookMs < 2000, `took ${polite.tookMs} ms`);
    console.log('PASS: clients hear about the restart, everything is saved in order and the process ends once');

    const realError = console.error;
    console.error = () => {};
    const stubborn = await run({
        connect,
        closeSockets: () => {},
        graceMs: 300,
        steps: (done) => [
            ['users', () => { throw new Error('disk is full'); }],
            ['database', () => done.push('database')],
        ],
    });
    console.error = realError;
    assert.deepStrictEqual(stubborn.done, ['database', 'exit 0']);
    assert.ok(stubborn.tookMs >= 280 && stubborn.tookMs < 2000, `took ${stubborn.tookMs} ms`);
    stubborn.client.ws.terminate();
    console.log('PASS: a client that does not leave and a step that fails do not hold the restart');

    db.close();
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
    process.exit(0);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
