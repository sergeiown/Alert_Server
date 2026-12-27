// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const SUN = '<circle cx="24" cy="24" r="9" class="wx-sun"/><path class="wx-ray" d="M24 6v5M24 37v5M6 24h5M37 24h5M11.3 11.3l3.5 3.5M33.2 33.2l3.5 3.5M36.7 11.3l-3.5 3.5M14.8 33.2l-3.5 3.5"/>';
const MOON = '<path class="wx-moon" d="M31 32A14 14 0 0 1 20 9a15 15 0 1 0 19 19 14 14 0 0 1-8 4z"/>';
const cloud = (y = 0) => `<path class="wx-cloud" transform="translate(0 ${y})" d="M14 34a8 8 0 0 1-.6-16A11 11 0 0 1 34.6 19 7.6 7.6 0 0 1 34 34z"/>`;
const small = (shape) => `<g transform="translate(17 -3) scale(.62)">${shape}</g>`;
const ICONS = {
    clear: (day) => (day ? SUN : MOON),
    partly: (day) => small(day ? SUN : MOON) + cloud(3),
    cloudy: () => cloud(),
    fog: () => `${cloud(-7)}<path class="wx-line" d="M10 33h28M14 39h20"/>`,
    rain: () => `${cloud(-7)}<path class="wx-drop" d="M17 32l-2.500 7M25 32l-2.500 7M33 32l-2.500 7"/>`,
    snow: () => `${cloud(-7)}<g class="wx-flake"><circle cx="16" cy="34" r="1.900"/><circle cx="24" cy="38" r="1.900"/><circle cx="32" cy="34" r="1.900"/></g>`,
    storm: () => `${cloud(-7)}<path class="wx-bolt" d="M26 28l-7 9h5l-2 7 7-9h-5z"/>`,
};

function skyOf(code) {
    if (code === 0) return ['clear', 'infoSkyClear'];
    if (code === 1 || code === 2) return ['partly', 'infoSkyPartly'];
    if (code === 3) return ['cloudy', 'infoSkyCloudy'];
    if (code === 45 || code === 48) return ['fog', 'infoSkyFog'];
    if (code === 56 || code === 57 || code === 66 || code === 67) return ['rain', 'infoSkyIcyRain'];
    if (code >= 51 && code <= 55) return ['rain', 'infoSkyDrizzle'];
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return ['rain', 'infoSkyRain'];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snow', 'infoSkySnow'];
    if (code >= 95) return ['storm', 'infoSkyStorm'];
    return ['cloudy', 'infoSkyUnknown'];
}

const degrees = (value) => (value === null ? '-' : `${Math.round(value) > 0 ? '+' : ''}${Math.round(value) || 0}°`);

function weatherSvg({ code, day }, size) {
    return `<svg viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">${ICONS[skyOf(code)[0]](day)}</svg>`;
}

export { degrees, skyOf, weatherSvg };
