// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');

const BALLISTIC_TYPES = new Set(['ballistic', 'mig31k']);

function hourOf(value, fallback) {
    const hour = Number(value);
    return Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : fallback;
}

function isQuietTime(date = new Date()) {
    const settings = settingsStore.getSettings();
    if (!settings.quietHoursEnabled) return false;
    const from = hourOf(settings.quietHoursFrom, 23);
    const to = hourOf(settings.quietHoursTo, 7);
    const hour = date.getHours();
    if (from === to) return false;
    return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

function ballisticActive() {
    const { getLatestThreats } = require('./neptunThreatsStore');
    const { peekKyivTracks } = require('./kyivTracksStore');
    const threats = getLatestThreats() || [];
    if (threats.some((threat) => threat && BALLISTIC_TYPES.has(threat.type))) return true;
    const kyiv = peekKyivTracks();
    return [...(kyiv.tracks || []), ...(kyiv.warnings || [])].some((item) => item && item.type === 'ballistic');
}

function soundAllowed(urgent) {
    return Boolean(urgent) || !isQuietTime() || ballisticActive();
}

module.exports = { isQuietTime, soundAllowed };
