// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const KEYS = {
    waiting: ['hubStatusWaiting', 'hubStatusWaitingHint'],
    noData: ['hubStatusNoData', 'hubStatusNoDataHint'],
    noRegions: ['hubStatusNoRegions', 'hubStatusNoRegionsHint'],
};

function isUnknown(state) {
    return Object.hasOwn(KEYS, state || '');
}

function overviewText(strings, { state, lastDataAt }, language) {
    const [title, hint] = KEYS[state];
    if (state !== 'noData') return { title: strings[title], hint: strings[hint] };
    if (!lastDataAt) return { title: strings[title], hint: strings.hubStatusNoDataEverHint };
    const time = new Date(lastDataAt).toLocaleTimeString(language === 'English' ? 'en-US' : 'uk-UA', { hour: '2-digit', minute: '2-digit' });
    return { title: strings[title], hint: strings[hint].replace('{time}', time) };
}

export { isUnknown, overviewText };
