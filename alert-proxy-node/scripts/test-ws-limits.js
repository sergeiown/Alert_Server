// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-test-'));
process.env.CLIENT_KEY = 'test-key';
const WebSocket = require('ws');
const { attachWebSockets } = require('../src/ws');

const server = http.createServer((req, res) => res.end('ok'));
attachWebSockets(server);

function rawUpgrade(port, target) {
    return new Promise((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () => {
            socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
        });
        let text = '';
        socket.on('data', (chunk) => (text += chunk));
        socket.on('error', () => {});
        socket.on('close', () => resolve(text));
    });
}

server.listen(0, '127.0.0.1', async () => {
    try {
        const { port } = server.address();
        assert.match(await rawUpgrade(port, '//'), /^HTTP\/1\.1 400/);
        console.log('PASS: a malformed upgrade address is refused and the socket is closed');

        for (const route of ['/ws-merged', '/ws-neptun', '/ws-alerts-in-ua']) {
            const code = await new Promise((resolve, reject) => {
                const ws = new WebSocket(`ws://127.0.0.1:${port}${route}?k=test-key`, { headers: { 'X-Client-Key': 'test-key' } });
                ws.on('open', () => ws.send('x'.repeat(5000)));
                ws.on('close', resolve);
                ws.on('error', reject);
            });
            assert.strictEqual(code, 1009, route);
        }
        console.log('PASS: oversized client messages close the socket on every stream');
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
});
