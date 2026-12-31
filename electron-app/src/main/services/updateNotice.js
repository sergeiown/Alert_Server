// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { app, Notification } = require('electron');
const settingsStore = require('./settingsStore');
const { logEvent } = require('./logger');
const { t } = require('../../i18n/i18n');

function isNewer(version, previous) {
    return version.localeCompare(previous, 'en', { numeric: true }) > 0;
}

function announceUpdate() {
    const version = app.getVersion();
    const { lastVersion, language, visualNotificationsEnabled } = settingsStore.getSettings();
    if (lastVersion === version) return false;
    settingsStore.updateSetting('lastVersion', version);
    if (settingsStore.wasFirstRun() || (lastVersion && !isNewer(version, lastVersion))) return false;

    logEvent(`Updated to ${version}${lastVersion ? ` from ${lastVersion}` : ''}`, 'INFO');
    if (!visualNotificationsEnabled) return false;
    new Notification({ title: 'Alert Server', body: t('updateDoneBody', language).replace('{version}', version), silent: true }).show();
    return true;
}

module.exports = { announceUpdate };
