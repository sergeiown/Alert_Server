// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { HOLIDAYS, COMMON_DEFS, GIFT_DEFS, W, H } from './holidays.js';
import { holidayFor } from './calendar.js';

const BRANCH_SCALE = 1.1;
const BRANCH_WIDTH = 390;
const byKey = new Map(HOLIDAYS.map((holiday) => [holiday.key, holiday]));

function fallLayer(fall) {
    if (!fall) return '';
    const offset = fall.dir === 'down' ? -H : H;
    return `<g class="sd-fall sd-fall-${fall.dir}" style="animation-duration:${fall.dur}s"><g>${fall.svg}</g><g transform="translate(0 ${offset})">${fall.svg}</g></g>`;
}

function branchLayer(branch) {
    if (!branch) return '';
    return `<g transform="translate(${W - 6 - BRANCH_WIDTH * BRANCH_SCALE} -4) scale(${BRANCH_SCALE})">${branch}</g>`;
}

function seasonalScene(date, dark) {
    const choice = holidayFor(date);
    if (!choice) return null;
    const holiday = byKey.get(choice.art);
    if (!holiday) return null;

    const drawing = holiday.draw(dark);
    const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><defs>${COMMON_DEFS(dark)}${GIFT_DEFS}</defs>${fallLayer(drawing.fall)}${drawing.layers || ''}${branchLayer(drawing.branch)}</svg>`;
    return {
        key: `${choice.art}:${choice.caption}:${dark ? 'dark' : 'light'}`,
        svg,
        captionKey: `seasonal_${choice.caption}`,
        color: holiday.color[dark ? 1 : 0],
    };
}

export { seasonalScene };
