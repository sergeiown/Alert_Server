// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const zlib = require('node:zlib');
const { parentPort, workerData } = require('node:worker_threads');
const { parseDatabase } = require('./geoipParse');

const data = parseDatabase(zlib.gunzipSync(fs.readFileSync(workerData.file)).toString('utf-8'));
const buffers = [data.v4, data.v6].flatMap((part) => [part.starts.buffer, part.ends.buffer, part.codes.buffer]);
parentPort.postMessage(data, buffers);
