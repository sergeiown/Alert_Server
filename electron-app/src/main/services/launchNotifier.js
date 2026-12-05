// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const settingsStore = require('./settingsStore');
const { logEvent } = require('./logger');
const { transliterate } = require('./transliterate');
const { originEnglish } = require('./originName');
const { KYIV_CITY_UID } = require('./regionAlertStatus');
const serverClock = require('./serverClock');
const notifyProfile = require('./notifyProfile');
const { t } = require('../../i18n/i18n');

const FRESH_MS = 15 * 60 * 1000;
const FORGET_MS = 6 * 60 * 60 * 1000;

const CARRIERS_EN = { 'Ту-160': 'Tu-160', 'Ту-95МС': 'Tu-95MS', 'Ту-22М3': 'Tu-22M3', 'МіГ-31К': 'MiG-31K' };

const seen = new Map();

function isLaunch(item) {
    return item && item.kind === 'warning' && item.launch && item.state === 'active' && item.id;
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
    [...seen.entries()].forEach(([id, entry]) => {
        if (now - entry.at > FORGET_MS) seen.delete(id);
    });
}

function processKyivFeed(feed) {
    const settings = settingsStore.getSettings();
    const now = serverClock.now();
    forgetOld(now);
    if (!Array.isArray(feed)) return;

    const enabled = settings.visualNotificationsEnabled && settings.launchNotifyEnabled;
    feed.filter(isLaunch).forEach((item) => {
        const at = new Date(item.at).getTime();
        const previous = seen.get(item.id);
        const entry = { at: now, eta: item.etaKyiv || (previous && previous.eta) || null, notified: Boolean(previous && previous.notified) };
        seen.set(item.id, entry);
        if (!enabled || !Number.isFinite(at) || now - at > FRESH_MS) return;
        if (previous && (previous.eta || !item.etaKyiv)) return;
        entry.notified = true;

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
}

module.exports = { processKyivFeed };
