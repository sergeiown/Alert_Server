// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { ipcMain } = require('electron');
const { chosenRegions, acceptChoice } = require('../services/firstRun');
const { navigate } = require('../windows/hubWindow');
const { replaceSelection } = require('./regionsIpc');

function registerFirstRunIpc() {
    ipcMain.handle('firstRun:getRegions', () => chosenRegions());
    ipcMain.handle('firstRun:setRegions', (event, uids) => replaceSelection(acceptChoice(uids)));
    ipcMain.handle('firstRun:finish', () => navigate('home'));
}

module.exports = { registerFirstRunIpc };
