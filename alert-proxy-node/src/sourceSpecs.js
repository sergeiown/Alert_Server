// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const lib = require('./lib');

const MINUTE_MS = 60 * 1000;
const TEXT = ['string'];
const LIST = ['array'];

const SOURCES = {
    alertsinua: {
        official: true,
        everyMs: MINUTE_MS,
        root: 'object',
        required: {
            alerts: LIST,
            'alerts[].id': ['number', 'string'],
            'alerts[].location_uid': ['string', 'number'],
            'alerts[].location_title': TEXT,
            'alerts[].alert_type': TEXT,
            'alerts[].started_at': TEXT,
        },
        values: ['alerts[].alert_type', 'alerts[].location_type', 'alerts[].alert_level', 'alerts[].threats[].threat_type', 'alerts[].threats[].level'],
    },
    'alertsinua-history': {
        everyMs: 10 * MINUTE_MS,
        root: 'object',
        required: { alerts: LIST, 'alerts[].id': ['number', 'string'], 'alerts[].location_uid': ['string', 'number'], 'alerts[].alert_type': TEXT, 'alerts[].started_at': TEXT },
        values: ['alerts[].alert_type'],
    },
    ukrainealarm: {
        official: true,
        everyMs: MINUTE_MS,
        root: 'array',
        required: {
            '[].regionId': ['string', 'number'],
            '[].activeAlerts': ['array', 'null'],
            '[].activeAlerts[].type': TEXT,
            '[].activeAlerts[].lastUpdate': TEXT,
            '[].activeAlerts[].activeAlertLevels': LIST,
            '[].activeAlerts[].activeAlertLevels[].alertLevel': TEXT,
        },
        values: ['[].regionType', '[].activeAlerts[].type', '[].activeAlerts[].activeAlertLevels[].alertLevel', '[].activeAlerts[].activeAlertLevels[].reason'],
    },
    'ukrainealarm-webhook': {
        official: true,
        everyMs: 0,
        root: 'object',
        required: { 'body.regionId': ['string', 'number'], 'body.alarmType': TEXT, 'body.createdAt': TEXT, 'body.activeAlertLevels': LIST },
        values: ['body.status', 'body.alarmType', 'body.activeAlertLevels[].alertLevel', 'headers.x-webhook-key-id', 'headers.x-webhook-signature-alg'],
    },
    'ukrainealarm-history': {
        everyMs: 10 * MINUTE_MS,
        root: 'array',
        required: { '[].regionId': ['string', 'number'], '[].startDate': TEXT, '[].duration': TEXT, '[].alertType': TEXT },
        values: ['[].alertType'],
    },
    'neptun-alerts': {
        everyMs: MINUTE_MS,
        root: 'object',
        required: { 'oblasts[].name': TEXT, 'raions[].name': TEXT, 'raions[].oblast': TEXT },
        values: ['oblasts[].level', 'raions[].level', 'oblasts[].reasons[]', 'raions[].reasons[]'],
    },
    'neptun-threats': {
        everyMs: MINUTE_MS,
        root: 'object',
        required: { threats: LIST, 'threats[].id': ['string', 'number'], 'threats[].type': TEXT, 'threats[].lat': ['number', 'null'], 'threats[].lon': ['number', 'null'], 'threats[].updatedAt': TEXT },
        values: ['threats[].type', 'threats[].status', 'threats[].confidenceLevel', 'threats[].displayConfidence', 'threats[].positionQuality', 'threats[].lifecycle'],
    },
    'neptun-stream': {
        everyMs: 10 * 1000,
        root: 'object',
        values: ['upsert.type', 'upsert.status', 'upsert.lifecycle'],
    },
    deepstate: {
        everyMs: 0,
        patience: 1,
        root: 'object',
        required: { features: LIST, 'features[].geometry': ['object'], 'features[].geometry.type': TEXT, 'features[].geometry.coordinates': LIST },
        values: ['type', 'features[].geometry.type'],
    },
    kaggle: {
        everyMs: 0,
        patience: 1,
        root: 'object',
        required: { 'attacks[].time_start': TEXT, 'attacks[].model': TEXT, 'attacks[].launched': TEXT, 'attacks[].destroyed': TEXT, 'models[].model': TEXT, 'models[].category': TEXT },
        values: ['attacks[].status_data', 'models[].category'],
    },
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };

function textLines(html) {
    return html
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
        .replace(/\s+/g, ' ')
        .replace(/<\/?(a|abbr|b|code|em|i|mark|small|span|strong|sub|sup|u)\b[^>]*>/gi, '')
        .replace(/<[^>]+>/g, '\n')
        .replace(/&([a-z]+|#\d+);/gi, (entity, name) => ENTITIES[name] ?? entity)
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
}

function manifestLines(json) {
    return Object.entries(JSON.parse(json).sources || {})
        .filter(([file]) => file === 'contract.ts')
        .map(([file, sha]) => `${file} ${String(sha).slice(0, 16)}`);
}

function libraryLines(json) {
    return [`alerts-in-ua ${JSON.parse(json).info.version}`];
}

function uidTableLines(csv) {
    return lib
        .parseCsvRows(csv)
        .filter(([uid]) => /^\d+$/.test(String(uid || '').trim()))
        .map(([uid, name]) => `${uid.trim()} ${String(name || '').trim()}`);
}

function regionLines(json) {
    const lines = [];
    const walk = (region) => {
        lines.push(`${region.regionId} ${String(region.regionName || '').trim()}`);
        (region.regionChildIds || []).forEach(walk);
    };
    (JSON.parse(json).states || []).forEach(walk);
    return [...new Set(lines)].sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));
}

const PAGES = [
    { key: 'neptun-contract', url: 'https://neptun.in.ua/sdk/build-manifest.json', lines: manifestLines },
    { key: 'neptun-terms', url: 'https://neptun.in.ua/api-terms', lines: textLines },
    { key: 'alertsinua-docs', url: 'https://devs.alerts.in.ua/', lines: textLines },
    { key: 'alertsinua-library', url: 'https://pypi.org/pypi/alerts-in-ua/json', lines: libraryLines },
    { key: 'alertsinua-uids', url: 'https://docs.google.com/spreadsheets/d/1XnTOzcPHd1LZUrarR1Fk43FUyl8Ae6a6M7pcwDRjNdA/export?format=csv', lines: uidTableLines, directory: true },
    { key: 'ukrainealarm-regions', reader: 'ukraineAlarmRegions', lines: regionLines, directory: true },
];

module.exports = { SOURCES, PAGES, textLines, uidTableLines, regionLines };
