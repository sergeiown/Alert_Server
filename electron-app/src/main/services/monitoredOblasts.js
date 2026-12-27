// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const regionsStore = require('./regionsStore');
const { getLocationLookup } = require('./locationFilter');

function getMonitoredOblasts() {
    const lookup = getLocationLookup();
    const oblasts = new Map();
    regionsStore.getSelectedUids().forEach((uid) => {
        const info = lookup.get(String(uid));
        const state = info && lookup.get(String(info.stateUid));
        if (state) oblasts.set(info.stateUid, { uid: Number(info.stateUid), name: state.name });
    });
    return [...oblasts.values()];
}

function getOblastNames() {
    const names = {};
    getLocationLookup().forEach((info, uid) => {
        if (info.type === 'state') names[uid] = info.name;
    });
    return names;
}

module.exports = { getMonitoredOblasts, getOblastNames };
