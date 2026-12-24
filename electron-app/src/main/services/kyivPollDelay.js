// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const OPEN_BASE_MS = 5 * 1000;
const OPEN_MAX_MS = 20 * 1000;
const BACKGROUND_BASE_MS = 30 * 1000;
const BACKGROUND_MAX_MS = 2 * 60 * 1000;
const JITTER = 0.3;

function pollDelayMs({ mapOpen, failures, random = Math.random }) {
    const base = mapOpen ? OPEN_BASE_MS : BACKGROUND_BASE_MS;
    if (!failures) return base;
    const max = mapOpen ? OPEN_MAX_MS : BACKGROUND_MAX_MS;
    const wait = Math.min(max, base * 2 ** Math.min(failures - 1, 6));
    return Math.round(wait * (1 + random() * JITTER));
}

module.exports = { pollDelayMs };
