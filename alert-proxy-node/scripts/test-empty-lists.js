// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mock } = require('node:test');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-lists-'));
process.env.ALERTS_TOKEN = 'token';
process.env.UKRAINEALARM_TOKEN = 'token';

mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 25, 10, 0, 0) });
const store = require('../src/store');
const archive = require('../src/archive');
const gateway = require('../src/gateway');

console.warn = () => {};

const UIDS = ['4', '8', '9', '10', '11', '12', '13', '14'];
const startedAt = new Date().toISOString();
const listOf = (uids) => JSON.stringify({ alerts: uids.map((uid) => ({ id: Number(uid), location_uid: uid, location_title: uid, location_oblast: 'x', alert_type: 'air_raid', started_at: startedAt })) });
const regionsOf = (uids) => uids.map((uid) => ({ regionId: uid, regionName: uid, activeAlerts: [{ type: 'AIR', lastUpdate: startedAt, activeAlertLevels: [] }] }));

let answer = null;
globalThis.fetch = async () => {
    if (answer instanceof Error) throw answer;
    return answer();
};
const ok = (body) => () => new Response(body, { status: 200 });

async function poll(reply) {
    answer = reply;
    mock.timers.tick(12 * 1000);
    await gateway.ensureActiveCacheFresh({ force: true });
}
const shown = async () => {
    const { status, headers, body } = await gateway.getActive();
    return { status, error: (headers && headers['X-Origin-Error-Status']) || null, count: status === 200 ? JSON.parse(body).alerts.length : null };
};
const setUkraineAlarm = (uids) => store.put('ukraineAlarmState', { lastFetchAt: Date.now(), lastFullFetchAt: Date.now(), lastActionIndex: null, latestAlerts: regionsOf(uids), observations: [] });

async function check(name, fn) {
    await fn();
    console.log(`PASS: ${name}`);
}

(async () => {
    await check('an empty first answer after a restart does not close the alerts of the archive', async () => {
        archive.recordActiveAlerts(JSON.parse(listOf(UIDS)).alerts);
        await poll(ok(listOf([])));
        assert.strictEqual((await shown()).status, 502);
        assert.strictEqual(archive.openAlertCount(), UIDS.length);
    });

    await check('a short run of empty answers keeps the alerts and is shown as a source error', async () => {
        await poll(ok(listOf(UIDS)));
        assert.deepStrictEqual(await shown(), { status: 200, error: null, count: UIDS.length });
        for (let i = 0; i < 4; i++) await poll(ok(listOf([])));
        assert.deepStrictEqual(await shown(), { status: 200, error: '502', count: UIDS.length });
        assert.strictEqual(archive.openAlertCount(), UIDS.length);
        await poll(() => new Response(null, { status: 304 }));
        assert.deepStrictEqual(await shown(), { status: 200, error: null, count: UIDS.length });
        for (let i = 0; i < 4; i++) await poll(ok(listOf([])));
        assert.strictEqual((await shown()).count, UIDS.length);
    });

    await check('empty answers are not believed while the other source shows alerts, and are once it is quiet', async () => {
        setUkraineAlarm(UIDS);
        for (let i = 0; i < 10; i++) await poll(ok(listOf([])));
        assert.strictEqual((await shown()).count, UIDS.length);
        setUkraineAlarm(['16']);
        await poll(ok(listOf([])));
        assert.deepStrictEqual(await shown(), { status: 200, error: null, count: 0 });
        assert.strictEqual(archive.openAlertCount(), 0);
    });

    await check('an empty UkraineAlarm snapshot waits for the second one', async () => {
        const regions = () => store.get('ukraineAlarmState').latestAlerts.length;
        const snapshot = async (uids) => {
            mock.timers.tick(70 * 1000);
            answer = ok(JSON.stringify(regionsOf(uids)));
            await gateway.pollUkraineAlarmIfDue({ force: true });
        };
        await snapshot(UIDS);
        assert.strictEqual(regions(), UIDS.length);
        await snapshot([]);
        assert.strictEqual(regions(), UIDS.length);
        await snapshot([]);
        assert.strictEqual(regions(), 0);
    });

    await check('a history request that hangs gives an error instead of waiting forever', async () => {
        answer = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
        const history = await gateway.getHistory('16');
        assert.deepStrictEqual([history.status, history.body], [504, 'alerts.in.ua did not answer within 20 s']);
        const statuses = await gateway.getRegionStatuses();
        assert.strictEqual(statuses.status, 504);
    });

    mock.timers.reset();
    store.db.close();
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
    process.exit(0);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
