// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { autoUpdater } = require('electron-updater');
const { app, Notification } = require('electron');
const { logEvent } = require('./logger');
const settingsStore = require('./settingsStore');
const { setTemporaryTooltip, clearTemporaryTooltip } = require('./tray');
const { getLatestMatchedAlerts } = require('./alertState');
const { askToUpdate } = require('../windows/updatePromptWindow');
const { fetchPolicy, resolveMode, decideOnAlert } = require('./updatePolicy');
const { extractHighlights } = require('./releaseHighlights');
const { findSignatureProblem } = require('./installerSignature');
const { getDictionary } = require('../../i18n/i18n');
const {
    openUpdateProgressWindow,
    setUpdateProgress,
    setUpdateStatus,
    showUpdateFailure,
} = require('../windows/updateProgressWindow');

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.verifyUpdateCodeSignature = (publisherNames, file) => findSignatureProblem(file);

let updateBusy = false;
let manualCheck = false;
let silentInstall = false;
let confirmedByUser = false;
let isInstalling = false;
let promptPostponedSince = null;
let retryTimer = null;

const RETRY_MS = 15 * 60 * 1000;
const QUIET_CHECK_MS = 60 * 1000;
const QUIET_CHECKS_NEEDED = 5;
const NOT_SIGNED_BY_US = 'ERR_UPDATER_INVALID_SIGNATURE';

function getStrings() {
    return getDictionary(settingsStore.getSettings().language);
}

function giveUp(error) {
    const shouldExplain = confirmedByUser;
    updateBusy = false;
    silentInstall = false;
    confirmedByUser = false;
    isInstalling = false;
    clearTemporaryTooltip();
    if (!shouldExplain) return;
    const { updateFailedTitle: title, updateFailedBody, updateNotSignedBody } = getStrings();
    const body = error && error.code === NOT_SIGNED_BY_US ? updateNotSignedBody : updateFailedBody;
    if (!showUpdateFailure(title, body)) new Notification({ title, body }).show();
}

async function download() {
    try {
        await autoUpdater.downloadUpdate();
    } catch (err) {
        giveUp(err);
    }
}

function install(isSilent, isForceRunAfter) {
    isInstalling = true;
    autoUpdater.quitAndInstall(isSilent, isForceRunAfter);
}

autoUpdater.on('checking-for-update', () => {
    logEvent('Checking for updates (GitHub Releases)', 'NETWORK');
});

autoUpdater.on('update-not-available', () => {
    logEvent('No app update available (GitHub Releases)', 'NETWORK');
});

autoUpdater.on('update-available', async (info) => {
    logEvent(`Update available: ${info.version}`, 'NETWORK');

    if (updateBusy) return;

    const manual = manualCheck;
    updateBusy = true;

    const settings = settingsStore.getSettings();
    const mode = resolveMode(app.getVersion(), await fetchPolicy(), Date.now());
    const alertActive = !manual && getLatestMatchedAlerts().length > 0;
    const decision = decideOnAlert(mode.kind, alertActive, promptPostponedSince, Date.now());

    if (decision !== 'proceed') {
        updateBusy = false;
        if (decision === 'retry') {
            if (promptPostponedSince === null) promptPostponedSince = Date.now();
            if (!retryTimer) {
                retryTimer = setTimeout(() => {
                    retryTimer = null;
                    checkForUpdates();
                }, RETRY_MS);
            }
        }
        logEvent(`Update prompt for ${info.version} (${mode.kind}) postponed: alert is active in a monitored region`, 'INFO');
        return;
    }
    promptPostponedSince = null;

    if (mode.kind === 'silent') {
        logEvent(`Update ${info.version} is mandatory and past its grace period - downloading silently`, 'INFO');
        silentInstall = true;
        download();
        return;
    }

    const choice = await askToUpdate({
        version: info.version,
        current: app.getVersion(),
        kind: mode.kind,
        highlights: extractHighlights(info.releaseNotes, settings.language),
    });

    if (choice === 'install') {
        logEvent(`Update ${info.version} confirmed - downloading`, 'INFO');
        confirmedByUser = true;
        openUpdateProgressWindow();
        download();
    } else {
        logEvent(`Update ${info.version} postponed by user`, 'INFO');
        updateBusy = false;
    }
});

autoUpdater.on('download-progress', (progress) => {
    setUpdateProgress(progress.percent);
    setTemporaryTooltip(getStrings().updateTooltipProgress.replace('{percent}', Math.round(progress.percent)));
});

autoUpdater.on('update-downloaded', (info) => {
    if (silentInstall) {
        silentInstall = false;
        logEvent(`Update ${info.version} downloaded - it will be installed at a quiet moment`, 'INFO');
        new Notification({
            title: 'Alert Server',
            body: getStrings().updateSilentReady.replace('{version}', info.version),
        }).show();
        installAtQuietMoment(info.version);
        return;
    }

    logEvent(`Update ${info.version} downloaded - installing`, 'INFO');
    setUpdateProgress(100);
    const strings = getStrings();
    setUpdateStatus(strings.updateProgressReady);
    setTemporaryTooltip(strings.updateTooltipReady);
    new Notification({
        title: 'Alert Server',
        body: strings.updateReadyBody.replace('{version}', info.version),
    }).show();
    setTimeout(() => install(false, false), 2000);
});

autoUpdater.on('error', (err) => {
    logEvent(`Auto-update error (GitHub Releases): ${err.message}`, 'NETWORK');
    if (isInstalling) giveUp();
});

function installAtQuietMoment(version) {
    let quietChecks = 0;
    const timer = setInterval(() => {
        quietChecks = getLatestMatchedAlerts().length ? 0 : quietChecks + 1;
        if (quietChecks < QUIET_CHECKS_NEEDED) return;
        clearInterval(timer);
        logEvent(`Installing update ${version} silently: no active alert in monitored regions`, 'INFO');
        new Notification({
            title: 'Alert Server',
            body: getStrings().updateSilentInstalling.replace('{version}', version),
        }).show();
        setTimeout(() => install(true, true), 3000);
    }, QUIET_CHECK_MS);
}

function checkForUpdates() {
    autoUpdater.checkForUpdates().catch(() => {});
}

async function checkForUpdatesNow() {
    if (updateBusy) return { status: 'busy' };

    manualCheck = true;
    try {
        const result = await autoUpdater.checkForUpdates();
        if (!result) return { status: 'unavailable' };
        if (result.isUpdateAvailable) return { status: 'available', version: result.updateInfo.version };
        return { status: 'upToDate' };
    } catch (err) {
        return { status: 'error' };
    } finally {
        manualCheck = false;
    }
}

function scheduleNextCheck() {
    const hours = settingsStore.getSettings().updateCheckIntervalHours;
    const intervalMs = Math.max(1, Math.min(24, hours)) * 60 * 60 * 1000;
    setTimeout(() => {
        checkForUpdates();
        scheduleNextCheck();
    }, intervalMs);
}

function delayedCheckForUpdates(delayMs = 10000) {
    setTimeout(checkForUpdates, delayMs);
    scheduleNextCheck();
}

module.exports = { delayedCheckForUpdates, checkForUpdatesNow };
