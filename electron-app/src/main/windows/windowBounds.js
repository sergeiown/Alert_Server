// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const HANDLE_WIDTH = 160;
const HANDLE_HEIGHT = 40;

function overlap(startA, sizeA, startB, sizeB) {
    return Math.min(startA + sizeA, startB + sizeB) - Math.max(startA, startB);
}

function canBeGrabbed(bounds, area) {
    return overlap(bounds.x, bounds.width, area.x, area.width) >= HANDLE_WIDTH && overlap(bounds.y, HANDLE_HEIGHT, area.y, area.height) >= HANDLE_HEIGHT / 2;
}

function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
}

function keepOnScreen(bounds, workAreas, nearestArea) {
    if (workAreas.some((area) => canBeGrabbed(bounds, area))) return bounds;

    const width = Math.min(bounds.width, nearestArea.width);
    const height = Math.min(bounds.height, nearestArea.height);
    return {
        width,
        height,
        x: clamp(bounds.x, nearestArea.x, nearestArea.x + nearestArea.width - width),
        y: clamp(bounds.y, nearestArea.y, nearestArea.y + nearestArea.height - height),
    };
}

module.exports = { keepOnScreen };
