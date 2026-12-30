// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { degrees, weatherSvg } from '../shared/weatherIcon.js';
import { OBLAST_MIN_ZOOM, RAION_MIN_ZOOM } from './zoomTiers.js';
import { isCompact, isPhone, overlap, threatBoxes, visibleLabels } from './crowd.js';

const REFRESH_MS = 10 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const OUTDATED_MS = 3 * 60 * 60 * 1000;
const KYIV_UID = 31;
const PANE = 'weatherPane';
const PANE_Z = 580;
const STORE = 'alertServer.weatherVisible';
const GAP_PX = 2;
const SPARSE_GAP_PX = 12;
const SHIFTS = [[0, 0], [0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -2], [0, 2]];
const NEAR_SHIFTS = SHIFTS.slice(0, 5);
const NAME_HALF_WIDTH_PX = 50;
const MAIN_CITIES = [31, 27, 18, 22, 9];
const COUNTRY_ZOOM_SPAN = 0.75;
const EVENTS = 'zoomend resize overlayadd overlayremove threatsdrawn labelsarranged';

const reading = (item, size) => `${weatherSvg(item, size)}<span>${degrees(item.temperature)}</span>`;
const nameHalfHeight = (zoom) => 9 + (zoom - RAION_MIN_ZOOM) * 2;

function spotsFor(width, height, zoom, compact) {
    if (zoom < OBLAST_MIN_ZOOM && !compact) return [[0, 0]];
    if (zoom < RAION_MIN_ZOOM) return (compact ? NEAR_SHIFTS : SHIFTS).map(([x, y]) => [x * width * 0.75, y * (height + GAP_PX)]);
    const lift = nameHalfHeight(zoom) + height / 2 + GAP_PX;
    const aside = NAME_HALF_WIDTH_PX + width / 2 + GAP_PX;
    return [[0, -lift], [0, lift], [aside, 0], [-aside, 0]];
}

function placeAll(boxes, taken, zoom, compact = false, threats = []) {
    const busy = [...taken, ...threats];
    const sparse = zoom < OBLAST_MIN_ZOOM;
    const gap = sparse ? SPARSE_GAP_PX : GAP_PX;
    return boxes.map((box) => {
        let best = null;
        for (const [dx, dy] of spotsFor(box.right - box.left, box.bottom - box.top, zoom, compact)) {
            const moved = { left: box.left + dx, right: box.right + dx, top: box.top + dy, bottom: box.bottom + dy };
            const cost = busy.reduce((sum, other) => sum + overlap(moved, other, gap), 0);
            if (!best || cost < best.cost) best = { cost, dx, dy, moved };
            if (!cost) break;
        }
        const onThreat = threats.some((threat) => overlap(best.moved, threat, 0) > 0);
        const hidden = onThreat || ((zoom < RAION_MIN_ZOOM || compact) && best.cost > 0);
        if (!hidden) busy.push(best.moved);
        return { ...best, hidden };
    });
}

const WeatherLayer = L.LayerGroup.extend({
    initialize: function (strings, attribution) {
        L.LayerGroup.prototype.initialize.call(this, [], { attribution });
        this._title = strings.liveMapLayerWeather;
        this._items = [];
        this._kyivMode = false;
        this._timer = null;
        this._corner = L.control({ position: 'bottomleft' });
        this._corner.onAdd = () => L.DomUtil.create('div', 'weather-corner');
    },

    onAdd: function (map) {
        if (!map.getPane(PANE)) {
            map.createPane(PANE).style.zIndex = PANE_Z;
            map.getPane(PANE).style.pointerEvents = 'none';
        }
        this._map = map;
        map.on(EVENTS, this._schedulePlacing, this);
        this._corner.addTo(map);
        this._draw();
        this._load();
    },

    onRemove: function (map) {
        clearTimeout(this._timer);
        cancelAnimationFrame(this._frame);
        this._frame = null;
        map.off(EVENTS, this._schedulePlacing, this);
        this._corner.remove();
        this.clearLayers();
        this._map = null;
    },

    setKyivMode: function (active) {
        this._kyivMode = active;
        if (this._map) this._draw();
    },

    _load: async function () {
        clearTimeout(this._timer);
        const data = await window.alertServerLiveMap.getWeather().catch(() => null);
        if (!this._map) return;
        clearTimeout(this._timer);
        if (data && data.items.length) this._items = data.items;
        this._draw();
        this._timer = setTimeout(() => this._load(), !data || data.waiting ? RETRY_MS : REFRESH_MS);
    },

    _draw: function () {
        this.clearLayers();
        const items = this._items.filter((item) => item.temperature !== null && Date.now() - item.at < OUTDATED_MS);
        const kyiv = this._kyivMode && items.find((item) => item.uid === KYIV_UID);
        const box = this._corner.getContainer();
        box.style.display = kyiv ? '' : 'none';
        box.innerHTML = kyiv ? reading(kyiv, 24) : '';
        box.setAttribute('aria-label', `${this._title}: ${kyiv ? degrees(kyiv.temperature) : ''}`);
        if (this._kyivMode) return;
        items.forEach((item) => {
            const icon = L.divIcon({ className: 'map-label-anchor', html: `<span class="weather-chip">${reading(item, 18)}</span>`, iconSize: [0, 0], iconAnchor: [0, 0] });
            const marker = L.marker([item.lat, item.lng], { icon, pane: PANE, interactive: false, keyboard: false });
            this.addLayer(marker);
            marker.getElement().firstChild.dataset.uid = item.uid;
        });
        this._schedulePlacing();
    },

    _schedulePlacing: function () {
        if (this._frame) return;
        this._frame = requestAnimationFrame(() => {
            this._frame = null;
            this._place();
        });
    },

    _place: function () {
        if (!this._map || this._kyivMode) return;
        const compact = isCompact();
        const wholeCountry = isPhone() && this._map.getZoom() < this._map.getMinZoom() + COUNTRY_ZOOM_SPAN;
        const rankOf = (chip) => {
            const place = MAIN_CITIES.indexOf(Number(chip.dataset.uid));
            return place < 0 ? MAIN_CITIES.length : place;
        };
        const all = [...this._map.getPane(PANE).querySelectorAll('.weather-chip')];
        all.forEach((chip) => {
            chip.style.translate = '';
            chip.style.visibility = 'hidden';
        });
        const chips = all.filter((chip) => !wholeCountry || MAIN_CITIES.includes(Number(chip.dataset.uid)));
        if (compact) chips.sort((a, b) => rankOf(a) - rankOf(b));
        const taken = visibleLabels(this._map).map((label) => label.getBoundingClientRect());
        const boxes = chips.map((chip) => chip.getBoundingClientRect());
        placeAll(boxes, taken, this._map.getZoom(), compact, threatBoxes(this._map)).forEach(({ dx, dy, hidden }, i) => {
            chips[i].style.visibility = hidden ? 'hidden' : '';
            chips[i].style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
        });
    },
});

function storedVisible() {
    try {
        return localStorage.getItem(STORE) !== '0';
    } catch (err) {
        return true;
    }
}

function addWeatherLayer(map, strings, attribution) {
    const layer = new WeatherLayer(strings, attribution);
    if (storedVisible()) layer.addTo(map);
    map.on('overlayadd overlayremove', (event) => {
        if (event.layer !== layer) return;
        try {
            localStorage.setItem(STORE, event.type === 'overlayadd' ? '1' : '0');
        } catch (err) {
            void err;
        }
    });
    return layer;
}

export { addWeatherLayer, placeAll };
