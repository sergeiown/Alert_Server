// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const CLOCK_TICK_MS = 1000;
const ALERT_COUNT_REFRESH_MS = window.alertServerLiveMap.regionsRefreshMs || 30000;

const PLAIN_LOCALE = { English: 'en-GB', Ukrainian: 'uk-UA' };

function formatClock(now, language) {
    const locale = language === 'English' ? 'en-US' : 'uk-UA';
    const datePart = now.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
    const timePart = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return `${datePart} · ${timePart}`;
}

function startStatusBar(strings, language) {
    const statusBarEl = document.getElementById('statusBar');
    const clockEl = document.getElementById('statusClock');
    const countEl = document.getElementById('statusAlertCount');
    const shortEl = document.createElement('div');
    shortEl.id = 'statusShort';
    statusBarEl.prepend(shortEl);
    statusBarEl.addEventListener('click', () => {
        statusBarEl.classList.toggle('open');
        syncStatusBarHeight();
    });

    let alertCount = 0;
    let threatCount = 0;
    let alertPeak = 0;
    let threatPeak = 0;
    let threatPeakOverride = null;
    let kyivAlertPeak = 0;
    let kyivAlertCount = null;
    let threatsNote = null;
    let threatsHint = '';

    function syncStatusBarHeight() {
        document.documentElement.style.setProperty('--status-bar-height', `${statusBarEl.offsetHeight}px`);
    }

    function tickClock() {
        clockEl.textContent = formatClock(new Date(), language);
        renderShort();
    }

    function renderShort() {
        const time = new Date().toLocaleTimeString(PLAIN_LOCALE[language] || 'uk-UA', { hour: '2-digit', minute: '2-digit' });
        const counts = strings.liveMapStatusShort.replace('{alerts}', kyivAlertCount === null ? alertCount : kyivAlertCount).replace('{threats}', threatCount);
        const line = `${time} · ${counts}`;
        if (shortEl.textContent !== line) shortEl.textContent = line;
        statusBarEl.classList.toggle('noted', threatsNote !== null);
    }

    function renderCounts() {
        const shownAlerts = kyivAlertCount === null ? alertCount : kyivAlertCount;
        const shownAlertPeak = kyivAlertCount === null ? alertPeak : kyivAlertPeak;
        const alertsLine = strings.liveMapStatusAlertsLine
            .replace('{alerts}', shownAlerts)
            .replace('{alertsPeak}', Math.max(shownAlertPeak, shownAlerts));
        const threatsLine = threatsNote
            ? threatsNote.replace('{threats}', threatCount)
            : strings.liveMapStatusThreatsLine
                  .replace('{threats}', threatCount)
                  .replace('{threatsPeak}', Math.max(threatPeakOverride === null ? threatPeak : threatPeakOverride, threatCount));

        countEl.innerHTML = '';
        [alertsLine, threatsLine].forEach((line) => {
            const row = document.createElement('div');
            row.className = 'status-count-row';
            row.textContent = line;
            countEl.appendChild(row);
        });
        countEl.lastChild.title = threatsHint;
        renderShort();
        syncStatusBarHeight();
    }

    async function refreshAlertCount() {
        alertCount = await window.alertServerLiveMap.getActiveAlertCount();
        const peaks = await window.alertServerLiveMap.getDailyPeaks();
        alertPeak = peaks.alertPeak;
        threatPeak = peaks.threatPeak;
        kyivAlertPeak = Number(peaks.kyivAlertPeak) || 0;
        renderCounts();
    }

    function setThreatCount(count) {
        threatCount = count;
        renderCounts();
    }

    tickClock();
    setInterval(tickClock, CLOCK_TICK_MS);

    refreshAlertCount();
    setInterval(refreshAlertCount, ALERT_COUNT_REFRESH_MS);
    if (window.alertServerLiveMap.onRegionsUpdated) window.alertServerLiveMap.onRegionsUpdated(refreshAlertCount);

    function setThreatPeakOverride(peak) {
        threatPeakOverride = Number.isFinite(peak) ? peak : null;
        renderCounts();
    }

    function setThreatsState({ missing, since }) {
        const time = since && new Date(since).toLocaleTimeString(language === 'English' ? 'en-GB' : 'uk-UA', { hour: '2-digit', minute: '2-digit' });
        const note = missing ? strings.liveMapStatusThreatsMissing : since ? strings.liveMapStatusThreatsStale.replace('{time}', time) : null;
        if (note === threatsNote) return;
        threatsNote = note;
        threatsHint = since ? strings.liveMapStatusThreatsStaleHint : '';
        renderCounts();
    }

    function setKyivAlertCount(count) {
        kyivAlertCount = Number.isFinite(count) ? count : null;
        renderCounts();
    }

    return { setThreatCount, setThreatPeakOverride, setThreatsState, setKyivAlertCount, refreshAlertCount };
}

export { startStatusBar };
