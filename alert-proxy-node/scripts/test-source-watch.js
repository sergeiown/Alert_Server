// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { mock } = require('node:test');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'source-watch-'));

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 25, 0, 0, 0) });
const wait = (ms) => mock.timers.tick(ms);

const store = require('../src/store');
const sourceWatch = require('../src/sourceWatch');

const realLog = console.log;
const lines = [];
console.log = (line, ...rest) => (String(line).startsWith('[sources]') ? lines.push(line) : realLog(line, ...rest));

async function check(name, fn) {
    await fn();
    realLog(`PASS: ${name}`);
}

const alert = (extra = {}) => ({ id: 1, location_uid: '16', location_title: 'Луганська область', alert_type: 'air_raid', started_at: '2026-12-25T00:00:00Z', alert_level: 'red', ...extra });
const show = (...alerts) => {
    wait(MINUTE_MS);
    sourceWatch.observe('alertsinua', () => ({ alerts }));
};
const newsOf = (source) => sourceWatch.getReport().news.filter((item) => item.source === source);
const reportOf = (name) => sourceWatch.getReport().sources.find((source) => source.name === name);

const pages = {
    'https://neptun.in.ua/sdk/build-manifest.json': '{"sources":{"contract.ts":"aaaaaaaaaaaaaaaaaaaa","client.ts":"1"}}',
    'https://neptun.in.ua/api-terms': '<h1>Умови</h1><p>Оновлено: 9 липня 2026</p>',
    'https://devs.alerts.in.ua/': '<p>12 запитів на хвилину</p>',
    'https://pypi.org/pypi/alerts-in-ua/json': '{"info":{"version":"0.4.0"}}',
    'https://docs.google.com/spreadsheets/d/1XnTOzcPHd1LZUrarR1Fk43FUyl8Ae6a6M7pcwDRjNdA/export?format=csv': 'UID,Назва\n16,Луганська область\n31,м. Київ\n',
};
let requests = [];
globalThis.fetch = async (url) => {
    requests.push(url);
    return pages[url] === undefined ? new Response('gone', { status: 404 }) : new Response(pages[url]);
};
let regions = '{"states":[{"regionId":"0","regionName":"Тестовий регіон"},{"regionId":"9999","regionName":"Автономна Республіка Крим"},{"regionId":"16","regionName":"Луганська область"}]}';
const daily = () => sourceWatch.runDailyIfDue({ ukraineAlarmRegions: async () => regions });
const pageOf = (name) => sourceWatch.getReport().pages.find((page) => page.name === name);
const kyivHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
const waitForHour = (hour) => {
    do wait(60 * MINUTE_MS);
    while (kyivHour() !== hour);
};

(async () => {
    await check('the first week only learns', () => {
        show(alert());
        show(alert({ speed: 5 }), alert({ alert_level: 'purple' }));
        assert.deepStrictEqual(sourceWatch.getReport().news, []);
        assert.strictEqual(reportOf('alertsinua').samples, 2);
        assert.ok(reportOf('alertsinua').learningUntil > Date.now());
    });

    await check('one source is studied at most once a minute', () => {
        sourceWatch.observe('alertsinua', () => assert.fail('too early'));
        assert.strictEqual(reportOf('alertsinua').samples, 2);
    });

    await check('after the week a new thing is reported once and stays until it is accepted', () => {
        wait(7 * DAY_MS);
        show(alert());
        assert.strictEqual(reportOf('alertsinua').learningUntil, null);
        assert.deepStrictEqual(sourceWatch.getSummary(), { news: 0, broken: [] });

        show(alert({ course: 'west' }));
        show(alert({ course: 'west' }));
        show(alert({ alert_level: 'orange' }));
        const news = newsOf('alertsinua');
        assert.deepStrictEqual(news.map(({ kind, path, value }) => [kind, path, value]).sort(), [
            ['field', 'alerts[].course', 'string'],
            ['value', 'alerts[].alert_level', 'orange'],
        ]);
        assert.strictEqual(lines.length, 2);
        assert.strictEqual(sourceWatch.getSummary().news, 2);

        assert.strictEqual(sourceWatch.accept({ ids: [news[0].id] }), true);
        assert.deepStrictEqual(newsOf('alertsinua').map((item) => item.id), [news[1].id]);
        assert.strictEqual(sourceWatch.accept({}), false);
        assert.strictEqual(sourceWatch.accept({ all: true }), true);
        show(alert({ course: 'west', alert_level: 'orange' }));
        assert.deepStrictEqual(sourceWatch.getReport().news, []);
    });

    await check('a missing required field counts as a broken contract after three answers in a row', () => {
        const broken = { ...alert(), started_at: undefined };
        delete broken.started_at;
        const contract = () => sourceWatch.getSummary().broken;
        show(broken);
        show(broken);
        assert.deepStrictEqual(contract(), []);
        show(alert());
        show(broken);
        show(broken);
        show(broken);
        assert.deepStrictEqual(contract(), [{ name: 'alertsinua', official: true, path: 'alerts[].started_at', problem: 'missing' }]);
        assert.ok(reportOf('alertsinua').brokenSince);
        show(alert());
        assert.deepStrictEqual(contract(), []);
        assert.strictEqual(reportOf('alertsinua').brokenSince, null);
        assert.deepStrictEqual(newsOf('alertsinua').map(({ kind, path, value }) => [kind, path, value]), [['missing', 'alerts[].started_at', '1/1']]);
        sourceWatch.accept({ all: true });
    });

    await check('an answer that cannot be read never breaks the data path', () => {
        for (let i = 0; i < 3; i++) {
            wait(MINUTE_MS);
            assert.doesNotThrow(() => sourceWatch.observe('neptun-threats', () => JSON.parse('<html>')));
        }
        assert.deepStrictEqual(sourceWatch.getSummary().broken, [{ name: 'neptun-threats', official: false, path: '', problem: 'unreadable' }]);
        wait(MINUTE_MS);
        sourceWatch.observe('neptun-threats', () => ({ threats: [] }));
        assert.doesNotThrow(() => sourceWatch.observe('unknown-source', () => ({ a: 1 })));
    });

    await check('signatures of webhooks are never kept', () => {
        const headers = { 'x-webhook-key-id': 'key-1', 'x-webhook-signature': 'secret-signature', 'x-webhook-timestamp': '1766624400' };
        sourceWatch.observe('ukrainealarm-webhook', () => ({ headers, body: { regionId: 16, alarmType: 'AIR', createdAt: '2026-12-25T01:00:00Z', activeAlertLevels: [] } }));
        sourceWatch.save();
        const kept = JSON.stringify([store.get('sourceWatchShapes'), sourceWatch.getReport()]);
        assert.ok(kept.includes('key-1'));
        assert.ok(!kept.includes('secret-signature') && !kept.includes('1766624400'));
    });

    await check('pages are read at once, then once a day after five in the morning', async () => {
        waitForHour(12);
        await daily();
        assert.strictEqual(requests.length, 5);
        assert.deepStrictEqual(sourceWatch.getReport().news, []);
        assert.deepStrictEqual(sourceWatch.getReport().pages.map((page) => page.error), [null, null, null, null, null, null]);
        assert.deepStrictEqual(pageOf('ukrainealarm-regions').unknown, []);

        requests = [];
        await daily();
        assert.deepStrictEqual(requests, []);
        waitForHour(4);
        await daily();
        assert.deepStrictEqual(requests, []);
        waitForHour(5);
        await daily();
        assert.strictEqual(requests.length, 5);
    });

    await check('a changed page shows what was added and removed', async () => {
        pages['https://neptun.in.ua/api-terms'] = '<h1>Умови</h1><p>Оновлено: 1 січня 2027</p>';
        regions = regions.replace(']}', ',{"regionId":"77777","regionName":"Нова громада"}]}');
        wait(DAY_MS);
        await daily();
        const [terms] = newsOf('neptun-terms');
        assert.deepStrictEqual([terms.kind, terms.details.added, terms.details.removed], ['page', ['Оновлено: 1 січня 2027'], ['Оновлено: 9 липня 2026']]);
        assert.deepStrictEqual(newsOf('ukrainealarm-regions')[0].details.added, ['77777 Нова громада']);
        assert.deepStrictEqual(pageOf('ukrainealarm-regions').unknown, ['77777 Нова громада']);
        assert.strictEqual(sourceWatch.getSummary().news, 2);
        assert.ok(pageOf('neptun-terms').changedAt);
    });

    await check('a page that cannot be read keeps the last text and is tried again within the day', async () => {
        const url = 'https://devs.alerts.in.ua/';
        const text = pages[url];
        delete pages[url];
        wait(DAY_MS);
        await daily();
        assert.strictEqual(pageOf('alertsinua-docs').error, 'HTTP 404');
        assert.strictEqual(pageOf('alertsinua-docs').lineCount, 1);
        pages[url] = text;
        requests = [];
        wait(60 * MINUTE_MS);
        await daily();
        assert.deepStrictEqual(requests, [url]);
        assert.strictEqual(pageOf('alertsinua-docs').error, null);
        assert.deepStrictEqual(newsOf('alertsinua-docs'), []);
    });

    mock.timers.reset();
    store.db.close();
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
    process.exit(0);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
