// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');
const { getResourcePath } = require('./appPaths');
const regionsStore = require('./regionsStore');
const discoveredLocationsStore = require('./discoveredLocationsStore');
const { logEvent } = require('./logger');

const CITY_UID_OFFSET = 5000;

let staticLookup = null;
let stateNameToUid = null;
let placesInside = null;

function buildStaticLookup() {
    const tree = JSON.parse(fs.readFileSync(getResourcePath('data', 'locations.json'), 'utf-8'));
    const lookup = new Map();
    const nameToUid = new Map();
    const inside = new Map();

    tree.states.forEach((state) => {
        nameToUid.set(state.stateName, state.uid);
        lookup.set(String(state.uid), {
            type: 'state',
            name: state.stateName,
            lat: state.stateNameLat,
            stateUid: state.uid,
        });
        const insideState = [];
        inside.set(String(state.uid), insideState);

        state.districts.forEach((district) => {
            const insideDistrict = district.communities.flatMap((community) => [String(community.uid), String(community.uid + CITY_UID_OFFSET)]);
            inside.set(String(district.uid), insideDistrict);
            insideState.push(String(district.uid), ...insideDistrict);

            lookup.set(String(district.uid), {
                type: 'district',
                name: district.districtName,
                lat: district.districtNameLat,
                stateUid: state.uid,
            });

            district.communities.forEach((community) => {
                lookup.set(String(community.uid), {
                    type: 'community',
                    name: community.communityName,
                    lat: community.communityNameLat,
                    stateUid: state.uid,
                    districtUid: district.uid,
                });
            });
        });
    });

    stateNameToUid = nameToUid;
    placesInside = inside;
    return lookup;
}

let mergedLookup = null;
let mergedDiscoveredCount = -1;

function getLocationLookup() {
    if (!staticLookup) staticLookup = buildStaticLookup();

    const discovered = discoveredLocationsStore.getAll();
    const discoveredUids = Object.keys(discovered);
    if (!discoveredUids.length) return staticLookup;
    if (mergedLookup && mergedDiscoveredCount === discoveredUids.length) return mergedLookup;

    const merged = new Map(staticLookup);
    discoveredUids.forEach((uid) => {
        if (merged.has(uid)) return;
        const info = discovered[uid];
        merged.set(uid, {
            type: info.type || 'city',
            name: info.title,
            lat: info.title,
            stateUid: stateNameToUid.get(info.oblast),
        });
    });

    mergedLookup = merged;
    mergedDiscoveredCount = discoveredUids.length;
    return merged;
}

function getMapRegion(uid) {
    const lookup = getLocationLookup();
    const info = lookup.get(String(uid));
    if (!info || !info.stateUid) return null;
    if (info.type === 'state') return { stateUid: info.stateUid };

    const district = info.type === 'district' ? info : lookup.get(String(info.districtUid));
    return { stateUid: info.stateUid, districtName: district ? district.name : null };
}

function getAncestorUids(uid) {
    const info = getLocationLookup().get(String(uid));
    if (!info || info.type === 'state') return [];
    return [info.districtUid, info.stateUid].filter((ancestor) => ancestor !== undefined);
}

function getFocusNames(uid) {
    const lookup = getLocationLookup();
    return [uid, ...getAncestorUids(uid)].map((id) => (lookup.get(String(id)) || {}).name).filter(Boolean);
}

function communityOfCity(cityUid) {
    const uid = String(Number(cityUid) - CITY_UID_OFFSET);
    const info = getLocationLookup().get(uid);
    return info && info.type === 'community' ? uid : null;
}

function getAlertCoverageUids(alert) {
    const lookup = getLocationLookup();
    const own = communityOfCity(alert.location_uid) || String(alert.location_uid);
    const uids = [own];
    const info = lookup.get(own);
    if (info && info.type === 'community') uids.push(String(Number(own) + CITY_UID_OFFSET));
    if (info && info.districtUid !== undefined) uids.push(String(info.districtUid));
    const oblastUid = stateNameToUid.get(alert.location_oblast);
    if (oblastUid !== undefined) uids.push(String(oblastUid));

    const separate = new Set((alert.except_uids || []).map(String));
    const inside = placesInside.get(own) || [];
    return uids.concat(inside.filter((uid) => !separate.has(uid)));
}

function discoverUnknownLocations(alerts) {
    const lookup = getLocationLookup();

    alerts.forEach((alert) => {
        const uid = String(alert.location_uid);
        if (lookup.has(uid) || communityOfCity(uid)) return;

        const noted = discoveredLocationsStore.noteLocation(uid, {
            title: alert.location_title,
            oblast: alert.location_oblast,
            type: alert.location_type,
        });

        if (noted) {
            logEvent(
                `Discovered a location not in locations.json: uid=${uid} ${alert.location_title} (${alert.location_type} in ${alert.location_oblast})`,
                'WARNING'
            );
        }
    });
}

function joinCitiesWithCommunities(alerts) {
    const joined = new Map();
    alerts.forEach((alert) => {
        const community = communityOfCity(alert.location_uid);
        const key = `${community || alert.location_uid}:${alert.alert_type}`;
        if (community && joined.has(key)) return;
        joined.set(key, community ? { ...alert, location_uid: community } : alert);
    });
    return [...joined.values()];
}

function filterAlerts(alertData) {
    const selectedUids = new Set(regionsStore.getSelectedUids().map(String));
    const lookup = getLocationLookup();
    const matched = alertData.alerts.filter((alert) => getAlertCoverageUids(alert).some((uid) => selectedUids.has(uid)));

    return joinCitiesWithCommunities(matched)
        .map((alert) => {
            const info = lookup.get(String(alert.location_uid));
            return {
                ...alert,
                location_lat: info ? info.lat : null,

                location_title: info ? info.name : alert.location_title,
            };
        });
}

module.exports = {
    filterAlerts,
    getLocationLookup,
    discoverUnknownLocations,
    getMapRegion,
    getAlertCoverageUids,
    getAncestorUids,
    getFocusNames,
};
