// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { OBLAST_BORDERS } from './oblastBorders.js';
import { RAION_BORDERS } from './raionBorders.js';
import { CITY_BORDERS } from './cityBorders.js';
import { KYIV_RAION_BORDERS } from './kyivRaionBorders.js';
import {
    subscribe as subscribeAlertedRegions,
    getOblastStartedAt,
    getRaionStartedAt,
    getOblastAlertTypeName,
    getRaionAlertTypeName,
    getOblastAlertLevel,
    getRaionAlertLevel,
    getOblastHasBothLevels,
    getRaionHasBothLevels,
    getOblastThreats,
    getRaionThreats,
    getKyivRaionStartedAt,
    getKyivRaionAlertLevel,
    getKyivRaionHasBothLevels,
    getKyivRaionThreats,
} from './alertedRegionsStore.js';
import { alertPopupHtml } from './alertPopup.js';
import { RAION_OBLAST } from './raionOblastMap.js';
import { RAION_MIN_ZOOM, FILL_SOFT_ZOOM } from './zoomTiers.js';
import { RAION_EN_BY_UK } from './raionLabels.js';
import { oblastDisplayName, raionDisplayName } from './regionNameUtils.js';
import { pulseLayerStyle, PULSE_TOTAL_MS } from './alertFillPulse.js';
import { clockNow } from './clock.js';

const RESHADE_MS = 60000;
const TIER_MS = 30 * 60 * 1000;

const RED_LIGHT_SHADES = ['#e6ac9f', '#e2a496', '#df9d8d', '#db9584', '#d68d7b', '#d18572'];
const RED_DARK_SHADES = ['#5c3934', '#603b35', '#653e37', '#6a4139', '#70443b', '#76483d'];
const YELLOW_LIGHT_SHADES = ['#e8d59f', '#e6cf8f', '#e3c880', '#e0c270', '#ddbb61', '#dab551'];
const YELLOW_DARK_SHADES = ['#5c5230', '#605432', '#655735', '#6a5a37', '#705d39', '#76603b'];

const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
const RED_SHADES = isDark ? RED_DARK_SHADES : RED_LIGHT_SHADES;
const YELLOW_SHADES = isDark ? YELLOW_DARK_SHADES : YELLOW_LIGHT_SHADES;
const ALERTED_FILL_OPACITY = isDark ? 0.32 : 0.26;
const SOFT_FILL_OPACITY = isDark ? 0.18 : 0.15;
const NEUTRAL_COLOR = isDark ? '#8f9aa8' : '#6b6350';
const NEUTRAL_FILL_OPACITY = isDark ? 0.06 : 0.05;

const ALERTED_BORDER_OPACITY = isDark ? 0.7 : 0.75;
const LIGHT_BORDER_DARKEN = 0.6;

function borderColorFor(shade) {
    if (isDark) return shade;
    const channels = [1, 3, 5].map((index) => Math.round(parseInt(shade.slice(index, index + 2), 16) * LIGHT_BORDER_DARKEN));
    return `#${channels.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

function alertedDistrictNames(oblastName, isEnglish) {
    return Object.keys(RAION_BORDERS)
        .filter((name) => RAION_OBLAST[name] === oblastName && getRaionStartedAt(name))
        .map((name) => (isEnglish ? RAION_EN_BY_UK.get(name) || name : name));
}

function shadeFor(startedAt, now, alertLevel) {
    const shades = alertLevel === 'yellow' ? YELLOW_SHADES : RED_SHADES;
    const elapsed = now - new Date(startedAt).getTime();
    const tier = Math.min(shades.length - 1, Math.max(0, Math.floor(elapsed / TIER_MS)));
    return shades[tier];
}

const DUAL_LEVEL_PATTERN_ID = 'kyiv-dual-level-hatch';

function ensureDualLevelPattern(map) {
    const svg = map.getPane('overlayPane').querySelector('svg');
    if (!svg || svg.querySelector(`#${DUAL_LEVEL_PATTERN_ID}`)) return;

    let defs = svg.querySelector('defs');
    if (!defs) {
        defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        svg.insertBefore(defs, svg.firstChild);
    }

    const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
    pattern.setAttribute('id', DUAL_LEVEL_PATTERN_ID);
    pattern.setAttribute('width', '14');
    pattern.setAttribute('height', '14');
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    pattern.setAttribute('patternTransform', 'rotate(45)');

    const redRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    redRect.setAttribute('width', '7');
    redRect.setAttribute('height', '14');
    redRect.setAttribute('fill', RED_SHADES[2]);
    pattern.appendChild(redRect);

    const yellowRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    yellowRect.setAttribute('x', '7');
    yellowRect.setAttribute('width', '7');
    yellowRect.setAttribute('height', '14');
    yellowRect.setAttribute('fill', YELLOW_SHADES[2]);
    pattern.appendChild(yellowRect);

    defs.appendChild(pattern);
}

const KYIV_AREA_CENTER = [50.4, 30.525];
const KYIV_AREA_RADIUS_KM = 45;

function ringNearKyiv(ring) {
    const toRad = Math.PI / 180;
    const cosLat = Math.cos(KYIV_AREA_CENTER[0] * toRad);
    return ring.some(([lat, lon]) => {
        const dy = (lat - KYIV_AREA_CENTER[0]) * 111.32;
        const dx = (lon - KYIV_AREA_CENTER[1]) * 111.32 * cosLat;
        return Math.hypot(dx, dy) <= KYIV_AREA_RADIUS_KM;
    });
}

const RegionStatusLayer = L.LayerGroup.extend({
    initialize: function (strings, language) {
        L.LayerGroup.prototype.initialize.call(this);
        this._strings = strings;
        this._language = language;
        this._kyivModeActive = false;
        this._shapes = new Map();
        this._wantedKeys = null;
    },

    setKyivMode: function (active) {
        if (this._kyivModeActive === active) return;
        this._kyivModeActive = active;
        this._hardClear();
        this._render();
    },

    onAdd: function (map) {
        this._map = map;
        map.on('zoomend', this._onZoomEnd, this);
        this._unsubscribe = subscribeAlertedRegions(() => this._render());
        this._reshadeTimer = setInterval(() => this._render(), RESHADE_MS);
        this._render();
    },

    onRemove: function (map) {
        map.off('zoomend', this._onZoomEnd, this);
        if (this._unsubscribe) this._unsubscribe();
        if (this._reshadeTimer) clearInterval(this._reshadeTimer);
        this._hardClear();

        L.LayerGroup.prototype.onRemove.call(this, map);
    },

    _onZoomEnd: function () {
        const container = this._map.getContainer();
        container.classList.add('zoom-no-fill-animate');
        this._render();
        requestAnimationFrame(() => {
            requestAnimationFrame(() => container.classList.remove('zoom-no-fill-animate'));
        });
    },

    _hardClear: function () {
        this._shapes.forEach((shape) => {
            if (shape.fadeOutTimer) clearTimeout(shape.fadeOutTimer);
            if (shape.list) shape.list.forEach(clearTimeout);
            this.removeLayer(shape.layer);
        });
        this._shapes.clear();
    },

    _upsertShape: function (key, rings, style, popupArgs) {
        this._wantedKeys.add(key);
        const styleKey = JSON.stringify(style);
        const shape = this._shapes.get(key);

        if (shape) {
            if (shape.fadeOutTimer) {
                clearTimeout(shape.fadeOutTimer);
                shape.fadeOutTimer = null;
            }
            shape.popupArgs = popupArgs;
            if (shape.styleKey !== styleKey) {
                shape.styleKey = styleKey;
                pulseLayerStyle(shape.layer, shape, style);
            }
            return;
        }

        const newShape = { layer: null, popupArgs, fadeOutTimer: null, styleKey };
        const layer = L.polygon(rings, {
            className: !this._kyivModeActive ? 'alert-status-shape' : key.startsWith('raion:') ? 'alert-status-shape kyiv-area-shape' : key.startsWith('kyivRaion:') ? 'alert-status-shape kyiv-city-shape' : 'alert-status-shape',
            ...style,
            opacity: 0,
            fillOpacity: 0,
        }).bindPopup(() => {
            const args = newShape.popupArgs;
            return alertPopupHtml(
                args.displayName,
                args.startedAt,
                args.alertTypeName,
                this._strings,
                this._language,
                args.inheritedFromName,
                args.alertLevel,
                args.threatLines,
                args.districtNames
            );
        });
        newShape.layer = layer;
        this._shapes.set(key, newShape);
        layer.addTo(this);

        const el = layer.getElement();
        if (el) void el.offsetWidth;
        pulseLayerStyle(layer, newShape, style);
    },

    _pruneUnwanted: function () {
        this._shapes.forEach((shape, key) => {
            if (this._wantedKeys.has(key) || shape.fadeOutTimer) return;
            shape.styleKey = null;
            pulseLayerStyle(shape.layer, shape, { ...shape.layer.options, opacity: 0, fillOpacity: 0 });
            shape.fadeOutTimer = setTimeout(() => {
                this.removeLayer(shape.layer);
                this._shapes.delete(key);
            }, PULSE_TOTAL_MS);
        });
    },

    _renderShape: function (
        key,
        rings,
        displayName,
        ownStartedAt,
        now,
        popupStartedAt,
        popupAlertTypeName,
        inheritedFromName,
        alertLevel,
        hasBothLevels,
        forceBorder,
        popupThreatLines,
        districtNames
    ) {
        const alerted = Boolean(ownStartedAt);
        const close = !key.startsWith('kyivRaion:') && this._map.getZoom() >= FILL_SOFT_ZOOM;
        if (close && !alerted) return;
        const baseMapBorder = !key.startsWith('kyivRaion:') && this._map.getZoom() < RAION_MIN_ZOOM;
        const color = alerted ? shadeFor(ownStartedAt, now, alertLevel) : NEUTRAL_COLOR;
        const fillColor = alerted && hasBothLevels ? `url(#${DUAL_LEVEL_PATTERN_ID})` : color;

        this._upsertShape(
            key,
            rings,
            {
                color: alerted ? borderColorFor(color) : color,
                weight: (alerted || forceBorder) && !baseMapBorder ? 1 : 0,
                opacity: alerted ? ALERTED_BORDER_OPACITY : forceBorder ? (isDark ? 0.6 : 0.35) : 0,
                fillColor,
                fillOpacity: !alerted ? NEUTRAL_FILL_OPACITY : close ? SOFT_FILL_OPACITY : ALERTED_FILL_OPACITY,
            },
            {
                displayName,
                startedAt: popupStartedAt,
                alertTypeName: popupAlertTypeName,
                inheritedFromName,
                alertLevel,
                threatLines: popupThreatLines,
                districtNames,
            }
        );
    },

    _drawKyivRaions: function (isEnglish, now) {
        const cityStartedAt = getOblastStartedAt('Київ');
        const cityAlertTypeName = getOblastAlertTypeName('Київ');
        const cityAlertLevel = getOblastAlertLevel('Київ');
        const cityDisplayName = oblastDisplayName('Київ', isEnglish);
        const cityHasBothLevels = getOblastHasBothLevels('Київ');
        const cityThreats = cityHasBothLevels ? getOblastThreats('Київ') : null;

        Object.entries(KYIV_RAION_BORDERS).forEach(([name, ring]) => {
            const ownStartedAt = getKyivRaionStartedAt(name);
            const displayName = isEnglish ? `${name} District` : `${name} район`;
            const key = `kyivRaion:${name}`;

            if (!ownStartedAt) {
                this._renderShape(
                    key,
                    [ring],
                    displayName,
                    cityStartedAt,
                    now,
                    cityStartedAt,
                    cityAlertTypeName,
                    cityStartedAt ? cityDisplayName : null,
                    cityAlertLevel,
                    cityHasBothLevels,
                    true,
                    cityThreats
                );
                return;
            }

            const ownAlertLevel = getKyivRaionAlertLevel(name);
            const hasBothLevels = getKyivRaionHasBothLevels(name);
            const threats = getKyivRaionThreats(name);
            this._renderShape(
                key,
                [ring],
                displayName,
                ownStartedAt,
                now,
                ownStartedAt,
                null,
                null,
                ownAlertLevel,
                hasBothLevels,
                true,
                threats
            );
        });
    },

    _render: function () {
        this._wantedKeys = new Set();
        if (this._map) ensureDualLevelPattern(this._map);
        const now = clockNow();
        const isEnglish = this._language === 'English';

        if (this._kyivModeActive) {
            Object.entries(RAION_BORDERS).forEach(([name, ring]) => {
                if (RAION_OBLAST[name] === 'Київська' && ringNearKyiv(ring)) this._drawRaion(name, ring, isEnglish, now);
            });
            this._drawKyivRaions(isEnglish, now);
            this._pruneUnwanted();
            this._wantedKeys = null;
            return;
        }

        const raionTier = this._map.getZoom() >= RAION_MIN_ZOOM;

        Object.entries(raionTier ? {} : OBLAST_BORDERS).forEach(([name, rings]) => {
            const startedAt = getOblastStartedAt(name);
            const alertTypeName = getOblastAlertTypeName(name);
            const alertLevel = getOblastAlertLevel(name);
            const hasBothLevels = getOblastHasBothLevels(name);
            const threats = hasBothLevels ? getOblastThreats(name) : null;
            const districtNames = startedAt ? null : alertedDistrictNames(name, isEnglish);
            this._renderShape(
                `oblast:${name}`,
                rings,
                oblastDisplayName(name, isEnglish),
                startedAt,
                now,
                startedAt,
                alertTypeName,
                null,
                alertLevel,
                hasBothLevels,
                false,
                threats,
                districtNames
            );
        });

        if (CITY_BORDERS['Київ']) {
            const startedAt = getOblastStartedAt('Київ');
            const alertTypeName = getOblastAlertTypeName('Київ');
            const alertLevel = getOblastAlertLevel('Київ');
            const hasBothLevels = getOblastHasBothLevels('Київ');
            const threats = hasBothLevels ? getOblastThreats('Київ') : null;
            this._renderShape(
                'city:Kyiv',
                [CITY_BORDERS['Київ']],
                oblastDisplayName('Київ', isEnglish),
                startedAt,
                now,
                startedAt,
                alertTypeName,
                null,
                alertLevel,
                hasBothLevels,
                false,
                threats
            );
        }

        Object.entries(RAION_BORDERS).forEach(([name, ring]) => {
            const ownStartedAt = getRaionStartedAt(name);
            const ownAlertTypeName = getRaionAlertTypeName(name);
            const ownAlertLevel = getRaionAlertLevel(name);
            const ownHasBothLevels = getRaionHasBothLevels(name);
            const oblastKey = RAION_OBLAST[name];
            const oblastStartedAt = oblastKey ? getOblastStartedAt(oblastKey) : null;
            const oblastAlertTypeName = oblastKey ? getOblastAlertTypeName(oblastKey) : null;
            const oblastAlertLevel = oblastKey ? getOblastAlertLevel(oblastKey) : null;
            const oblastHasBothLevels = oblastKey ? getOblastHasBothLevels(oblastKey) : false;
            const key = `raion:${name}`;

            if (!raionTier) {
                if (ownStartedAt && !oblastStartedAt) {
                    this._renderShape(
                        key,
                        [ring],
                        raionDisplayName(name, isEnglish),
                        ownStartedAt,
                        now,
                        ownStartedAt,
                        ownAlertTypeName,
                        null,
                        ownAlertLevel,
                        ownHasBothLevels,
                        false,
                        ownHasBothLevels ? getRaionThreats(name) : null
                    );
                }
                return;
            }

            this._drawRaion(name, ring, isEnglish, now);
        });

        this._pruneUnwanted();
        this._wantedKeys = null;
    },

    _drawRaion: function (name, ring, isEnglish, now) {
        const ownStartedAt = getRaionStartedAt(name);
        const ownAlertTypeName = getRaionAlertTypeName(name);
        const ownAlertLevel = getRaionAlertLevel(name);
        const ownHasBothLevels = getRaionHasBothLevels(name);
        const oblastKey = RAION_OBLAST[name];
        const oblastStartedAt = oblastKey ? getOblastStartedAt(oblastKey) : null;
        const oblastAlertTypeName = oblastKey ? getOblastAlertTypeName(oblastKey) : null;
        const oblastAlertLevel = oblastKey ? getOblastAlertLevel(oblastKey) : null;
        const oblastHasBothLevels = oblastKey ? getOblastHasBothLevels(oblastKey) : false;
        const inherited = !ownStartedAt;
        const inheritedStartedAt = inherited ? oblastStartedAt : null;
        const hasBothLevels = inherited ? oblastHasBothLevels : ownHasBothLevels;
        const threats = hasBothLevels ? (inherited ? getOblastThreats(oblastKey) : getRaionThreats(name)) : null;
        this._renderShape(
            `raion:${name}`,
            [ring],
            raionDisplayName(name, isEnglish),
            ownStartedAt || inheritedStartedAt,
            now,
            ownStartedAt || inheritedStartedAt,
            inherited ? oblastAlertTypeName : ownAlertTypeName,
            inherited && inheritedStartedAt ? oblastDisplayName(oblastKey, isEnglish) : null,
            inherited ? oblastAlertLevel : ownAlertLevel,
            hasBothLevels,
            false,
            threats
        );
    },
});

function addRegionStatusLayer(map, strings, language) {
    return new RegionStatusLayer(strings, language).addTo(map);
}

export { addRegionStatusLayer, shadeFor };
