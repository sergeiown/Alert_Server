// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const PHONE = '(max-width: 560px), (max-height: 500px)';
const COMPACT = '(max-width: 960px), (max-height: 640px)';
const LABEL_GAP_PX = 3;
const THREAT_INSET = 0.12;
const LABELS = '.region-label, .raion-label, .city-label';
const THREAT_ICONS = '.threat-icon-wrapper svg, .threat-cluster-badge';

const isPhone = () => window.matchMedia(PHONE).matches;
const isCompact = () => window.matchMedia(COMPACT).matches;

const overlap = (a, b, gap) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left) + gap) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) + gap);

function shrink(box) {
    const dx = (box.right - box.left) * THREAT_INSET;
    const dy = (box.bottom - box.top) * THREAT_INSET;
    return { left: box.left + dx, right: box.right - dx, top: box.top + dy, bottom: box.bottom - dy };
}

function threatBoxes(map) {
    const pane = map.getPane('threatsPane');
    if (!pane) return [];
    return [...pane.querySelectorAll(THREAT_ICONS)].map((icon) => icon.getBoundingClientRect()).filter((box) => box.width).map(shrink);
}

function fitLabels(boxes, taken) {
    const busy = [...taken];
    const placed = boxes.map(() => null);
    boxes
        .map((box, index) => ({ box, index }))
        .sort((a, b) => a.box.rank - b.box.rank)
        .forEach(({ box, index }) => {
            const height = box.bottom - box.top;
            const shifts = box.fixed ? [0] : [0, -height, height];
            for (const dy of shifts) {
                const moved = { left: box.left, right: box.right, top: box.top + dy, bottom: box.bottom + dy };
                if (busy.some((other) => overlap(moved, other, LABEL_GAP_PX) > 0)) continue;
                busy.push(moved);
                placed[index] = dy;
                return;
            }
        });
    return placed;
}

function visibleLabels(map) {
    return [...map.getPane('markerPane').querySelectorAll(LABELS)].filter((label) => label.style.visibility !== 'hidden');
}

function arrangeLabels(map, isAlerted) {
    const labels = [...map.getPane('markerPane').querySelectorAll(LABELS)];
    labels.forEach((label) => {
        label.style.translate = '';
        label.style.visibility = '';
    });
    const small = isCompact();
    const boxes = labels.map((label) => {
        const { left, right, top, bottom } = label.getBoundingClientRect();
        const town = !label.classList.contains('region-label');
        const rank = label.classList.contains('raion-label') ? 2 : isAlerted(label.textContent) ? 0 : 1;
        return { left, right, top, bottom, rank, fixed: town };
    });
    fitLabels(boxes, threatBoxes(map)).forEach((dy, index) => {
        labels[index].style.visibility = small && dy === null ? 'hidden' : '';
        labels[index].style.translate = dy ? `0 ${Math.round(dy)}px` : '';
    });
}

export { COMPACT, isPhone, isCompact, overlap, threatBoxes, visibleLabels, arrangeLabels, fitLabels };
