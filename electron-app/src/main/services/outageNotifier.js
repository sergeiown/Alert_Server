// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');
const serverClock = require('./serverClock');
const notifyProfile = require('./notifyProfile');
const { logEvent } = require('./logger');
const { getOutages } = require('./outageStore');
const { getLocationLookup } = require('./locationFilter');
const { createSeenStore } = require('./seenStore');
const { t } = require('../../i18n/i18n');

const CHECK_INTERVAL_MS = 60 * 1000;
const FIRST_CHECK_MS = 60 * 1000;
const STALE_MS = 60 * 60 * 1000;
const FORGET_MS = 48 * 60 * 60 * 1000;
const DAY_MINUTES = 24 * 60;
const MAX_LINES = 3;
const COLOR = '#4a5568';

const seen = createSeenStore('outage_notified.json', Number.isFinite);

function kyivClock(ms) {
    const [date, time] = new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Kyiv' }).split(' ');
    const [hours, minutes] = time.split(':').map(Number);
    return { date, minutes: hours * 60 + minutes, tomorrow: new Date(Date.parse(date) + DAY_MINUTES * 60 * 1000).toISOString().slice(0, 10) };
}

function offPeriods(region, queue, clock) {
    const hours = (date, shift) => {
        const day = region.days.find((entry) => entry.date === date);
        return ((day && day.queues[queue]) || []).filter(([, , kind]) => kind === 'off').map(([from, to]) => [from + shift, to + shift]);
    };
    return [...hours(clock.date, 0), ...hours(clock.tomorrow, DAY_MINUTES)].reduce((joined, [from, to]) => {
        const last = joined[joined.length - 1];
        if (last && from <= last[1]) last[1] = Math.max(last[1], to);
        else joined.push([from, to]);
        return joined;
    }, []);
}

function findUpcoming(regions, picks, leadMinutes, known, now) {
    const clock = kyivClock(now);
    const found = new Map();
    picks.filter((pick) => pick.queue).forEach(({ uid, queue }) => {
        const region = regions.find((entry) => entry.uid === uid);
        if (!region || region.limited || !region.checkedAt || now - region.checkedAt > STALE_MS) return;
        if (region.emergency && !region.emergency.partial) return;
        const period = offPeriods(region, queue, clock).find(([from]) => from > clock.minutes && from - clock.minutes <= leadMinutes);
        if (!period) return;
        const [from, to] = period;
        const key = `${uid}:${queue}:${from >= DAY_MINUTES ? clock.tomorrow : clock.date}:${from % DAY_MINUTES}`;
        if (!known.has(key)) found.set(key, { key, uid, queue, from, to, left: from - clock.minutes });
    });
    return [...found.values()].sort((a, b) => a.from - b.from);
}

function describe(upcoming, language) {
    const lookup = getLocationLookup();
    const time = (minutes) => {
        if (minutes === DAY_MINUTES) return '24:00';
        const inDay = minutes % DAY_MINUTES;
        return `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
    };
    const lines = upcoming.slice(0, MAX_LINES).map(({ uid, queue, from, to }) => {
        const info = lookup.get(String(uid));
        const name = info ? (language === 'English' ? info.lat : info.name) : String(uid);
        return t('outageNotifyLine', language).replace('{region}', name).replace('{queue}', queue).replace('{from}', time(from)).replace('{to}', time(to));
    });
    const rest = upcoming.length - MAX_LINES;
    if (rest > 0) lines[MAX_LINES - 1] += ` ${t('digestAndMore', language).replace('{count}', rest)}`;
    return { title: t('outageNotifyTitle', language).replace('{minutes}', upcoming[0].left), bodyLines: lines };
}

async function check() {
    const settings = settingsStore.getSettings();
    const picks = (settings.outagePicks || []).filter((pick) => pick.queue);
    if (!settings.visualNotificationsEnabled || !settings.outageNotifyEnabled || !picks.length) return;
    const data = await getOutages();
    if (!data) return;

    const now = serverClock.now();
    const known = seen.load();
    const upcoming = findUpcoming(data.regions, picks, Number(settings.outageNotifyMinutes) || 30, known, now);
    if (!upcoming.length) return;

    [...known].forEach(([key, at]) => {
        if (now - at > FORGET_MS) known.delete(key);
    });
    upcoming.forEach(({ key }) => known.set(key, now));
    seen.save();
    const { emergency, ms } = notifyProfile.resolve(settings.notifyProfile, 'outage');
    const { notifyWithMap } = require('./notifier');
    const { openInfoWindow } = require('../windows/infoWindow');
    logEvent(`Power outage notify: ${upcoming.length} group(s), in ${upcoming[0].left} min`, 'INFO');
    await notifyWithMap({
        uids: [],
        ...describe(upcoming, settings.language),
        iconName: 'outage.png',
        color: COLOR,
        onClick: () => openInfoWindow('outages'),
        silent: true,
        emergency,
        autoCloseMs: ms,
    });
}

function startOutageNotifier() {
    const run = () => check().catch((error) => logEvent(`Outage notification failed: ${error.message}`, 'ERROR'));
    setTimeout(run, FIRST_CHECK_MS);
    return setInterval(run, CHECK_INTERVAL_MS);
}

module.exports = { startOutageNotifier, check, findUpcoming, describe };
