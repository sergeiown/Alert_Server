// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-test-'));
process.env.DATA_DIR = dir;
const store = require('../src/store');
const backup = require('../src/backup');
const backups = path.join(dir, 'backups');

(async () => {
    fs.mkdirSync(backups, { recursive: true });
    fs.writeFileSync(path.join(backups, 'alert-proxy-20200101-0000.sqlite.partial'), 'broken');
    store.put('sample', { value: 1 });
    await backup.runBackupIfDue();
    const names = fs.readdirSync(backups);
    assert.strictEqual(names.length, 1);
    assert.match(names[0], /^alert-proxy-\d{8}-\d{4}\.sqlite$/);
    const { DatabaseSync } = require('node:sqlite');
    const copy = new DatabaseSync(path.join(backups, names[0]), { readOnly: true });
    assert.strictEqual(copy.prepare('PRAGMA quick_check').get().quick_check, 'ok');
    copy.close();
    console.log('PASS: a finished copy is valid and leftovers of an interrupted one are removed');

    store.put('lastBackup', null);
    fs.rmSync(backups, { recursive: true, force: true });
    const realRename = fs.renameSync;
    fs.renameSync = () => {
        throw new Error('disk full');
    };
    await assert.rejects(backup.runBackupIfDue(), /disk full/);
    fs.renameSync = realRename;
    assert.deepStrictEqual(fs.readdirSync(backups), []);
    assert.strictEqual(store.get('lastBackup'), null);
    console.log('PASS: a failed copy leaves nothing behind and is retried');
    process.exit(0);
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
