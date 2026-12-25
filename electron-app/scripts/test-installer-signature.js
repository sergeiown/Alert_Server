// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { findSignatureProblem } = require('../src/main/services/installerSignature');
const samples = require('./fixtures/installer-signature.json');

const sample = (name) => Buffer.from(samples[name].join(''), 'base64');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'signature-'));

function layout(file) {
    const optional = file.readUInt32LE(0x3c) + 24;
    const entry = optional + (file.readUInt16LE(optional) === 0x20b ? 112 : 96) + 32;
    return { entry, checksum: optional + 64, start: file.readUInt32LE(entry), size: file.readUInt32LE(entry + 4) };
}

async function check(content) {
    const file = path.join(folder, 'sample.bin');
    fs.writeFileSync(file, content);
    return findSignatureProblem(file);
}

function changed(change, name = 'ours') {
    const file = sample(name);
    return change(file, layout(file)) || file;
}

function signedParts(file) {
    const { entry, checksum, start } = layout(file);
    const covered = [file.subarray(0, checksum), file.subarray(checksum + 4, entry), file.subarray(entry + 8, start)];
    const hash = file.indexOf(crypto.createHash('sha256').update(Buffer.concat(covered)).digest(), start);
    const messageDigest = file.lastIndexOf(Buffer.from('2a864886f70d010904', 'hex'));
    const signatureEnd = start + 8 + 4 + file.readUInt16BE(start + 10) - 1;
    assert.ok(hash > start && messageDigest > hash && signatureEnd > messageDigest);
    return { hash, signedAttributes: messageDigest + 9 + 4 + 5, signatureEnd };
}

const flip = (at) => (file, parts) => {
    file[at(parts, file)] ^= 1;
};

function grown(file, { entry, start, size }, extra) {
    const table = Buffer.concat([file.subarray(start), extra]);
    table.writeUInt32LE(size + extra.length, 0);
    const head = Buffer.from(file.subarray(0, start));
    head.writeUInt32LE(size + extra.length, entry + 4);
    return Buffer.concat([head, table]);
}

function transplanted(file, { start }) {
    const other = sample('unsigned');
    const signature = file.subarray(start);
    other[other.length - 1] ^= 1;
    const { entry } = layout(other);
    other.writeUInt32LE(other.length, entry);
    other.writeUInt32LE(signature.length, entry + 4);
    return Buffer.concat([other, signature]);
}

(async () => {
    try {
        assert.strictEqual(await check(sample('ours')), null);
        console.log('ok - a file signed with our certificate is accepted');

        assert.strictEqual(await check(sample('foreign')), 'signed with another certificate');
        console.log('ok - a certificate with the same name but another key is rejected');

        assert.strictEqual(await check(sample('unsigned')), 'no signature');
        assert.strictEqual(await check(Buffer.from('not a program')), 'not a Windows program');
        assert.match(await check(Buffer.alloc(0)), /./);
        assert.match(await findSignatureProblem(path.join(folder, 'missing.exe')), /ENOENT/);
        console.log('ok - a file without a signature, a text and a missing file are rejected');

        const wasChanged = 'the file was changed after it was signed';
        assert.strictEqual(await check(changed(flip(() => 2))), wasChanged);
        assert.strictEqual(await check(changed(flip((parts) => parts.start - 1))), wasChanged);
        assert.strictEqual(await check(changed(transplanted)), wasChanged);
        console.log('ok - one changed byte or a signature moved from another file is noticed');

        assert.strictEqual(await check(changed((file) => Buffer.concat([file, Buffer.from('extra')]))), 'the signature is not at the end of the file');
        assert.strictEqual(await check(changed((file, parts) => grown(file, parts, Buffer.alloc(64, 7)))), 'there is something after the signature');
        assert.strictEqual(await check(changed((file) => file.subarray(0, file.length - 200))), 'the signature is not at the end of the file');
        console.log('ok - data hidden behind the signature and a file cut short are rejected');

        const { hash, signedAttributes, signatureEnd } = signedParts(sample('ours'));
        assert.strictEqual(await check(changed(flip(() => hash))), 'the signed content was changed');
        assert.strictEqual(await check(changed(flip(() => signedAttributes))), 'the signature does not match its certificate');
        assert.strictEqual(await check(changed(flip(() => signatureEnd))), 'the signature does not match its certificate');
        console.log('ok - a hash, signed attributes or a signature changed by hand are rejected');

        const config = fs.readFileSync(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8');
        assert.match(config, /publisherName:\s+- \S+/);
        console.log('ok - the build names a publisher, without it the updater would skip the check');
    } finally {
        fs.rmSync(folder, { recursive: true, force: true });
    }
})().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
