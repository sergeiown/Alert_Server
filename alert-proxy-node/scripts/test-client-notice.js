// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'client-notice-'));
const { loadNotice, noticeFor } = require('../src/clientNotice');

function check(name, fn) {
    fn();
    console.log(`PASS: ${name}`);
}

const file = path.join(process.env.DATA_DIR, 'client-notice.json');
const write = (value) => {
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    const later = new Date(Date.now() + Math.floor(Math.random() * 100000));
    fs.utimesSync(file, later, later);
};

check('no file means no notice', () => {
    assert.strictEqual(noticeFor(loadNotice(file), '6.2.1'), null);
});

check('a valid notice reaches clients in its version range', () => {
    write({ id: 'n1', title: { uk: 'Заголовок', en: 'Title' }, body: { uk: 'Текст' }, minVersion: '6.2.0', maxVersion: '6.9.9', link: 'https://example.org/x', linkLabel: { uk: 'Відкрити', en: 'Open' } });
    const notice = noticeFor(loadNotice(file), '6.2.1');
    assert.strictEqual(notice.id, 'n1');
    assert.deepStrictEqual(notice.body, { uk: 'Текст', en: 'Текст' });
    assert.strictEqual(notice.link, 'https://example.org/x');
    assert.strictEqual(notice.minVersion, undefined);
    assert.strictEqual(noticeFor(loadNotice(file), '6.1.1'), null);
    assert.strictEqual(noticeFor(loadNotice(file), '7.0.0'), null);
    assert.strictEqual(noticeFor(loadNotice(file), null), null);
});

check('an expired notice is hidden', () => {
    write({ id: 'n2', title: 'Заголовок', body: 'Текст', until: '2020-01-01T00:00:00Z' });
    assert.strictEqual(noticeFor(loadNotice(file), '6.2.1'), null);
});

check('a scheduled notice stays hidden until its start time', () => {
    write({ id: 'n3', title: 'Заголовок', body: 'Текст', from: '2026-12-31T22:00:00Z', until: '2027-01-03T22:00:00Z' });
    assert.strictEqual(noticeFor(loadNotice(file), '6.2.3', Date.parse('2026-12-31T21:59:00Z')), null);
    const shown = noticeFor(loadNotice(file), '6.2.3', Date.parse('2026-12-31T22:01:00Z'));
    assert.strictEqual(shown.id, 'n3');
    assert.strictEqual(shown.from, undefined);
    assert.strictEqual(noticeFor(loadNotice(file), '6.2.3', Date.parse('2027-01-03T22:01:00Z')), null);
});

check('broken or unsafe input is ignored', () => {
    write('{ not json');
    assert.strictEqual(loadNotice(file), null);
    write({ id: 'n3', title: 'T', body: 'B', link: 'http://insecure.example' });
    assert.strictEqual(loadNotice(file).link, null);
    write({ id: 'bad id with spaces', title: 'T', body: 'B' });
    assert.strictEqual(loadNotice(file), null);
});
