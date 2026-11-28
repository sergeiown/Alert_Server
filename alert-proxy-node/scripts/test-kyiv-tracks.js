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

    console.log('kyiv tracks: ok');
    server.close();
    process.exit(0);
});
