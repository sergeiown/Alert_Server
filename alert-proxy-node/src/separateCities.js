// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const archive = require('./archive');
const { getLocationLookup, cityOfCommunity } = require('./locations');

const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const REFRESH_MS = 10 * 60 * 1000;
const MIN_OWN_ALERTS = 5;
const MAX_DISTRICT_ALERTS_SINCE = 15;

let current = null;

function livesOnItsOwn(own, districtUid) {
    if (own.count < MIN_OWN_ALERTS) return false;
    return own.open > 0 || archive.countAirRaidsAfter(districtUid, own.lastStartedAt) < MAX_DISTRICT_ALERTS_SINCE;
}

function find(nowMs) {
    const districtOf = new Map([...getLocationLookup()].filter(([, info]) => info.type === 'community').map(([uid, info]) => [uid, String(info.districtUid)]));
    const communities = new Set();
    const byDistrict = new Map();

    archive.getAirRaidCounts([...districtOf.keys()], new Date(nowMs - WINDOW_MS).toISOString()).forEach((own) => {
        const districtUid = districtOf.get(own.uid);
        if (!livesOnItsOwn(own, districtUid)) return;
        communities.add(own.uid);
        byDistrict.set(districtUid, [...(byDistrict.get(districtUid) || []), own.uid, cityOfCommunity(own.uid)]);
    });
    return { communities, byDistrict };
}

function noteChange(before, after) {
    if (before && [...before].join() === [...after].join()) return;
    const names = [...after].map((uid) => `${getLocationLookup().get(uid).nameEn} (${uid})`);
    console.log(`[separate-cities] alerted on their own: ${names.join(', ') || 'none'}`);
}

function read() {
    const nowMs = Date.now();
    if (current && Math.abs(nowMs - current.at) < REFRESH_MS) return current;

    let found = { communities: new Set(), byDistrict: new Map() };
    try {
        found = find(nowMs);
    } catch (err) {
        console.error('[separate-cities]', err && err.message ? err.message : err);
    }
    noteChange(current && current.communities, found.communities);
    current = { at: nowMs, ...found };
    return current;
}

function isSeparate(communityUid) {
    return read().communities.has(String(communityUid));
}

function separateInside(districtUid) {
    return read().byDistrict.get(String(districtUid)) || [];
}

module.exports = { isSeparate, separateInside };
