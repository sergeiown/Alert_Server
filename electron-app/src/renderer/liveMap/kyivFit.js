// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const GAP_PX = 12;
const LEFT_EDGE_PX = 18;
const RIM = 0.93;

function circleMeets(area, box) {
    const radius = Math.min(area.right - area.left, area.bottom - area.top) / 2;
    const x = (area.left + area.right) / 2;
    const y = (area.top + area.bottom) / 2;
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    return Math.hypot(dx, dy) < radius * RIM;
}

function bestArea(size, panels) {
    const whole = { left: 0, top: 0, right: size.x, bottom: size.y };
    if (!panels.length || !panels.some((box) => circleMeets(whole, box))) return whole;
    const areas = [
        { left: LEFT_EDGE_PX, top: 0, right: Math.min(...panels.map((box) => box.left)) - GAP_PX, bottom: size.y },
        { left: 0, top: Math.max(...panels.map((box) => box.bottom)) + GAP_PX, right: size.x, bottom: size.y },
    ];
    const roomOf = (area) => Math.min(area.right - area.left, area.bottom - area.top);
    const best = areas.sort((a, b) => roomOf(b) - roomOf(a))[0];
    return roomOf(best) > Math.min(size.x, size.y) * 0.4 ? best : whole;
}

function kyivPadding(map) {
    const container = map.getContainer();
    const origin = container.getBoundingClientRect();
    const panels = [...container.querySelectorAll('#statusBar, .kt-feedbox')]
        .map((panel) => panel.getBoundingClientRect())
        .filter((box) => box.width && box.height)
        .map((box) => ({ left: box.left - origin.left, right: box.right - origin.left, top: box.top - origin.top, bottom: box.bottom - origin.top }));
    const size = map.getSize();
    const area = bestArea(size, panels);
    return { topLeft: [area.left, area.top], bottomRight: [size.x - area.right, size.y - area.bottom] };
}

export { kyivPadding, bestArea };
