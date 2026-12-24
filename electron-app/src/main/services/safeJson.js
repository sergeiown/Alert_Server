// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');

function parseFile(filePath) {
    try {
        return { ok: true, data: JSON.parse(fs.readFileSync(filePath, 'utf-8')) };
    } catch (err) {
        return { ok: false, missing: err.code === 'ENOENT', error: err };
    }
}

function keepCopy(filePath) {
    try {
        fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch (err) {}
}

function readJson(filePath, isValid = () => true) {
    const main = parseFile(filePath);
    if (main.ok && isValid(main.data)) {
        if (!fs.existsSync(`${filePath}.bak`)) keepCopy(filePath);
        return { state: 'ok', data: main.data };
    }
    const backup = parseFile(`${filePath}.bak`);
    if (backup.ok && isValid(backup.data)) return { state: 'restored', data: backup.data };
    return { state: main.missing && backup.missing ? 'missing' : 'broken', data: null };
}

function writeJson(filePath, data) {
    const temporary = `${filePath}.tmp`;
    const handle = fs.openSync(temporary, 'w');
    try {
        fs.writeFileSync(handle, JSON.stringify(data, null, 2), 'utf-8');
        fs.fsyncSync(handle);
    } finally {
        fs.closeSync(handle);
    }
    fs.renameSync(temporary, filePath);
    keepCopy(filePath);
}

function hasJson(filePath) {
    return fs.existsSync(filePath) || fs.existsSync(`${filePath}.bak`);
}

module.exports = { readJson, writeJson, hasJson };
