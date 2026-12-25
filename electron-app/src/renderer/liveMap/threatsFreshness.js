// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const CHECK_MS = 15 * 1000;
const FIRST_ANSWER_MS = 60 * 1000;
const STALE_AFTER_MS = 5 * 60 * 1000;

function threatsStateAt(confirmedAt, openedAt, now) {
    if (!confirmedAt) return { missing: now - openedAt > FIRST_ANSWER_MS };
    return now - confirmedAt > STALE_AFTER_MS ? { since: confirmedAt } : {};
}

function watchThreatsFreshness(onState) {
    const { getThreatsConfirmedAt } = window.alertServerLiveMap;
    if (!getThreatsConfirmedAt) return;
    const openedAt = Date.now();
    const check = () =>
        getThreatsConfirmedAt()
            .then((confirmedAt) => onState(threatsStateAt(confirmedAt, openedAt, Date.now())))
            .catch(() => {});
    check();
    setInterval(check, CHECK_MS);
}

export { watchThreatsFreshness, threatsStateAt };
