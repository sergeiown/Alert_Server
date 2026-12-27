// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');
const { Tray, Menu, app, Notification, nativeImage, nativeTheme, screen } = require('electron');
const { getResourcePath } = require('./appPaths');
const systemTheme = require('./systemTheme');
const { openSettingsWindow } = require('../windows/settingsWindow');
const { openLiveMapWindow } = require('../windows/liveMapWindow');
const { openForecastWindow } = require('../windows/forecastWindow');
const { openInfoWindow } = require('../windows/infoWindow');
const { openLogWindow } = require('../windows/logWindow');
const { openAboutWindow } = require('../windows/aboutWindow');
const { showHub, toggleStatus } = require('../windows/hubWindow');
const settingsStore = require('./settingsStore');
const { logEvent } = require('./logger');
const { formatDuration } = require('./forecast');
const { getUpcomingPredictions } = require('./forecastWatcher');
const { getMonitoredRegions } = require('./regionOverview');
const { weatherText, refreshWeather } = require('./trayWeather');
const { getAlertSourcesStatus } = require('./alertState');
const { t } = require('../../i18n/i18n');

const ICON_SIZES = [16, 20, 24, 28, 32, 40, 48, 64];
const PULSE_FRAME_COUNT = 12;
const PULSE_INTERVAL_MS = 55;
const SHAKE_FRAME_COUNT = 16;
const SHAKE_INTERVAL_MS = 90;

let trayInstance = null;
let lastActiveCount = 0;
let lastTotalCount = 0;
let animationTimer = null;
let alertLoopActive = false;
let tooltipOverride = null;
const MASS_ATTACK_THRESHOLD = 75;
const TOOLTIP_MAX_LENGTH = 127;
const SOON_MS = 60 * 1000;
let alertsKnown = false;
let massAttackActive = false;
let alertLevelKey = null;
let noDataActive = false;
const menuIcons = new Map();
const iconCache = new Map();

function getMenuIcon(fileName) {
    if (!menuIcons.has(fileName)) {
        menuIcons.set(
            fileName,
            nativeImage.createFromPath(getResourcePath('icons', fileName)).resize({ width: 16, height: 16 })
        );
    }
    return menuIcons.get(fileName);
}

function getIconSize() {
    const scaleFactor = screen.getPrimaryDisplay().scaleFactor || 1;
    const target = Math.round(16 * scaleFactor);
    return ICON_SIZES.reduce((best, size) => (Math.abs(size - target) < Math.abs(best - target) ? size : best));
}

function loadIcon(fileName) {
    const size = getIconSize();
    const key = `${fileName}@${size}`;
    if (!iconCache.has(key)) {
        const image = nativeImage
            .createFromPath(getResourcePath('icons', fileName))
            .resize({ width: size, height: size, quality: 'best' });
        iconCache.set(key, image);
    }
    return iconCache.get(key);
}

function currentTheme() {
    return systemTheme.systemUsesDarkColors() ? 'dark' : 'light';
}

function levelKeyFor(activeCount, level) {
    if (activeCount <= 0) return null;
    return level === 'yellow' ? 'yellow' : 'red';
}

function staticIconFile(levelKey) {
    if (!levelKey) return `tray_${currentTheme()}.png`;
    const levelPart = levelKey === 'red' ? '_red' : '';
    return `tray_alert${levelPart}_${currentTheme()}.png`;
}

function pulseFrameFile(frameNumber) {
    return `tray_pulse_${frameNumber}_${currentTheme()}.png`;
}

function shakeFrameFile(frameNumber, levelKey) {
    const levelPart = levelKey === 'red' ? 'red_' : '';
    return `tray_alert_${levelPart}shake_${frameNumber}_${currentTheme()}.png`;
}

function stopAnimationTimer() {
    if (animationTimer) {
        clearInterval(animationTimer);
        animationTimer = null;
    }
}

function playFrames(fileNames, intervalMs, loop, onDone) {
    stopAnimationTimer();
    let index = 0;
    trayInstance.setImage(loadIcon(fileNames[0]));
    animationTimer = setInterval(() => {
        if (!trayInstance) return;
        index++;
        if (index >= fileNames.length) {
            if (!loop) {
                stopAnimationTimer();
                if (onDone) onDone();
                return;
            }
            index = 0;
        }
        trayInstance.setImage(loadIcon(fileNames[index]));
    }, intervalMs);
}

function playIdlePulse() {
    const frames = Array.from({ length: PULSE_FRAME_COUNT }, (_, i) => pulseFrameFile(i + 1));
    playFrames(frames, PULSE_INTERVAL_MS, false, () => {
        if (trayInstance) trayInstance.setImage(loadIcon(staticIconFile(null)));
    });
}

function startAlertLoop(levelKey) {
    alertLoopActive = true;
    const frames = Array.from({ length: SHAKE_FRAME_COUNT }, (_, i) => shakeFrameFile(i + 1, levelKey));
    playFrames(frames, SHAKE_INTERVAL_MS, true);
}

function stopAlertLoop() {
    alertLoopActive = false;
    stopAnimationTimer();
}

function noDataIconFile() {
    const fileName = `tray_nodata_${currentTheme()}.png`;
    return fs.existsSync(getResourcePath('icons', fileName)) ? fileName : staticIconFile(null);
}

function setNoDataState(active) {
    noDataActive = active;
    if (active) alertsKnown = false;
    if (!trayInstance) return;
    stopAlertLoop();
    if (active) {
        trayInstance.setImage(loadIcon(noDataIconFile()));
        trayInstance.setToolTip(tooltipText());
        return;
    }
    trayInstance.setImage(loadIcon(staticIconFile(null)));
}

function refreshIconForCurrentState() {
    if (!trayInstance) return;
    if (noDataActive) {
        trayInstance.setImage(loadIcon(noDataIconFile()));
        return;
    }
    if (alertLoopActive) {
        startAlertLoop(alertLevelKey || 'red');
    } else {
        stopAnimationTimer();
        trayInstance.setImage(loadIcon(staticIconFile(alertLevelKey)));
    }
}

function buildMenu(language) {
    return Menu.buildFromTemplate([
        { label: t('appName', language), icon: getMenuIcon('app-icon-256.png'), click: () => showHub('home') },
        { type: 'separator' },
        { label: t('menuStatus', language), icon: getMenuIcon('menu_status.png'), click: () => showHub('status') },
        { label: t('menuLiveMap', language), icon: getMenuIcon('menu_liveMap.png'), click: () => openLiveMapWindow() },
        { label: t('menuForecast', language), icon: getMenuIcon('menu_forecast.png'), click: () => openForecastWindow() },
        { label: t('menuInfo', language), icon: getMenuIcon('menu_trends.png'), click: () => openInfoWindow() },
        { label: t('menuSettings', language), icon: getMenuIcon('menu_settings.png'), click: () => openSettingsWindow() },
        { label: t('menuLog', language), icon: getMenuIcon('menu_log.png'), click: () => openLogWindow() },
        { label: t('menuAbout', language), icon: getMenuIcon('menu_about.png'), click: () => openAboutWindow() },
        { type: 'separator' },
        {
            label: t('menuExit', language),
            icon: getMenuIcon('menu_exit.png'),
            click: () => {
                logEvent('Exit requested from tray menu', 'INFO');
                app.quit();
            },
        },
    ]);
}

function createTray() {
    const { language } = settingsStore.getSettings();

    trayInstance = new Tray(loadIcon(staticIconFile(null)));
    trayInstance.setToolTip(t('trayDefaultTooltip', language));
    trayInstance.setContextMenu(buildMenu(language));
    trayInstance.on('click', () => toggleStatus());
    logEvent('Tray icon created', 'INFO');

    nativeTheme.on('updated', refreshIconForCurrentState);
    systemTheme.onSystemThemeChange(refreshIconForCurrentState);
    systemTheme.start();
    screen.on('display-metrics-changed', refreshIconForCurrentState);

    new Notification({
        title: t('notificationStartTitle', language),
        body: t('notificationStartBody', language),
    }).show();

    return trayInstance;
}

function setTemporaryTooltip(text) {
    tooltipOverride = text;
    if (trayInstance) trayInstance.setToolTip(text);
}

function clearTemporaryTooltip() {
    tooltipOverride = null;
}

function placeText({ uid, name }, language, withWeather) {
    const weather = withWeather ? weatherText(uid, language) : '';
    return weather ? `${name} (${weather})` : name;
}

function forecastLine(upcoming, language, withWeather) {
    const left = upcoming.predictedAt - Date.now();
    const text = left < SOON_MS ? t('trayForecastSoon', language) : t('trayForecastEta', language).replace('{eta}', formatDuration(left, language));
    return `${placeText(upcoming, language, withWeather)} ${text}`;
}

function calmLine(language, withWeather) {
    const [region] = alertsKnown && !getAlertSourcesStatus().degraded ? getMonitoredRegions(language) : [];
    return region ? `${placeText(region, language, withWeather)} ${t('trayNoAlert', language)}` : t('trayDefaultTooltip', language);
}

function tooltipText(withWeather = true) {
    const { language } = settingsStore.getSettings();
    if (noDataActive) return t('trayNoDataTooltip', language);

    const lines = [];
    if (lastActiveCount > 0) {
        lines.push(`${t('trayActiveTooltip', language)}: ${lastActiveCount}`);
    } else {
        const [upcoming] = getUpcomingPredictions(language, 1);
        if (upcoming) {
            lines.push(forecastLine(upcoming, language, withWeather));
        } else {
            lines.push(calmLine(language, withWeather));
        }
    }
    if (massAttackActive) {
        lines.push(`${t('trayMassAttackTooltip', language)}: ${lastTotalCount}`);
    }
    if (getAlertSourcesStatus().degraded) {
        lines.push(t('trayDegradedTooltip', language));
    }
    const text = lines.join('\n');
    return withWeather && text.length > TOOLTIP_MAX_LENGTH ? tooltipText(false) : text;
}

function showTooltip() {
    if (!tooltipOverride && trayInstance) trayInstance.setToolTip(tooltipText());
}

function refreshTooltip() {
    showTooltip();
    refreshWeather(showTooltip);
}

function refreshTrayLanguage() {
    if (!trayInstance) return;
    trayInstance.setContextMenu(buildMenu(settingsStore.getSettings().language));
    refreshTooltip();
}

function updateTrayState(activeCount, totalCount, level) {
    if (!trayInstance) return;
    if (noDataActive) return;

    const wasIdle = lastActiveCount === 0;
    lastActiveCount = activeCount;
    alertsKnown = true;
    lastTotalCount = totalCount;
    massAttackActive = totalCount >= MASS_ATTACK_THRESHOLD;
    const previousLevelKey = alertLevelKey;
    alertLevelKey = levelKeyFor(activeCount, level);

    if (activeCount > 0) {
        if (!alertLoopActive || alertLevelKey !== previousLevelKey) startAlertLoop(alertLevelKey);
    } else if (alertLoopActive) {
        stopAlertLoop();
        trayInstance.setImage(loadIcon(staticIconFile(null)));
    } else if (wasIdle && !animationTimer) {
        playIdlePulse();
    }

    refreshTooltip();
}

module.exports = { createTray, updateTrayState, setNoDataState, setTemporaryTooltip, clearTemporaryTooltip, buildMenu, refreshTrayLanguage };
