// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { evaluate, memoryUsedPercent } = require('../src/health');

function check(name, fn) {
    fn();
    console.log(`PASS: ${name}`);
}

const GB = 1024 * 1024 * 1024;

function healthyStatus() {
    return {
        active: { currentError: null, cacheAgeMs: 1000, percentOfSoftLimit: 10 },
        ukraineAlarm: { snapshotAgeMs: 1000, webhook: null },
        merged: null,
        neptun: { stream: { connected: true, lastMessageAgeMs: 1000 }, alerts: { currentError: null, cacheAgeMs: 1000 } },
        occupied: { cacheAgeMs: 1000, dataAgeDays: 0, date: '20261128' },
        kyiv: { configured: true, source: 'primary', reserveForSec: null, error: null, sourceStale: false, health: 'ok' },
        system: {
            cpuAveragePercent: 10,
            memory: { totalBytes: 2 * GB, usedPercent: 95 },
            resources: { availableBytes: 1.2 * GB },
            disk: { usedPercent: 40 },
            idleRisk: null,
            process: null,
            resourceWarnings: [],
        },
        backup: { ageMs: 1000 },
    };
}

const flags = { alertsConfigured: true, ukraineAlarmConfigured: true };
const codes = (issues) => issues.map((issue) => issue.code).sort();

check('a healthy server has no issues and memory counts available bytes, not free bytes', () => {
    const status = healthyStatus();
    assert.deepStrictEqual(evaluate(status, flags), []);
    assert.strictEqual(memoryUsedPercent(status.system), 40);
});

check('a missing disk reading does not break the status', () => {
    const status = healthyStatus();
    status.system.disk = null;
    assert.doesNotThrow(() => evaluate(status, flags));
    assert.deepStrictEqual(evaluate(status, flags), []);
});

check('memory falls back to the plain used percent without meminfo', () => {
    const status = healthyStatus();
    status.system.resources = { availableBytes: null };
    const issue = evaluate(status, flags).find((i) => i.code === 'memory');
    assert.strictEqual(issue.level, 'crit');
    assert.strictEqual(issue.data.percent, 95);
});

check('a lost Neptun stream is only a note while plain requests keep the threats fresh', () => {
    const status = healthyStatus();
    status.neptun.stream = { connected: false, lastMessageAgeMs: 10 * 60 * 1000 };
    status.neptun.threats = { ageMs: 20 * 1000 };
    assert.deepStrictEqual(evaluate(status, flags).map((i) => [i.code, i.level]), [['neptun-stream', 'info']]);
    status.neptun.threats.ageMs = 4 * 60 * 1000;
    const issue = evaluate(status, flags).find((i) => i.code === 'neptun-threats');
    assert.strictEqual(issue.level, 'warn');
    assert.strictEqual(issue.data.minutes, 4);
});

check('the Kyiv reserve is a warning first and critical after 15 minutes', () => {
    const status = healthyStatus();
    status.kyiv = { configured: true, source: 'reserve', reserveForSec: 120, error: 'HTTP 500', sourceStale: false, health: null };
    const early = evaluate(status, flags).find((i) => i.code === 'kyiv-reserve');
    assert.strictEqual(early.level, 'warn');
    assert.strictEqual(early.data.minutes, 2);
    assert.strictEqual(early.data.error, 'HTTP 500');
    status.kyiv.reserveForSec = 16 * 60;
    assert.strictEqual(evaluate(status, flags).find((i) => i.code === 'kyiv-reserve').level, 'crit');
    status.kyiv = { configured: false, source: 'reserve', reserveForSec: 9999 };
    assert.deepStrictEqual(evaluate(status, flags).map((i) => [i.level, i.code]), [['info', 'kyiv-no-source']]);
});

check('resource warnings become health issues without doubling the memory one', () => {
    const status = healthyStatus();
    status.system.resourceWarnings = [
        { key: 'swap', value: 600, limit: 500 },
        { key: 'oom', value: 1, limit: 0 },
        { key: 'memory', value: 100, limit: 300 },
    ];
    assert.deepStrictEqual(codes(evaluate(status, flags)), ['resource-memory', 'resource-oom', 'resource-swap']);
    status.system.resources.availableBytes = 0.1 * GB;
    assert.deepStrictEqual(codes(evaluate(status, flags)), ['memory', 'resource-oom', 'resource-swap']);
});

check('a changed answer format is critical for the official sources and a warning for the others', () => {
    const status = healthyStatus();
    status.sources = { news: 3, broken: [] };
    assert.deepStrictEqual(evaluate(status, flags), []);
    status.sources.broken = [{ name: 'neptun-threats', official: false, path: 'threats[].id', problem: 'missing' }];
    const [issue] = evaluate(status, flags);
    assert.deepStrictEqual([issue.level, issue.code], ['warn', 'source-contract']);
    assert.match(issue.message, /neptun-threats \(threats\[\]\.id\)/);
    status.sources.broken.push({ name: 'ukrainealarm', official: true, path: '', problem: 'type' });
    assert.strictEqual(evaluate(status, flags)[0].level, 'crit');
});

check('the weather, outage and official message sources are reported only after a long silence', () => {
    const status = healthyStatus();
    const fine = { okAgeMs: 1000, failingMs: null, error: null };
    const failing = (minutes) => ({ okAgeMs: null, failingMs: minutes * 60000, error: 'status 500' });
    status.weather = { warnings: failing(30), conditions: fine };
    status.outages = { sources: [{ name: 'A', ...failing(170) }, { name: 'B', ...fine }] };
    status.authorities = { messages: 0, sources: [{ name: 'c', ...fine }] };
    assert.deepStrictEqual(evaluate(status, flags), []);
    status.weather = { warnings: failing(61), conditions: failing(61) };
    status.outages.sources[0] = { name: 'A', ...failing(181) };
    const issues = evaluate(status, flags);
    assert.deepStrictEqual(codes(issues), ['outages', 'weather-conditions', 'weather-warnings']);
    assert.ok(issues.every((issue) => issue.level === 'warn'));
    assert.deepStrictEqual(issues.find((issue) => issue.code === 'outages').data, { names: ['A'] });
});

check('a merged stream that stopped recalculating is critical even with fresh sources', () => {
    const status = healthyStatus();
    status.merged = { ready: true, computedAgeMs: 900, sources: { ia: { state: 'ok' }, ua: { state: 'ok' }, np: { state: 'ok' } } };
    assert.deepStrictEqual(codes(evaluate(status, flags)), []);
    status.merged.computedAgeMs = 60000;
    assert.deepStrictEqual(codes(evaluate(status, flags)), ['merged-stuck']);
});
