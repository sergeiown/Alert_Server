// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain, app, nativeTheme } = require('electron');
const settingsStore = require('../services/settingsStore');
const regionsStore = require('../services/regionsStore');
const { getDictionary } = require('../../i18n/i18n');
const { logEvent } = require('../services/logger');
const notifyProfile = require('../services/notifyProfile');
const { soundFor, playFor, stopFor, isPlayingFor } = require('../services/audioPlayer');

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

        if (key === 'language') {
            setTimeout(() => {
                regionsStore.flush();
                const args = process.argv.slice(1).filter((arg) => !arg.startsWith('--open-settings'));
                app.relaunch({ args: [...args, '--open-settings=general'] });
                app.exit();
            }, 200);
        }

        if (key === 'theme') {
            nativeTheme.themeSource = value;
        }

        return settingsStore.getSettings();
    });
    ipcMain.handle('sound:test', (event) => {
        if (isPlayingFor('settings-test')) {
            stopFor('settings-test');
            return false;
        }
        const settings = settingsStore.getSettings();
        if (settings.alertSoundMode === 'none') return false;
        const spec = soundFor('start', settings.alertSoundMode, settings.language, settings.alertSoundCount, settings.alertSoundVolume, settings.duckOtherSounds);
        if (!spec) return false;
        const sender = event.sender;
        playFor('settings-test', spec, () => {
            if (!sender.isDestroyed()) sender.send('sound:testEnded');
        });
        return true;
    });
}

module.exports = { registerSettingsIpc };
