// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const TYPING_PAUSE_MS = 250;
const TYPING_PAUSE_REMOTE_MS = 700;
const REMOTE_LETTERS = 3;
const LEVELS = ['Place', 'Street', 'House'];
const REMOTE_LEVELS = { 31: ['Street', 'House'], 9: LEVELS };

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

export function buildAddressSearch(uid, strings, onQueue, onClose) {
    const levels = REMOTE_LEVELS[uid] || LEVELS;
    const root = element('div', 'outage-search');
    const trail = element('p', 'outage-search-trail');
    const input = element('input', 'ui-input');
    const results = element('div', 'outage-search-results');
    const close = element('button', 'ui-button small', strings.infoAddressClose);
    close.type = 'button';
    close.addEventListener('click', onClose);
    input.type = 'text';
    input.maxLength = 60;
    root.append(trail, input, results, element('p', 'outage-meta', strings.infoAddressPrivacy), close);

    let chosen = [];
    let turn = 0;
    let timer = null;

    const say = (text) => results.replaceChildren(element('p', 'outage-note', text));
    const choices = (items, onPick) =>
        results.replaceChildren(
            ...items.map((item) => {
                const button = element('button', 'outage-choice', item.name);
                button.type = 'button';
                if (item.note) button.appendChild(element('small', '', item.note));
                button.addEventListener('click', () => onPick(item));
                return button;
            })
        );

    const ask = async (request) => {
        turn += 1;
        const mine = turn;
        const waiting = setTimeout(() => mine === turn && say(strings.trendsLoading), 300);
        const answer = await request().catch(() => null);
        clearTimeout(waiting);
        if (mine !== turn || !root.isConnected) return undefined;
        if (!answer) say(strings.infoAddressFailed);
        return answer || undefined;
    };

    const path = () => chosen.map((item) => item.id);

    const showQueues = async () => {
        const queues = await ask(() => window.alertServerInfo.getHouseQueues(uid, path()));
        if (!queues) return;
        if (!queues.length) say(strings.infoAddressNoQueue);
        else if (queues.length === 1) onQueue(queues[0]);
        else {
            choices(queues.map((name) => ({ name })), (item) => onQueue(item.name));
            results.prepend(element('p', 'outage-note', strings.infoAddressManyQueues));
        }
    };

    const remote = () => Boolean(REMOTE_LEVELS[uid]) && levels[chosen.length] !== 'House';

    const suggest = async () => {
        const text = input.value.trim();
        if (text.length < (remote() ? REMOTE_LETTERS : 1)) {
            turn += 1;
            results.replaceChildren();
            return;
        }
        const items = await ask(() => window.alertServerInfo.findAddress(uid, path(), text));
        if (!items) return;
        if (!items.length) say(strings.infoAddressNothing);
        else choices(items, (item) => step([...chosen, item]));
    };

    const step = (next) => {
        clearTimeout(timer);
        turn += 1;
        chosen = next;
        trail.replaceChildren(
            ...chosen.map((item, index) => {
                const button = element('button', 'ui-button small', item.name);
                button.type = 'button';
                button.title = strings.infoAddressChange;
                button.addEventListener('click', () => step(chosen.slice(0, index)));
                return button;
            })
        );
        results.replaceChildren();
        input.hidden = chosen.length === levels.length;
        if (input.hidden) {
            showQueues();
            return;
        }
        input.value = '';
        input.placeholder = strings[`infoAddress${levels[chosen.length]}`];
        input.setAttribute('aria-label', input.placeholder);
        input.focus();
    };

    input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(suggest, remote() ? TYPING_PAUSE_REMOTE_MS : TYPING_PAUSE_MS);
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') onClose();
        if (event.key === 'Enter' && results.querySelector('.outage-choice')) results.querySelector('.outage-choice').click();
    });
    queueMicrotask(() => step([]));
    return root;
}
