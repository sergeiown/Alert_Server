// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('./config');

const FILE = path.join(DATA_DIR, 'client-notice.json');
const TEXT_MAX = 2000;
const TITLE_MAX = 120;

let cached = { mtimeMs: -1, notice: null };

function versionParts(version) {
    return String(version || '').split('.').map((part) => parseInt(part, 10) || 0);
}

function compareVersions(a, b) {
    const left = versionParts(a);
    const right = versionParts(b);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
        const difference = (left[i] || 0) - (right[i] || 0);
        if (difference !== 0) return difference < 0 ? -1 : 1;
    }
    return 0;
}

function localized(value, max) {
    if (typeof value === 'string') value = { uk: value, en: value };
    if (!value || typeof value !== 'object') return null;
    const uk = typeof value.uk === 'string' ? value.uk.trim().slice(0, max) : '';
    const en = typeof value.en === 'string' ? value.en.trim().slice(0, max) : '';
    if (!uk && !en) return null;
    return { uk: uk || en, en: en || uk };
}

function validate(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !/^[\w.:-]{1,64}$/.test(raw.id)) return null;
    const title = localized(raw.title, TITLE_MAX);
    const body = localized(raw.body, TEXT_MAX);
    if (!title || !body) return null;
    const link = typeof raw.link === 'string' && /^https:\/\/[^\s]{1,300}$/.test(raw.link) ? raw.link : null;
    return {
        id: raw.id,
        title,
        body,
        link,
        linkLabel: link ? localized(raw.linkLabel, 40) : null,
        minVersion: typeof raw.minVersion === 'string' ? raw.minVersion : null,
        maxVersion: typeof raw.maxVersion === 'string' ? raw.maxVersion : null,
        from: raw.from && Number.isFinite(Date.parse(raw.from)) ? new Date(raw.from).toISOString() : null,
        until: raw.until && Number.isFinite(Date.parse(raw.until)) ? new Date(raw.until).toISOString() : null,
    };
}

function loadNotice(file = FILE) {
    let stat;
    try {
        stat = fs.statSync(file);
    } catch (err) {
        cached = { mtimeMs: -1, notice: null };
        return null;
    }
    if (stat.mtimeMs === cached.mtimeMs) return cached.notice;
    let notice = null;
    try {
        notice = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
    } catch (err) {
        notice = null;
    }
    cached = { mtimeMs: stat.mtimeMs, notice };
    return notice;
}

function noticeFor(notice, clientVersion, now = Date.now()) {
    if (!notice) return null;
    if (notice.from && Date.parse(notice.from) > now) return null;
    if (notice.until && Date.parse(notice.until) <= now) return null;
    if (notice.minVersion && (!clientVersion || compareVersions(clientVersion, notice.minVersion) < 0)) return null;
    if (notice.maxVersion && clientVersion && compareVersions(clientVersion, notice.maxVersion) > 0) return null;
    const { minVersion, maxVersion, from, ...visible } = notice;
    return visible;
}

module.exports = { loadNotice, noticeFor, validate };
