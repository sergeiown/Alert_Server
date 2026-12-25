// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, nativeTheme } = require('electron');
const settingsStore = require('../services/settingsStore');
const { getDictionary } = require('../../i18n/i18n');
const { logEvent } = require('../services/logger');
const notifyProfile = require('../services/notifyProfile');
const { soundFor, playFor, stopFor, isPlayingFor } = require('../services/audioPlayer');
const { refreshTrayLanguage } = require('../services/tray');
const { reloadForLanguage } = require('../windows/hubWindow');

const SOUND_TEST = 'settings-test';
const testingPages = new WeakSet();

function stopTestWithPage(page) {
    if (testingPages.has(page)) return;
    testingPages.add(page);
    page.once('destroyed', () => stopFor(SOUND_TEST));
}

function registerSettingsIpc() {
    ipcMain.handle('settings:get', () => settingsStore.getSettings());
    ipcMain.handle('i18n:getStrings', () => getDictionary(settingsStore.getSettings().language));
    ipcMain.handle('settings:set', (event, key, value) => {
        const before = settingsStore.getSettings()[key];
        settingsStore.updateSetting(key, value);
        if (key === 'notifyProfile') {
            const changes = notifyProfile.describeChanges(before, value);
            if (changes.length) logEvent(`Setting changed: notifications - ${changes.join('; ')}`, 'INFO');
        } else {
            logEvent(`Setting changed: ${key} = ${value && typeof value === 'object' ? JSON.stringify(value) : value}`, 'INFO');
        }

        if (key === 'language' && value !== before) {
            setImmediate(() => {
                refreshTrayLanguage();
                reloadForLanguage();
            });
        }

        if (key === 'theme') {
            nativeTheme.themeSource = value;
        }

        return settingsStore.getSettings();
    });
    ipcMain.handle('sound:test', (event) => {
        if (isPlayingFor(SOUND_TEST)) {
            stopFor(SOUND_TEST);
            return false;
        }
        const settings = settingsStore.getSettings();
        if (settings.alertSoundMode === 'none') return false;
        const spec = soundFor('start', settings.alertSoundMode, settings.language, settings.alertSoundCount, settings.alertSoundVolume, settings.duckOtherSounds);
        if (!spec) return false;
        const sender = event.sender;
        stopTestWithPage(sender);
        playFor(SOUND_TEST, spec, () => {
            if (!sender.isDestroyed()) sender.send('sound:testEnded');
        });
        return true;
    });
}

module.exports = { registerSettingsIpc };
