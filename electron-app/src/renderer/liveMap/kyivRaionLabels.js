// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { KYIV_RAION_BORDERS } from './kyivRaionBorders.js';
import { transliterate } from './transliterate.js';
import { createKyivPlaces } from './kyivPlaces.js';

function ringCentroid(ring) {
    let area = 0;
    let lat = 0;
    let lng = 0;

    for (let i = 0; i < ring.length; i++) {
        const [lat1, lng1] = ring[i];
        const [lat2, lng2] = ring[(i + 1) % ring.length];
        const cross = lng1 * lat2 - lng2 * lat1;
        area += cross;
        lng += (lng1 + lng2) * cross;
        lat += (lat1 + lat2) * cross;
    }

    if (!area) return ring[0];
    return [lat / (3 * area), lng / (3 * area)];
}

const SHORT_BELOW_ZOOM = 11.3;
const BIG_FROM_ZOOM = 12;
const SHOWN_FROM_ZOOM = 9.6;
const NAME_BELOW_PX = 13;
const TOWNS = [
    { lat: 50.4501, lng: 30.5234, uk: 'Київ', en: 'Kyiv', size: 17 },
    { lat: 50.4886, lng: 30.3297, uk: 'Коцюбинське', en: 'Kotsiubynske', size: 12 },
    { lat: 50.5848, lng: 30.4894, uk: 'Вишгород', en: 'Vyshhorod', size: 12 },
    { lat: 50.3892, lng: 30.3705, uk: 'Вишневе', en: 'Vyshneve', size: 12 },
    { lat: 50.3403, lng: 30.4255, uk: 'Чабани', en: 'Chabany', size: 12 },
    { lat: 50.5111, lng: 30.79, uk: 'Бровари', en: 'Brovary', size: 12 },
];

function createKyivRaionLabels(isEnglish) {
    const items = Object.entries(KYIV_RAION_BORDERS).map(([name, ring]) => ({
        latlng: L.latLng(ringCentroid(ring)),
        name: isEnglish ? transliterate(name) : name,
        suffix: isEnglish ? ' District' : ' район',
    }));

    const RaionLabelsLayer = L.Layer.extend({
        onAdd(map) {
            this._map = map;
            const pane = map.getPane('kyivRaionLabels') || map.createPane('kyivRaionLabels');
            pane.style.zIndex = 450;
            pane.style.pointerEvents = 'none';

            this._container = L.DomUtil.create('div', 'kyiv-raion-labels', pane);
            this._inner = L.DomUtil.create('div', '', this._container);
            this._elements = items.map((item) => {
                const el = L.DomUtil.create('span', 'kyiv-raion-label', this._inner);
                const text = L.DomUtil.create('span', '', el);
                text.textContent = item.name;
                const suffix = L.DomUtil.create('i', 'kyiv-raion-suffix', text);
                suffix.textContent = item.suffix;
                return el;
            });

            this._places = createKyivPlaces(isEnglish, this._inner);
            map.on('zoomstart', this._hide, this);
            map.on('zoomend viewreset resize moveend', this._place, this);
            this._place();
        },

        onRemove(map) {
            map.off('zoomstart', this._hide, this);
            map.off('zoomend viewreset resize moveend', this._place, this);
            L.DomUtil.remove(this._container);
        },

        getContainer() {
            return this._container;
        },

        _hide() {
            this._inner.style.visibility = 'hidden';
        },

        _place() {
            const shown = this._map.getZoom() >= SHOWN_FROM_ZOOM;
            this._container.style.display = shown ? '' : 'none';
            if (!shown) return;
            items.forEach((item, index) => L.DomUtil.setPosition(this._elements[index], this._map.latLngToLayerPoint(item.latlng)));
            this._container.classList.toggle('kyiv-raion-short', this._map.getZoom() < SHORT_BELOW_ZOOM);
            this._container.classList.toggle('kyiv-raion-big', this._map.getZoom() >= BIG_FROM_ZOOM);
            this._inner.style.visibility = '';
            this._resolveOverlaps();
        },

        _resolveOverlaps() {
            const origin = this._map.getContainer().getBoundingClientRect();
            const kept = TOWNS.map((town) => {
                const point = this._map.latLngToContainerPoint([town.lat, town.lng]);
                const half = ((isEnglish ? town.en : town.uk).length * town.size * 0.6) / 2;
                const middle = origin.top + point.y + NAME_BELOW_PX;
                return { left: origin.left + point.x - half, right: origin.left + point.x + half, top: middle - town.size / 2, bottom: middle + town.size / 2 };
            });
            const clash = (box) => kept.some((k) => box.left < k.right + 3 && box.right > k.left - 3 && box.top < k.bottom + 2 && box.bottom > k.top - 2);
            this._elements.forEach((el) => {
                const text = el.firstElementChild;
                el.style.visibility = '';
                text.style.marginTop = '';
                text.style.marginLeft = '';
                const step = (text.getBoundingClientRect().height || 18) + 2;
                let placed = null;
                for (const dy of [0, -step, step, -2 * step, 2 * step]) {
                    for (const dx of [0, -30, 30]) {
                        text.style.marginTop = `${dy}px`;
                        text.style.marginLeft = `${dx}px`;
                        const box = text.getBoundingClientRect();
                        if (!box.width) return;
                        if (!clash(box)) {
                            placed = box;
                            break;
                        }
                    }
                    if (placed) break;
                }
                if (placed) {
                    kept.push(placed);
                    return;
                }
                text.style.marginTop = '';
                text.style.marginLeft = '';
                el.style.visibility = 'hidden';
            });
            this._places.show(this._map, kept);
        },
    });

    return new RaionLabelsLayer();
}

export { createKyivRaionLabels };
