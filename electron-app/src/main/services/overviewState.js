// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { resolveOverviewState } = require('./overviewStateCore');
const { getSelectedUids } = require('./regionsStore');
const { isDataLoaded } = require('./alertState');
const availability = require('./dataAvailability');
const connectionState = require('./connectionState');

function overviewState() {
    const dataLoaded = isDataLoaded();
    return {
        state: resolveOverviewState({
            selectedCount: getSelectedUids().length,
            dataLoaded,
            available: availability.getState() === 'ok',
            offline: connectionState.getConnectionState().offline,
        }),
        lastDataAt: dataLoaded ? availability.getLastGoodAt() : null,
    };
}

module.exports = { overviewState };
