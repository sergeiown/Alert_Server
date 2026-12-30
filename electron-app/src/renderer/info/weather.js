// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { degrees, skyOf, weatherSvg } from '../shared/weatherIcon.js';
import { normalizeOblastName, oblastDisplayName } from '../liveMap/regionNameUtils.js';
import { buildViewSwitch, readView } from './viewSwitch.js';

const STALE_MS = 90 * 60 * 1000;
const VIEW_KEY = 'alertServer.weatherView';
const LEVEL_NAMES = { 2: 'yellow', 3: 'orange', 4: 'red' };
const KNOWN_TYPES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13]);

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function section(title) {
    const block = element('section', 'info-section');
    block.appendChild(element('h2', '', title));
    return block;
}

export function buildWeatherTab({ weather, regions, oblasts, names }, strings, isEnglish) {
    const root = document.createDocumentFragment();
    const now = Date.now();
    const locale = isEnglish ? 'en-GB' : 'uk-UA';
    const zone = { timeZone: 'Europe/Kyiv' };
    const time = (ms) => new Date(ms).toLocaleTimeString(locale, { ...zone, hour: '2-digit', minute: '2-digit' });
    const dayKey = (ms) => new Date(ms).toLocaleDateString('en-CA', zone);
    const nameOf = (uid) => {
        const name = names[uid];
        return name ? oblastDisplayName(normalizeOblastName(name), isEnglish) : '';
    };

    const moment = (ms) => {
        const key = dayKey(ms);
        if (key === dayKey(now)) return strings.infoToday.replace('{time}', time(ms));
        if (key === dayKey(now + 86400000)) return strings.infoTomorrow.replace('{time}', time(ms));
        return `${new Date(ms).toLocaleDateString(locale, { ...zone, day: 'numeric', month: 'long' })}, ${time(ms)}`;
    };
    const period = (w) =>
        w.from <= now ? strings.infoWarningUntil.replace('{to}', moment(w.to)) : strings.infoWarningPeriod.replace('{from}', moment(w.from)).replace('{to}', moment(w.to)).replace(/^./u, (letter) => letter.toUpperCase());

    const warningCard = (warning, uids) => {
        const card = element('article', `warning-card level-${LEVEL_NAMES[warning.level]}`);
        const head = element('div', 'warning-head');
        head.appendChild(element('strong', '', strings[`infoWarningType${KNOWN_TYPES.has(warning.type) ? warning.type : 0}`]));
        head.appendChild(element('span', 'warning-level', strings[`infoWarningLevel${warning.level}`]));
        card.appendChild(head);
        card.appendChild(element('p', 'warning-period', period(warning)));
        const text = isEnglish ? warning.en : warning.uk;
        if (text) card.appendChild(element('p', '', text));
        const advice = isEnglish ? warning.adviceEn : warning.adviceUk;
        if (advice) card.appendChild(element('p', '', advice));
        const places = uids.map(nameOf).filter(Boolean).join(', ');
        card.appendChild(element('p', 'warning-places', warning.mountains ? `${strings.infoCarpathians}: ${places}` : places));
        return card;
    };

    const mine = new Set(oblasts.map((o) => o.uid));
    const warningsFresh = weather.warningsAt && now - weather.warningsAt < STALE_MS;
    const active = weather.warnings.filter((w) => w.to > now);

    const own = section(strings.infoWarningsMine);
    const ownWarnings = active.map((w) => [w, w.uids.filter((uid) => mine.has(uid))]).filter(([, uids]) => uids.length);
    if (!warningsFresh) own.appendChild(element('p', 'info-note limited', weather.warningsAt ? strings.infoStaleSince.replace('{time}', moment(weather.warningsAt)) : strings.infoWarningsUnavailable));
    if (!regions.length) own.appendChild(element('p', 'info-note', strings.infoNoRegions));
    else if (ownWarnings.length) ownWarnings.forEach(([w, uids]) => own.appendChild(warningCard(w, uids)));
    else if (warningsFresh) own.appendChild(element('p', 'info-note calm', strings.infoWarningsNone));
    root.appendChild(own);

    const conditions = regions.map((region) => [region, weather.conditions.find((c) => String(c.uid) === String(region.uid))]).filter(([, c]) => c);
    if (regions.length) {
        const block = section(strings.infoWeatherNow);
        if (!conditions.length) block.appendChild(element('p', 'info-note limited', weather.waiting ? strings.trendsLoading : strings.infoWeatherUnavailable));
        else {
            const titleOf = (tag, region, c) => {
                const place = isEnglish ? c.placeEn : c.place;
                const title = element(tag, '', region.name);
                if (!region.name.endsWith(place) && !region.name.startsWith(`${place} `)) title.appendChild(element('small', '', place));
                return title;
            };
            const rangeOf = (day) => strings.infoRange.replace('{min}', degrees(day.min)).replace('{max}', degrees(day.max));
            const windOf = (c) => strings.infoWind.replace('{wind}', Math.round(c.now.wind)).replace('{gusts}', Math.round(c.now.gusts ?? c.now.wind));
            const feelsOf = (c) => strings.infoFeels.replace('{t}', degrees(c.now.feels));

            const buildRow = ([region, c]) => {
                const row = element('article', 'weather-row ui-card');
                row.appendChild(titleOf('strong', region, c));
                const current = element('span', 'weather-row-now');
                current.innerHTML = weatherSvg(c.now, 28);
                current.appendChild(element('span', '', degrees(c.now.temperature)));
                row.appendChild(current);
                const about = element('span', '', strings[skyOf(c.now.code)[1]]);
                about.appendChild(element('small', '', feelsOf(c)));
                if (c.now.wind !== null) about.appendChild(element('small', '', windOf(c)));
                row.appendChild(about);
                [[strings.infoDayToday, c.today], [strings.infoDayTomorrow, c.tomorrow]].forEach(([label, day]) => {
                    const cell = element('span', 'weather-row-day');
                    cell.append(element('small', '', label), rangeOf(day), element('small', '', strings[skyOf(day.code)[1]]));
                    row.appendChild(cell);
                });
                return row;
            };

            const buildCard = ([region, c]) => {
                const [, skyKey] = skyOf(c.now.code);
                const line = (label, day) => {
                    const row = element('div', 'weather-day');
                    row.appendChild(element('span', '', label));
                    row.appendChild(element('span', 'weather-sky', strings[skyOf(day.code)[1]]));
                    row.appendChild(element('span', 'weather-range', rangeOf(day)));
                    return row;
                };
                const card = element('article', 'weather-card ui-card');
                card.appendChild(titleOf('h3', region, c));
                const nowRow = element('div', 'weather-now');
                const picture = element('span', 'weather-icon');
                picture.innerHTML = weatherSvg(c.now, 52);
                nowRow.appendChild(picture);
                nowRow.appendChild(element('span', 'weather-temperature', degrees(c.now.temperature)));
                const about = element('span', 'weather-about');
                about.appendChild(element('span', '', strings[skyKey]));
                about.appendChild(element('small', '', feelsOf(c)));
                if (c.now.wind !== null) about.appendChild(element('small', '', windOf(c)));
                nowRow.appendChild(about);
                card.appendChild(nowRow);
                card.appendChild(line(strings.infoDayToday, c.today));
                card.appendChild(line(strings.infoDayTomorrow, c.tomorrow));
                return card;
            };

            const places = element('div');
            const show = (view) => {
                places.className = view === 'list' ? 'weather-rows' : 'weather-grid';
                places.replaceChildren(...conditions.map(view === 'list' ? buildRow : buildCard));
            };
            const top = element('div', 'weather-top');
            top.append(block.firstChild, buildViewSwitch(VIEW_KEY, strings, show));
            block.appendChild(top);
            show(readView(VIEW_KEY));
            block.appendChild(places);
        }
        root.appendChild(block);
    }

    const elsewhere = active.map((w) => [w, w.uids.filter((uid) => !mine.has(uid))]).filter(([, uids]) => uids.length);
    if (elsewhere.length) {
        const details = element('details', 'info-section');
        details.appendChild(element('summary', '', strings.infoWarningsElsewhere.replace('{count}', elsewhere.length)));
        elsewhere.forEach(([w, uids]) => details.appendChild(warningCard(w, uids)));
        root.appendChild(details);
    }

    const issued = Math.max(0, ...active.map((w) => w.sentAt));
    const source = element('p', 'info-source');
    source.textContent = `${strings.infoWarningsSource}${issued ? ` ${strings.infoIssued.replace('{time}', moment(issued))}` : ''} ${strings.infoWeatherSource}`;
    root.appendChild(source);
    return root;
}
