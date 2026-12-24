// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

function resolveOverviewState({ selectedCount, dataLoaded, available, offline }) {
    if (selectedCount === 0) return 'noRegions';
    if (offline || !available) return 'noData';
    if (!dataLoaded) return 'waiting';
    return 'ok';
}

module.exports = { resolveOverviewState };
