// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { app } = require('electron');

function systemLanguage() {
    try {
        const speaksUkrainian = app.getPreferredSystemLanguages().some((code) => /^uk\b/i.test(code));
        return speaksUkrainian || app.getLocaleCountryCode() === 'UA' ? 'Ukrainian' : 'English';
    } catch (err) {
        return 'English';
    }
}

module.exports = { systemLanguage };
