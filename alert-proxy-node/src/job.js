// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const config = require('./config');
const gateway = require('./gateway');
const neptun = require('./neptun');
const kyivTracks = require('./kyivTracks');
const backup = require('./backup');
const archive = require('./archive');
const users = require('./users');
const geoip = require('./geoip');
const publicApi = require('./publicApi');
const webstats = require('./webstats');
const trends = require('./trends');
const occupied = require('./occupied');
const weather = require('./weather');
const outages = require('./outages');
const authorities = require('./authorities');
const lib = require('./lib');
const logbook = require('./logbook');
const merge = require('./merge');
const sourceWatch = require('./sourceWatch');

const TICK_INTERVAL_MS = 5 * 60 * 1000;

function causeOf(err) {
    const cause = err && err.cause;
    if (!cause) return '';
    return ` | cause: ${cause.code || cause.name}${cause.message ? `: ${cause.message}` : ''}`;
}

function logError(label, err) {
    console.error(`[job:${label}]`, `${err && err.stack ? err.stack : err}${causeOf(err)}`);
}

async function tick() {
    try {
        await gateway.refreshOneOblastForToday();
    } catch (err) {
        logError('oblast-refresh', err);
    }
}

const UKRAINEALARM_SNAPSHOT_CHECK_MS = 15 * 1000;

async function ukraineAlarmSnapshotLoop() {
    for (;;) {
        try {
            await gateway.pollUkraineAlarmIfDue({ minGapMs: gateway.ukraineAlarmSnapshotGapMs() });
            await gateway.maybeReregisterUkraineAlarmWebhook();
        } catch (err) {
            logError('ukrainealarm-poll', err);
        } finally {
            await new Promise((resolve) => setTimeout(resolve, UKRAINEALARM_SNAPSHOT_CHECK_MS));
        }
    }
}

async function activeLoop() {
    for (;;) {
        try {
            if (config.ALERTS_TOKEN) await gateway.ensureActiveCacheFresh({ force: true });
        } catch (err) {
            logError('alertsinua-active', err);
        } finally {
            await new Promise((resolve) => setTimeout(resolve, gateway.ACTIVE_POLL_INTERVAL_MS));
        }
    }
}

async function loop() {
    for (;;) {
        try {
            await tick();
        } finally {
            await new Promise((resolve) => setTimeout(resolve, TICK_INTERVAL_MS));
        }
    }
}

const BACKFILL_REPEAT_MS = 6 * 60 * 60 * 1000;

async function historyBackfillLoop() {
    for (;;) {
        if (config.ALERTS_TOKEN) {
            let failures = 0;
            for (const uid of lib.ALL_OBLAST_UIDS) {
                try {
                    const response = await gateway.getHistory(String(uid));
                    if (response.status !== 200) failures++;
                } catch (err) {
                    failures++;
                    logError('history-backfill', err);
                }
            }
            if (failures === 0) trends.markBackfillDone();
            console.log(`[backfill] pass finished, failures: ${failures}`);
        }
        await new Promise((resolve) => setTimeout(resolve, BACKFILL_REPEAT_MS));
    }
}

const MAINTENANCE_STEPS = [
    ['backup', () => backup.runBackupIfDue()],
    ['archive', () => archive.pruneOld()],
    ['users', () => users.prune()],
    ['webstats', () => webstats.prune()],
    ['logbook', () => logbook.prune()],
    ['source-watch', () => sourceWatch.runDailyIfDue({ ukraineAlarmRegions: gateway.readUkraineAlarmRegions })],
];

async function maintenanceLoop() {
    for (;;) {
        for (const [label, step] of MAINTENANCE_STEPS) {
            try {
                await step();
            } catch (err) {
                logError(`maintenance-${label}`, err);
            }
        }
        await new Promise((resolve) => setTimeout(resolve, 60 * 60 * 1000));
    }
}

async function healthLoop() {
    for (;;) {
        try {
            gateway.checkHealth();
        } catch (err) {
            logError('health', err);
        }
        await new Promise((resolve) => setTimeout(resolve, 60 * 1000));
    }
}

function startRecurringJob() {
    loop();
    activeLoop();
    ukraineAlarmSnapshotLoop();
    neptun.start();
    kyivTracks.start();
    merge.start();
    occupied.start();
    weather.start();
    outages.start();
    authorities.start();
    geoip.start();
    publicApi.start();
    historyBackfillLoop();
    maintenanceLoop();
    healthLoop();
}

module.exports = { startRecurringJob };
