// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { clockNow } from './clock.js';

function formatDuration(ms, strings) {
    const totalMinutes = Math.round(ms / 60000);
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;

    const parts = [];
    if (days) parts.push(`${days}${strings.unitDay}`);
    if (hours) parts.push(`${hours}${strings.unitHour}`);
    if (!days && minutes) parts.push(`${minutes}${strings.unitMinute}`);

    return parts.length ? parts.join(' ') : `<1${strings.unitMinute}`;
}

function formatStartedAt(startedAt, locale) {
    const started = new Date(startedAt);
    const now = new Date();
    const sameDay =
        started.getFullYear() === now.getFullYear() &&
        started.getMonth() === now.getMonth() &&
        started.getDate() === now.getDate();

    const timeText = started.toLocaleTimeString(locale);
    return sameDay ? timeText : `${started.toLocaleDateString(locale)} ${timeText}`;
}

function capitalize(text) {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

const LEVEL_COLOR = { red: '#dc2626', yellow: '#ca8a04' };

function levelBadge(alertLevel, strings) {
    if (!alertLevel) return '';
    const label = alertLevel === 'red' ? strings.alertLevelRed : strings.alertLevelYellow;
    return ` <span style="color:${LEVEL_COLOR[alertLevel]};font-weight:600">(${label})</span>`;
}

const KNOWN_DESCRIPTION_EN = {
    'Дронова загроза': 'Drone threat',
    'Ракетна загроза': 'Missile threat',
};

function translateDescription(description, isEnglish) {
    return isEnglish ? KNOWN_DESCRIPTION_EN[description] || description : description;
}

const CITY_SCOPE_NAMES = new Set(['м. Київ', 'Kyiv City']);

const DISTRICT_LIST_LIMIT = 6;

function districtsLine(districtNames, strings) {
    const shown = districtNames.slice(0, DISTRICT_LIST_LIMIT).join(', ');
    const rest = districtNames.length - DISTRICT_LIST_LIMIT;
    return strings.liveMapAlertInDistricts.replace('{names}', rest > 0 ? `${shown} ${strings.liveMapAndMore.replace('{count}', rest)}` : shown);
}

function alertPopupHtml(displayName, startedAt, alertTypeName, strings, language, inheritedFromName, alertLevel, threatLines, districtNames) {
    const locale = language === 'English' ? 'en-US' : 'uk-UA';
    const isEnglish = language === 'English';

    if (!startedAt) {
        if (districtNames && districtNames.length) return `<strong>${displayName}</strong><br>${districtsLine(districtNames, strings)}`;
        return `<strong>${displayName}</strong><br>${strings.liveMapNoActiveAlert}`;
    }

    const startedTime = formatStartedAt(startedAt, locale);
    const duration = formatDuration(clockNow() - new Date(startedAt).getTime(), strings);
    const typeLine =
        threatLines && threatLines.length
            ? threatLines
                  .map((line) => `${capitalize(translateDescription(line.description, isEnglish))}${levelBadge(line.level, strings)}<br>`)
                  .join('')
            : alertTypeName
              ? `${capitalize(alertTypeName)}${levelBadge(alertLevel, strings)}<br>`
              : '';
    const acrossText = CITY_SCOPE_NAMES.has(inheritedFromName) ? strings.liveMapAlertAcrossCity : strings.liveMapAlertAcrossRegion;
    const note = inheritedFromName ? `<br><small>${acrossText.replace('{name}', inheritedFromName)}</small>` : '';

    return (
        `<strong>${displayName}</strong><br>` +
        `${typeLine}` +
        `${strings.alertPopupStarted}: ${startedTime}<br>` +
        `${strings.alertDuration}: ${duration}${note}`
    );
}

export { alertPopupHtml };
