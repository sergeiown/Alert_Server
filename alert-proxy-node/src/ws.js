// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { WebSocketServer } = require('ws');
const { clientIpOf } = require('./clientIp');
const gateway = require('./gateway');
const neptun = require('./neptun');
const merge = require('./merge');
const users = require('./users');
const ratelimit = require('./ratelimit');
const publicApi = require('./publicApi');
const webstats = require('./webstats');
const config = require('./config');
const lib = require('./lib');
const online = require('./online');
const { checkClientKey } = require('./auth');

const MAX_PAYLOAD_BYTES = 1024;
const RESTART_CODE = 1012;

function attachWebSockets(server) {
    const activeWss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
    const neptunWss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
    const mergedWss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
    const publicWss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });

    activeWss.on('connection', (ws) => {
        gateway.acceptActiveSocket(ws);
        ws.on('close', () => gateway.unregisterSocket('active', ws));
        ws.on('error', () => {});
        ws.on('message', () => {});
    });

    mergedWss.on('connection', (ws) => {
        merge.acceptSocket(ws);
        ws.on('close', () => gateway.unregisterSocket('merged', ws));
        ws.on('error', () => {});
        ws.on('message', () => {});
    });

    neptunWss.on('connection', (ws) => {
        neptun.acceptSocket(ws);
        ws.on('close', () => neptun.unregisterSocket(ws));
        ws.on('error', () => {});
        ws.on('message', () => {});
    });

    publicWss.on('connection', (ws) => {
        publicApi.acceptSocket(ws);
        ws.on('close', () => publicApi.unregisterSocket(ws));
        ws.on('error', () => {});
        ws.on('message', () => {});
    });

    server.on('upgrade', (request, socket, head) => {
        let url;
        try {
            url = new URL(request.url, 'http://localhost');
        } catch (err) {
            socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
            socket.destroy();
            return;
        }

        if (url.pathname === '/public/ws') {
            const publicIp = clientIpOf(request);

            if (!config.PUBLIC_API_ENABLED || !publicApi.originAllowed(request.headers.origin)) {
                socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
                socket.destroy();
                return;
            }
            if (!publicApi.canAcceptSocket() || !ratelimit.openPublicSocket(publicIp)) {
                socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
                socket.destroy();
                return;
            }
            socket.once('close', () => ratelimit.closePublicSocket(publicIp));
            webstats.recordVisitor(publicIp, url.searchParams.get('l'));
            publicWss.handleUpgrade(request, socket, head, (ws) => publicWss.emit('connection', ws, request));
            return;
        }

        if (!checkClientKey(url, request.headers)) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
            socket.destroy();
            return;
        }

        const ip = clientIpOf(request);

        if (!ratelimit.openSocket(ip)) {
            socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
            socket.destroy();
            return;
        }
        socket.once('close', () => ratelimit.closeSocket(ip));
        const clientId = request.headers['x-client-id'] || url.searchParams.get('id');
        const rawVersion = url.searchParams.get('v') || request.headers['x-client-version'];
        const clientVersion = rawVersion && /^[0-9A-Za-z._-]{1,20}$/.test(rawVersion) ? rawVersion : null;
        lib.hashClientIdentity(ip, clientId)
            .then((hashed) => {
                if (socket.destroyed) return;
                socket.once('close', online.open(hashed, clientVersion));
            })
            .catch(() => {});
        users
            .recordRequest(ip, `ws:${url.pathname}`, url.searchParams.get('v'), request.headers['x-client-id'] || url.searchParams.get('id'))
            .then(() => users.notePeak(gateway.totalConnections() + 1))
            .catch(() => {});

        if (url.pathname === '/ws-neptun') {
            neptunWss.handleUpgrade(request, socket, head, (ws) => neptunWss.emit('connection', ws, request));
            return;
        }

        if (url.pathname === '/ws-merged') {
            mergedWss.handleUpgrade(request, socket, head, (ws) => mergedWss.emit('connection', ws, request));
            return;
        }

        if (url.pathname === '/ws-alerts-in-ua') {
            activeWss.handleUpgrade(request, socket, head, (ws) => activeWss.emit('connection', ws, request));
            return;
        }

        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
    });

    return {
        closeAll: () => [activeWss, neptunWss, mergedWss, publicWss].forEach((wss) => wss.clients.forEach((ws) => ws.close(RESTART_CODE, 'restart'))),
    };
}

module.exports = { attachWebSockets };
