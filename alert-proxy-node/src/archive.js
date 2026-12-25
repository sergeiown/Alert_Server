// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const { db } = require('./store');
const { DB_PATH } = require('./config');

const DAY_MS = 24 * 60 * 60 * 1000;
const THREAT_RETENTION_DAYS = 90;
const THREAT_RETENTION_MS = THREAT_RETENTION_DAYS * DAY_MS;

db.exec(`CREATE TABLE IF NOT EXISTS alert_events (
    id TEXT PRIMARY KEY,
    location_uid TEXT,
    location_title TEXT,
    location_oblast TEXT,
    location_type TEXT,
    alert_type TEXT,
    started_at TEXT,
    finished_at TEXT,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
)`);
const existingColumns = db.prepare('PRAGMA table_info(alert_events)').all().map((column) => column.name);
if (!existingColumns.includes('updated_at')) db.exec('ALTER TABLE alert_events ADD COLUMN updated_at TEXT');
if (!existingColumns.includes('deleted_at')) db.exec('ALTER TABLE alert_events ADD COLUMN deleted_at TEXT');
db.exec('CREATE INDEX IF NOT EXISTS idx_alert_events_started ON alert_events(started_at)');
db.exec('CREATE INDEX IF NOT EXISTS idx_alert_events_place ON alert_events(location_uid, started_at, deleted_at, alert_type, finished_at)');
db.exec('CREATE INDEX IF NOT EXISTS idx_alert_events_region ON alert_events(location_oblast, started_at, deleted_at, alert_type, finished_at)');
db.exec('DROP INDEX IF EXISTS idx_alert_events_uid');
db.exec('DROP INDEX IF EXISTS idx_alert_events_oblast');
db.exec(`CREATE TABLE IF NOT EXISTS neptun_threats (
    id TEXT PRIMARY KEY,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    removed_at INTEGER,
    data TEXT NOT NULL
)`);

const threatColumns = db.prepare('PRAGMA table_info(neptun_threats)').all().map((column) => column.name);
if (!threatColumns.includes('first_region')) db.exec('ALTER TABLE neptun_threats ADD COLUMN first_region TEXT');
if (!threatColumns.includes('first_lat')) db.exec('ALTER TABLE neptun_threats ADD COLUMN first_lat REAL');
if (!threatColumns.includes('first_lon')) db.exec('ALTER TABLE neptun_threats ADD COLUMN first_lon REAL');
db.exec('CREATE INDEX IF NOT EXISTS idx_neptun_threats_first_seen ON neptun_threats(first_seen)');

const upsertAlert = db.prepare(`INSERT INTO alert_events
    (id, location_uid, location_title, location_oblast, location_type, alert_type, started_at, finished_at, updated_at, deleted_at, first_seen, last_seen)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
        location_title = excluded.location_title,
        location_oblast = excluded.location_oblast,
        alert_type = excluded.alert_type,
        finished_at = COALESCE(excluded.finished_at, alert_events.finished_at),
        updated_at = COALESCE(excluded.updated_at, alert_events.updated_at),
        deleted_at = COALESCE(excluded.deleted_at, alert_events.deleted_at),
        last_seen = MAX(excluded.last_seen, alert_events.last_seen)`);

function runUpsert(alert, firstSeen, lastSeen) {
    if (alert.id === undefined || alert.id === null) return null;
    const id = String(alert.id);
    upsertAlert.run(
        id,
        alert.location_uid === undefined || alert.location_uid === null ? null : String(alert.location_uid),
        alert.location_title || null,
        alert.location_oblast || null,
        alert.location_type || null,
        alert.alert_type || null,
        alert.started_at || null,
        alert.finished_at || null,
        alert.updated_at || null,
        alert.deleted_at || null,
        firstSeen,
        lastSeen
    );
    return id;
}
const finishAlert = db.prepare('UPDATE alert_events SET finished_at = ? WHERE id = ? AND finished_at IS NULL');
const upsertThreat = db.prepare(`INSERT INTO neptun_threats (id, first_seen, last_seen, removed_at, data, first_region, first_lat, first_lon)
    VALUES (?, ?, ?, NULL, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen, removed_at = NULL, data = excluded.data`);
const removeThreat = db.prepare('UPDATE neptun_threats SET removed_at = ? WHERE id = ? AND removed_at IS NULL');

let activeIds = new Set(db.prepare('SELECT id FROM alert_events WHERE finished_at IS NULL').all().map((row) => row.id));

function inTransaction(fn) {
    db.exec('BEGIN');
    try {
        fn();
        db.exec('COMMIT');
    } catch (err) {
        db.exec('ROLLBACK');
        throw err;
    }
}

function recordActiveAlerts(alerts) {
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    const currentIds = new Set();

    inTransaction(() => {
        (alerts || []).forEach((alert) => {
            const id = runUpsert(alert, now, now);
            if (id !== null) currentIds.add(id);
        });

        activeIds.forEach((id) => {
            if (!currentIds.has(id)) finishAlert.run(nowIso, id);
        });
    });

    activeIds = new Set(
        [...currentIds].filter((id) => {
            const alert = (alerts || []).find((a) => String(a.id) === id);
            return alert && !alert.finished_at;
        })
    );
}

function openAlertCount() {
    return activeIds.size;
}

function upsertMany(alerts) {
    const now = Date.now();
    inTransaction(() => {
        (alerts || []).forEach((alert) => {
            const startedMs = new Date(alert.started_at).getTime();
            runUpsert(alert, Number.isFinite(startedMs) ? startedMs : now, now);
        });
    });
}

const ALERT_COLUMNS = 'id, location_uid, location_title, location_oblast, alert_type, started_at, finished_at, deleted_at';
const selectByRegion = db.prepare('SELECT alert_type, started_at, finished_at FROM alert_events WHERE location_oblast = ? AND deleted_at IS NULL');
const selectByUids = db.prepare('SELECT alert_type, started_at, finished_at FROM alert_events WHERE location_uid IN (SELECT value FROM json_each(?)) AND deleted_at IS NULL');
const selectAirRaidsSince = db.prepare("SELECT location_oblast, started_at, finished_at FROM alert_events WHERE location_oblast IN (SELECT value FROM json_each(?)) AND started_at >= ? AND alert_type = 'air_raid' AND deleted_at IS NULL");
const selectAirRaidCounts = db.prepare("SELECT location_uid AS uid, COUNT(*) AS count, MAX(started_at) AS lastStartedAt, SUM(finished_at IS NULL) AS open FROM alert_events WHERE location_uid IN (SELECT value FROM json_each(?)) AND started_at >= ? AND alert_type = 'air_raid' AND deleted_at IS NULL GROUP BY location_uid");
const selectAirRaidsAfter = db.prepare("SELECT COUNT(*) AS count FROM alert_events WHERE location_uid = ? AND started_at > ? AND alert_type = 'air_raid' AND deleted_at IS NULL");
const selectFromDay = db.prepare(`SELECT ${ALERT_COLUMNS} FROM alert_events WHERE started_at >= ?`);
const selectActiveSince = db.prepare(`SELECT ${ALERT_COLUMNS} FROM alert_events WHERE deleted_at IS NULL AND (finished_at IS NULL OR finished_at > ?)`);

function getPlaceAlerts({ stateName, alertUids }) {
    return stateName ? selectByRegion.all(stateName) : selectByUids.all(JSON.stringify(alertUids));
}

function getAirRaidsSince(stateNames, sinceIso) {
    return selectAirRaidsSince.all(JSON.stringify(stateNames), sinceIso);
}

function getAirRaidCounts(uids, sinceIso) {
    return selectAirRaidCounts.all(JSON.stringify(uids), sinceIso);
}

function countAirRaidsAfter(uid, afterIso) {
    return selectAirRaidsAfter.get(uid, afterIso).count;
}

function getAlertsFromDay(dayKey) {
    return selectFromDay.all(dayKey);
}

function getAlertsActiveSince(sinceIso) {
    return selectActiveSince.all(sinceIso);
}

function recordThreats(threats, removedIds) {
    const now = Date.now();
    inTransaction(() => {
        (threats || []).forEach((threat) => {
            if (!threat || !threat.id) return;
            const id = String(threat.id);
            const hasPosition = Number.isFinite(threat.lat) && Number.isFinite(threat.lon);
            upsertThreat.run(id, now, now, JSON.stringify(threat), threat.region || null, hasPosition ? threat.lat : null, hasPosition ? threat.lon : null);
        });
        (removedIds || []).forEach((id) => {
            removeThreat.run(now, String(id));
        });
    });
}

function pruneOldThreats() {
    const cutoff = Date.now() - THREAT_RETENTION_MS;
    db.prepare('DELETE FROM neptun_threats WHERE (removed_at IS NOT NULL AND removed_at < ?) OR last_seen < ?').run(cutoff, cutoff);
}

function pruneOld() {
    pruneOldThreats();
}

function daysSince(ms) {
    return ms ? Math.min(Math.floor((Date.now() - ms) / DAY_MS) + 1, 100000) : 0;
}

function getThreatsSince(sinceMs) {
    return db
        .prepare(
            `SELECT id, first_seen, last_seen, removed_at, first_region, first_lat, first_lon,
                json_extract(data, '$.type') AS type, json_extract(data, '$.title') AS title,
                json_extract(data, '$.region') AS last_region, json_extract(data, '$.lat') AS last_lat, json_extract(data, '$.lon') AS last_lon
             FROM neptun_threats WHERE first_seen >= ? ORDER BY first_seen`
        )
        .all(sinceMs);
}

function getAlertStartsSince(sinceIso) {
    return db
        .prepare('SELECT location_oblast, started_at FROM alert_events WHERE started_at >= ? AND deleted_at IS NULL AND location_oblast IS NOT NULL')
        .all(sinceIso);
}

function getStats() {
    const alertRow = db
        .prepare('SELECT COUNT(*) AS total, MIN(started_at) AS oldest, MAX(started_at) AS newest FROM alert_events')
        .get();
    const threatRow = db
        .prepare('SELECT COUNT(*) AS total, SUM(CASE WHEN removed_at IS NULL THEN 1 ELSE 0 END) AS open FROM neptun_threats')
        .get();
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const last30d = db.prepare('SELECT COUNT(*) AS c FROM alert_events WHERE started_at >= ?').get(since30d).c;
    let dbSizeBytes = null;
    try {
        dbSizeBytes = fs.statSync(DB_PATH).size;
    } catch (err) {}

    const oldestThreat = db.prepare('SELECT MIN(first_seen) AS oldest FROM neptun_threats').get().oldest;
    const liveRow = db.prepare(`SELECT MIN(first_seen) AS oldest, COUNT(*) AS total FROM alert_events WHERE first_seen - CAST(strftime('%s', started_at) AS INTEGER) * 1000 >= 2000`).get();
    const importedRow = db.prepare(`SELECT MIN(started_at) AS oldest, COUNT(*) AS total FROM alert_events WHERE NOT (first_seen - CAST(strftime('%s', started_at) AS INTEGER) * 1000 >= 2000)`).get();

    return {
        retention: {
            alertsCollectedDays: daysSince(liveRow.oldest),
            alertsLiveCount: liveRow.total,
            alertsImportedCount: importedRow.total,
            alertsImportedFrom: importedRow.oldest,
            threatsDays: THREAT_RETENTION_DAYS,
            threatsCollectedDays: Math.min(daysSince(oldestThreat), THREAT_RETENTION_DAYS),
        },
        alertEvents: { last30d, total: alertRow.total, oldestStartedAt: alertRow.oldest, newestStartedAt: alertRow.newest, openNow: activeIds.size },
        neptunThreats: { total: threatRow.total, open: threatRow.open || 0 },
        dbSizeBytes,
    };
}

module.exports = { recordActiveAlerts, openAlertCount, upsertMany, getPlaceAlerts, getAirRaidsSince, getAirRaidCounts, countAirRaidsAfter, getAlertsFromDay, getAlertsActiveSince, recordThreats, pruneOldThreats, pruneOld, getStats, getThreatsSince, getAlertStartsSince };
