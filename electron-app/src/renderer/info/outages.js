// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { buildAddressSearch } from './outageAddress.js';
import { normalizeOblastName, oblastDisplayName } from '../liveMap/regionNameUtils.js';

const STALE_MS = 60 * 60 * 1000;
const MAX_PICKS = 12;
const DAY_MINUTES = 24 * 60;
const ZONE = { timeZone: 'Europe/Kyiv' };

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

function siteName(url) {
    const { hostname, pathname } = new URL(url);
    return hostname === 't.me' ? hostname + pathname : hostname.replace(/^www\./, '');
}

function joinDays(today, tomorrow) {
    const all = [...today, ...(tomorrow || []).map(([from, to, kind]) => [from + DAY_MINUTES, to + DAY_MINUTES, kind])];
    return all.reduce((joined, [from, to, kind]) => {
        const last = joined[joined.length - 1];
        if (last && last[1] === from && last[2] === kind) last[1] = to;
        else joined.push([from, to, kind]);
        return joined;
    }, []);
}

export function buildOutagesTab({ outages, picks, mine, names }, strings, isEnglish, onChange) {
    const root = document.createDocumentFragment();
    const nameOf = (uid) => (names[uid] ? oblastDisplayName(normalizeOblastName(names[uid]), isEnglish) : '');
    const byName = (a, b) => nameOf(a.uid).localeCompare(nameOf(b.uid), isEnglish ? 'en' : 'uk');
    const available = [...outages.regions].sort(byName);
    const isMine = (region) => mine.some((uid) => String(uid) === String(region.uid));
    const chosen = (picks || available.filter(isMine).map((region) => ({ uid: region.uid, queue: '' }))).filter((pick) => available.some((region) => region.uid === pick.uid));

    const now = Date.now();
    const locale = isEnglish ? 'en-GB' : 'uk-UA';
    const dayKey = (ms) => new Date(ms).toLocaleDateString('en-CA', ZONE);
    const timeOf = (ms) => new Date(ms).toLocaleTimeString('en-GB', { ...ZONE, hour: '2-digit', minute: '2-digit' });
    const todayKey = dayKey(now);
    const tomorrowKey = new Date(Date.parse(todayKey) + 86400000).toISOString().slice(0, 10);
    const nowMinutes = timeOf(now).split(':').reduce((hours, minutes) => Number(hours) * 60 + Number(minutes));

    const stamp = (ms) => {
        if (dayKey(ms) === todayKey) return strings.infoToday.replace('{time}', timeOf(ms));
        return `${new Date(ms).toLocaleDateString(locale, { ...ZONE, day: 'numeric', month: 'long' })}, ${timeOf(ms)}`;
    };
    const moment = (minutes) => {
        if (minutes === DAY_MINUTES) return clock(DAY_MINUTES);
        return minutes < DAY_MINUTES ? clock(minutes) : strings.infoTomorrow.replace('{time}', clock(minutes - DAY_MINUTES));
    };

    const statusLine = (today, tomorrow) => {
        const upcoming = joinDays(today, tomorrow).filter(([, to]) => to > nowMinutes);
        if (!upcoming.length) return element('p', 'outage-status', strings.infoOutageNoMore);
        const [from, to, kind] = upcoming[0];
        if (from <= nowMinutes) return element('p', `outage-status ${kind}`, (kind === 'off' ? strings.infoOutageOffNow : strings.infoOutageMaybeNow).replace('{to}', moment(to)));
        return element('p', 'outage-status', (kind === 'off' ? strings.infoOutageNext : strings.infoOutageNextMaybe).replace('{from}', moment(from)));
    };

    const dayRow = (label, intervals, isToday) => {
        const row = element('div', 'outage-day');
        const head = element('div', 'outage-day-head');
        head.appendChild(element('strong', '', label));
        row.appendChild(head);
        if (!Array.isArray(intervals)) {
            head.appendChild(element('span', '', intervals));
            return row;
        }
        const off = intervals.filter(([, , kind]) => kind === 'off').reduce((sum, [from, to]) => sum + to - from, 0);
        if (off) head.appendChild(element('span', '', strings.infoOutageHours.replace('{hours}', (off / 60).toLocaleString(locale))));
        else if (!intervals.length) head.appendChild(element('span', '', strings.infoOutageDayNone));
        const bar = element('div', 'outage-bar');
        bar.setAttribute('aria-hidden', 'true');
        intervals.forEach(([from, to, kind]) => {
            const part = element('span', kind);
            part.style.left = `${(from / DAY_MINUTES) * 100}%`;
            part.style.width = `${((to - from) / DAY_MINUTES) * 100}%`;
            bar.appendChild(part);
        });
        if (isToday) {
            const line = element('span', 'outage-now');
            line.style.left = `${(nowMinutes / DAY_MINUTES) * 100}%`;
            bar.appendChild(line);
        }
        row.appendChild(bar);
        const scale = element('div', 'outage-scale');
        [0, 6, 12, 18, 24].forEach((hour) => scale.appendChild(element('span', '', String(hour))));
        row.appendChild(scale);
        if (intervals.length) {
            const list = element('p', 'outage-list');
            intervals.forEach(([from, to, kind]) => list.appendChild(element('span', kind, `${clock(from)}-${clock(to)}${kind === 'maybe' ? ` ${strings.infoOutageMaybe}` : ''}`)));
            row.appendChild(list);
        }
        return row;
    };

    const siteLink = (url, text = strings.infoOutageSite) => {
        const button = element('button', 'outage-link', text);
        button.type = 'button';
        button.addEventListener('click', () => window.alertServerInfo.openExternal(url));
        return button;
    };

    const schedule = (card, region, queue) => {
        const note = (text, extra = '') => card.appendChild(element('p', `outage-note ${extra}`, text));
        if (!region.checkedAt) return note(strings.infoOutageUnavailable);
        if (now - region.checkedAt > STALE_MS) return note(strings.infoOutageStale.replace('{time}', stamp(region.checkedAt)));
        if (region.emergency && !region.emergency.partial) return note(strings.infoOutageEmergency, 'alarm');
        if (region.emergency) note(strings.infoOutageEmergencyPart, 'alarm');
        if (!queue) return note(region.address ? strings.infoOutagePickAddress : strings.infoOutagePick);

        const today = region.days.find((day) => day.date === todayKey);
        const tomorrow = region.days.find((day) => day.date === tomorrowKey);
        if ([today, tomorrow].some((day) => day && day.changed)) note(strings.infoOutageChanged, 'alarm');
        const hoursToday = today && (today.queues[queue] || null);
        const hoursTomorrow = tomorrow && (tomorrow.queues[queue] || null);
        if (hoursToday) {
            card.appendChild(statusLine(hoursToday, hoursTomorrow));
            card.appendChild(dayRow(strings.infoDayToday, hoursToday, true));
        } else note(today ? strings.infoOutageUnreadable : strings.infoOutageNoToday);
        card.appendChild(dayRow(strings.infoDayTomorrow, hoursTomorrow || (tomorrow ? strings.infoOutageUnreadable : strings.infoOutageNoTomorrow), false));
        const updatedAt = Math.max(0, ...[today, tomorrow].map((day) => (day && day.updatedAt) || 0));
        if (updatedAt) card.appendChild(element('p', 'outage-meta', strings.infoOutageUpdated.replace('{time}', stamp(updatedAt))));
        return null;
    };

    const picker = (options, value, change) => {
        const select = element('select', 'ui-select');
        options.forEach(([key, text]) => {
            const option = element('option', '', text);
            option.value = key;
            select.appendChild(option);
        });
        select.value = value;
        select.addEventListener('change', () => change(select.value));
        return select;
    };

    const bar = element('label', 'outage-add', strings.infoOutageAdd);
    bar.appendChild(picker([['', strings.infoOutageAddEmpty], ...available.map((region) => [String(region.uid), region.address && !region.limited ? `${nameOf(region.uid)} · ${strings.infoAddressMark}` : nameOf(region.uid)])], '', (uid) => uid && onChange([...chosen, { uid: Number(uid), queue: '' }])));
    if (chosen.length < MAX_PICKS) root.appendChild(bar);

    const addressLink = (uid, setQueue) => {
        const button = element('button', 'outage-link outage-find', strings.infoAddressFind);
        button.type = 'button';
        button.addEventListener('click', () => button.replaceWith(search));
        const search = element('div');
        button.addEventListener('click', () => search.replaceChildren(buildAddressSearch(uid, strings, setQueue, () => search.replaceWith(button))));
        return button;
    };

    const grid = element('div', 'outage-grid');
    chosen.forEach((pick, index) => {
        const region = available.find((entry) => entry.uid === pick.uid);
        const card = element('article', 'outage-card ui-card');
        const title = element('h3', '', nameOf(region.uid));
        title.appendChild(element('small', '', region.operator));
        const head = element('div', 'outage-head');
        head.appendChild(title);
        card.appendChild(head);
        const actions = element('div', 'outage-actions');
        if (region.limited) {
            card.appendChild(element('p', 'outage-note', strings.infoOutageSiteOnly));
            actions.appendChild(siteLink(region.url, siteName(region.url)));
        } else {
            const queue = region.queues.includes(pick.queue) ? pick.queue : '';
            const setQueue = (value) => onChange(chosen.map((other, place) => (place === index ? { uid: pick.uid, queue: value } : other)));
            const label = element('label', 'outage-queue', strings.infoOutageQueue);
            label.appendChild(picker([['', strings.infoOutageQueueEmpty], ...region.queues.map((name) => [name, name])], queue, setQueue));
            head.appendChild(label);
            if (region.address) card.appendChild(addressLink(region.uid, setQueue));
            schedule(card, region, queue);
            if (region.note === 'cek') card.appendChild(element('p', 'outage-meta', strings.infoOutageCek));
            if (region.mirror) card.appendChild(element('p', 'outage-meta', strings.infoOutageMirror));
            actions.appendChild(siteLink(region.url));
        }
        const remove = element('button', 'outage-link', strings.infoOutageRemove);
        remove.type = 'button';
        remove.addEventListener('click', () => onChange(chosen.filter((other, place) => place !== index)));
        actions.appendChild(remove);
        card.appendChild(actions);
        grid.appendChild(card);
    });
    if (chosen.length) root.appendChild(grid);
    else root.appendChild(element('p', 'info-note', strings.infoOutagesNoRegions));

    root.appendChild(element('p', 'info-source', strings.infoOutageNotice));
    return root;
}
