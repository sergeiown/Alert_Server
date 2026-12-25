// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const crypto = require('node:crypto');
const fs = require('node:fs');

const SIGNER_KEY = '70e52a79c8e7d2befb58aa36fa11f2e3a2c26eddcbc22597c3358791e2ee5dbe';

const HEADER_BYTES = 4096;
const CHUNK_BYTES = 1024 * 1024;
const MAX_SIGNATURE_BYTES = 1024 * 1024;
const PKCS7_ENTRY = 0x00020200;
const TAG = { octets: 0x04, oid: 0x06, sequence: 0x30, set: 0x31, context0: 0xa0 };
const OID = {
    signedData: '2a864886f70d010702',
    indirectData: '2b060104018237020104',
    contentType: '2a864886f70d010903',
    messageDigest: '2a864886f70d010904',
    sha256: '608648016503040201',
};

function readNode(buffer, start) {
    const lengthByte = buffer[start + 1];
    const lengthSize = lengthByte & 0x80 ? lengthByte & 0x7f : 0;
    const length = lengthSize ? buffer.readUIntBE(start + 2, lengthSize) : lengthByte;
    const bodyStart = start + 2 + lengthSize;
    const end = bodyStart + length;
    if (!(end <= buffer.length)) throw new Error('the signature is cut short');
    return { tag: buffer[start], raw: buffer.subarray(start, end), body: buffer.subarray(bodyStart, end), end };
}

function childrenOf(node) {
    const children = [];
    for (let at = 0; at < node.body.length; at = children[children.length - 1].end) children.push(readNode(node.body, at));
    return children;
}

function pick(nodes, index, tag) {
    const node = nodes[index];
    if (!node || node.tag !== tag) throw new Error('the signature has an unexpected structure');
    return node;
}

const isOid = (node, oid) => node.tag === TAG.oid && node.body.toString('hex') === oid;
const sha256 = (data) => crypto.createHash('sha256').update(data).digest();

function attributeValue(attributes, oid) {
    const attribute = attributes.map(childrenOf).find((parts) => isOid(parts[0], oid));
    if (!attribute) throw new Error('a signed attribute is missing');
    return pick(childrenOf(pick(attribute, 1, TAG.set)), 0, oid === OID.messageDigest ? TAG.octets : TAG.oid);
}

function findSignerKey(certificates) {
    for (const { raw } of childrenOf(certificates)) {
        const key = new crypto.X509Certificate(raw).publicKey;
        if (sha256(key.export({ type: 'spki', format: 'der' })).toString('hex') === SIGNER_KEY) return key;
    }
    return null;
}

function signedFileHash(pkcs7) {
    const contentInfo = childrenOf(pkcs7);
    if (!isOid(contentInfo[0], OID.signedData)) throw new Error('the signature has an unexpected structure');
    const signedData = childrenOf(pick(childrenOf(pick(contentInfo, 1, TAG.context0)), 0, TAG.sequence));

    const content = childrenOf(pick(signedData, 2, TAG.sequence));
    if (!isOid(content[0], OID.indirectData)) throw new Error('the signature is not about a program');
    const indirectData = pick(childrenOf(pick(content, 1, TAG.context0)), 0, TAG.sequence);

    const key = findSignerKey(pick(signedData, 3, TAG.context0));
    if (!key) throw new Error('signed with another certificate');

    const signer = childrenOf(pick(childrenOf(pick(signedData, signedData.length - 1, TAG.set)), 0, TAG.sequence));
    const signedAttributes = pick(signer, 3, TAG.context0);
    const signature = pick(signer, 5, TAG.octets).body;
    const signedBytes = Buffer.concat([Buffer.from([TAG.set]), signedAttributes.raw.subarray(1)]);
    if (!crypto.verify('sha256', signedBytes, key, signature)) throw new Error('the signature does not match its certificate');

    const attributes = childrenOf(signedAttributes);
    if (!isOid(attributeValue(attributes, OID.contentType), OID.indirectData)) throw new Error('the signature is not about a program');
    if (!attributeValue(attributes, OID.messageDigest).body.equals(sha256(indirectData.body))) throw new Error('the signed content was changed');

    const [algorithm, digest] = childrenOf(pick(childrenOf(indirectData), 1, TAG.sequence));
    if (!isOid(childrenOf(algorithm)[0], OID.sha256)) throw new Error('the file hash is not SHA-256');
    return digest.body;
}

function layoutOf(header, fileSize) {
    if (header.toString('latin1', 0, 2) !== 'MZ') throw new Error('not a Windows program');
    const pe = header.readUInt32LE(0x3c);
    if (header.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('not a Windows program');
    const optional = pe + 24;
    const isWide = header.readUInt16LE(optional) === 0x20b;
    const securityEntry = optional + (isWide ? 112 : 96) + 4 * 8;
    const start = header.readUInt32LE(securityEntry);
    const size = header.readUInt32LE(securityEntry + 4);
    if (!start || !size) throw new Error('no signature');
    if (start + size !== fileSize || size > MAX_SIGNATURE_BYTES) throw new Error('the signature is not at the end of the file');
    return { checksum: optional + 64, securityEntry, start, size };
}

async function hashFile(file, { checksum, securityEntry, start }) {
    const hash = crypto.createHash('sha256');
    const parts = [[0, checksum], [checksum + 4, securityEntry], [securityEntry + 8, start]];
    for (const [from, to] of parts) {
        for await (const chunk of fs.createReadStream(file, { start: from, end: to - 1, highWaterMark: CHUNK_BYTES })) hash.update(chunk);
    }
    return hash.digest();
}

async function readBytes(handle, position, length) {
    const { bytesRead, buffer } = await handle.read(Buffer.alloc(length), 0, length, position);
    return buffer.subarray(0, bytesRead);
}

async function readSignature(file) {
    const handle = await fs.promises.open(file);
    try {
        const { size } = await handle.stat();
        const layout = layoutOf(await readBytes(handle, 0, HEADER_BYTES), size);
        const table = await readBytes(handle, layout.start, layout.size);
        if (table.readUInt32LE(4) !== PKCS7_ENTRY) throw new Error('the signature has an unknown type');
        const pkcs7 = readNode(table, 8);
        if (table.length - pkcs7.end >= 8) throw new Error('there is something after the signature');
        return { layout, pkcs7 };
    } finally {
        await handle.close();
    }
}

async function findSignatureProblem(file) {
    try {
        const { layout, pkcs7 } = await readSignature(file);
        const expected = signedFileHash(pkcs7);
        return expected.equals(await hashFile(file, layout)) ? null : 'the file was changed after it was signed';
    } catch (err) {
        return err.message;
    }
}

module.exports = { findSignatureProblem };
