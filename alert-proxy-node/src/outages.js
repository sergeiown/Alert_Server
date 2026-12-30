// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const parse = require('./outageParse');
const { createSourceState } = require('./sourceState');

const POLL_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 25 * 1000;
const MAX_LENGTH = 3 * 1024 * 1024;
const HEADERS = { 'User-Agent': 'outage-schedule-reader/1.0' };
const MIRROR = 'https://raw.githubusercontent.com/uapowerguardkit/outage-data-ua/main/data/';

async function getText(url) {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_LENGTH) throw new Error('answer is too large');
    return text;
}

const getJson = async (url) => JSON.parse(await getText(url));
const dtek = (file) => async () => parse.parseDtek(await getJson(`${MIRROR}${file}.json`));
const isNear = (text, now) => parse.nearDays([{ date: parse.dateFromWords(text, now) }], now).length > 0;

async function lviv() {
    const items = await Promise.all([238, 256].map((id) => getJson(`https://api.loe.lviv.ua/api/menu_items/${id}`)));
    if (items.some((item) => !item || typeof item.rawHtml !== 'string')) throw new Error('unexpected Lviv shape');
    return parse.parseLviv(items);
}

async function mykolaiv() {
    const [names, active] = await Promise.all(['outage-queue/by-type/3', 'v2/schedule/active'].map((path) => getJson(`https://off.energy.mk.ua/api/${path}`)));
    return parse.parseMykolaiv(names, active);
}

async function cherkasy(now) {
    const base = 'https://www.cherkasyoblenergo.com/api/v1/posts/';
    const list = await getJson(`${base}main?lang=uk&limit=30`);
    if (!list || !Array.isArray(list.data)) throw new Error('unexpected Cherkasy shape');
    const near = list.data.filter((post) => parse.isCherkasySchedule(post.title) && isNear(post.title, now));
    const posts = await Promise.all(near.map(async (post) => ({ title: post.title, publishedAt: post.publishedAt, content: (await getJson(`${base}${encodeURIComponent(post.slug)}?lang=uk`)).data.content })));
    return parse.parseCherkasy(posts, now);
}

async function khmelnytskyi(now) {
    const page = await getText('https://hoe.com.ua/post/novini-kompaniji');
    if (!/class="heading"/.test(page)) throw new Error('unexpected Khmelnytskyi news page');
    const near = parse.khmelnytskyiLinks(page).filter((link) => isNear(link.title, now));
    return parse.parseKhmelnytskyi(await Promise.all(near.map(async (link) => ({ title: link.title, html: await getText(`https://hoe.com.ua${link.href}`) }))), now);
}

const DTEK_CHANNEL = { name: 'ДТЕК, екстрені відключення', load: async () => parse.parseDtekChannel(await getText('https://t.me/s/dtek_ua')) };
const groups = (count) => Array.from({ length: count }, (item, index) => `${index + 1}.1`);

const REGIONS = {
    31: { operator: 'ДТЕК Київські електромережі', url: 'https://www.dtek-kem.com.ua/ua/shutdowns', mirror: true, queues: groups(60), address: true, load: dtek('kyiv') },
    14: { operator: 'ДТЕК Київські регіональні електромережі', url: 'https://www.dtek-krem.com.ua/ua/shutdowns', mirror: true, load: dtek('kyiv-region') },
    9: { operator: 'ДТЕК Дніпровські електромережі', url: 'https://www.dtek-dnem.com.ua/ua/shutdowns', mirror: true, queues: groups(18), address: true, note: 'cek', load: dtek('dnipro') },
    18: { operator: 'ДТЕК Одеські електромережі', url: 'https://www.dtek-oem.com.ua/ua/shutdowns', mirror: true, load: dtek('odesa') },
    27: { operator: 'Львівобленерго', url: 'https://poweron.loe.lviv.ua/', address: true, load: lviv },
    17: { operator: 'Миколаївобленерго', url: 'https://off.energy.mk.ua/', address: true, load: mykolaiv },
    24: { operator: 'Черкасиобленерго', url: 'https://www.cherkasyoblenergo.com/', load: cherkasy },
    5: { operator: 'Рівнеобленерго', url: 'https://www.roe.vsei.ua/disconnections', load: async (now) => parse.parseRivne(await getText('https://www.roe.vsei.ua/disconnections'), now) },
    3: { operator: 'Хмельницькобленерго', url: 'https://hoe.com.ua/page/pogodinni-vidkljuchennja', load: khmelnytskyi },
    22: { operator: 'Харківобленерго', url: 'https://t.me/kharkivenergy', load: async (now) => parse.parseKharkiv(await getText('https://t.me/s/kharkivenergy'), now) },
    15: { operator: 'Кіровоградобленерго', url: 'https://t.me/SvitloKropyvnytskyiMisto', load: async (now) => parse.parseKropyvnytskyi(await getText('https://t.me/s/SvitloKropyvnytskyiMisto'), now) },
};

const LIMITED = {
    20: { operator: 'Сумиобленерго', url: 'https://www.soe.com.ua/press-service/news' },
    8: { operator: 'Волиньобленерго', url: 'https://energy.volyn.ua/spozhyvacham/perervy-u-elektropostachanni/hrafik-vidkliuchen/' },
    11: { operator: 'Закарпаттяобленерго', url: 'https://zakarpat.energy/customers/break-in-electricity-supply/schedule/' },
    25: { operator: 'Чернігівобленерго', url: 'https://t.me/chernigivoblenergo' },
    10: { operator: 'Житомиробленерго', url: 'https://www.ztoe.com.ua/unhooking-search.php' },
    4: { operator: 'Вінницяобленерго', url: 'https://www.voe.com.ua/disconnection/detailed' },
    21: { operator: 'Тернопільобленерго', url: 'https://www.toe.com.ua/' },
    13: { operator: 'Прикарпаттяобленерго', url: 'https://svitlo.oe.if.ua/' },
    19: { operator: 'Полтаваобленерго', url: 'https://www.poe.pl.ua/disconnection/power-outages/' },
    12: { operator: 'Запоріжжяобленерго', url: 'https://www.zoe.com.ua/outage/' },
    26: { operator: 'Чернівціобленерго', url: 'https://oblenergo.cv.ua/shutdowns/' },
    23: { operator: 'Херсонобленерго', url: 'https://ksoe.com.ua/' },
    28: { operator: 'ДТЕК Донецькі електромережі', url: 'https://www.dtek-dem.com.ua/ua/shutdowns' },
};

function createOutages({ regions = REGIONS, channel = null, now = Date.now, warn = console.warn, info } = {}) {
    const states = new Map(Object.keys(regions).map((uid) => [uid, { days: [], emergency: null, source: createSourceState(`[outages] ${regions[uid].operator || uid}`, { now, warn, info }) }]));

    const notices = channel && { events: [], source: createSourceState(`[outages] ${channel.name}`, { now, warn, info }) };

    async function refreshNotices() {
        try {
            notices.events = await channel.load();
            notices.source.ok();
        } catch (err) {
            notices.source.fail(err.message);
        }
    }

    async function refresh(uid) {
        const state = states.get(uid);
        try {
            const { days, emergency } = await regions[uid].load(now());
            Object.assign(state, { days, emergency });
            state.source.ok();
        } catch (err) {
            state.source.fail(err.message);
        }
    }

    async function refreshAll() {
        await Promise.all([...[...states.keys()].map(refresh), ...(notices ? [refreshNotices()] : [])]);
    }

    function emergencyOf(uid, own) {
        if (own && own.at) return own;
        const posted = notices && parse.dtekEmergencyAt(notices.events, uid, now());
        return own ? { ...own, at: posted ? posted.at : null } : posted || null;
    }

    function describe(uid) {
        if (LIMITED[uid]) return { uid: Number(uid), limited: true, ...LIMITED[uid] };
        const region = regions[uid];
        if (!region) return null;
        const state = states.get(uid);
        const latest = state.days[state.days.length - 1];
        const names = latest ? Object.keys(latest.queues) : region.queues || parse.TWELVE;
        return {
            uid: Number(uid),
            limited: false,
            operator: region.operator,
            url: region.url,
            mirror: Boolean(region.mirror),
            address: Boolean(region.address),
            note: region.note || null,
            queues: [...names].sort((a, b) => Number(a) - Number(b)),
            checkedAt: state.source.okAt,
            emergency: emergencyOf(uid, state.emergency),
            days: parse.nearDays(state.days, now()),
        };
    }

    const getStatusInfo = () => ({
        sources: [...[...states].map(([uid, { source }]) => ({ name: regions[uid].operator || uid, ...source.describe() })), ...(notices ? [{ name: channel.name, ...notices.source.describe() }] : [])],
    });

    return { refreshAll, describe, states, getStatusInfo };
}

const outages = createOutages({ channel: DTEK_CHANNEL });

function start() {
    const run = async () => {
        await outages.refreshAll();
        setTimeout(run, POLL_MS).unref();
    };
    run();
}

function getResponse() {
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ now: Date.now(), regions: [...Object.keys(REGIONS), ...Object.keys(LIMITED)].map(outages.describe) }),
    };
}

module.exports = { start, getResponse, createOutages, refreshAll: outages.refreshAll, states: outages.states, getStatusInfo: outages.getStatusInfo, REGIONS, LIMITED };
