// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');
const serverClock = require('./serverClock');
const { getMonitoredRegions } = require('./regionOverview');
const { getAncestorUids } = require('./locationFilter');
const { getWeather } = require('./weatherStore');
const { t } = require('../../i18n/i18n');

const REFRESH_MS = 20 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const STALE_MS = 2 * 60 * 60 * 1000;

let latest = null;
let askedAt = 0;
let askedFor = '';

function skyKey(code) {
    if (code === 0) return 'infoSkyClear';
    if (code === 1 || code === 2) return 'infoSkyPartly';
    if (code === 3) return 'infoSkyCloudy';
    if (code === 45 || code === 48) return 'infoSkyFog';
    if ([56, 57, 66, 67].includes(code)) return 'infoSkyIcyRain';
    if (code >= 51 && code <= 55) return 'infoSkyDrizzle';
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'infoSkyRain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'infoSkySnow';
    return code >= 95 ? 'infoSkyStorm' : null;
}

function weatherText(uid, language, data = latest, now = serverClock.now()) {
    if (!data || now - data.now > STALE_MS) return '';
    const place = [uid, ...getAncestorUids(uid)].map((id) => data.conditions.find((entry) => String(entry.uid) === String(id))).find(Boolean);
    if (!place || !place.now || !Number.isFinite(place.now.temperature)) return '';
    const degrees = Math.round(place.now.temperature) || 0;
    const sky = skyKey(place.now.code);
    return `${degrees > 0 ? '+' : ''}${degrees}°${sky ? `, ${t(sky, language)}` : ''}`;
}

async function refreshWeather(onChange) {
    const uids = getMonitoredRegions(settingsStore.getSettings().language).map((region) => region.uid);
    const wanted = uids.join(',');
    if (!uids.length || (wanted === askedFor && Date.now() - askedAt < REFRESH_MS)) return;
    askedFor = wanted;
    askedAt = Date.now();
    const data = await getWeather(uids);
    if (!data || data.waiting) askedAt = Date.now() - REFRESH_MS + RETRY_MS;
    if (!data) return;
    latest = data;
    onChange();
}

module.exports = { weatherText, refreshWeather, skyKey };
