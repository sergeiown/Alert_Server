// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');
const regionsStore = require('./regionsStore');
const serverClock = require('./serverClock');
const notifyProfile = require('./notifyProfile');
const { logEvent } = require('./logger');
const { getWarnings } = require('./weatherStore');
const { getMonitoredOblasts } = require('./monitoredOblasts');
const { getLocationLookup } = require('./locationFilter');
const { createSeenStore } = require('./seenStore');
const { t } = require('../../i18n/i18n');

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const FIRST_CHECK_MS = 60 * 1000;
const STALE_MS = 90 * 60 * 1000;
const REPEAT_MS = 24 * 60 * 60 * 1000;
const ALERT_QUIET_MS = 3 * 60 * 1000;
const MAX_LINES = 3;
const RED = 4;
const COLORS = { 2: '#d9962a', 3: '#dd6b20', 4: '#b94a32' };
const NAMED_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13]);

const seen = createSeenStore('weather_notified.json', (entry) => entry && [entry.level, entry.to, entry.at].every(Number.isFinite));

function pickNew(warnings, oblastUids, minLevel, known, now) {
    [...known].forEach(([key, entry]) => {
        if (entry.to < now) known.delete(key);
    });
    const mine = new Set(oblastUids.map(Number));
    return warnings
        .filter((warning) => warning.level >= minLevel && warning.to > now && !warning.mountains)
        .map((warning) => {
            const uids = warning.uids.filter((uid) => {
                if (!mine.has(uid)) return false;
                const before = known.get(`${uid}:${warning.type}`);
                if (!before || warning.level > before.level || warning.from > before.to) return true;
                return warning.to > before.to && now - before.at >= REPEAT_MS;
            });
            return { ...warning, uids };
        })
        .filter((warning) => warning.uids.length)
        .sort((a, b) => b.level - a.level || a.from - b.from);
}

function remember(warnings, known, now) {
    [...warnings].sort((a, b) => a.level - b.level).forEach((warning) => warning.uids.forEach((uid) => known.set(`${uid}:${warning.type}`, { level: warning.level, to: warning.to, at: now })));
}

function describe(warnings, language, now) {
    const english = language === 'English';
    const zone = { timeZone: 'Europe/Kyiv' };
    const day = (ms) => new Date(ms).toLocaleDateString('en-CA', zone);
    const moment = (ms) => {
        const time = new Date(ms).toLocaleTimeString('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' });
        if (day(ms) === day(now)) return t('infoToday', language).replace('{time}', time);
        if (day(ms) === day(now + 24 * 60 * 60 * 1000)) return t('infoTomorrow', language).replace('{time}', time);
        return `${new Date(ms).toLocaleDateString(english ? 'en-GB' : 'uk-UA', { ...zone, day: 'numeric', month: 'long' })}, ${time}`;
    };
    const period = ({ from, to }) => {
        const text = from <= now ? t('infoWarningUntil', language) : t('infoWarningPeriod', language).replace('{from}', moment(from));
        return text.replace('{to}', moment(to)).replace(/^./u, (letter) => letter.toUpperCase());
    };
    const typeName = ({ type }) => t(`infoWarningType${NAMED_TYPES.has(type) ? type : 0}`, language);
    const lookup = getLocationLookup();
    const places = ({ uids }) => uids.map((uid) => lookup.get(String(uid))).filter(Boolean).map((info) => (english ? info.lat : info.name)).join(', ');

    if (warnings.length === 1) {
        const [warning] = warnings;
        return { title: `${typeName(warning)}: ${t(`weatherNotifyLevel${warning.level}`, language)}`, bodyLines: [places(warning), period(warning)] };
    }
    const lines = warnings.slice(0, MAX_LINES).map((warning) => `${typeName(warning)}: ${places(warning)}`);
    const rest = warnings.length - MAX_LINES;
    if (rest > 0) lines[MAX_LINES - 1] += ` ${t('digestAndMore', language).replace('{count}', rest)}`;
    return { title: t('weatherNotifyMany', language).replace('{count}', warnings.length), bodyLines: lines };
}

async function check() {
    const settings = settingsStore.getSettings();
    if (!settings.visualNotificationsEnabled || !settings.weatherNotifyEnabled || !regionsStore.getSelectedUids().length) return;
    const data = await getWarnings();
    const now = serverClock.now();
    if (!data || !data.warningsAt || now - data.warningsAt > STALE_MS) return;

    const known = seen.load();
    const fresh = pickNew(data.warnings, getMonitoredOblasts().map((oblast) => oblast.uid), Number(settings.weatherNotifyLevel) || 3, known, now);
    if (!fresh.length) return;
    const { notifyWithMap, isAlertActivityRecent } = require('./notifier');
    if (isAlertActivityRecent(ALERT_QUIET_MS)) return;

    remember(fresh, known, now);
    seen.save();
    const level = fresh[0].level;
    const { emergency, ms } = notifyProfile.resolve(settings.notifyProfile, 'weather');
    const { openInfoWindow } = require('../windows/infoWindow');
    logEvent(`Weather warning notify: ${fresh.map((warning) => `type ${warning.type} level ${warning.level}`).join(', ')}`, 'INFO');
    await notifyWithMap({
        uids: [...new Set(fresh.flatMap((warning) => warning.uids))],
        ...describe(fresh, settings.language, now),
        iconName: 'weather.png',
        color: COLORS[level],
        onClick: () => openInfoWindow('weather'),
        silent: level < RED,
        emergency,
        autoCloseMs: ms,
    });
}

function startWeatherNotifier() {
    const run = () => check().catch((error) => logEvent(`Weather notification failed: ${error.message}`, 'ERROR'));
    setTimeout(run, FIRST_CHECK_MS);
    return setInterval(run, CHECK_INTERVAL_MS);
}

module.exports = { startWeatherNotifier, check, pickNew, remember, describe };
