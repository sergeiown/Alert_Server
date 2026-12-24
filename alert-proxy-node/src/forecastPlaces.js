// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { getLocationLookup } = require('./locations');
const neighbours = require('../resources/neighbours.json');
const states = require('../resources/states.json');

const CITY_INSIDE_REGION = { 31: '14' };
const CITY_INSIDE_DISTRICT = { 5349: '47', 5351: '47' };

let communitiesByDistrict = null;

function communitiesOf(districtUid) {
    if (!communitiesByDistrict) {
        communitiesByDistrict = new Map();
        getLocationLookup().forEach((info, uid) => {
            if (info.type !== 'community') return;
            const key = String(info.districtUid);
            if (!communitiesByDistrict.has(key)) communitiesByDistrict.set(key, []);
            communitiesByDistrict.get(key).push(uid);
        });
    }
    return communitiesByDistrict.get(districtUid) || [];
}

function describePlace(uid) {
    const key = String(uid);
    const stateName = states[key] || null;
    const info = getLocationLookup().get(key);
    if (!stateName && !info) return { uid: key, kind: 'district', stateName: null, alertUids: [key], parentUid: null, neighbours: [] };

    const stateUid = stateName ? key : String(info.stateUid);
    const parentUid = CITY_INSIDE_REGION[key] || (stateName ? null : stateUid);
    const alertUids = [key];
    if (!stateName) alertUids.push(stateUid);
    if (info && info.type === 'community') alertUids.push(String(info.districtUid));
    if (info && info.type === 'district') alertUids.push(...communitiesOf(key));
    if (CITY_INSIDE_DISTRICT[key]) alertUids.push(CITY_INSIDE_DISTRICT[key]);
    return {
        uid: key,
        kind: parentUid === null ? 'region' : 'district',
        stateName,
        alertUids,
        parentUid,
        neighbours: (neighbours[parentUid || stateUid] || []).filter((neighbour) => neighbour !== key),
    };
}

module.exports = { describePlace };
