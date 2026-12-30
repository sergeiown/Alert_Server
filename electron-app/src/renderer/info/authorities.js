// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { normalizeOblastName, oblastDisplayName } from '../liveMap/regionNameUtils.js';

const STALE_MS = 60 * 60 * 1000;
const LONG_TEXT = 420;
const ZONE = { timeZone: 'Europe/Kyiv' };

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function buildAuthoritiesTab({ authorities, mine, names }, strings, isEnglish, opened) {
    const root = document.createDocumentFragment();
    const now = Date.now();
    const nameOf = (uid) => (names[uid] ? oblastDisplayName(normalizeOblastName(names[uid]), isEnglish) : '');
    const own = new Set(mine.map(Number));
    const dayKey = (ms) => new Date(ms).toLocaleDateString('en-CA', ZONE);
    const stamp = (ms) => {
        const time = new Date(ms).toLocaleTimeString('en-GB', { ...ZONE, hour: '2-digit', minute: '2-digit' });
        if (dayKey(ms) === dayKey(now)) return strings.infoToday.replace('{time}', time);
        return `${new Date(ms).toLocaleDateString(isEnglish ? 'en-GB' : 'uk-UA', { ...ZONE, day: 'numeric', month: 'long' })}, ${time}`;
    };

    const link = (url, text) => {
        const button = element('button', 'outage-link', text);
        button.type = 'button';
        button.addEventListener('click', () => window.alertServerInfo.openExternal(url));
        return button;
    };

    const messageCard = (message) => {
        const card = element('article', 'authority-card ui-card');
        const head = element('div', 'authority-head');
        head.appendChild(element('strong', '', strings[`infoTopic_${message.topic}`] || strings.infoTopic_other));
        head.appendChild(element('span', '', `${message.uids.map(nameOf).filter(Boolean).join(', ')} - ${stamp(message.at)}`));
        const text = element('p', 'authority-text', message.text);
        text.lang = 'uk';
        card.append(head, text);
        const actions = element('div', 'outage-actions');
        actions.appendChild(link(message.url, strings.infoAuthoritySource));
        if (message.text.length > LONG_TEXT) {
            const more = element('button', 'ui-button small');
            more.type = 'button';
            const show = (whole) => {
                text.classList.toggle('short', !whole);
                more.textContent = whole ? strings.infoAuthorityLess : strings.infoAuthorityMore;
                more.setAttribute('aria-expanded', String(whole));
                if (whole) opened.add(message.url);
                else opened.delete(message.url);
            };
            more.addEventListener('click', () => show(text.classList.contains('short')));
            show(opened.has(message.url));
            actions.appendChild(more);
        }
        card.appendChild(actions);
        return card;
    };

    const isOwn = (message) => message.uids.some((uid) => own.has(uid));
    const ownMessages = authorities.messages.filter(isOwn);
    const otherMessages = authorities.messages.filter((message) => !isOwn(message));

    const block = element('section', 'info-section');
    block.appendChild(element('h2', '', strings.infoAuthoritiesMine));
    if (!own.size) block.appendChild(element('p', 'info-note', strings.infoAuthoritiesNoRegions));
    const listOf = (uids) => uids.map(nameOf).filter(Boolean).join(', ');
    const sourceOf = (uid) => authorities.sources.find((source) => source.uid === uid);
    const fresh = (uid) => sourceOf(uid).checkedAt && now - sourceOf(uid).checkedAt < STALE_MS;
    const missing = [...own].filter((uid) => !sourceOf(uid));
    const silent = [...own].filter((uid) => sourceOf(uid) && !fresh(uid));
    if (missing.length) block.appendChild(element('p', 'info-note limited', strings.infoAuthoritiesMissing.replace('{regions}', listOf(missing))));
    if (silent.length) block.appendChild(element('p', 'info-note limited', strings.infoAuthoritiesStale.replace('{regions}', listOf(silent))));
    if (ownMessages.length) ownMessages.forEach((message) => block.appendChild(messageCard(message)));
    else if (own.size > missing.length + silent.length) block.appendChild(element('p', 'info-note calm', strings.infoAuthoritiesNone));
    root.appendChild(block);

    if (otherMessages.length) {
        const details = element('details', 'authority-others');
        details.appendChild(element('summary', '', strings.infoAuthoritiesElsewhere.replace('{count}', otherMessages.length)));
        otherMessages.forEach((message) => details.appendChild(messageCard(message)));
        root.appendChild(details);
    }
    root.appendChild(element('p', 'info-source', strings.infoAuthoritiesNotice));
    return root;
}
