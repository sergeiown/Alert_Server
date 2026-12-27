// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { countSelectedRegions } from './components/RegionTree.js';
import { createRegionPicker } from './components/regionPicker.js';
import { setupSoundTest } from './components/soundTest.js';
import { setupNotifyProfile } from './notifyProfileUi.js';
import { setupSectionNav } from './sectionNav.js';

const treeContainer = document.getElementById('tree');
const mapContainer = document.getElementById('map-container');
const searchInput = document.getElementById('search');
const searchClear = document.getElementById('searchClear');
const summary = document.getElementById('summary');
const clearRegionsButton = document.getElementById('clearRegionsButton');
const runAtStartupInput = document.getElementById('runAtStartup');
const minimizeToTrayOnCloseInput = document.getElementById('minimizeToTrayOnClose');
const visualNotificationsEnabledInput = document.getElementById('visualNotificationsEnabled');
const activeAlertNotifyEnabledInput = document.getElementById('activeAlertNotifyEnabled');
const forecastNotifyEnabledInput = document.getElementById('forecastNotifyEnabled');
const forecastNotifyLookaheadMinutesInput = document.getElementById('forecastNotifyLookaheadMinutes');
const launchNotifyEnabledInput = document.getElementById('launchNotifyEnabled');
const weatherNotifyEnabledInput = document.getElementById('weatherNotifyEnabled');
const weatherNotifyLevelInput = document.getElementById('weatherNotifyLevel');
const outageNotifyEnabledInput = document.getElementById('outageNotifyEnabled');
const outageNotifyMinutesInput = document.getElementById('outageNotifyMinutes');
const alertLevelChangeNotifyEnabledInput = document.getElementById('alertLevelChangeNotifyEnabled');
let notifyProfileUi = null;
const alertSoundModeInput = document.getElementById('alertSoundMode');
const alertSoundCountInput = document.getElementById('alertSoundCount');
const alertSoundVolumeInput = document.getElementById('alertSoundVolume');
const alertSoundVolumeValue = document.getElementById('alertSoundVolumeValue');
const alertSoundTestButton = document.getElementById('alertSoundTest');
const duckOtherSoundsInput = document.getElementById('duckOtherSounds');
const quietHoursEnabledInput = document.getElementById('quietHoursEnabled');
const quietHoursFromInput = document.getElementById('quietHoursFrom');
const quietHoursToInput = document.getElementById('quietHoursTo');
const updateCheckIntervalHoursInput = document.getElementById('updateCheckIntervalHours');
const languageInput = document.getElementById('language');
const themeInput = document.getElementById('theme');
const seasonalDecorInput = document.getElementById('seasonalDecor');

function applyStrings(strings) {
    document.title = strings.windowTitle;
    document.getElementById('runAtStartupLabel').textContent = strings.runAtStartupLabel;
    document.getElementById('minimizeToTrayOnCloseLabel').textContent = strings.minimizeToTrayOnCloseLabel;
    document.getElementById('visualNotificationsLabel').textContent = strings.visualNotificationsLabel;
    document.getElementById('activeAlertNotifyLabel').textContent = strings.activeAlertNotifyLabel;
    document.getElementById('alertLevelChangeNotifyLabel').textContent = strings.alertLevelChangeNotifyLabel;
    document.getElementById('settingsForecastNotifyLabel').textContent = strings.settingsForecastNotifyLabel;
    document.getElementById('visualNotificationsHint').textContent = strings.visualNotificationsHint;
    document.getElementById('notifyWhatHeading').textContent = strings.notifyWhatHeading;
    document.getElementById('activeAlertNotifyHint').textContent = strings.activeAlertNotifyHint;
    document.getElementById('alertLevelChangeNotifyHint').textContent = strings.alertLevelChangeNotifyHint;
    document.getElementById('forecastNotifyHint').textContent = strings.forecastNotifyHint;
    document.getElementById('forecastNotifyUnit').textContent = strings.forecastNotifyUnit;
    document.getElementById('launchNotifyLabel').textContent = strings.launchNotifyLabel;
    document.getElementById('launchNotifyHint').textContent = strings.launchNotifyHint;
    ['weatherNotifyLabel', 'weatherNotifyHint', 'outageNotifyLabel', 'outageNotifyHint'].forEach((id) => {
        document.getElementById(id).textContent = strings[id];
    });
    document.getElementById('outageNotifyUnit').textContent = strings.forecastNotifyUnit;
    weatherNotifyLevelInput.replaceChildren(...[2, 3, 4].map((level) => new Option(strings[`weatherNotifyFrom${level}`], String(level))));
    document.getElementById('alertSoundLabel').textContent = strings.alertSoundLabel;
    document.getElementById('alertSoundModeNoneOption').textContent = strings.alertSoundModeNone;
    document.getElementById('alertSoundModeSirenOption').textContent = strings.alertSoundModeSiren;
    document.getElementById('alertSoundModeVoiceOption').textContent = strings.alertSoundModeVoice;
    document.getElementById('alertSoundCountLabel').textContent = strings.alertSoundCountLabel;
    document.getElementById('alertSoundVolumeLabel').textContent = strings.alertSoundVolumeLabel;
    document.getElementById('duckOtherSoundsLabel').textContent = strings.duckOtherSoundsLabel;
    document.getElementById('quietHoursLabel').textContent = strings.quietHoursLabel;
    document.getElementById('quietHoursHint').textContent = strings.quietHoursHint;
    document.getElementById('quietHoursFromLabel').textContent = strings.quietHoursFromLabel;
    document.getElementById('quietHoursToLabel').textContent = strings.quietHoursToLabel;
    document.getElementById('updateCheckIntervalLabel').textContent = strings.updateCheckIntervalLabel;
    document.getElementById('languageLabel').textContent = strings.languageLabel;
    document.getElementById('themeLabel').textContent = strings.themeLabel;
    document.getElementById('themeLightOption').textContent = strings.themeLight;
    document.getElementById('themeDarkOption').textContent = strings.themeDark;
    document.getElementById('themeSystemOption').textContent = strings.themeSystem;
    document.getElementById('seasonalDecorLabel').textContent = strings.seasonalDecorLabel;
    document.getElementById('seasonalDecorAutoOption').textContent = strings.seasonalDecorAuto;
    document.getElementById('seasonalDecorOffOption').textContent = strings.seasonalDecorOff;
    document.getElementById('settingsGroupGeneral').textContent = strings.settingsGroupGeneral;
    document.getElementById('settingsGroupNotifications').textContent = strings.settingsGroupNotifications;
    document.getElementById('settingsGroupSound').textContent = strings.settingsGroupSound;
    document.getElementById('regionsHeader').textContent = strings.regionsHeader;
    searchInput.placeholder = strings.searchPlaceholder;
    searchClear.title = strings.searchClear;
    searchClear.setAttribute('aria-label', strings.searchClear);
    clearRegionsButton.textContent = strings.clearRegionsButton;
    return strings;
}

function formatSummary(template, selected, total) {
    return template.replace('{selected}', selected).replace('{total}', total);
}

function updateNotifyDisabledState() {
    const visualOn = visualNotificationsEnabledInput.checked;
    activeAlertNotifyEnabledInput.disabled = !visualOn;
    alertLevelChangeNotifyEnabledInput.disabled = !visualOn || !activeAlertNotifyEnabledInput.checked;
    forecastNotifyEnabledInput.disabled = !visualOn;
    forecastNotifyLookaheadMinutesInput.disabled = !visualOn || !forecastNotifyEnabledInput.checked;
    launchNotifyEnabledInput.disabled = !visualOn;
    weatherNotifyEnabledInput.disabled = !visualOn;
    weatherNotifyLevelInput.disabled = !visualOn || !weatherNotifyEnabledInput.checked;
    outageNotifyEnabledInput.disabled = !visualOn;
    outageNotifyMinutesInput.disabled = !visualOn || !outageNotifyEnabledInput.checked;
    if (notifyProfileUi) {
        const alertsOff = !activeAlertNotifyEnabledInput.checked;
        const levelsOff = alertsOff || !alertLevelChangeNotifyEnabledInput.checked;
        notifyProfileUi.setDisabled(!visualOn, {
            startRed: alertsOff,
            startYellow: alertsOff,
            digest: alertsOff,
            end: alertsOff,
            escalateRed: levelsOff,
            levelChange: levelsOff,
            forecast: !forecastNotifyEnabledInput.checked,
            launch: !launchNotifyEnabledInput.checked,
            weather: !weatherNotifyEnabledInput.checked,
            outage: !outageNotifyEnabledInput.checked,
        });
    }
}

function updateQuietHoursDisabledState() {
    const soundOff = alertSoundModeInput.value === 'none';
    quietHoursEnabledInput.disabled = soundOff;
    quietHoursFromInput.disabled = soundOff || !quietHoursEnabledInput.checked;
    quietHoursToInput.disabled = soundOff || !quietHoursEnabledInput.checked;
}

function updateSoundCountDisabledState() {
    alertSoundCountInput.disabled = alertSoundModeInput.value === 'none';
    alertSoundVolumeInput.disabled = alertSoundModeInput.value === 'none';
    duckOtherSoundsInput.disabled = alertSoundModeInput.value === 'none';
    alertSoundTestButton.disabled = alertSoundModeInput.value === 'none';
    updateQuietHoursDisabledState();
}

async function initGeneralSettings(settings, strings) {
    minimizeToTrayOnCloseInput.checked = settings.minimizeToTrayOnClose;
    visualNotificationsEnabledInput.checked = settings.visualNotificationsEnabled;
    activeAlertNotifyEnabledInput.checked = settings.activeAlertNotifyEnabled;
    alertLevelChangeNotifyEnabledInput.checked = settings.alertLevelChangeNotifyEnabled;
    notifyProfileUi = setupNotifyProfile(strings, settings.notifyProfile, (profile) => window.alertServer.setSetting('notifyProfile', profile));
    forecastNotifyEnabledInput.checked = settings.forecastNotifyEnabled;
    forecastNotifyLookaheadMinutesInput.value = settings.forecastNotifyLookaheadMinutes;
    launchNotifyEnabledInput.checked = settings.launchNotifyEnabled;
    weatherNotifyEnabledInput.checked = settings.weatherNotifyEnabled;
    weatherNotifyLevelInput.value = String(settings.weatherNotifyLevel);
    outageNotifyEnabledInput.checked = settings.outageNotifyEnabled;
    outageNotifyMinutesInput.value = settings.outageNotifyMinutes;
    alertSoundModeInput.value = settings.alertSoundMode;
    alertSoundCountInput.value = settings.alertSoundCount;
    alertSoundVolumeInput.value = settings.alertSoundVolume;
    duckOtherSoundsInput.checked = settings.duckOtherSounds;
    [quietHoursFromInput, quietHoursToInput].forEach((select) => {
        select.replaceChildren(...Array.from({ length: 24 }, (_, hour) => new Option(`${String(hour).padStart(2, '0')}:00`, String(hour))));
    });
    quietHoursEnabledInput.checked = settings.quietHoursEnabled;
    quietHoursFromInput.value = String(settings.quietHoursFrom);
    quietHoursToInput.value = String(settings.quietHoursTo);
    updateQuietHoursDisabledState();
    alertSoundVolumeValue.textContent = `${settings.alertSoundVolume}%`;
    updateCheckIntervalHoursInput.value = settings.updateCheckIntervalHours;
    languageInput.value = settings.language;
    themeInput.value = settings.theme;
    seasonalDecorInput.value = settings.seasonalDecor;
    runAtStartupInput.checked = await window.alertServer.getLoginItem();

    updateNotifyDisabledState();
    updateSoundCountDisabledState();

    visualNotificationsEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('visualNotificationsEnabled', visualNotificationsEnabledInput.checked);
        updateNotifyDisabledState();
    });
    activeAlertNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('activeAlertNotifyEnabled', activeAlertNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    alertLevelChangeNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('alertLevelChangeNotifyEnabled', alertLevelChangeNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    forecastNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('forecastNotifyEnabled', forecastNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    launchNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('launchNotifyEnabled', launchNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    weatherNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('weatherNotifyEnabled', weatherNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    weatherNotifyLevelInput.addEventListener('change', () => window.alertServer.setSetting('weatherNotifyLevel', Number(weatherNotifyLevelInput.value)));
    outageNotifyEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('outageNotifyEnabled', outageNotifyEnabledInput.checked);
        updateNotifyDisabledState();
    });
    outageNotifyMinutesInput.addEventListener('change', () => {
        const minutes = Math.max(5, Math.min(180, Math.round(Number(outageNotifyMinutesInput.value)) || 30));
        outageNotifyMinutesInput.value = minutes;
        window.alertServer.setSetting('outageNotifyMinutes', minutes);
    });
    forecastNotifyLookaheadMinutesInput.addEventListener('change', () => {
        const minutes = Math.max(1, Math.min(600, Number(forecastNotifyLookaheadMinutesInput.value) || 120));
        forecastNotifyLookaheadMinutesInput.value = minutes;
        window.alertServer.setSetting('forecastNotifyLookaheadMinutes', minutes);
    });
    alertSoundModeInput.addEventListener('change', () => {
        window.alertServer.setSetting('alertSoundMode', alertSoundModeInput.value);
        updateSoundCountDisabledState();
    });
    alertSoundCountInput.addEventListener('change', () => {
        const count = Math.max(1, Math.min(2, Number(alertSoundCountInput.value) || 1));
        alertSoundCountInput.value = count;
        window.alertServer.setSetting('alertSoundCount', count);
    });
    alertSoundVolumeInput.addEventListener('input', () => {
        alertSoundVolumeValue.textContent = `${alertSoundVolumeInput.value}%`;
    });
    alertSoundVolumeInput.addEventListener('change', () => {
        window.alertServer.setSetting('alertSoundVolume', Number(alertSoundVolumeInput.value));
    });
    setupSoundTest(alertSoundTestButton, strings, window.alertServer);
    quietHoursEnabledInput.addEventListener('change', () => {
        window.alertServer.setSetting('quietHoursEnabled', quietHoursEnabledInput.checked);
        updateQuietHoursDisabledState();
    });
    quietHoursFromInput.addEventListener('change', () => {
        window.alertServer.setSetting('quietHoursFrom', Number(quietHoursFromInput.value));
    });
    quietHoursToInput.addEventListener('change', () => {
        window.alertServer.setSetting('quietHoursTo', Number(quietHoursToInput.value));
    });
    duckOtherSoundsInput.addEventListener('change', () => {
        window.alertServer.setSetting('duckOtherSounds', duckOtherSoundsInput.checked);
    });
    updateCheckIntervalHoursInput.addEventListener('change', () => {
        const hours = Math.max(1, Math.min(24, Number(updateCheckIntervalHoursInput.value) || 1));
        updateCheckIntervalHoursInput.value = hours;
        window.alertServer.setSetting('updateCheckIntervalHours', hours);
    });
    languageInput.addEventListener('change', () => {
        window.alertServer.setSetting('language', languageInput.value);
    });
    themeInput.addEventListener('change', () => {
        window.alertServer.setSetting('theme', themeInput.value);
    });
    seasonalDecorInput.addEventListener('change', () => {
        window.alertServer.setSetting('seasonalDecor', seasonalDecorInput.value);
    });
    minimizeToTrayOnCloseInput.addEventListener('change', () => {
        window.alertServer.setSetting('minimizeToTrayOnClose', minimizeToTrayOnCloseInput.checked);
    });

    runAtStartupInput.addEventListener('change', async () => {
        runAtStartupInput.checked = await window.alertServer.setLoginItem(runAtStartupInput.checked);
    });
}

function totalRegionsCount(tree) {
    let count = 0;
    tree.states.forEach((state) => {
        count += 1;
        state.districts.forEach((district) => {
            count += 1;
            count += district.communities.length;
        });
    });
    return count;
}

(async () => {
    const strings = applyStrings(await window.alertServer.getStrings());
    const settings = await window.alertServer.getSettings();
    await initGeneralSettings(settings, strings);
    setupSectionNav(strings);

    const picker = await createRegionPicker({
        api: window.alertServer,
        language: settings.language,
        elements: { tree: treeContainer, map: mapContainer, search: searchInput, searchClear },
        onChange: (uids, tree) => {
            summary.textContent = formatSummary(strings.selectedSummary, countSelectedRegions(tree, uids), totalRegionsCount(tree));
        },
    });

    clearRegionsButton.addEventListener('click', async () => {
        if (picker.isEmpty()) return;
        if (await window.alertServer.confirmClearRegions()) picker.clear();
    });
})();
