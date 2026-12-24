// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { promisify } = require('node:util');
const { Worker } = require('node:worker_threads');
const { DATA_DIR } = require('./config');
const { parseIpv4, parseIpv6 } = require('./geoipParse');

const gunzip = promisify(zlib.gunzip);

const GEO_DIR = path.join(DATA_DIR, 'geoip');
const GEO_FILE = path.join(GEO_DIR, 'dbip-country-lite.csv.gz');
const MAX_AGE_MS = 32 * 24 * 60 * 60 * 1000;
const RECHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const DOWNLOAD_TIMEOUT_MS = 60 * 1000;

let v4 = { starts: new Uint32Array(0), ends: new Uint32Array(0), codes: new Uint16Array(0) };
let v6 = { starts: new BigUint64Array(0), ends: new BigUint64Array(0), codes: new Uint16Array(0) };
let countryNames = [];
let loadedMtimeMs = null;
let firstLoad = Promise.resolve();
let status = { loaded: false, ranges: 0, updatedAt: null, error: null };

function search4(value) {
    let low = 0;
    let high = v4.codes.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (value < v4.starts[mid]) high = mid - 1;
        else if (value > v4.ends[mid]) low = mid + 1;
        else return mid;
    }
    return -1;
}

const bigAt = (parts, index) => (parts[index * 2] << 64n) | parts[index * 2 + 1];

function search6(value) {
    let low = 0;
    let high = v6.codes.length - 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (value < bigAt(v6.starts, mid)) high = mid - 1;
        else if (value > bigAt(v6.ends, mid)) low = mid + 1;
        else return mid;
    }
    return -1;
}

function lookup(ip) {
    if (!status.loaded || !ip) return null;
    const text = String(ip).trim();

    const mapped = text.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    const candidate = mapped ? mapped[1] : text;

    if (candidate.includes(':')) {
        const value = parseIpv6(candidate);
        if (value === null) return null;
        const index = search6(value);
        return index === -1 ? null : countryNames[v6.codes[index]];
    }

    const value = parseIpv4(candidate);
    if (value === null) return null;
    const index = search4(value);
    return index === -1 ? null : countryNames[v4.codes[index]];
}

function monthUrls() {
    const now = new Date();
    const format = (date) => `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    const previous = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    return [format(now), format(previous)].map((month) => `https://download.db-ip.com/free/dbip-country-lite-${month}.csv.gz`);
}

async function download() {
    for (const url of monthUrls()) {
        try {
            const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
            if (!response.ok) continue;
            const buffer = Buffer.from(await response.arrayBuffer());
            await gunzip(buffer);
            fs.mkdirSync(GEO_DIR, { recursive: true });
            const temp = `${GEO_FILE}.tmp`;
            fs.writeFileSync(temp, buffer, { mode: 0o600 });
            fs.renameSync(temp, GEO_FILE);
            console.log(`[geoip] downloaded ${url} (${buffer.length} bytes)`);
            return true;
        } catch (err) {
            status.error = err.message;
        }
    }
    return false;
}

function parseInWorker() {
    return new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, 'geoipWorker.js'), { workerData: { file: GEO_FILE } });
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.once('exit', (code) => reject(new Error(`geoip worker exited with code ${code}`)));
    });
}

async function load() {
    const { mtimeMs, mtime } = fs.statSync(GEO_FILE);
    if (status.loaded && mtimeMs === loadedMtimeMs) return;
    const data = await parseInWorker();
    countryNames = data.names;
    v4 = data.v4;
    v6 = data.v6;
    loadedMtimeMs = mtimeMs;
    status = { loaded: true, ranges: data.ranges, updatedAt: mtime.toISOString(), error: null };
    console.log(`[geoip] loaded ${data.ranges} ranges`);
}

async function ensure() {
    let stale = true;
    try {
        stale = Date.now() - fs.statSync(GEO_FILE).mtimeMs > MAX_AGE_MS;
    } catch (err) {}

    if (stale) {
        const downloaded = await download();
        if (!downloaded && !fs.existsSync(GEO_FILE)) return;
    }

    try {
        await load();
    } catch (err) {
        status.error = err.message;
        console.error('[geoip] load failed', err && err.stack ? err.stack : err);
    }
}

function start() {
    const run = async () => {
        try {
            await ensure();
        } finally {
            setTimeout(run, RECHECK_INTERVAL_MS).unref();
        }
    };
    firstLoad = run().catch(() => {});
}

const whenReady = () => firstLoad;

function getStatusInfo() {
    return { ...status };
}

module.exports = { start, load, whenReady, lookup, getStatusInfo };
