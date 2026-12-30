// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { buildOblastGroup } from './regionLabels.js';
import { buildRaionGroup } from './raionLabels.js';
import { buildRaionBordersGroup } from './raionBorders.js';
import { buildCityGroup, CITIES } from './cityLabels.js';
import { OBLAST_MIN_ZOOM, RAION_MIN_ZOOM } from './zoomTiers.js';
import { arrangeLabels } from './crowd.js';
import { normalizeOblastName, oblastDisplayName } from './regionNameUtils.js';
import { getLatest, subscribe } from './alertedRegionsStore.js';

const LabelsLayer = L.LayerGroup.extend({
    initialize: function (strings, language) {
        L.LayerGroup.prototype.initialize.call(this);
        this._language = language;
        this._oblastGroup = buildOblastGroup(language);
        this._raionGroup = L.layerGroup([buildRaionBordersGroup(), buildRaionGroup(language, CITIES), buildCityGroup(strings, language)]);
        this._kyivModeActive = false;
        this._active = null;
    },

    onAdd: function (map) {
        this._map = map;
        map.on('zoomend', this._sync, this);
        map.on('zoomend resize threatsdrawn', this._arrange, this);
        this._unsubscribe = subscribe(() => this._arrange());
        this._sync();
    },

    onRemove: function (map) {
        map.off('zoomend', this._sync, this);
        map.off('zoomend resize threatsdrawn', this._arrange, this);
        this._unsubscribe();
        cancelAnimationFrame(this._frame);
        this._frame = null;
        if (this._active) map.removeLayer(this._active);
        this._active = null;
    },

    setKyivMode: function (active) {
        this._kyivModeActive = active;
        this._sync();
    },

    _sync: function () {
        if (this._kyivModeActive) {
            if (this._active) this._map.removeLayer(this._active);
            this._active = null;
            return;
        }

        const zoom = this._map.getZoom();
        const next = zoom < OBLAST_MIN_ZOOM ? null : zoom < RAION_MIN_ZOOM ? this._oblastGroup : this._raionGroup;

        if (next === this._active) return;
        if (this._active) this._map.removeLayer(this._active);
        this._active = next;
        if (this._active) this._active.addTo(this._map);
        this._arrange();
    },

    _arrange: function () {
        if (this._frame || !this._map) return;
        this._frame = requestAnimationFrame(() => {
            this._frame = null;
            if (!this._map || this._kyivModeActive) return;
            const isEnglish = this._language === 'English';
            const labelOf = (name) => (isEnglish ? oblastDisplayName(name, true).split(' ')[0] : name);
            const alerted = new Set(getLatest().oblasts.map((oblast) => labelOf(normalizeOblastName(oblast.name))));
            arrangeLabels(this._map, (text) => alerted.has(isEnglish ? text.split(' ')[0] : text));
            this._map.fire('labelsarranged');
        });
    },
});

function addLabelsLayer(map, strings, language) {
    return new LabelsLayer(strings, language).addTo(map);
}

export { addLabelsLayer };
