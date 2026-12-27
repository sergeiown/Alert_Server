// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const JOIN_GAP_MS = 30 * 60 * 1000;
const CARPATHIANS = [11, 13, 27, 26];

const AREA_UIDS = {
    'Autonomous Republic of Crimea': [29],
    'Vinnytsia oblast': [4],
    'Volyn oblast': [8],
    'Dnipropetrovsk oblast': [9],
    'Donetsk oblast': [28],
    'Zhytomyr oblast': [10],
    'Zakarpattia oblast': [11],
    'Zaporizhia oblast': [12],
    'Ivano-Frankivsk oblast': [13],
    'Kyiv oblast': [14],
    'Kyiv city': [31],
    'Kyiv oblast and city': [14, 31],
    'Kirovohrad oblast': [15],
    'Luhansk oblast': [16],
    'Mykolaiv oblast': [17],
    'Odessa oblast': [18],
    'Poltava oblast': [19],
    'Rivne oblast': [5],
    'Sumy oblast': [20],
    'Ternopil oblast': [21],
    'Kharkiv oblast': [22],
    'Kherson oblast': [23],
    'Khmelnytskyi oblast': [3],
    'Cherkasy oblast': [24],
    'Chernihiv oblast': [25],
    'Chernivtsi oblast': [26],
    'Lviv oblast': [27],
};

function parameterOf(info, name) {
    const entry = (Array.isArray(info.parameter) ? info.parameter : []).find((item) => item && item.valueName === name);
    return entry ? String(entry.value) : '';
}

function areaNames(info) {
    return (Array.isArray(info.area) ? info.area : []).flatMap((area) => String((area && area.areaDesc) || '').split(',')).map((name) => name.trim()).filter(Boolean);
}

function clean(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 600);
}

function readAlert(alert, unknownAreas) {
    if (!alert || alert.status !== 'Actual' || alert.msgType === 'Cancel' || !Array.isArray(alert.info)) return [];
    const uk = alert.info.find((info) => /^uk/i.test(info.language));
    const en = alert.info.find((info) => /^en/i.test(info.language));
    if (!uk || !en) return [];

    const level = Number.parseInt(parameterOf(uk, 'awareness_level'), 10);
    const type = Number.parseInt(parameterOf(uk, 'awareness_type'), 10);
    const from = Date.parse(uk.onset || uk.effective);
    const to = Date.parse(uk.expires);
    if (!(level >= 2 && level <= 4) || !Number.isFinite(type) || !Number.isFinite(from) || !(to > from)) return [];

    const base = { level, type, from, to, sentAt: Date.parse(alert.sent) || from, uk: clean(uk.description), en: clean(en.description), adviceUk: clean(uk.instruction), adviceEn: clean(en.instruction) };
    const rows = [];
    areaNames(en).forEach((name) => {
        if (name === 'Carpathians mountain') CARPATHIANS.forEach((uid) => rows.push({ ...base, uid, mountains: true }));
        else if (AREA_UIDS[name]) AREA_UIDS[name].forEach((uid) => rows.push({ ...base, uid, mountains: false }));
        else if (/oblast/i.test(name)) unknownAreas.add(name);
    });
    return rows;
}

const textKey = (row) => [row.uid, row.mountains, row.level, row.type, row.uk].join('|');

function joinPeriods(rows) {
    const joined = [];
    const lastByKey = new Map();
    [...rows].sort((a, b) => a.from - b.from || b.sentAt - a.sentAt).forEach((row) => {
        const last = lastByKey.get(textKey(row));
        if (last && row.from <= last.to + JOIN_GAP_MS) {
            last.to = Math.max(last.to, row.to);
            last.sentAt = Math.max(last.sentAt, row.sentAt);
            return;
        }
        const copy = { ...row };
        joined.push(copy);
        lastByKey.set(textKey(row), copy);
    });
    return joined;
}

function withoutRepeatedMountains(rows) {
    return rows.filter((row) => !row.mountains || !rows.some((other) => !other.mountains && other.uid === row.uid && other.level === row.level && other.type === row.type && other.uk === row.uk && other.from <= row.from && other.to >= row.to));
}

function groupRegions(rows) {
    const groups = new Map();
    rows.forEach(({ uid, ...rest }) => {
        const key = [rest.mountains, rest.level, rest.type, rest.from, rest.to, rest.uk].join('|');
        const group = groups.get(key);
        if (group) {
            if (!group.uids.includes(uid)) group.uids.push(uid);
            group.sentAt = Math.max(group.sentAt, rest.sentAt);
        } else groups.set(key, { ...rest, uids: [uid] });
    });
    return [...groups.values()].map((group) => ({ ...group, uids: group.uids.sort((a, b) => a - b) })).sort((a, b) => b.level - a.level || a.from - b.from || b.to - a.to);
}

function parseWarnings(feed, now = Date.now()) {
    if (!feed || !Array.isArray(feed.warnings)) throw new Error('unexpected feed shape');
    const unknownAreas = new Set();
    const rows = feed.warnings.flatMap((entry) => readAlert(entry && entry.alert, unknownAreas));
    return { warnings: groupRegions(withoutRepeatedMountains(joinPeriods(rows))).filter((group) => group.to > now), unknownAreas: [...unknownAreas] };
}

const finite = (value) => (Number.isFinite(value) ? value : null);

function parseConditions(payload, uids) {
    const list = Array.isArray(payload) ? payload : [payload];
    if (list.length !== uids.length || list.some((place) => !place || !place.current || !place.daily)) throw new Error('unexpected forecast shape');
    return list.map(({ current, daily }, index) => {
        const day = (offset) => ({
            code: finite(daily.weather_code[offset]),
            min: finite(daily.temperature_2m_min[offset]),
            max: finite(daily.temperature_2m_max[offset]),
            gusts: finite(daily.wind_gusts_10m_max[offset]),
            rainChance: finite(daily.precipitation_probability_max[offset]),
        });
        return {
            uid: uids[index],
            now: { code: finite(current.weather_code), temperature: finite(current.temperature_2m), feels: finite(current.apparent_temperature), wind: finite(current.wind_speed_10m), gusts: finite(current.wind_gusts_10m), day: current.is_day === 1 },
            today: day(0),
            tomorrow: day(1),
        };
    });
}

function conditionsUrl(points) {
    const params = new URLSearchParams({
        latitude: points.map(([lat]) => lat).join(','),
        longitude: points.map(([, lon]) => lon).join(','),
        current: 'temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,is_day',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,wind_gusts_10m_max,precipitation_probability_max',
        wind_speed_unit: 'ms',
        timezone: 'Europe/Kyiv',
        forecast_days: '2',
    });
    return `https://api.open-meteo.com/v1/forecast?${params}`;
}

module.exports = { parseWarnings, parseConditions, conditionsUrl, AREA_UIDS };
