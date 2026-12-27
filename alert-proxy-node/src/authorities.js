// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const fs = require('node:fs');
const path = require('node:path');
const { parseChannel, topicOf } = require('./authorityParse');
const { createSourceState } = require('./sourceState');

const ROUND_MS = 10 * 60 * 1000;
const PAUSE_AFTER_REFUSAL_MS = 30 * 60 * 1000;
const FETCH_TIMEOUT_MS = 20 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const KEEP_MS = 24 * HOUR_MS;
const KEEP_LONG_MS = 72 * HOUR_MS;
const LONG_TOPICS = new Set(['evacuation', 'curfew']);
const MAX_PER_CHANNEL = 12;
const BODY_TTL_MS = 15 * 1000;
const STATE_FILE = path.join(__dirname, '..', 'data', 'authority-messages.json');
const HEADERS = { 'User-Agent': 'public-announcements-reader/1.0' };
const OFFICIAL_TITLE = /ОВА|ОДА|КМВА|військова адміністрація/;

const CHANNELS = {
    VA_Kyiv: 31,
    kyivoda: 14,
    VinnytsiaODA: 4,
    volynskaODA: 8,
    dnipropetrovskaODA: 9,
    VadymFilashkin: 28,
    zhytomyrskaODA: 10,
    zakarpatskaODA: 11,
    zoda_gov_ua: 12,
    onyshchuksvitlana: 13,
    kirovohradskaODA: 15,
    luhanskaVTSA: 16,
    kozytskyy_maksym_official: 27,
    odeskaODA: 18,
    poltavskaOVA: 19,
    Sumy_news_ODA: 20,
    ternopilskaODA: 21,
    synegubov: 22,
    khersonskaODA: 23,
    khmelnytskaODA: 3,
    cherkaskaODA: 24,
    chernivetskaODA: 26,
    chernigivskaODA: 25,
};
const EXPECTED_TITLES = { zakarpatskaODA: /Микита/ };

class Refused extends Error {}

async function fetchPage(name) {
    const response = await fetch(`https://t.me/s/${name}`, { headers: HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (response.status === 429 || response.status === 403) throw new Refused(`status ${response.status}`);
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.text();
}

function createAuthorities({ channels = CHANNELS, load = fetchPage, now = Date.now, warn = console.warn, info } = {}) {
    const states = new Map(Object.keys(channels).map((name) => [name, { items: [], source: createSourceState(`[authorities] ${name}`, { now, warn, info }) }]));
    const alive = (item) => now() - item.at < (LONG_TOPICS.has(item.topic) ? KEEP_LONG_MS : KEEP_MS);

    async function refresh(name) {
        const state = states.get(name);
        try {
            const { title, posts } = parseChannel(await load(name));
            if (!(EXPECTED_TITLES[name] || OFFICIAL_TITLE).test(title)) {
                state.items = [];
                throw new Error('the channel title is no longer official');
            }
            if (!posts.length) throw new Error('no posts on the page');
            const oldest = Math.min(...posts.map((post) => post.id));
            const fresh = posts.map((post) => ({ ...post, topic: topicOf(post.text) })).filter((post) => post.topic);
            state.items = [...state.items.filter((item) => item.id < oldest), ...fresh].filter(alive).sort((a, b) => b.at - a.at).slice(0, MAX_PER_CHANNEL);
            state.source.ok();
            return true;
        } catch (err) {
            state.source.fail(err.message);
            return !(err instanceof Refused);
        }
    }

    function restore(saved) {
        Object.entries(saved || {}).forEach(([name, entry]) => {
            if (!states.has(name) || !entry || !Array.isArray(entry.items)) return;
            const state = states.get(name);
            state.items = entry.items.filter((item) => item && Number.isFinite(item.at) && typeof item.text === 'string' && item.topic);
            state.source.restore(Number.isFinite(entry.okAt) ? entry.okAt : null);
        });
    }

    const snapshot = () => Object.fromEntries([...states].map(([name, { items, source }]) => [name, { items, okAt: source.okAt }]));

    function describe() {
        const byText = new Map();
        states.forEach(({ items }, name) =>
            items.filter(alive).forEach((item) => {
                const known = byText.get(item.text);
                if (known) {
                    if (!known.uids.includes(channels[name])) known.uids.push(channels[name]);
                    return;
                }
                byText.set(item.text, { topic: item.topic, at: item.at, text: item.text, url: `https://t.me/${name}/${item.id}`, uids: [channels[name]] });
            })
        );
        return {
            now: now(),
            messages: [...byText.values()].sort((a, b) => b.at - a.at),
            sources: [...states].map(([name, { source }]) => ({ uid: channels[name], url: `https://t.me/${name}`, checkedAt: source.okAt })),
        };
    }

    function getStatusInfo() {
        return { messages: describe().messages.length, sources: [...states].map(([name, { source }]) => ({ name, ...source.describe() })) };
    }

    return { refresh, restore, snapshot, describe, states, getStatusInfo };
}

const authorities = createAuthorities();

function readSaved() {
    try {
        authorities.restore(JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')));
    } catch (err) {
        if (err.code !== 'ENOENT') console.warn(`[authorities] saved messages: ${err.message}`);
    }
}

function save() {
    fs.writeFile(STATE_FILE, JSON.stringify(authorities.snapshot()), (err) => {
        if (err) console.warn(`[authorities] save: ${err.message}`);
    });
}

function start() {
    readSaved();
    const names = Object.keys(CHANNELS);
    let index = 0;
    const next = async () => {
        const going = await authorities.refresh(names[index]);
        index = (index + 1) % names.length;
        if (index === 0) save();
        setTimeout(next, going ? ROUND_MS / names.length : PAUSE_AFTER_REFUSAL_MS).unref();
    };
    next();
}

let ready = { at: 0, body: '' };

function getResponse() {
    if (Date.now() - ready.at >= BODY_TTL_MS) ready = { at: Date.now(), body: JSON.stringify(authorities.describe()) };
    return { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: ready.body };
}

module.exports = { start, getResponse, getStatusInfo: authorities.getStatusInfo, createAuthorities, Refused, CHANNELS };
