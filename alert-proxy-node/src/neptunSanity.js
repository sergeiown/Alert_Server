// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const MAX_PLAUSIBLE_COUNT = 50;

function sanitizeThreat(threat) {
    if (!threat || typeof threat.count !== 'number' || threat.count <= MAX_PLAUSIBLE_COUNT) return threat;
    const title = typeof threat.title === 'string'
        ? threat.title.replace(/\s*\(\d+\+?\)\s*$/, '').replace(/^Група\s+/i, '')
        : threat.title;
    return { ...threat, count: 1, title };
}

module.exports = { sanitizeThreat, MAX_PLAUSIBLE_COUNT };
