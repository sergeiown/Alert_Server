// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert/strict');
const http = require('node:http');

const sample = {
    updatedAt: new Date().toISOString(),
    stale: false,
    health: { level: 'ok', reasons: [] },
    published: [
        {
            id: 'trk_1',
            ref: 'r_1',
            type: 'uav',
            locality: 'Бровари',
            lat: 50.51,
            lon: 30.79,
            lifecycle: 'confirmed',
            sourceCount: 3,
            sourceChannels: ['a', 'b', 'c'],
            privateNotes: [{ text: 'secret text' }],
            explanationShort: 'x',
            fixes: [{ t: '2026-11-28T10:00:00Z', lat: 50.5, lon: 30.8, uncertaintyKm: 2, extra: 1 }],
            motion: { speedKmh: 160, headingDeg: 240, state: 'moving' },
            category: { key: 'shahed', label: 'Шахед', family: 'drone', color: '#f80', model: null, flags: [] },
            doubt: { reason: 'text', quietMinutes: 7 },
        },
    ],
    warnings: [{ type: 'missile', origin: 'Брянськ', firstAt: 1, lastAt: 2, channels: ['a'], namedBy: ['a'], text: 'raw', sourceCount: 2 }],
    lostIds: ['trk_0'],
};
const feed = { items: [{ id: 'n_1', at: '2026-11-28T10:00:00Z', kind: 'active', state: 'confirmed', category: 'shahed', place: { locality: 'Бровари' }, text: 'raw text', channels: ['a'] }] };

let mode = 'ok';
const server = http.createServer((req, res) => {
    if (mode === 'down') {
        res.writeHead(500);
        res.end();
        return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    if (req.url === '/tracks') res.end(JSON.stringify(mode === 'stale' ? { ...sample, stale: true } : sample));
    else res.end(JSON.stringify(feed));
});

server.listen(0, '127.0.0.1', async () => {
    process.env.KYIV_SOURCE_URL = `http://127.0.0.1:${server.address().port}`;
    const kyiv = require('../src/kyivTracks');
    kyiv.start();
    await new Promise((resolve) => setTimeout(resolve, 400));

    const body = JSON.parse(kyiv.getResponse().body);
    assert.equal(body.source, 'primary');
    assert.equal(kyiv.getStatusInfo().configured, true);
    assert.equal(kyiv.getStatusInfo().reserveForSec, null);
    assert.equal(body.tracks.length, 1);
    const track = body.tracks[0];
    assert.equal(track.sourceChannels, undefined);
    assert.equal(track.privateNotes, undefined);
    assert.equal(track.explanationShort, undefined);
    assert.equal(track.category.label, undefined);
    assert.equal(track.category.key, 'shahed');
    assert.deepEqual(Object.keys(track.fixes[0]).sort(), ['lat', 'lon', 't', 'uncertaintyKm']);
    assert.deepEqual(track.doubt, { quietMinutes: 7 });
    assert.deepEqual(Object.keys(body.warnings[0]).sort(), ['firstAt', 'lastAt', 'origin', 'sourceCount', 'type']);
    assert.equal(body.feed[0].text, undefined);
    assert.equal(body.feed[0].channels, undefined);
    assert.deepEqual(body.lostIds, ['trk_0']);
    assert.equal(JSON.stringify(body).includes('secret'), false);

    mode = 'stale';
    kyiv._state.fetchedAt = 0;
    await new Promise((resolve) => setTimeout(resolve, 5600));
    const stale = JSON.parse(kyiv.getResponse().body);
    assert.equal(stale.source, 'reserve');
    assert.equal(stale.tracks.length, 0);

    mode = 'down';
    kyiv._state.fetchedAt = Date.now() - 120 * 1000;
    kyiv._rebuild();
    assert.equal(JSON.parse(kyiv.getResponse().body).source, 'reserve');
    assert.equal(kyiv.getStatusInfo().source, 'reserve');
    kyiv._state.reserveSince = Date.now() - 20 * 60 * 1000;
    assert.ok(kyiv.getStatusInfo().reserveForSec >= 20 * 60);

    const at = (hhmm) => `2026-11-29T${hhmm}:00.000Z`;
    const from = Date.parse(at('00:00'));
    const to = Date.parse(at('12:00'));
    const records = [
        { kind: 'published', firstFix: at('04:00'), closedAt: at('04:20') },
        { kind: 'published', firstFix: at('04:10'), closedAt: at('04:30') },
        { kind: 'published', firstFix: at('04:15'), closedAt: at('04:16') },
        { kind: 'published', firstFix: at('04:30'), closedAt: at('04:40') },
        { kind: 'internal', firstFix: at('04:05'), closedAt: at('04:50') },
        { kind: 'published', firstFix: '2026-11-28T20:00:00.000Z', closedAt: '2026-11-28T21:00:00.000Z' },
        { kind: 'published', firstFix: 'bad', closedAt: at('05:00') },
    ];
    assert.equal(kyiv._peakFromHistory(records, from, to), 3);
    assert.equal(kyiv._peakFromHistory([], from, to), 0);
    const start = kyiv._kyivDayStartMs(Date.parse('2026-11-29T09:45:30.250Z'));
    assert.equal(new Date(start).toISOString(), '2026-11-28T22:00:00.000Z');

    const { kyivZoneAlertCount } = require('../src/regions');
    assert.equal(kyivZoneAlertCount({ oblasts: [], raions: [] }), 0);
    assert.equal(kyivZoneAlertCount({ oblasts: [{ name: 'м. Київ' }], raions: [] }), 1);
    assert.equal(kyivZoneAlertCount({ oblasts: [{ name: 'м. Київ' }], raions: [{ name: 'Бучанський район' }, { name: 'Білоцерківський район' }, { name: 'Ніжинський район' }] }), 2);
    assert.equal(kyivZoneAlertCount({ oblasts: [{ name: 'Київська область' }], raions: [] }), 6);
    assert.equal(kyivZoneAlertCount({ oblasts: [{ name: 'Київська область' }, { name: 'м. Київ' }], raions: [{ name: 'Броварський район' }] }), 7);

    const { kyivZonePeakFromArchive } = require('../src/trends');
    const dayFrom = Date.parse('2026-11-28T22:00:00.000Z');
    const dayNow = Date.parse('2026-11-29T10:00:00.000Z');
    const row = (title, start, end) => ({ location_title: title, started_at: start, finished_at: end });
    const night = [
        row('Вишгородський район', '2026-11-28T20:00:00.000Z', '2026-11-28T23:00:00.000Z'),
        row('Бориспільський район', '2026-11-29T04:20:00.000Z', '2026-11-29T05:05:00.000Z'),
        row('м. Київ', '2026-11-29T04:27:00.000Z', '2026-11-29T05:13:00.000Z'),
        row('Бучанський район', '2026-11-29T04:27:10.000Z', '2026-11-29T05:24:00.000Z'),
        row('Бучанський район', '2026-11-29T04:30:00.000Z', '2026-11-29T05:00:00.000Z'),
        row('Білоцерківський район', '2026-11-29T04:28:00.000Z', '2026-11-29T05:20:00.000Z'),
    ];
    assert.equal(kyivZonePeakFromArchive(night, dayFrom, dayNow), 3);
    assert.equal(kyivZonePeakFromArchive([row('Київська область', '2026-11-29T01:00:00.000Z', null), row('м. Київ', '2026-11-29T02:00:00.000Z', null)], dayFrom, dayNow), 7);
    assert.equal(kyivZonePeakFromArchive([], dayFrom, dayNow), 0);

    console.log('kyiv tracks: ok');
    server.close();
    process.exit(0);
});
