// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');
const { getUserDataFile } = require('./appPaths');
const { logEvent } = require('./logger');

function createSeenStore(file, isValid) {
    let entries = null;

    function load() {
        if (entries) return entries;
        entries = new Map();
        try {
            Object.entries(JSON.parse(fs.readFileSync(getUserDataFile(file), 'utf-8'))).forEach(([key, value]) => {
                if (isValid(value)) entries.set(key, value);
            });
        } catch (error) {
            entries.clear();
        }
        return entries;
    }

    function save() {
        try {
            fs.writeFileSync(getUserDataFile(file), JSON.stringify(Object.fromEntries(entries)), 'utf-8');
        } catch (error) {
            logEvent(`Notification state save failed: ${error.message}`, 'WARNING');
        }
    }

    return { load, save };
}

module.exports = { createSeenStore };
