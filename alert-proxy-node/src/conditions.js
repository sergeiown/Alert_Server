// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const POINTS = require('../resources/weatherPoints.json');
const { communityOfCity } = require('./locations');
const { parseConditions, conditionsUrl } = require('./weatherParse');
const { createSourceState } = require('./sourceState');

const FRESH_MS = 45 * 60 * 1000;
const KEEP_MS = 3 * 60 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const WAIT_MS = 4000;
const LONGEST_FRESH_MS = 150 * 60 * 1000;
const DAILY_LIMIT = 8000;
const DAILY_PACE = 7000;
const MINUTE_LIMIT = 500;
const MINUTE_MS = 60 * 1000;
const BATCH_SIZE = 100;
const MAX_REGIONS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

function pointUid(uid) {
    if (POINTS[uid]) return String(uid);
    const community = communityOfCity(uid);
    return community && POINTS[community] ? community : null;
}

function createConditions({ fetchJson, now = Date.now, warn = console.warn, info, waitMs = WAIT_MS }) {
    const source = createSourceState('[weather] Open-Meteo', { now, warn, info });
    const cache = new Map();
    const pending = new Map();
    let used = { day: 0, count: 0 };
    let recent = { minute: 0, count: 0 };
    let pausedUntil = 0;

    function allowance() {
        const day = Math.floor(now() / DAY_MS);
        if (used.day !== day) used = { day, count: 0 };
        const minute = Math.floor(now() / MINUTE_MS);
        if (recent.minute !== minute) recent = { minute, count: 0 };
        return Math.max(0, Math.min(DAILY_LIMIT - used.count, MINUTE_LIMIT - recent.count));
    }

    async function load(uids) {
        used.count += uids.length;
        recent.count += uids.length;
        try {
            const items = parseConditions(await fetchJson(conditionsUrl(uids.map((uid) => POINTS[uid]))), uids);
            items.forEach((item) => cache.set(item.uid, { item, at: now() }));
            source.ok();
        } catch (err) {
            pausedUntil = now() + RETRY_MS;
            source.fail(err.message);
        }
    }

    async function get(requested) {
        const wanted = [...new Set(requested)].slice(0, MAX_REGIONS).map((uid) => [uid, pointUid(uid)]).filter(([, point]) => point);
        const fresh = Math.min(LONGEST_FRESH_MS, Math.max(FRESH_MS, (cache.size * DAY_MS) / DAILY_PACE));
        const stale = [...new Set(wanted.map(([, point]) => point))].filter((point) => !pending.has(point) && !(cache.has(point) && now() - cache.get(point).at < fresh));
        if (stale.length && now() >= pausedUntil) {
            const allowed = stale.slice(0, allowance());
            for (let i = 0; i < allowed.length; i += BATCH_SIZE) {
                const batch = allowed.slice(i, i + BATCH_SIZE);
                const job = load(batch).finally(() => batch.forEach((point) => pending.delete(point)));
                batch.forEach((point) => pending.set(point, job));
            }
        }
        const jobs = [...new Set(wanted.map(([, point]) => pending.get(point)).filter(Boolean))];
        let timer = null;
        const waiting = await Promise.race([
            Promise.all(jobs).then(() => false),
            new Promise((resolve) => {
                timer = setTimeout(() => resolve(true), waitMs);
            }),
        ]);
        clearTimeout(timer);
        const items = wanted
            .map(([uid, point]) => {
                const entry = cache.get(point);
                if (!entry || now() - entry.at > KEEP_MS) return null;
                return { ...entry.item, uid: Number(uid), at: entry.at, place: POINTS[point][2], placeEn: POINTS[point][3] || POINTS[point][2] };
            })
            .filter(Boolean);
        return { items, waiting };
    }

    function prune() {
        cache.forEach((entry, point) => {
            if (now() - entry.at > KEEP_MS) cache.delete(point);
        });
    }

    function getStatusInfo() {
        allowance();
        return { ...source.describe(), places: cache.size, usedToday: used.count, dailyLimit: DAILY_LIMIT };
    }

    return { get, prune, getStatusInfo };
}

module.exports = { createConditions, pointUid, DAILY_LIMIT };
