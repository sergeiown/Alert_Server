// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const archive = require('./archive');
const trends = require('./trends');
const perfStats = require('./perfStats');
const sourceWatch = require('./sourceWatch');

const ALERTS_URL = 'https://neptun.in.ua/api/v1/alerts';
const { sanitizeThreat } = require('./neptunSanity');
const THREATS_URL = 'https://neptun.in.ua/api/v1/threats';
const STREAM_URL = 'wss://neptun.in.ua/api/v1/stream';
const ALERTS_POLL_MS = 30 * 1000;
const SNAPSHOT_POLL_MS = 60 * 1000;
const SNAPSHOT_POLL_NO_STREAM_MS = 15 * 1000;
const RECONNECT_BASE_MS = 5 * 1000;
const RECONNECT_MAX_MS = 60 * 1000;
const HEARTBEAT_TIMEOUT_MS = 45 * 1000;
const CONNECT_TIMEOUT_MS = 20 * 1000;
const WATCHDOG_INTERVAL_MS = 30 * 1000;
const FETCH_TIMEOUT_MS = 15 * 1000;
const EMPTY_SNAPSHOT_GUARD_MIN = 5;
const EMPTY_SNAPSHOT_STREAK_WINDOW_MS = 10 * 60 * 1000;
const WATCHDOG_IDLE_MS = RECONNECT_MAX_MS + CONNECT_TIMEOUT_MS + 10 * 1000;

const sockets = new Set();
const threatsById = new Map();

const state = {
    alertsBody: null,
    alertsFetchedAt: 0,
    alertsCounts: null,
    alertsError: null,
    streamConnected: false,
    streamSince: 0,
    lastMessageAt: 0,
    confirmedAt: 0,
    reconnectAttempts: 0,
    snapshotFetchedAt: 0,
    snapshotError: null,
    lastConnectAttemptAt: 0,
    emptySnapshotStreak: 0,
    emptySnapshotFirstAt: 0,
};

let stream = null;
let reconnectTimer = null;
let heartbeatTimer = null;
let connectTimer = null;
let snapshotTimer = null;
let snapshotBusy = false;

function log(message) {
    console.log(`[neptun] ${message}`);
}

const THREAT_MAX_AGE_MS = 3 * 60 * 60 * 1000;

function freshThreats() {
    const now = Date.now();
    return Array.from(threatsById.values()).filter((t) => {
        const updated = Date.parse(t.updatedAt || t.confirmedAt);
        return !Number.isFinite(updated) || now - updated <= THREAT_MAX_AGE_MS;
    });
}

function snapshotMessage() {
    return JSON.stringify({ type: 'snapshot', data: { threats: freshThreats() } });
}

function broadcast(raw) {
    sockets.forEach((ws) => {
        try {
            ws.send(raw);
        } catch (err) {}
    });
}

const CLIENT_HEARTBEAT_MS = 30 * 1000;

function getThreatsAgeMs() {
    return state.confirmedAt ? Date.now() - state.confirmedAt : null;
}

setInterval(() => {
    if (sockets.size) broadcast(JSON.stringify({ type: 'heartbeat', sourceAgeMs: getThreatsAgeMs() }));
}, CLIENT_HEARTBEAT_MS).unref();

function applySnapshot(threats) {
    if (!Array.isArray(threats)) {
        log('snapshot ignored: threats is not an array');
        return 'invalid';
    }
    const incoming = threats.filter((t) => t && t.id).map(sanitizeThreat);
    if (!incoming.length && threatsById.size >= EMPTY_SNAPSHOT_GUARD_MIN) {
        const now = Date.now();
        if (now - state.emptySnapshotFirstAt > EMPTY_SNAPSHOT_STREAK_WINDOW_MS) {
            state.emptySnapshotStreak = 0;
            state.emptySnapshotFirstAt = now;
        }
        state.emptySnapshotStreak += 1;
        if (state.emptySnapshotStreak < 2) {
            log(`empty snapshot ignored once (${threatsById.size} threats were on the map)`);
            return 'ignored';
        }
    }
    state.emptySnapshotStreak = 0;
    const incomingIds = new Set(incoming.map((t) => String(t.id)));
    const removedIds = [];
    threatsById.forEach((_, id) => {
        if (!incomingIds.has(String(id))) removedIds.push(id);
    });

    threatsById.clear();
    incoming.forEach((t) => threatsById.set(t.id, t));
    archive.recordThreats(incoming, removedIds);
    trends.recordThreatCount(threatsById.size);
    return 'applied';
}

function applyUpsert(raw) {
    if (!raw || !raw.id) return null;
    const threat = sanitizeThreat(raw);
    threatsById.set(threat.id, threat);
    archive.recordThreats([threat], []);
    trends.recordThreatCount(threatsById.size);
    return threat;
}

function applyRemove(id) {
    if (!id) return;
    threatsById.delete(id);
    archive.recordThreats([], [id]);
}

function resetHeartbeatWatch() {
    if (heartbeatTimer) clearTimeout(heartbeatTimer);
    heartbeatTimer = setTimeout(() => {
        log('stream silent, reconnecting');
        state.streamConnected = false;
        runSnapshotPoll();
        connect();
    }, HEARTBEAT_TIMEOUT_MS);
}

function scheduleReconnect() {
    if (reconnectTimer) return;
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** state.reconnectAttempts, RECONNECT_MAX_MS);
    state.reconnectAttempts += 1;
    reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
    }, delay);
}

function connect() {
    state.lastConnectAttemptAt = Date.now();
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
    }
    if (stream) {
        const old = stream;
        stream = null;
        try {
            old.close();
        } catch (err) {}
    }

    let ws;
    try {
        ws = new WebSocket(STREAM_URL);
    } catch (err) {
        log(`connect failed: ${err.message}`);
        scheduleReconnect();
        return;
    }
    stream = ws;

    connectTimer = setTimeout(() => {
        connectTimer = null;
        if (stream !== ws || state.streamConnected) return;
        log('connect timed out');
        stream = null;
        try {
            ws.close();
        } catch (err) {}
        scheduleReconnect();
    }, CONNECT_TIMEOUT_MS);

    ws.addEventListener('open', () => {
        if (connectTimer) {
            clearTimeout(connectTimer);
            connectTimer = null;
        }
        state.streamConnected = true;
        state.streamSince = Date.now();
        state.reconnectAttempts = 0;
        log('stream connected');
        resetHeartbeatWatch();
    });

    ws.addEventListener('message', (event) => {
        state.lastMessageAt = Date.now();
        resetHeartbeatWatch();

        let message;
        try {
            message = JSON.parse(event.data);
        } catch (err) {
            return;
        }
        state.confirmedAt = state.lastMessageAt;

        sourceWatch.observe('neptun-stream', () => ({ [message.type]: message.data ?? null }), message.type);
        try {
            perfStats.timed(`neptun: ${message.type}`, () => {
                if (message.type === 'snapshot') {
                    if (applySnapshot(message.data && message.data.threats) === 'applied') broadcast(snapshotMessage());
                } else if (message.type === 'upsert') {
                    const threat = applyUpsert(message.data);
                    broadcast(threat === message.data ? String(event.data) : JSON.stringify({ ...message, data: threat }));
                } else if (message.type === 'remove') {
                    applyRemove(message.data && message.data.id);
                    broadcast(String(event.data));
                }
            });
        } catch (err) {
            console.error('[neptun] message handling failed', err && err.stack ? err.stack : err);
        }
    });

    ws.addEventListener('close', () => {
        if (stream !== ws) return;
        if (heartbeatTimer) clearTimeout(heartbeatTimer);
        if (state.streamConnected) runSnapshotPoll();
        state.streamConnected = false;
        log('stream closed');
        scheduleReconnect();
    });

    ws.addEventListener('error', (event) => {
        log(`stream error: ${(event && event.message) || 'unknown'}`);
    });
}

function watchdog() {
    if (state.streamConnected || reconnectTimer) return;
    if (Date.now() - state.lastConnectAttemptAt < WATCHDOG_IDLE_MS) return;
    log('watchdog: no stream and no reconnect pending, reconnecting');
    connect();
}

function snapshotDiffers(threats) {
    if (!Array.isArray(threats)) return false;
    const incoming = threats.filter((t) => t && t.id);
    if (incoming.length !== threatsById.size) return true;
    return incoming.some((t) => {
        const known = threatsById.get(t.id);
        return !known || known.updatedAt !== t.updatedAt;
    });
}

async function pollSnapshot() {
    try {
        const response = await fetch(THREATS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        if (!response.ok) {
            state.snapshotError = { status: response.status };
            return;
        }
        const data = await response.json();
        sourceWatch.observe('neptun-threats', () => data);
        if (data && Array.isArray(data.threats)) state.confirmedAt = Date.now();
        if (data && Array.isArray(data.threats) && !snapshotDiffers(data.threats)) {
            state.snapshotError = null;
            return;
        }
        if (state.streamConnected) log('reconcile: stream list differs from the source, snapshot applied');
        const outcome = applySnapshot(data && data.threats);
        if (outcome === 'invalid') {
            state.snapshotError = { status: 0, message: 'unexpected snapshot shape' };
            return;
        }
        if (outcome === 'ignored') return;
        broadcast(snapshotMessage());
        if (!state.streamConnected) state.snapshotFetchedAt = Date.now();
        state.snapshotError = null;
    } catch (err) {
        state.snapshotError = { status: 0, message: err.message };
    }
}

const snapshotInterval = (streamConnected) => (streamConnected ? SNAPSHOT_POLL_MS : SNAPSHOT_POLL_NO_STREAM_MS);

async function runSnapshotPoll() {
    if (snapshotBusy) return;
    snapshotBusy = true;
    clearTimeout(snapshotTimer);
    try {
        await pollSnapshot();
    } finally {
        snapshotBusy = false;
        snapshotTimer = setTimeout(runSnapshotPoll, snapshotInterval(state.streamConnected));
    }
}

function validAlertsShape(parsed) {
    const lists = [parsed.oblasts, parsed.raions].filter((list) => list !== undefined && list !== null);
    return lists.length > 0 && lists.every(Array.isArray);
}

async function pollAlerts() {
    try {
        const response = await fetch(ALERTS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        if (!response.ok) {
            state.alertsError = { status: response.status };
            return;
        }
        const body = await response.text();
        const parsed = JSON.parse(body);
        sourceWatch.observe('neptun-alerts', () => parsed);
        if (!parsed || typeof parsed !== 'object' || !validAlertsShape(parsed)) {
            state.alertsError = { status: 0, message: 'unexpected alerts shape' };
            return;
        }
        state.alertsBody = body;
        state.alertsFetchedAt = Date.now();
        state.alertsCounts = {
            oblasts: Array.isArray(parsed.oblasts) ? parsed.oblasts.length : 0,
            raions: Array.isArray(parsed.raions) ? parsed.raions.length : 0,
        };
        state.alertsError = null;
    } catch (err) {
        state.alertsError = { status: 0, message: err.message };
    }
}

function loop(fn, intervalMs) {
    const run = async () => {
        try {
            await fn();
        } finally {
            setTimeout(run, intervalMs);
        }
    };
    run();
}

function start() {
    connect();
    setInterval(watchdog, WATCHDOG_INTERVAL_MS).unref();
    loop(pollAlerts, ALERTS_POLL_MS);
    runSnapshotPoll();
}

function acceptSocket(ws) {
    sockets.add(ws);
    try {
        ws.send(snapshotMessage());
    } catch (err) {}
}

function unregisterSocket(ws) {
    sockets.delete(ws);
}

function getAlertsResponse() {
    if (!state.alertsBody) {
        return {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ error: state.alertsError || { status: 0, message: 'no data yet' } }),
        };
    }
    return { status: 200, headers: { 'Content-Type': 'application/json' }, body: state.alertsBody };
}

function getAlertsSnapshot() {
    return { body: state.alertsBody, fetchedAt: state.alertsFetchedAt };
}

function getThreatsResponse() {
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threats: freshThreats() }),
    };
}

function getStatusInfo() {
    const now = Date.now();
    return {
        stream: {
            connected: state.streamConnected,
            connectedForMs: state.streamConnected ? now - state.streamSince : null,
            lastMessageAgeMs: state.lastMessageAt ? now - state.lastMessageAt : null,
            reconnectAttempts: state.reconnectAttempts,
        },
        threats: { active: threatsById.size, ageMs: getThreatsAgeMs(), snapshotError: state.snapshotError },
        alerts: {
            cacheAgeMs: state.alertsFetchedAt ? now - state.alertsFetchedAt : null,
            counts: state.alertsCounts,
            currentError: state.alertsError,
        },
        clients: sockets.size,
    };
}

module.exports = {
    start,
    acceptSocket,
    unregisterSocket,
    socketCount: () => sockets.size,
    getAlertsResponse,
    getAlertsSnapshot,
    getThreatsResponse,
    getThreatsAgeMs,
    getStatusInfo,
};
