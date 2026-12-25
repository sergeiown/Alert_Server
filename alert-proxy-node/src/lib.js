// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const TODAY_STATS_TIMEZONE = 'Europe/Kyiv';

const ALL_OBLAST_UIDS = [
    3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31,
];

const UKRAINEALARM_TYPE_MAP = {
    AIR: 'air_raid',
    ARTILLERY: 'artillery_shelling',
    URBAN_FIGHTS: 'urban_fights',
    CHEMICAL: 'chemical',
    NUCLEAR: 'nuclear',
};

const UKRAINEALARM_ID_TO_UID = { 9999: 29 };
const UKRAINEALARM_IGNORED_REGION_IDS = new Set(['0']);

const KAGGLE_TIMEOUT_MS = 60 * 1000;
const BACKOFF_BASE_MS = 60 * 1000;
const BACKOFF_MAX_MS = 15 * 60 * 1000;

function ukraineAlarmUid(regionId) {
    return UKRAINEALARM_ID_TO_UID[regionId] || Number(regionId);
}

const kyivDateFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TODAY_STATS_TIMEZONE });
const kyivHourFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: TODAY_STATS_TIMEZONE,
    hour: '2-digit',
    hourCycle: 'h23',
});

function kyivDateKey(date) {
    return kyivDateFormat.format(date);
}

function kyivHour(dateStr) {
    return Number(kyivHourFormat.format(new Date(dateStr)));
}

async function sha256Hex(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

async function hashIp(ip) {
    return (await sha256Hex(ip)).slice(0, 16);
}

const CLIENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function normalizeClientId(value) {
    if (typeof value !== 'string') return null;
    const candidate = value.trim().toLowerCase();
    return CLIENT_ID_PATTERN.test(candidate) ? candidate : null;
}

async function hashClientIdentity(ip, clientId) {
    const id = normalizeClientId(clientId);
    if (id) return (await sha256Hex(`id:${id}`)).slice(0, 16);
    return hashIp(ip);
}

async function importUkraineAlarmWebhookPublicKey(pem) {
    const base64 = pem.replace(/-----BEGIN PUBLIC KEY-----/, '').replace(/-----END PUBLIC KEY-----/, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    return crypto.subtle.importKey('spki', der.buffer, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
}

async function verifyUkraineAlarmWebhookSignature(publicKeyPem, signatureBase64, canonicalString) {
    const key = await importUkraineAlarmWebhookPublicKey(publicKeyPem);
    const signatureBytes = Uint8Array.from(atob(signatureBase64), (c) => c.charCodeAt(0));
    const dataBytes = new TextEncoder().encode(canonicalString);
    return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signatureBytes, dataBytes);
}

function pruneAndCount(timestamps, now, windowMs) {
    while (timestamps.length && now - timestamps[0] > windowMs) timestamps.shift();
    return timestamps.length;
}

function parseDotNetDurationMs(duration) {
    const dotIndex = duration.indexOf('.');
    const hasDayPrefix = dotIndex !== -1 && duration.slice(0, dotIndex).match(/^\d+$/) && duration.includes(':');
    const days = hasDayPrefix ? Number(duration.slice(0, dotIndex)) : 0;
    const rest = hasDayPrefix ? duration.slice(dotIndex + 1) : duration;
    const [hours, minutes, secondsPart] = rest.split(':');
    const seconds = parseFloat(secondsPart) || 0;
    return (((days * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + seconds) * 1000;
}

function worstUkraineAlarmLevel(activeAlertLevels) {
    if (activeAlertLevels.some((l) => (l.alertLevel || '').toLowerCase() === 'red')) return 'red';
    if (activeAlertLevels.length) return 'yellow';
    return null;
}

function mapUkraineAlarmThreats(activeAlertLevels) {
    return activeAlertLevels.map((l) => ({
        threat_type: null,
        level: l.alertLevel ? l.alertLevel.toLowerCase() : null,
        started_at: l.createdAt || null,
        source_message: l.reason || null,
    }));
}

function parseActiveAlerts(body) {
    let parsed;
    try {
        parsed = JSON.parse(body);
    } catch (err) {
        return null;
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.alerts)) return null;
    return parsed.alerts;
}

function fetchFailure(source, err, timeoutMs) {
    const timedOut = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
        status: timedOut ? 504 : 502,
        body: timedOut ? `${source} did not answer within ${timeoutMs / 1000} s` : `${source} request failed: ${err && err.message ? err.message : err}`,
    };
}

function backoffDelayMs(step, retryAfterSec) {
    const exponential = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** step);
    const advised = Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;
    return Math.min(BACKOFF_MAX_MS, Math.max(exponential, advised));
}

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (inQuotes) {
            if (ch === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    inQuotes = false;
                }
            } else {
                field += ch;
            }
            continue;
        }

        if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            row.push(field);
            field = '';
        } else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(field);
            field = '';
            if (row.length > 1 || row[0] !== '') rows.push(row);
            row = [];
        } else {
            field += ch;
        }
    }
    if (field !== '' || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function parseCsv(text) {
    const [header, ...rows] = parseCsvRows(text);
    return rows.map((cells) => {
        const record = {};
        header.forEach((key, index) => (record[key] = cells[index]));
        return record;
    });
}

function kaggleAuthHeader(kaggleToken, kaggleUsername, kaggleKey) {
    if (kaggleToken) return `Bearer ${kaggleToken}`;
    return `Basic ${btoa(`${kaggleUsername}:${kaggleKey}`)}`;
}

async function fetchKaggleCsv(kaggleToken, kaggleUsername, kaggleKey, dataset, fileName) {
    const url = `https://www.kaggle.com/api/v1/datasets/download/${dataset}?file_name=${fileName}`;
    const response = await fetch(url, {
        headers: { Authorization: kaggleAuthHeader(kaggleToken, kaggleUsername, kaggleKey) },
        signal: AbortSignal.timeout(KAGGLE_TIMEOUT_MS),
    });
    if (!response.ok) {
        throw new Error(`Kaggle ${fileName}: ${response.status} ${await response.text()}`);
    }
    return parseCsv(await response.text());
}

function classifyPublication(statusData) {
    const status = String(statusData || '').trim().toLowerCase();
    if (!status) return 'published';
    if (status.includes('hidden')) return 'hidden';
    if (/infer|minim|estimat|assum|copied/.test(status)) return 'inferred';
    return 'published';
}

function buildWeaponStats(attacks, models, topModels) {
    const categoryByModel = new Map(models.map((m) => [m.model, m.category || 'unknown']));

    const totals = { launched: 0, destroyed: 0 };
    const byCategory = new Map();
    const byModel = new Map();
    const byMonth = new Map();
    let minDate = null;
    let maxDate = null;
    let anyMinDate = null;
    let anyMaxDate = null;
    const unpublished = { rows: 0, hiddenRows: 0, inferredRows: 0, from: null, to: null };
    const statusValues = new Map();

    attacks.forEach((row) => {
        const statusKey = String(row.status_data || '').trim() || '(empty)';
        statusValues.set(statusKey, (statusValues.get(statusKey) || 0) + 1);
        const publication = classifyPublication(row.status_data);
        const anyDay = (row.time_start || '').slice(0, 10);
        if (anyDay && (!anyMinDate || anyDay < anyMinDate)) anyMinDate = anyDay;
        if (anyDay && (!anyMaxDate || anyDay > anyMaxDate)) anyMaxDate = anyDay;
        if (publication !== 'published') {
            const day = (row.time_start || '').slice(0, 10);
            unpublished.rows += 1;
            if (publication === 'hidden') unpublished.hiddenRows += 1;
            else unpublished.inferredRows += 1;
            if (day && (!unpublished.from || day < unpublished.from)) unpublished.from = day;
            if (day && (!unpublished.to || day > unpublished.to)) unpublished.to = day;
            return;
        }
        const launched = Number(row.launched) || 0;
        const destroyed = Number(row.destroyed) || 0;
        const model = row.model || 'Unknown';
        const category = categoryByModel.get(model) || 'unknown';
        const dateStr = (row.time_start || '').slice(0, 10);
        const month = dateStr.slice(0, 7);
        if (!dateStr) return;

        if (!minDate || dateStr < minDate) minDate = dateStr;
        if (!maxDate || dateStr > maxDate) maxDate = dateStr;

        totals.launched += launched;
        totals.destroyed += destroyed;

        if (!byCategory.has(category)) byCategory.set(category, { category, launched: 0, destroyed: 0 });
        const categoryEntry = byCategory.get(category);
        categoryEntry.launched += launched;
        categoryEntry.destroyed += destroyed;

        if (!byModel.has(model)) byModel.set(model, { model, category, launched: 0, destroyed: 0 });
        const modelEntry = byModel.get(model);
        modelEntry.launched += launched;
        modelEntry.destroyed += destroyed;

        if (!byMonth.has(month)) byMonth.set(month, { month, launched: 0, destroyed: 0, categories: {} });
        const monthEntry = byMonth.get(month);
        monthEntry.launched += launched;
        monthEntry.destroyed += destroyed;
        monthEntry.categories[category] = (monthEntry.categories[category] || 0) + launched;
    });

    console.log(`[weapon-stats] status_data values: ${JSON.stringify(Object.fromEntries(statusValues))}`);

    return {
        generatedAt: new Date().toISOString(),
        dateRange: { from: minDate || anyMinDate, to: maxDate || anyMaxDate },
        unpublished,
        totals,
        byCategory: Array.from(byCategory.values()).sort((a, b) => b.launched - a.launched),
        byModel: Array.from(byModel.values())
            .sort((a, b) => b.launched - a.launched)
            .slice(0, topModels),
        monthly: Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month)),
    };
}

module.exports = {
    classifyPublication,
    parseActiveAlerts,
    parseCsvRows,
    fetchFailure,
    backoffDelayMs,
    ALL_OBLAST_UIDS,
    UKRAINEALARM_TYPE_MAP,
    UKRAINEALARM_IGNORED_REGION_IDS,
    ukraineAlarmUid,
    kyivDateKey,
    kyivHour,
    sha256Hex,
    hashIp,
    normalizeClientId,
    hashClientIdentity,
    verifyUkraineAlarmWebhookSignature,
    pruneAndCount,
    parseDotNetDurationMs,
    worstUkraineAlarmLevel,
    mapUkraineAlarmThreats,
    delay,
    fetchKaggleCsv,
    buildWeaponStats,
};
