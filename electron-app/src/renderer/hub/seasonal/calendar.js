// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const DAY_MS = 24 * 60 * 60 * 1000;

const FIXED = [
    [1206, 1206, 'mykolai', 'mykolai'],
    [1207, 1223, 'newyear', 'winter'],
    [1224, 1226, 'christmas', 'christmas'],
    [1227, 1230, 'newyear', 'newyearEve'],
    [1231, 1231, 'newyear', 'newyear'],
    [101, 107, 'newyear', 'newyear'],
    [122, 122, 'sobornist', 'sobornist'],
    [214, 214, 'valentine', 'valentine'],
    [308, 308, 'march8', 'march8'],
    [823, 823, 'flag', 'flag'],
    [824, 824, 'independence', 'independence'],
    [1001, 1001, 'defenders', 'defenders'],
    [1031, 1031, 'halloween', 'halloween'],
    [1109, 1109, 'writing', 'writing'],
];

function orthodoxEaster(year) {
    const a = year % 4;
    const b = year % 7;
    const c = year % 19;
    const d = (19 * c + 15) % 30;
    const e = (2 * a + 4 * b - d + 34) % 7;
    const month = Math.floor((d + e + 114) / 31);
    const day = ((d + e + 114) % 31) + 1;
    const julianToGregorian = Math.floor(year / 100) - Math.floor(year / 400) - 2;
    return Date.UTC(year, month - 1, day + julianToGregorian);
}

function pick(art, caption) {
    return { art, caption };
}

function holidayFor(date) {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const weekday = date.getDay();
    const monthDay = month * 100 + day;
    const sinceEaster = Math.round((Date.UTC(year, month - 1, day) - orthodoxEaster(year)) / DAY_MS);

    if (monthDay === 508) return pick('memory', 'memory');
    if (month === 11 && weekday === 6 && day > 23) return pick('holodomor', 'holodomor');
    if (sinceEaster >= 0 && sinceEaster <= 2) return pick('easter', 'easter');
    if (sinceEaster === 49) return pick('trinity', 'trinity');
    if (month === 5 && weekday === 4 && day >= 15 && day <= 21) return pick('vyshyvanka', 'vyshyvanka');

    const fixed = FIXED.find(([from, to]) => monthDay >= from && monthDay <= to);
    return fixed ? pick(fixed[2], fixed[3]) : null;
}

export { holidayFor, orthodoxEaster };
