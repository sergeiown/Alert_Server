// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const LOW_64 = 0xffffffffffffffffn;

function parseIpv4(text) {
    const parts = text.split('.');
    if (parts.length !== 4) return null;
    let value = 0;
    for (const part of parts) {
        const n = Number(part);
        if (!Number.isInteger(n) || n < 0 || n > 255) return null;
        value = value * 256 + n;
    }
    return value;
}

function parseIpv6(text) {
    let address = text.split('%')[0];
    const lastColon = address.lastIndexOf(':');
    if (address.slice(lastColon + 1).includes('.')) {
        const embedded = parseIpv4(address.slice(lastColon + 1));
        if (embedded === null) return null;
        address = `${address.slice(0, lastColon + 1)}${(embedded >>> 16).toString(16)}:${(embedded & 0xffff).toString(16)}`;
    }

    const halves = address.split('::');
    if (halves.length > 2) return null;
    const head = halves[0] ? halves[0].split(':') : [];
    const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
    const missing = 8 - head.length - tail.length;
    if (halves.length === 1 ? head.length !== 8 : missing < 0) return null;

    const groups = halves.length === 1 ? head : [...head, ...Array(missing).fill('0'), ...tail];
    let value = 0n;
    for (const group of groups) {
        if (!/^[0-9a-fA-F]{1,4}$/.test(group)) return null;
        value = (value << 16n) + BigInt(parseInt(group, 16));
    }
    return value;
}

function parseDatabase(csv) {
    const codeIndex = new Map();
    const names = [];
    const indexOf = (code) => {
        let index = codeIndex.get(code);
        if (index === undefined) {
            index = names.length;
            names.push(code);
            codeIndex.set(code, index);
        }
        return index;
    };

    const starts4 = [];
    const ends4 = [];
    const codes4 = [];
    const starts6 = [];
    const ends6 = [];
    const codes6 = [];

    csv.split('\n').forEach((line) => {
        const cells = line.replace(/\r$/, '').replace(/"/g, '').split(',');
        if (cells.length < 3 || !cells[2]) return;
        const code = cells[2].trim();
        if (cells[0].includes(':')) {
            const start = parseIpv6(cells[0]);
            const end = parseIpv6(cells[1]);
            if (start === null || end === null) return;
            starts6.push(start >> 64n, start & LOW_64);
            ends6.push(end >> 64n, end & LOW_64);
            codes6.push(indexOf(code));
        } else {
            const start = parseIpv4(cells[0]);
            const end = parseIpv4(cells[1]);
            if (start === null || end === null) return;
            starts4.push(start);
            ends4.push(end);
            codes4.push(indexOf(code));
        }
    });

    return {
        names,
        ranges: starts4.length + codes6.length,
        v4: { starts: Uint32Array.from(starts4), ends: Uint32Array.from(ends4), codes: Uint16Array.from(codes4) },
        v6: { starts: BigUint64Array.from(starts6), ends: BigUint64Array.from(ends6), codes: Uint16Array.from(codes6) },
    };
}

module.exports = { parseIpv4, parseIpv6, parseDatabase };
