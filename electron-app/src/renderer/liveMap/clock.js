// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const REFRESH_MS = 60 * 1000;
const NOTICEABLE_MS = 2000;

let offsetMs = 0;

function refresh() {
    const { getClockOffset } = window.alertServerLiveMap;
    if (!getClockOffset) return;
    getClockOffset()
        .then((value) => {
            offsetMs = Math.abs(value) >= NOTICEABLE_MS ? value : 0;
        })
        .catch(() => {});
}

function clockNow() {
    return Date.now() + offsetMs;
}

refresh();
setInterval(refresh, REFRESH_MS);

export { clockNow };
