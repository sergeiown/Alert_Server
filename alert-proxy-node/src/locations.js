// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const tree = require('../resources/locations.json');

const CITY_UID_OFFSET = 5000;

let lookup = null;

function build() {
    const map = new Map();

    tree.states.forEach((state) => {
        map.set(String(state.uid), {
            uid: state.uid,
            type: 'state',
            name: state.stateName,
            nameEn: state.stateNameLat,
            stateUid: state.uid,
        });

        state.districts.forEach((district) => {
            map.set(String(district.uid), {
                uid: district.uid,
                type: 'district',
                name: district.districtName,
                nameEn: district.districtNameLat,
                stateUid: state.uid,
            });

            district.communities.forEach((community) => {
                map.set(String(community.uid), {
                    uid: community.uid,
                    type: 'community',
                    name: community.communityName,
                    nameEn: community.communityNameLat,
                    stateUid: state.uid,
                    districtUid: district.uid,
                });
            });
        });
    });

    return map;
}

function getLocationLookup() {
    if (!lookup) lookup = build();
    return lookup;
}

function communityOfCity(cityUid) {
    const uid = String(Number(cityUid) - CITY_UID_OFFSET);
    const info = getLocationLookup().get(uid);
    return info && info.type === 'community' ? uid : null;
}

function cityOfCommunity(communityUid) {
    return String(Number(communityUid) + CITY_UID_OFFSET);
}

module.exports = { getLocationLookup, communityOfCity, cityOfCommunity };
