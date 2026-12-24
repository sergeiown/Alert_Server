// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { getUserDataFile } = require('./appPaths');
const { normalizeSelection } = require('./selectionNormalizer');
const { readJson, writeJson, hasJson } = require('./safeJson');
const { logEvent } = require('./logger');

const DEBOUNCE_MS = 400;

let selectedUids = null;
let writeTimer = null;
let lost = false;

const isValid = (data) => Boolean(data) && Array.isArray(data.selectedUids);

function load() {
    const filePath = getUserDataFile('regions.json');

    const { state, data } = readJson(filePath, isValid);
    selectedUids = new Set(data ? normalizeSelection(data.selectedUids) : []);
    lost = state === 'broken';

    if (state === 'restored') {
        logEvent('Region selection file was damaged - restored from its backup copy', 'WARNING');
        writeNow();
    }
    if (lost) logEvent('Region selection file is damaged and has no usable copy - regions must be selected again', 'ERROR');

    return selectedUids;
}

function writeNow() {
    if (writeTimer) {
        clearTimeout(writeTimer);
        writeTimer = null;
    }
    writeJson(getUserDataFile('regions.json'), { selectedUids: Array.from(selectedUids) });
}

function flush() {
    if (writeTimer) writeNow();
}

function wasLost() {
    ensureLoaded();
    return lost;
}

function scheduleWrite() {
    if (writeTimer) clearTimeout(writeTimer);
    writeTimer = setTimeout(writeNow, DEBOUNCE_MS);
}

function ensureLoaded() {
    if (!selectedUids) load();
}

function getSelectedUids() {
    ensureLoaded();
    return Array.from(selectedUids);
}

function setSelectedUids(uids) {
    ensureLoaded();
    selectedUids = new Set(normalizeSelection(uids));
    scheduleWrite();
}

function toggleUid(uid) {
    ensureLoaded();
    if (selectedUids.has(uid)) {
        selectedUids.delete(uid);
    } else {
        selectedUids.add(uid);
    }
    const isSelected = selectedUids.has(uid);
    selectedUids = new Set(normalizeSelection(Array.from(selectedUids)));
    scheduleWrite();
    return isSelected;
}

function seedFromLegacy(uids) {
    selectedUids = new Set(uids);
    writeNow();
}

function isSeeded() {
    return hasJson(getUserDataFile('regions.json'));
}

module.exports = { getSelectedUids, setSelectedUids, toggleUid, seedFromLegacy, isSeeded, wasLost, flush };
