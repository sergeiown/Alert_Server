// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('fs');
const settingsStore = require('./settingsStore');
const { getUserDataFile } = require('./appPaths');
const { logEvent } = require('./logger');
const { transliterate } = require('./transliterate');
const { originEnglish } = require('./originName');
const { KYIV_CITY_UID } = require('./regionAlertStatus');
const serverClock = require('./serverClock');
const notifyProfile = require('./notifyProfile');
const { t } = require('../../i18n/i18n');

const FRESH_MS = 15 * 60 * 1000;
const ETA_GRACE_MS = 5 * 60 * 1000;
const FORGET_MS = 6 * 60 * 60 * 1000;

const CARRIERS_EN = { 'Ту-160': 'Tu-160', 'Ту-95МС': 'Tu-95MS', 'Ту-22М3': 'Tu-22M3', 'МіГ-31К': 'MiG-31K' };

const SEEN_FILE = 'launch_seen.json';

let seen = null;

function loadSeen() {
    if (seen) return seen;
    seen = new Map();
    try {
        const stored = JSON.parse(fs.readFileSync(getUserDataFile(SEEN_FILE), 'utf-8'));
        Object.entries(stored).forEach(([id, entry]) => {
            if (entry && Number.isFinite(entry.at)) seen.set(id, entry);
        });
    } catch (error) {
        seen.clear();
    }
    return seen;
}

function saveSeen() {
    try {
        fs.writeFileSync(getUserDataFile(SEEN_FILE), JSON.stringify(Object.fromEntries(seen)), 'utf-8');
    } catch (error) {
        logEvent(`Launch state save failed: ${error.message}`, 'WARNING');
    }
}

function isLaunch(item) {
    return item && item.kind === 'warning' && item.launch && item.state === 'active' && item.id;
}

function isTimely(item, now) {
    const eta = Date.parse(item.etaAt);
    if (Number.isFinite(eta)) return now <= eta + ETA_GRACE_MS;
    const at = Date.parse(item.launchAt || item.at);
    return Number.isFinite(at) && now - at <= FRESH_MS;
}

function titleFor(item, language) {
    const key = item.weapon === 'ballistic' ? 'launchNotifyTitleBallistic' : 'launchNotifyTitle';
    return item.launchCount ? t(`${key}Count`, language).replace('{count}', item.launchCount) : t(key, language);
}

function sourceLine(item, language) {
    const english = language === 'English';
    const parts = [];
    if (Array.isArray(item.carriers) && item.carriers.length) {
        parts.push(t('launchNotifyCarriers', language).replace('{carriers}', item.carriers.map((name) => (english ? CARRIERS_EN[name] || transliterate(name) : name)).join(', ')));
    }
    if (item.origin) {
        const origin = english ? originEnglish(item.origin) : item.origin;
        parts.push(t(parts.length ? 'launchNotifyFromInline' : 'launchNotifyFrom', language).replace('{origin}', origin));
    }
    return parts.length ? parts.join(' · ') : null;
}

function bodyLines(item, language, etaUpdate) {
    const etaKey = etaUpdate ? 'launchNotifyEtaUpdated' : 'launchNotifyEta';
    return [item.etaKyiv ? t(etaKey, language).replace('{eta}', item.etaKyiv) : t('launchNotifyNoEta', language), sourceLine(item, language)].filter(Boolean);
}

function forgetOld(now) {
    let changed = false;
    [...loadSeen().entries()].forEach(([id, entry]) => {
        if (now - entry.at > FORGET_MS) {
            seen.delete(id);
            changed = true;
        }
    });
    return changed;
}

function processKyivFeed(feed) {
    const settings = settingsStore.getSettings();
    const now = serverClock.now();
    let changed = forgetOld(now);
    if (!Array.isArray(feed)) {
        if (changed) saveSeen();
        return;
    }

    const enabled = settings.visualNotificationsEnabled && settings.launchNotifyEnabled;
    feed.filter(isLaunch).forEach((item) => {
        const previous = seen.get(item.id);
        const entry = { at: now, eta: item.etaKyiv || (previous && previous.eta) || null, notified: Boolean(previous && previous.notified) };
        if (!previous || previous.eta !== entry.eta) changed = true;
        seen.set(item.id, entry);
        if (!enabled || !isTimely(item, now)) return;
        if (previous && (previous.eta || !item.etaKyiv)) return;
        entry.notified = true;
        changed = true;

        const language = settings.language;
        const { emergency, ms } = notifyProfile.resolve(settings.notifyProfile, 'launch');
        const profile = { emergency, autoCloseMs: ms };
        const etaUpdate = Boolean(previous && previous.notified);
        logEvent(`Kyiv launch warning: ${item.launchCount || '?'} missiles, eta ${item.etaKyiv || 'unknown'}`, 'ALERT');
        const { notifyWithMap, closeToastsFor } = require('./notifier');
        closeToastsFor(`launch:${item.id}`);
        const { openLiveMapWindowInKyivMode } = require('../windows/liveMapWindow');
        notifyWithMap({
            uid: KYIV_CITY_UID,
            title: titleFor(item, language),
            bodyLines: bodyLines(item, language, etaUpdate),
            iconName: 'launch.png',
            color: '#dc2626',
            onClick: () => openLiveMapWindowInKyivMode(),
            urgent: item.weapon === 'ballistic',
            ...profile,
            closeKey: `launch:${item.id}`,
        }).catch((error) => logEvent(`Launch notification failed: ${error.message}`, 'ERROR'));
    });
    if (changed) saveSeen();
}

module.exports = { processKyivFeed };
