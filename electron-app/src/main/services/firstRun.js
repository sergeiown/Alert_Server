// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');
const regionsStore = require('./regionsStore');
const { logEvent } = require('./logger');
const { DEFAULT_FRESH_INSTALL_UID } = require('../migration/importLegacyConfig');

const FIRST_RUN_ARG = '--first-run';

let chosenByUser = false;

function isPending() {
    return settingsStore.getSettings().firstRunPending;
}

function repeatIfAsked(argv) {
    if (argv.includes(FIRST_RUN_ARG)) settingsStore.updateSetting('firstRunPending', true);
}

function finish() {
    settingsStore.updateSetting('firstRunPending', false);
    logEvent('First run window finished', 'INFO');
}

function route(requested, current) {
    if (requested !== 'home' || !isPending()) return { view: requested, finished: false };
    return current === 'firstRun' ? { view: 'home', finished: true } : { view: 'firstRun', finished: false };
}

function chosenRegions() {
    const uids = regionsStore.getSelectedUids();
    const onlyDefault = uids.length === 1 && Number(uids[0]) === DEFAULT_FRESH_INSTALL_UID;
    return isPending() && !chosenByUser && onlyDefault ? [] : uids;
}

function acceptChoice(uids) {
    chosenByUser = uids.length > 0;
    return chosenByUser ? uids : [DEFAULT_FRESH_INSTALL_UID];
}

module.exports = { isPending, repeatIfAsked, finish, route, chosenRegions, acceptChoice };
