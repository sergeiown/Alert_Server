// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { parseWarnings } = require('./weatherParse');
const { createConditions } = require('./conditions');

const WARNINGS_URL = 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-ukraine';
const WARNINGS_INTERVAL_MS = 10 * 60 * 1000;
const RETRY_MS = 2 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20 * 1000;

const warnings = { items: [], updatedAt: null, error: null };

async function fetchJson(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.json();
}

const conditions = createConditions({ fetchJson });

async function refreshWarnings() {
    const { warnings: items, unknownAreas } = parseWarnings(await fetchJson(WARNINGS_URL));
    if (unknownAreas.length) console.warn(`[weather] unknown areas: ${unknownAreas.join('; ')}`);
    Object.assign(warnings, { items, updatedAt: Date.now(), error: null });
}

function start() {
    const run = async () => {
        let next = WARNINGS_INTERVAL_MS;
        try {
            await refreshWarnings();
        } catch (err) {
            if (!warnings.error) console.warn(`[weather] warnings: ${err.message}`);
            warnings.error = err.message;
            next = RETRY_MS;
        }
        conditions.prune();
        setTimeout(run, next).unref();
    };
    run();
}

async function getResponse(uids) {
    const { items, waiting } = await conditions.get(uids);
    const now = Date.now();
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({
            now,
            warnings: warnings.items.filter((item) => item.to > now),
            warningsAt: warnings.updatedAt,
            conditions: items,
            waiting,
        }),
    };
}

module.exports = { start, refreshWarnings, getResponse };
