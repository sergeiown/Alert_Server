// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { app, nativeTheme, Notification, powerMonitor } = require('electron');
const { registerSettingsIpc } = require('./ipc/settingsIpc');
const { registerRegionsIpc } = require('./ipc/regionsIpc');
const { registerFirstRunIpc } = require('./ipc/firstRunIpc');
const { registerSystemIpc } = require('./ipc/systemIpc');
const { registerForecastIpc } = require('./ipc/forecastIpc');
const { registerStatusIpc } = require('./ipc/statusIpc');
const { registerHubIpc } = require('./ipc/hubIpc');
const { registerLogIpc } = require('./ipc/logIpc');
const { registerLiveMapIpc } = require('./ipc/liveMapIpc');
const { registerInfoIpc } = require('./ipc/infoIpc');
const { registerFeedbackIpc } = require('./ipc/feedbackIpc');
const { registerDialogIpc } = require('./ipc/dialogIpc');
const { importLegacyConfig } = require('./migration/importLegacyConfig');
const settingsStore = require('./services/settingsStore');
const regionsStore = require('./services/regionsStore');
const firstRun = require('./services/firstRun');
const { logEvent } = require('./services/logger');
const { t } = require('../i18n/i18n');
const { startAlertSourceManager } = require('./services/alertSourceManager');
const { filterAlerts, discoverUnknownLocations } = require('./services/locationFilter');
const { loadLocalConfig } = require('./services/localConfig');
const { processAlerts, processKyivDistricts, getActiveCount } = require('./services/notifier');
const { worstLevelAmong } = require('./services/alertLevels');
const { setLatestMatchedAlerts, setLatestTotalAlertCount, setLatestAlertedRegions, markDataLoaded } = require('./services/alertState');
const { removeLegacyLocalData } = require('./services/legacyDataCleanup');
const { computeAlertedRegions, computeKyivRaionStatuses } = require('./services/regionAlertStatus');
const { createTray, updateTrayState, setNoDataState } = require('./services/tray');
const availability = require('./services/dataAvailability');
const connectionState = require('./services/connectionState');
const { notifyDataAvailability } = require('./services/notifier');
const { startWeatherNotifier } = require('./services/weatherNotifier');
const { startOutageNotifier } = require('./services/outageNotifier');
const { startForecastWatcher } = require('./services/forecastWatcher');
const { startOccupiedTerritoryRefresh } = require('./services/occupiedTerritoryStore');
const { startWeaponStatsRefresh } = require('./services/weaponStatsStore');
const { startNeptunThreatsTracking, reconnectNeptunThreats } = require('./services/neptunThreatsStore');
const { startKyivTracksTracking } = require('./services/kyivTracksStore');
const { startServerNotices } = require('./services/serverNotice');
const { installHandlers } = require('./services/crashRestart');
const { startConnectivityMonitor } = require('./services/connectivityMonitor');
const { delayedCheckForUpdates } = require('./services/updater');
const { guardNavigation } = require('./services/externalLinks');
const { getLiveMapWindow } = require('./windows/liveMapWindow');
const { showHub, openSettingsAt } = require('./windows/hubWindow');

const LEGACY_APP_DIR = 'd:\\Projects\\Current_Alert';

if (!app.requestSingleInstanceLock()) {
    app.exit(0);
}

app.on('second-instance', (event, argv) => {
    firstRun.repeatIfAsked(argv);
    const { language } = settingsStore.getSettings();
    new Notification({
        title: t('notificationStartTitle', language),
        body: t('notificationAlreadyRunningBody', language),
    }).show();
    logEvent('Second launch attempt ignored: the application is already running', 'INFO');
    showHub('home');
});

app.setAppUserModelId('com.sergeiown.alertserver');

guardNavigation();
app.on('before-quit', () => regionsStore.flush());

let onNetworkRestored = () => {};
let lastRegionsSignature = '';

function pushRegionsToMap(regions, totalCount) {
    const signature = JSON.stringify([regions, totalCount]);
    if (signature === lastRegionsSignature) return;
    lastRegionsSignature = signature;
    const win = getLiveMapWindow();
    if (win && win.webContents && !win.webContents.isDestroyed()) win.webContents.send('liveMap:regionsUpdated');
}

function warnAboutLostRegions() {
    if (!regionsStore.wasLost()) return;
    const { language } = settingsStore.getSettings();
    const notice = new Notification({ title: t('regionsLostTitle', language), body: t('regionsLostBody', language) });
    notice.on('click', () => openSettingsAt('regions'));
    notice.show();
}

app.whenReady().then(() => {
    installHandlers();
    startConnectivityMonitor({ onRestored: () => onNetworkRestored() });
    logEvent(`Application started (v${app.getVersion()})`, 'INFO');

    const result = importLegacyConfig(LEGACY_APP_DIR, { settingsStore, regionsStore });
    logEvent(
        result.imported ? `Legacy config imported (${result.count} region(s))` : `Legacy config not imported (${result.reason})`,
        'INFO'
    );

    if (settingsStore.wasFirstRun()) {
        app.setLoginItemSettings({ openAtLogin: true });
        logEvent('First run: enabled run at Windows startup by default', 'INFO');
    }

    firstRun.repeatIfAsked(process.argv);

    nativeTheme.themeSource = settingsStore.getSettings().theme;

    registerSettingsIpc();
    require('./services/soundEngine').warmUp();
    if (settingsStore.getSettings().duckOtherSounds) require('./services/audioDucking').warmUp();
    registerRegionsIpc();
    registerFirstRunIpc();
    registerSystemIpc();
    registerForecastIpc();
    registerStatusIpc();
    registerHubIpc();
    registerLogIpc();
    registerLiveMapIpc();
    registerInfoIpc();
    registerFeedbackIpc();
    registerDialogIpc();

    createTray();
    warnAboutLostRegions();
    if (settingsStore.getSettings().showHubOnStartup || firstRun.isPending()) showHub('home');
    delayedCheckForUpdates();
    startOccupiedTerritoryRefresh();
    startWeaponStatsRefresh();
    removeLegacyLocalData();
    startNeptunThreatsTracking();
    startKyivTracksTracking();
    startServerNotices();
    startWeatherNotifier();
    startOutageNotifier();

    let forecastWatcherStarted = false;
    const UNCHANGED_LOG_INTERVAL_MS = 10 * 60 * 1000;
    let lastAlertsLogLine = '';
    let lastAlertsLogAt = 0;

    availability.onChange((state) => {
        const lost = state === 'nodata';
        logEvent(lost ? `No alert data for ${Math.round(availability.NO_DATA_AFTER_MS / 1000)} seconds: all sources unavailable` : 'Alert data restored', lost ? 'WARNING' : 'NETWORK');
        setNoDataState(lost);
        connectionState.setNoData(lost);
        notifyDataAvailability(state);
    });
    availability.start();
    connectionState.start();
    powerMonitor.on('resume', () => availability.rearm());

    function onAlertsUpdated(sourceLabel, alertData, meta = {}) {
        if (!meta.stale) availability.noteGoodUpdate();
        const matched = filterAlerts(alertData);
        const totalCount = Number.isFinite(alertData.officialCount) ? alertData.officialCount : alertData.alerts.length;
        discoverUnknownLocations(alertData.alerts);
        if (!meta.heartbeat) {
            const line = `Update (${sourceLabel}): ${totalCount} active alerts (${matched.length} in monitored regions)`;
            const now = Date.now();
            if (line !== lastAlertsLogLine || now - lastAlertsLogAt >= UNCHANGED_LOG_INTERVAL_MS) {
                lastAlertsLogLine = line;
                lastAlertsLogAt = now;
                logEvent(line, 'NETWORK');
            }
        }
        setLatestMatchedAlerts(matched);
        setLatestTotalAlertCount(totalCount);
        const kyivRaions = computeKyivRaionStatuses(alertData.alerts);
        const alertedRegions = { ...computeAlertedRegions(alertData.alerts), kyivRaions };
        setLatestAlertedRegions(alertedRegions);
        markDataLoaded();
        pushRegionsToMap(alertedRegions, totalCount);
        processAlerts(matched, alertData.alerts);
        processKyivDistricts(kyivRaions);
        updateTrayState(getActiveCount(), totalCount, worstLevelAmong(matched));

        if (!forecastWatcherStarted) {
            forecastWatcherStarted = true;
            startForecastWatcher();
        }
    }

    const { alertProxyClientKey } = loadLocalConfig();
    const alertSources = startAlertSourceManager(alertProxyClientKey, onAlertsUpdated);
    const reconnectAll = () => {
        alertSources.reconnect();
        reconnectNeptunThreats();
    };
    powerMonitor.on('resume', reconnectAll);
    onNetworkRestored = reconnectAll;
});

app.on('window-all-closed', () => {});

