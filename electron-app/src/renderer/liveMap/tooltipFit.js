// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const EDGE_GAP_PX = 8;
const ARROW_GAP_PX = 14;

export function shiftInside(start, length, space) {
    const last = Math.max(EDGE_GAP_PX, space - length - EDGE_GAP_PX);
    return Math.min(Math.max(start, EDGE_GAP_PX), last) - start;
}

export function keepTooltipsInside() {
    const place = L.Tooltip.prototype._setPosition;
    L.Tooltip.include({
        _setPosition(pos) {
            place.call(this, pos);
            if (this.options.permanent) return;
            const el = this._container;
            const position = L.DomUtil.getPosition(el);
            const { x, y } = this._map.layerPointToContainerPoint(position);
            const size = this._map.getSize();
            const dx = shiftInside(x, el.offsetWidth, size.x);
            const dy = shiftInside(y, el.offsetHeight, size.y);
            const reach = Math.max(0, el.offsetHeight / 2 - ARROW_GAP_PX);
            el.style.setProperty('--tip-arrow-shift', `${Math.min(Math.max(-dy, -reach), reach)}px`);
            if (dx || dy) L.DomUtil.setPosition(el, position.add([dx, dy]));
        },
    });
}
