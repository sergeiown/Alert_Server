// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { transliterate } = require('./transliterate');

const ENGLISH = {
    крим: 'Crimea',
    криму: 'Crimea',
    каспійського: 'the Caspian Sea',
    чорного: 'the Black Sea',
    азовського: 'the Sea of Azov',
};
const ENGLISH_NOMINATIVE = { таганрог: 'Taganrog', енгельс: 'Engels', бєлгород: 'Belgorod', белгород: 'Belgorod', липецьк: 'Lipetsk' };
const NOMINATIVE = { орла: 'Орел', оленьї: 'Оленя', саків: 'Саки' };
const CONSONANT = /[бвгґджзклмнпрстфхцчшщ]$/i;

function nominative(word) {
    const lower = word.toLowerCase();
    if (NOMINATIVE[lower]) return NOMINATIVE[lower];
    if (/[сц]ької$/i.test(word)) return word.slice(0, -2);
    if (/[сц]ька$|[сц]ьку$/i.test(word)) return word.slice(0, -1);
    if (/ського$|цького$|ійського$/i.test(word)) return word.slice(0, -3) + 'е';
    if (/(а|у)$/i.test(word) && CONSONANT.test(word.slice(0, -1))) return word.slice(0, -1);
    return word;
}

function originEnglish(origin) {
    const text = String(origin || '').trim();
    if (!text) return '';
    const first = text.split(/\s+/)[0].toLowerCase();
    if (ENGLISH[first]) return ENGLISH[first];
    return text
        .split(/\s+/)
        .filter((word) => word.toLowerCase() !== 'моря')
        .map((word) => {
            const base = word.split('-').map(nominative).join('-');
            return ENGLISH_NOMINATIVE[base.toLowerCase()] || transliterate(base);
        })
        .join(' ');
}

module.exports = { originEnglish };
