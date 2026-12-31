// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { attachBarTip } from './barTip.js';
import { buildAddressSearch } from './outageAddress.js';
import { buildViewSwitch, readView } from './viewSwitch.js';
import { normalizeOblastName, oblastDisplayName } from '../liveMap/regionNameUtils.js';

const STALE_MS = 60 * 60 * 1000;
const MAX_PICKS = 12;
const DAY_MINUTES = 24 * 60;
const ZONE = { timeZone: 'Europe/Kyiv' };
const VIEW_KEY = 'alertServer.outageView';
let openedRow = null;
let askQueueFor = null;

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

function spanAt(intervals, minute) {
    const inside = intervals.find(([from, to]) => from <= minute && minute < to);
    if (inside) return inside;
    const from = Math.max(0, ...intervals.map(([, to]) => to).filter((to) => to <= minute));
    const to = Math.min(DAY_MINUTES, ...intervals.map(([start]) => start).filter((start) => start > minute));
    return [from, to, 'on'];
}

export function buildOutagesTab({ outages, picks, mine, names }, strings, isEnglish, onChange, redraw) {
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

    const stateOf = (today, tomorrow) => {
        const upcoming = joinDays(today, tomorrow).filter(([, to]) => to > nowMinutes);
        if (!upcoming.length) return { kind: '', text: strings.infoOutageNoMore };
        const [from, to, kind] = upcoming[0];
        if (from <= nowMinutes) return { kind, text: (kind === 'off' ? strings.infoOutageOffNow : strings.infoOutageMaybeNow).replace('{to}', moment(to)) };
        return { kind: '', text: (kind === 'off' ? strings.infoOutageNext : strings.infoOutageNextMaybe).replace('{from}', moment(from)) };
    };
    const statusLine = (today, tomorrow) => {
        const { kind, text } = stateOf(today, tomorrow);
        return element('p', `outage-status ${kind}`.trim(), text);
    };

    const barOf = (intervals, isToday) => {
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
        return bar;
    };

    const tipText = (intervals) => (share) => {
        const [from, to, kind] = spanAt(intervals, share * DAY_MINUTES);
        const text = { off: strings.infoOutageTipOff, maybe: strings.infoOutageTipMaybe, on: strings.infoOutageTipOn }[kind];
        return [`${clock(from)}-${clock(to)}`, text.replace('{hours}', ((to - from) / 60).toLocaleString(locale, { maximumFractionDigits: 1 }))];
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
        const bar = barOf(intervals, isToday);
        attachBarTip(bar, tipText(intervals));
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
        if (region.emergency) {
            const { partial, at } = region.emergency;
            const alarm = note(partial ? strings.infoOutageEmergencyPart : strings.infoOutageEmergency, 'alarm');
            if (at) alarm.appendChild(element('small', '', strings.infoOutageEmergencyAt.replace('{time}', stamp(at))));
            if (!partial) return alarm;
        }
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

    const addRegion = (value) => {
        if (!value) return;
        const uid = Number(value);
        openedRow = uid;
        askQueueFor = uid;
        onChange([...chosen, { uid, queue: '' }]);
    };
    const bar = element('label', 'outage-add', strings.infoOutageAdd);
    bar.appendChild(picker([['', strings.infoOutageAddEmpty], ...available.map((region) => [String(region.uid), region.address && !region.limited ? `${nameOf(region.uid)} · ${strings.infoAddressMark}` : nameOf(region.uid)])], '', addRegion));
    if (chosen.length < MAX_PICKS) root.appendChild(bar);

    const addressSearch = (uid, setQueue) => {
        const button = element('button', 'ui-button small outage-find', strings.infoAddressFind);
        button.type = 'button';
        const place = element('div');
        const close = () => {
            place.replaceChildren();
            button.hidden = false;
            button.focus();
        };
        button.addEventListener('click', () => {
            button.hidden = true;
            place.replaceChildren(buildAddressSearch(uid, strings, setQueue, close));
        });
        return { button, place };
    };

    const view = readView(VIEW_KEY);
    if (chosen.length) {
        const line = element('div', 'outage-top');
        if (bar.isConnected || bar.parentNode === root) line.appendChild(bar);
        line.appendChild(buildViewSwitch(VIEW_KEY, strings, redraw));
        root.appendChild(line);
    }

    const briefOf = (region, queue) => {
        if (region.limited) return { text: strings.infoOutageBriefSite };
        if (!region.checkedAt || now - region.checkedAt > STALE_MS) return { text: strings.infoOutageBriefNoData };
        if (region.emergency && !region.emergency.partial) return { kind: 'off', text: strings.infoOutageBriefEmergency };
        if (!queue) return { text: strings.infoOutageBriefPickWhy };
        const today = region.days.find((day) => day.date === todayKey);
        const tomorrow = region.days.find((day) => day.date === tomorrowKey);
        const hoursToday = today && today.queues[queue];
        const hoursTomorrow = tomorrow && tomorrow.queues[queue];
        if (!hoursToday) return { text: strings.infoOutageBriefNoToday };
        return { ...stateOf(hoursToday, hoursTomorrow), today: hoursToday, tomorrow: hoursTomorrow || null };
    };

    const toggles = new Map();
    const buildRow = (region, queue, card) => {
        const row = element('article', 'outage-row ui-card');
        const brief = briefOf(region, queue);
        const head = element('button', 'outage-row-head');
        head.type = 'button';
        const name = element('strong', '', nameOf(region.uid));
        if (queue) name.appendChild(element('small', '', strings.infoOutageBriefQueue.replace('{queue}', queue)));
        else if (!region.limited) name.appendChild(element('small', 'wanted', strings.infoOutageBriefPick));
        head.append(name, element('span', `outage-row-state ${brief.kind || ''}`.trim(), brief.text));
        const days = element('span', 'outage-row-days');
        if (brief.today) {
            [[strings.infoDayToday, brief.today, true], [strings.infoDayTomorrow, brief.tomorrow, false]].forEach(([label, intervals, isToday]) => {
                const day = element('span', 'outage-row-day');
                day.appendChild(element('small', '', label));
                day.appendChild(intervals ? barOf(intervals, isToday) : element('span', 'outage-row-none', strings.infoOutageNoTomorrow));
                days.appendChild(day);
            });
        }
        head.appendChild(days);
        const show = (open) => {
            head.setAttribute('aria-expanded', String(open));
            if (open) row.appendChild(card);
            else card.remove();
        };
        toggles.set(region.uid, show);
        head.addEventListener('click', () => {
            const previous = openedRow;
            openedRow = previous === region.uid ? null : region.uid;
            if (toggles.has(previous)) toggles.get(previous)(false);
            if (openedRow === null) return;
            show(true);
            row.scrollIntoView({ block: 'nearest' });
        });
        row.appendChild(head);
        show(openedRow === region.uid);
        return row;
    };

    const grid = element('div', view === 'list' ? 'outage-rows' : 'outage-grid');
    chosen.forEach((pick, index) => {
        const region = available.find((entry) => entry.uid === pick.uid);
        const card = element('article', view === 'list' ? 'outage-card' : 'outage-card ui-card');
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
            const queues = picker([['', strings.infoOutageQueueEmpty], ...region.queues.map((name) => [name, name])], queue, setQueue);
            label.appendChild(queues);
            if (!queue) {
                queues.classList.add('wanted');
                if (askQueueFor === region.uid) {
                    askQueueFor = null;
                    requestAnimationFrame(() => {
                        card.scrollIntoView({ block: 'nearest' });
                        queues.focus();
                    });
                }
            }
            const choice = element('div', 'outage-choose');
            choice.appendChild(label);
            head.appendChild(choice);
            if (region.address) {
                const { button, place } = addressSearch(region.uid, setQueue);
                choice.appendChild(button);
                card.appendChild(place);
            }
            schedule(card, region, queue);
            if (region.note === 'cek') card.appendChild(element('p', 'outage-meta', strings.infoOutageCek));
            actions.appendChild(siteLink(region.url));
        }
        const remove = element('button', 'ui-button small', strings.infoOutageRemove);
        remove.type = 'button';
        remove.addEventListener('click', () => onChange(chosen.filter((other, place) => place !== index)));
        actions.appendChild(remove);
        card.appendChild(actions);
        grid.appendChild(view === 'list' ? buildRow(region, region.limited || !region.queues.includes(pick.queue) ? '' : pick.queue, card) : card);
    });
    if (chosen.length) root.appendChild(grid);
    else root.appendChild(element('p', 'info-note', strings.infoOutagesNoRegions));

    const mirrored = chosen.some((pick) => available.find((entry) => entry.uid === pick.uid).mirror);
    root.appendChild(element('p', 'info-source', mirrored ? `${strings.infoOutageNotice} ${strings.infoOutageMirror}` : strings.infoOutageNotice));
    return root;
}
