// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { OBLAST_BORDERS } from './oblastBorders.js';
import { RAION_BORDERS } from './raionBorders.js';
import { RAION_OBLAST } from './raionOblastMap.js';
import { normalizeOblastName, normalizeRaionName, oblastDisplayName, raionDisplayName } from './regionNameUtils.js';
import { subscribe } from './alertedRegionsStore.js';
import { FILL_SOFT_ZOOM } from './zoomTiers.js';

const BASE_ZOOM_SPAN = 0.3;
const MIN_LIST_HEIGHT_PX = 60;
const EXCEPTIONS_MAX = 6;
const LIST_GAP_PX = 14;
const SOUTH_EDGE = [44.35, 34];

function insideRing([lat, lng], ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const [latA, lngA] = ring[i];
        const [latB, lngB] = ring[j];
        if (latA > lat !== latB > lat && lng < ((lngB - lngA) * (lat - latA)) / (latB - latA) + lngA) inside = !inside;
    }
    return inside;
}

const ringsOf = (border) => (typeof border[0][0] === 'number' ? [border] : border);
const holds = (border, point) => ringsOf(border).some((ring) => insideRing(point, ring));
const nameAt = (borders, point) => Object.keys(borders).find((name) => holds(borders[name], point)) || null;

function alertsByOblast({ oblasts, raions }) {
    const groups = new Map();
    const group = (name) => {
        if (!groups.has(name)) groups.set(name, { name, whole: false, raions: 0, red: false, startedAt: 0 });
        return groups.get(name);
    };
    const note = (entry, region) => {
        if (region.alertLevel !== 'yellow') entry.red = true;
        entry.startedAt = Math.max(entry.startedAt, Date.parse(region.startedAt) || 0);
    };
    oblasts.forEach((region) => {
        const entry = group(normalizeOblastName(region.name));
        entry.whole = true;
        note(entry, region);
    });
    raions.forEach((region) => {
        const oblast = RAION_OBLAST[normalizeRaionName(region.name)];
        if (!oblast) return;
        const entry = group(oblast);
        entry.raions += 1;
        note(entry, region);
    });
    groups.forEach((entry) => {
        if (!entry.whole && entry.raions >= RAION_TOTALS.get(entry.name)) entry.whole = true;
    });
    return [...groups.values()].sort((a, b) => b.red - a.red || b.startedAt - a.startedAt);
}

const RAION_TOTALS = Object.values(RAION_OBLAST).reduce((totals, oblast) => totals.set(oblast, (totals.get(oblast) || 0) + 1), new Map());

function calmPlaces(groups) {
    const alerted = new Map(groups.map((entry) => [entry.name, entry]));
    const calm = Object.keys(OBLAST_BORDERS)
        .filter((name) => !(alerted.has(name) && alerted.get(name).whole))
        .map((name) => ({ name, partial: alerted.has(name) }))
        .sort((a, b) => a.partial - b.partial || a.name.localeCompare(b.name, 'uk'));
    return calm.length <= EXCEPTIONS_MAX ? calm : null;
}

function alertAt(point, { oblasts, raions }) {
    const raion = nameAt(RAION_BORDERS, point);
    const ownRaion = raion && raions.find((region) => normalizeRaionName(region.name) === raion);
    if (ownRaion) return { kind: 'raion', name: raion, level: ownRaion.alertLevel };
    const oblast = (raion && RAION_OBLAST[raion]) || nameAt(OBLAST_BORDERS, point);
    const ownOblast = oblast && oblasts.find((region) => normalizeOblastName(region.name) === oblast);
    return ownOblast ? { kind: 'oblast', name: oblast, level: ownOblast.alertLevel } : null;
}

function addMapSummary(map, strings, isEnglish) {
    const container = map.getContainer();
    const place = L.DomUtil.create('div', 'place-alert', container);
    const list = L.DomUtil.create('div', 'alert-list', container);
    [place, list].forEach((node) => {
        node.hidden = true;
        L.DomEvent.disableClickPropagation(node);
        L.DomEvent.disableScrollPropagation(node);
    });
    let latest = { oblasts: [], raions: [] };
    let kyivMode = false;
    let placeless = 0;
    let shownList = '';

    const showPlace = () => {
        if (kyivMode) {
            place.hidden = !placeless;
            place.className = 'place-alert red';
            place.textContent = strings.liveMapPlaceless.replace('{count}', placeless);
            return;
        }
        const { lat, lng } = map.getCenter();
        const alert = map.getZoom() >= FILL_SOFT_ZOOM ? alertAt([lat, lng], latest) : null;
        place.hidden = !alert;
        if (!alert) return;
        place.className = `place-alert ${alert.level === 'yellow' ? 'yellow' : 'red'}`;
        const name = alert.kind === 'raion' ? raionDisplayName(alert.name, isEnglish) : oblastDisplayName(alert.name, isEnglish);
        place.textContent = strings.liveMapPlaceAlert.replace('{name}', name);
    };

    const showList = () => {
        const size = map.getSize();
        const top = Math.round(map.latLngToContainerPoint(SOUTH_EDGE).y) + LIST_GAP_PX;
        const room = size.y - top - 8;
        const atBase = map.getZoom() <= map.getMinZoom() + BASE_ZOOM_SPAN;
        const groups = alertsByOblast(latest);
        list.hidden = kyivMode || !atBase || size.x > 560 || room < MIN_LIST_HEIGHT_PX || !groups.length;
        if (list.hidden) return;
        list.style.top = `${top}px`;
        const key = `${room}${JSON.stringify(groups)}`;
        if (key === shownList) return;
        shownList = key;
        const calm = calmPlaces(groups);
        const items = calm
            ? calm.map((entry) => ({ name: entry.name, tone: entry.partial ? 'yellow' : 'calm', note: entry.partial ? strings.liveMapAlertPartly : '' }))
            : groups.map((entry) => ({ name: entry.name, tone: entry.red ? 'red' : 'yellow', note: entry.whole ? '' : strings.liveMapAlertRaions.replace('{count}', entry.raions), brief: entry.whole ? '' : String(entry.raions) }));
        const title = document.createElement('h2');
        title.textContent = !calm ? strings.liveMapAlertList : calm.length ? strings.liveMapAlertAlmostAll : strings.liveMapAlertAll;
        list.classList.remove('tight');
        list.replaceChildren(
            title,
            ...items.map((entry) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = entry.tone;
                button.textContent = oblastDisplayName(entry.name, isEnglish).replace(/ (область|Region)$/, '');
                if (entry.note) {
                    const part = document.createElement('small');
                    part.textContent = entry.note;
                    button.appendChild(part);
                }
                if (entry.brief) button.dataset.brief = entry.brief;
                button.addEventListener('click', () => {
                    const border = OBLAST_BORDERS[entry.name];
                    if (border) map.fitBounds(L.latLngBounds(ringsOf(border).flat()), { animate: true, padding: [20, 20] });
                });
                return button;
            })
        );
        list.classList.toggle('tight', list.scrollHeight > list.clientHeight + 1);
        list.classList.toggle('more', list.scrollHeight > list.clientHeight + 1);
    };

    const show = () => {
        showPlace();
        showList();
    };
    subscribe((regions) => {
        latest = regions;
        show();
    });
    map.on('moveend zoomend resize', show);

    return {
        setKyivMode: (active) => {
            kyivMode = active;
            show();
        },
        setPlaceless: (count) => {
            if (placeless === count) return;
            placeless = count;
            showPlace();
        },
    };
}

export { addMapSummary, alertsByOblast, calmPlaces, alertAt, insideRing };
