// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { getUserDataFile } = require('./appPaths');
const notifyProfile = require('./notifyProfile');
const { readJson, writeJson } = require('./safeJson');
const { logEvent } = require('./logger');
const { systemLanguage } = require('./systemLanguage');

const defaultSettings = {
    language: 'English',
    theme: 'system',
    seasonalDecor: 'auto',
    visualNotificationsEnabled: true,
    activeAlertNotifyEnabled: true,
    alertLevelChangeNotifyEnabled: true,
    notifyProfile: notifyProfile.normalize(),
    alertSoundMode: 'siren',
    alertSoundCount: 1,
    alertSoundVolume: 100,
    duckOtherSounds: true,
    quietHoursEnabled: false,
    quietHoursFrom: 23,
    quietHoursTo: 7,
    forecastNotifyEnabled: true,
    forecastNotifyLookaheadMinutes: 120,
    launchNotifyEnabled: false,
    weatherNotifyEnabled: false,
    weatherNotifyLevel: 3,
    outageNotifyEnabled: false,
    outageNotifyMinutes: 30,
    updateCheckIntervalHours: 1,
    updateIntervalMigrated: false,
    minimizeToTrayOnClose: true,
    showHubOnStartup: true,
    firstRunPending: false,
    lastVersion: '',
    outagePicks: null,
};

let settings = null;
let isFirstRun = false;

function load() {
    const filePath = getUserDataFile('settings.json');

    const { state, data: parsed } = readJson(filePath, (data) => Boolean(data) && typeof data === 'object' && !Array.isArray(data));
    if (state === 'restored') logEvent('Settings file was damaged - restored from its backup copy', 'WARNING');
    if (state === 'broken') logEvent('Settings file is damaged and has no usable copy - defaults are used', 'ERROR');

    if (state === 'missing') {
        isFirstRun = true;
        settings = { ...defaultSettings, language: systemLanguage(), updateIntervalMigrated: true, firstRunPending: true };
        save();
        return settings;
    }

    try {
        if (!parsed) throw new Error('settings are not readable');
        settings = { ...defaultSettings, ...parsed };
        settings.alertSoundCount = Math.max(1, Math.min(2, Number(settings.alertSoundCount) || 1));
        settings.alertSoundVolume = Math.max(10, Math.min(100, Number(settings.alertSoundVolume) || 100));

        if (!parsed.hasOwnProperty('alertSoundMode') && parsed.hasOwnProperty('alertSound')) {
            settings.alertSoundMode = parsed.alertSound ? 'siren' : 'none';
        }
        delete settings.alertSound;

        if (parsed.hasOwnProperty('alertSourceProvider') || parsed.hasOwnProperty('alertSourceMigratedToAlertsInUa')) {
            delete settings.alertSourceProvider;
            delete settings.alertSourceMigratedToAlertsInUa;
            save();
        }

        if (!parsed.updateIntervalMigrated) {
            if (parsed.updateCheckIntervalHours === undefined || parsed.updateCheckIntervalHours === 24) settings.updateCheckIntervalHours = 1;
            settings.updateIntervalMigrated = true;
            save();
        }
        settings.updateCheckIntervalHours = Math.max(1, Math.min(24, Math.round(Number(settings.updateCheckIntervalHours)) || 1));

        delete settings.massAttackThreshold;
        delete settings.showLiveMapOnAlert;
        delete settings.emergencyNotifyMode;
        settings.notifyProfile = notifyProfile.normalize(settings.notifyProfile);
        if (state === 'restored') save();
    } catch (err) {
        settings = { ...defaultSettings, language: systemLanguage(), updateIntervalMigrated: true };
        save();
    }

    return settings;
}

function save() {
    writeJson(getUserDataFile('settings.json'), settings);
}

function getSettings() {
    if (!settings) load();
    return settings;
}

function wasFirstRun() {
    if (!settings) load();
    return isFirstRun;
}

function updateSetting(key, value) {
    if (!settings) load();
    if (!defaultSettings.hasOwnProperty(key)) {
        throw new Error(`Key "${key}" does not exist in the settings.`);
    }
    settings[key] = key === 'notifyProfile' ? notifyProfile.normalize(value) : value;
    save();
}

module.exports = { getSettings, updateSetting, wasFirstRun };
