// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { tileSvg } from '../hub/tileIcons.js';
import { degrees, skyOf, weatherSvg } from '../shared/weatherIcon.js';
import { isUnknown, overviewText } from '../shared/overviewText.js';

const REFRESH_MS = 5000;
const WEATHER_REFRESH_MS = 10 * 60 * 1000;
const WEATHER_SOON_MS = 8 * 1000;
const VIEW_KEY = 'alertserver.statusView';

const summary = document.getElementById('summary');
const summaryTitle = document.getElementById('summaryTitle');
const summaryHint = document.getElementById('summaryHint');
const list = document.getElementById('list');
const tilesButton = document.getElementById('viewTiles');
const listButton = document.getElementById('viewList');

let strings = null;
let overview = [];
let dataState = { state: 'ok', lastDataAt: null };
let weather = new Map();
let viewMode = readViewMode();

function readViewMode() {
    try {
        return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tiles';
    } catch (err) {
        return 'tiles';
    }
}

function saveViewMode(mode) {
    try {
        localStorage.setItem(VIEW_KEY, mode);
    } catch (err) {}
}

function toneOf(region) {
    if (region.state !== 'alert') return isUnknown(dataState.state) ? 'unknown' : 'calm';
    if (region.alertLevel === 'red') return 'red';
    if (region.alertLevel === 'yellow') return 'yellow';
    return 'active';
}

function calmLabel() {
    return dataState.state === 'waiting' ? strings.hubStatusWaiting : isUnknown(dataState.state) ? strings.hubStatusNoData : strings.hubStatusCalm;
}

function appendLines(container, lines) {
    lines.forEach((line, index) => {
        if (index > 0) container.appendChild(document.createTextNode('\n'));
        const span = document.createElement('span');
        span.textContent = line.text;
        if (line.level === 'red' || line.level === 'yellow') span.className = `threat level-${line.level}`;
        else if (index === 0 || /:$/.test(line.text)) span.className = 'lead';
        container.appendChild(span);
    });
}

function makeOpenable(element, region) {
    element.classList.add('openable');
    element.tabIndex = 0;
    element.setAttribute('role', 'button');
    const open = () => window.alertServerStatus.openRegionOnMap(region.uid);
    element.addEventListener('click', open);
    element.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        open();
    });
}

function buildWeather(region) {
    const conditions = weather.get(String(region.uid));
    if (!conditions || conditions.now.temperature === null) return [];
    const badge = document.createElement('span');
    badge.className = 'tile-weather';
    badge.innerHTML = weatherSvg(conditions.now, 24);
    badge.append(degrees(conditions.now.temperature));
    badge.title = [strings[skyOf(conditions.now.code)[1]], strings.infoFeels.replace('{t}', degrees(conditions.now.feels))].join(', ');
    return [badge];
}

function buildTile(region) {
    const tile = document.createElement('article');
    tile.className = `tile tone-${toneOf(region)}`;

    const head = document.createElement('div');
    head.className = 'tile-head';
    const name = document.createElement('span');
    name.className = 'tile-name';
    name.textContent = region.name;
    const chip = document.createElement('span');
    chip.className = 'tile-chip';
    chip.textContent = region.state === 'alert' ? strings.forecastChipActive : calmLabel();
    head.append(name, ...buildWeather(region), chip);

    const body = document.createElement('div');
    body.className = 'tile-body';
    const unknownCalm = region.state !== 'alert' && isUnknown(dataState.state);
    appendLines(body, unknownCalm ? [{ text: overviewText(strings, dataState, dataState.language).hint, level: null }, ...region.lines.slice(1)] : region.lines);

    tile.append(head, body);
    makeOpenable(tile, region);
    return tile;
}

function buildRow(region) {
    const row = document.createElement('article');
    row.className = `row tone-${toneOf(region)}`;

    const bar = document.createElement('span');
    bar.className = 'row-bar';
    const name = document.createElement('span');
    name.className = 'row-name';
    name.textContent = region.name;
    const state = document.createElement('span');
    state.className = 'row-state';
    state.textContent = region.state === 'alert' ? strings.forecastChipActive : calmLabel();
    const detail = document.createElement('span');
    detail.className = 'row-detail';
    detail.textContent =
        region.state === 'alert'
            ? `${region.typeNames.join(', ').replace(/^./u, (c) => c.toUpperCase())} - ${strings.alertOngoingDuration}: ${region.ongoingText}`
            : region.nextEtaText
              ? `${strings.statusCalmNext} ${strings.forecastEtaLabel} ${region.nextEtaText}`
              : isUnknown(dataState.state)
                ? overviewText(strings, dataState, dataState.language).hint
                : strings.statusListCalm;

    name.append(...buildWeather(region));
    row.append(bar, name, state, detail);
    makeOpenable(row, region);
    return row;
}

function syncToggle() {
    [[tilesButton, 'tiles'], [listButton, 'list']].forEach(([button, mode]) => {
        button.classList.toggle('active', viewMode === mode);
        button.setAttribute('aria-pressed', String(viewMode === mode));
    });
    list.className = viewMode === 'tiles' ? 'tiles' : 'rows';
}

function render() {
    const alerting = overview.filter((region) => region.state === 'alert');

    const unknown = alerting.length === 0 && isUnknown(dataState.state);
    const yellowOnly = alerting.length > 0 && alerting.every((region) => region.alertLevel === 'yellow');
    summary.classList.toggle('alerting', alerting.length > 0);
    summary.classList.toggle('unknown', unknown);
    summary.classList.toggle('level-yellow', yellowOnly);
    document.getElementById('summaryIcon').innerHTML = tileSvg(unknown ? 'statusUnknown' : alerting.length === 0 ? 'status' : yellowOnly ? 'statusYellow' : 'statusAlert');
    summaryTitle.textContent = alerting.length ? strings.hubStatusActive.replace('{count}', alerting.length) : strings.hubStatusCalm;
    summaryHint.textContent = !overview.length
        ? strings.statusNoRegions
        : alerting.length
          ? `${strings.activeInMonitored}: ${alerting.length}`
          : strings.trayPopupNoAlerts;
    if (unknown) {
        const text = overviewText(strings, dataState, dataState.language);
        summaryTitle.textContent = text.title;
        summaryHint.textContent = text.hint;
    }

    syncToggle();
    if (!overview.length) {
        const note = document.createElement('p');
        note.className = 'empty-note';
        note.textContent = strings.statusNoRegions;
        list.replaceChildren(note);
        return;
    }
    list.replaceChildren(...overview.map(viewMode === 'tiles' ? buildTile : buildRow));
}

async function refresh() {
    try {
        [overview, dataState] = await Promise.all([window.alertServerStatus.getOverview(), window.alertServerStatus.getState()]);
    } catch (err) {
        return;
    }
    render();
}

async function refreshWeather() {
    const data = await window.alertServerStatus.getWeather().catch(() => null);
    weather = new Map((data ? data.conditions : []).map((conditions) => [String(conditions.uid), conditions]));
    if (overview.length) render();
    setTimeout(refreshWeather, data && data.waiting ? WEATHER_SOON_MS : WEATHER_REFRESH_MS);
}

async function main() {
    strings = await window.alertServerStatus.getStrings();
    document.title = strings.menuStatus;
    document.getElementById('openLiveMap').textContent = strings.menuLiveMap;
    document.getElementById('locationsTitle').textContent = strings.statusLocationsTitle;
    tilesButton.textContent = strings.statusViewTiles;
    listButton.textContent = strings.statusViewList;

    document.getElementById('openLiveMap').addEventListener('click', () => window.alertServerStatus.openLiveMap());
    tilesButton.addEventListener('click', () => {
        viewMode = 'tiles';
        saveViewMode(viewMode);
        render();
    });
    listButton.addEventListener('click', () => {
        viewMode = 'list';
        saveViewMode(viewMode);
        render();
    });

    window.alertServerStatus.onRefresh(refresh);
    await refresh();
    setInterval(refresh, REFRESH_MS);
    refreshWeather();
}

main();
