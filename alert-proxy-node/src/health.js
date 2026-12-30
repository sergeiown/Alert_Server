// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

let privateChecks = null;
try {
    privateChecks = require('./private/healthChecks');
} catch (err) {
    privateChecks = null;
}

const MERGED_STUCK_MS = 15 * 1000;
const RESOURCE_WARN_PERCENT = 80;
const RESOURCE_CRIT_PERCENT = 90;
const HEAP_WARN_PERCENT = 60;
const HEAP_CRIT_PERCENT = 85;
const ACTIVE_STALE_MS = 90 * 1000;
const REREGISTER_REPORT_MS = 6 * 60 * 60 * 1000;
const WEBHOOK_BROKEN_REPORT_MS = 15 * 60 * 1000;
const UKRAINEALARM_SNAPSHOT_WARN_MS = 6 * 60 * 1000;
const UKRAINEALARM_SNAPSHOT_CRIT_MS = 20 * 60 * 1000;
const NEPTUN_STREAM_DOWN_MS = 5 * 60 * 1000;
const NEPTUN_THREATS_STALE_MS = 3 * 60 * 1000;
const NEPTUN_ALERTS_STALE_MS = 5 * 60 * 1000;
const BACKUP_STALE_MS = 36 * 60 * 60 * 1000;
const OCCUPIED_STALE_MS = 14 * 60 * 60 * 1000;
const OCCUPIED_DATA_WARN_DAYS = 3;
const OCCUPIED_DATA_CRIT_DAYS = 7;
const INFO_SOURCE_FAILING_MS = 3 * 60 * 60 * 1000;
const WEATHER_FAILING_MS = 60 * 60 * 1000;
const KYIV_RESERVE_CRIT_SEC = 15 * 60;
const RESOURCE_CODES = { load: 'resource-load', cpuPressure: 'resource-cpu-pressure', memory: 'resource-memory', swap: 'resource-swap', oom: 'resource-oom' };

let previousLevels = new Map();

function memoryUsedPercent(sys) {
    const available = sys.resources ? sys.resources.availableBytes : null;
    const total = sys.memory ? sys.memory.totalBytes : null;
    if (available !== null && available !== undefined && total) return Math.round((1 - available / total) * 1000) / 10;
    return sys.memory ? sys.memory.usedPercent : null;
}
const SEVERITY = { info: 0, warn: 1, crit: 2 };

function evaluate(status, flags) {
    const issues = [];
    const add = (level, code, message, data) => issues.push(data ? { level, code, message, data } : { level, code, message });

    if (flags.alertsConfigured) {
        if (status.active.currentError) {
            add('crit', 'alertsinua-error', `alerts.in.ua returns ${status.active.currentError.status}`, { status: status.active.currentError.status });
        } else if (status.active.cacheAgeMs === null || status.active.cacheAgeMs > ACTIVE_STALE_MS) {
            add('crit', 'alertsinua-stale', 'active alerts cache is stale');
        }
        if (status.active.percentOfSoftLimit >= 100) {
            add('warn', 'alertsinua-rate', 'request rate is over the alerts.in.ua soft limit');
        }
    } else {
        add('crit', 'alertsinua-no-token', 'ALERTS_TOKEN is not configured');
    }

    if (!flags.ukraineAlarmConfigured) {
        add('info', 'ukrainealarm-no-token', 'UkraineAlarm token is not configured');
    } else if (status.ukraineAlarm.snapshotAgeMs !== null) {
        if (status.ukraineAlarm.snapshotAgeMs > UKRAINEALARM_SNAPSHOT_CRIT_MS) add('crit', 'ukrainealarm-stale', 'UkraineAlarm snapshot has not refreshed for over 20 minutes');
        else if (status.ukraineAlarm.snapshotAgeMs > UKRAINEALARM_SNAPSHOT_WARN_MS) add('warn', 'ukrainealarm-stale', 'UkraineAlarm snapshot is stale');
    }

    if (flags.ukraineAlarmConfigured && status.ukraineAlarm.webhook) {
        const webhook = status.ukraineAlarm.webhook;
        if (webhook.state === 'broken' && webhook.brokenSince && Date.now() - webhook.brokenSince >= WEBHOOK_BROKEN_REPORT_MS) {
            add('crit', 'ukrainealarm-webhook', `UkraineAlarm webhook looks broken (${webhook.missesLast30Min} missed events in 30 min), relying on snapshots`, { misses: webhook.missesLast30Min });
        }

        const reRegister = webhook.reRegister;
        if (reRegister && reRegister.lastAt && Date.now() - reRegister.lastAt < REREGISTER_REPORT_MS) {
            if (!reRegister.lastOk && reRegister.lastStatus !== null) {
                add('warn', 'ukrainealarm-webhook-reregister-failed', `UkraineAlarm webhook re-registration failed (status ${reRegister.lastStatus})`, { status: reRegister.lastStatus });
            }
        }
    }

    const merged = status.merged;
    if (merged) {
        if (merged.computedAgeMs > MERGED_STUCK_MS) {
            add('crit', 'merged-stuck', `merged alert stream has not been recalculated for ${Math.round(merged.computedAgeMs / 1000)} s`, { seconds: Math.round(merged.computedAgeMs / 1000) });
        }
        if (!merged.ready) {
            add('warn', 'merged-not-ready', 'merged alert stream has no official source data yet');
        } else if (merged.sources) {
            const notOk = Object.entries(merged.sources).filter(([, source]) => source.state !== 'ok');
            const officialNotOk = ['ia', 'ua'].filter((key) => merged.sources[key].state !== 'ok');
            if (officialNotOk.length === 2) {
                add('crit', 'merged-official-down', 'both alerts.in.ua and UkraineAlarm are not fresh, merged stream is degraded');
            } else if (notOk.length) {
                add(officialNotOk.length ? 'warn' : 'info', 'merged-degraded', `merged alert stream is degraded: ${notOk.map(([key, source]) => `${key} ${source.state}`).join(', ')}`, { sources: notOk.map(([key, source]) => ({ key, state: source.state })) });
            }
        }
    }

    const neptun = status.neptun;
    if (!neptun.stream.connected && (neptun.stream.lastMessageAgeMs === null || neptun.stream.lastMessageAgeMs > NEPTUN_STREAM_DOWN_MS)) {
        add('info', 'neptun-stream', 'Neptun stream is down, threats come from plain requests');
    }
    if (neptun.threats && neptun.threats.ageMs !== null && neptun.threats.ageMs > NEPTUN_THREATS_STALE_MS) {
        const minutes = Math.floor(neptun.threats.ageMs / 60000);
        add('warn', 'neptun-threats', `Neptun does not answer, threats on the map of Ukraine are ${minutes} min old`, { minutes });
    }
    if (neptun.alerts.currentError || neptun.alerts.cacheAgeMs === null || neptun.alerts.cacheAgeMs > NEPTUN_ALERTS_STALE_MS) {
        const officialFresh = Boolean(merged && merged.ready && merged.sources) && ['ia', 'ua'].every((key) => merged.sources[key].state === 'ok');
        add(officialFresh ? 'info' : 'warn', 'neptun-alerts', 'Neptun alerts are stale or failing');
    }

    if (status.occupied.cacheAgeMs === null || status.occupied.cacheAgeMs > OCCUPIED_STALE_MS) {
        add('warn', 'occupied-stale', 'Occupied territory data (DeepState) is stale');
    } else if (status.occupied.dataAgeDays !== null && status.occupied.dataAgeDays >= OCCUPIED_DATA_WARN_DAYS) {
        const level = status.occupied.dataAgeDays >= OCCUPIED_DATA_CRIT_DAYS ? 'crit' : 'warn';
        add(level, 'occupied-data-old', `DeepState mirror has not published a new file for ${status.occupied.dataAgeDays} days (latest ${status.occupied.date})`, { days: status.occupied.dataAgeDays, date: status.occupied.date });
    }

    const broken = status.sources ? status.sources.broken : [];
    if (broken.length) {
        const list = broken.map((source) => `${source.name}${source.path ? ` (${source.path})` : ''}`).join(', ');
        add(broken.some((source) => source.official) ? 'crit' : 'warn', 'source-contract', `the answer format changed, expected fields are missing: ${list}`, { sources: broken });
    }

    const failingFor = (source, limit) => Boolean(source) && source.failingMs !== null && source.failingMs >= limit;
    if (status.weather && failingFor(status.weather.warnings, WEATHER_FAILING_MS)) add('warn', 'weather-warnings', `MeteoAlarm warnings are failing: ${status.weather.warnings.error}`);
    if (status.weather && failingFor(status.weather.conditions, WEATHER_FAILING_MS)) add('warn', 'weather-conditions', `Open-Meteo weather is failing: ${status.weather.conditions.error}`);
    ['outages', 'authorities'].forEach((code) => {
        const failing = status[code] ? status[code].sources.filter((source) => failingFor(source, INFO_SOURCE_FAILING_MS)).map((source) => source.name) : [];
        if (failing.length) add('warn', code, `no fresh ${code} data for over 3 hours: ${failing.join(', ')}`, { names: failing });
    });

    const kyiv = status.kyiv;
    if (kyiv && kyiv.configured === false) {
        add('info', 'kyiv-no-source', 'Kyiv monitoring source is not configured, the Kyiv view uses Neptun');
    } else if (kyiv && kyiv.source === 'reserve') {
        const seconds = kyiv.reserveForSec ?? null;
        const level = seconds !== null && seconds >= KYIV_RESERVE_CRIT_SEC ? 'crit' : 'warn';
        const reason = kyiv.error ? `source error: ${kyiv.error}` : kyiv.sourceStale ? 'parser reports stale data' : kyiv.health === 'bad' ? 'parser health is bad' : 'no fresh data';
        add(level, 'kyiv-reserve', `Kyiv view runs on the Neptun reserve (${reason})`, { minutes: seconds === null ? null : Math.floor(seconds / 60), error: kyiv.error || null, sourceStale: Boolean(kyiv.sourceStale), health: kyiv.health || null });
    }

    const sys = status.system;
    const checkResource = (code, label, percent, warnAt, critAt) => {
        if (percent === null || percent === undefined || !Number.isFinite(percent)) return;
        if (percent >= critAt) add('crit', code, `${label} at ${percent}%`, { percent });
        else if (percent >= warnAt) add('warn', code, `${label} at ${percent}%`, { percent });
    };
    checkResource('cpu', 'CPU', sys.cpuAveragePercent, RESOURCE_WARN_PERCENT, RESOURCE_CRIT_PERCENT);
    checkResource('memory', 'memory', memoryUsedPercent(sys), RESOURCE_WARN_PERCENT, RESOURCE_CRIT_PERCENT);
    if (sys.disk) checkResource('disk', 'disk', sys.disk.usedPercent, RESOURCE_WARN_PERCENT, RESOURCE_CRIT_PERCENT);
    (sys.resourceWarnings || []).forEach((warning) => {
        const code = RESOURCE_CODES[warning.key];
        if (!code || (code === 'resource-memory' && issues.some((issue) => issue.code === 'memory'))) return;
        add('warn', code, `${warning.key} ${warning.value} over the limit ${warning.limit}`, { value: warning.value, limit: warning.limit });
    });
    const risk = sys.idleRisk;
    if (risk && risk.state === 'at-risk') {
        add(
            'warn',
            'idle-risk',
            `Oracle may reclaim this server as idle: CPU p95 ${risk.cpuP95}%, memory ${risk.memoryMean}%, network ${risk.networkMean === null ? 'n/a' : risk.networkMean + '%'} (all below ${risk.threshold}% over ${risk.windowDays} days)`,
            { cpuP95: risk.cpuP95, memoryMean: risk.memoryMean, networkMean: risk.networkMean, threshold: risk.threshold, windowDays: risk.windowDays }
        );
    } else if (risk && risk.state === 'safe' && risk.thin) {
        add('info', 'idle-margin', `The Oracle idle check passes only through ${risk.saving.join(', ')} and the margin above ${risk.threshold}% is thin`, { saving: risk.saving, threshold: risk.threshold });
    }

    if (sys.process && sys.process.heapLimitBytes) {
        const heapPercent = Math.round((sys.process.heapUsedBytes / sys.process.heapLimitBytes) * 1000) / 10;
        checkResource('heap', 'server process heap', heapPercent, HEAP_WARN_PERCENT, HEAP_CRIT_PERCENT);
    }

    if (status.backup.ageMs === null || status.backup.ageMs > BACKUP_STALE_MS) {
        add('warn', 'backup', 'no recent database backup');
    }

    if (privateChecks) privateChecks(status).forEach((issue) => add(issue.level, issue.code, issue.message, issue.data));

    return issues;
}

function logTransitions(issues) {
    const current = new Map(issues.filter((i) => i.level !== 'info').map((i) => [i.code, i.level]));
    issues.forEach((issue) => {
        if (issue.level === 'info') return;
        const before = previousLevels.get(issue.code);
        if (before === undefined || SEVERITY[issue.level] > SEVERITY[before]) console.warn(`[health] ${issue.level}: ${issue.message}`);
    });
    previousLevels.forEach((level, code) => {
        if (!current.has(code)) console.log(`[health] recovered: ${code}`);
    });
    previousLevels = current;
}

module.exports = { evaluate, logTransitions, memoryUsedPercent };
