// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const LVIV = 'https://power-api.loe.lviv.ua/api';
const MYKOLAIV = 'https://off.energy.mk.ua/api/addr';
const YASNO = 'https://app.yasno.ua/api/blackout-service/public/shutdowns/addresses/v2';
const TYPED_LETTERS = 3;
const SURELY_COMPLETE = 10;
const MAX_ITEMS = 8;
const MAX_CACHED = 12;
const BRANCHES_AT_ONCE = 4;
const QUEUE = /^\d{1,2}\.[12]$/;

const PREFIX = /^(м|с|смт|с-ще|вул|просп|пр|пров|пл|бульв|бул|б-р|наб|шосе|туп|узвіз)[.\s]+\s*/;
const normalize = (text) =>
    String(text || '')
        .toLowerCase()
        .replace(/[’'`ʼ"]/g, '')
        .replace(/\s*([-/])\s*/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
const bare = (text) => normalize(text).replace(PREFIX, '');
const bareHouse = (text) => normalize(text).replace(/[\s-]/g, '');

const natural = new Intl.Collator('uk', { numeric: true });

function pickMatches(items, text, simplify) {
    const wanted = simplify(text);
    const ranked = items
        .map((item) => ({ item, name: simplify(item.name) }))
        .filter(({ name }) => name.includes(wanted))
        .map(({ item, name }) => ({ item, rank: name === wanted ? 0 : name.startsWith(wanted) ? 1 : 2 }));
    ranked.sort((a, b) => a.rank - b.rank || natural.compare(a.item.name, b.item.name));
    return ranked.slice(0, MAX_ITEMS).map(({ item }) => ({ id: item.id, name: item.name, note: item.note || '' }));
}

function list(data) {
    const rows = data && !Array.isArray(data) ? data['hydra:member'] : data;
    if (!Array.isArray(rows)) throw new Error('unexpected list');
    return rows;
}

async function lvivHouses(fetchJson, [place, street]) {
    const houses = new Map();
    list(await fetchJson(`${LVIV}/pw_accounts?pagination=false&city.id=${place}&street.id=${street}`)).forEach((row) => {
        const name = String(row.buildingName || '').trim();
        if (!name) return;
        if (!houses.has(name)) houses.set(name, new Set());
        if (QUEUE.test(row.chergGpv)) houses.get(name).add(row.chergGpv);
    });
    return [...houses].map(([name, queues]) => ({ id: name, name, queues: [...queues].sort() }));
}

async function mykolaivPlaces(fetchJson) {
    const branches = list(await fetchJson(`${MYKOLAIV}/filii`));
    const places = [];
    for (let start = 0; start < branches.length; start += BRANCHES_AT_ONCE) {
        const part = branches.slice(start, start + BRANCHES_AT_ONCE);
        const found = await Promise.all(part.map(async (branch) => list(await fetchJson(`${MYKOLAIV}/filii/${branch.idfilial}/ns`)).map((row) => ({ id: row.idnaspunkt, name: row.naznaspunkt, note: branch.fullname }))));
        places.push(...found.flat());
    }
    return places;
}

const letters = (text) => (bare(String(text || '').replace(/[’'`ʼ"]/g, ' ')).match(/[\p{L}\d]+/gu) || []).find((word) => word.length >= TYPED_LETTERS) || '';

function yasno(region, dso, levels) {
    const rows = async (fetchJson, kind, query) => list(await fetchJson(`${YASNO}/${kind}?regionId=${region}&dsoId=${dso}${query}`)).map((row) => ({ id: row.id, name: String(row.value || '').trim() || '-' }));
    const cityOf = (path) => (levels[0] === 'places' ? `&cityId=${path[0]}` : '');
    return {
        levels,
        remote: true,
        places: (fetchJson, path, text) => rows(fetchJson, 'cities', `&query=${encodeURIComponent(text)}`),
        streets: (fetchJson, path, text) => rows(fetchJson, 'streets', `${cityOf(path)}&query=${encodeURIComponent(text)}`),
        houses: (fetchJson, path, text) => rows(fetchJson, 'houses', `${cityOf(path)}&streetId=${path[path.length - 1]}&query=${encodeURIComponent(text)}`),
        queues: async (fetchJson, house, path) => {
            try {
                const { group, subgroup } = await fetchJson(`${YASNO}/group?regionId=${region}&dsoId=${dso}${cityOf(path)}&streetId=${path[path.length - 2]}&houseId=${house}`);
                return [`${group}.${subgroup}`];
            } catch (err) {
                if (err.message === 'status 404') return [];
                throw err;
            }
        },
    };
}

const LEVELS = ['places', 'streets', 'houses'];
const SOURCES = {
    31: yasno(25, 902, ['streets', 'houses']),
    9: yasno(3, 301, LEVELS),
    27: {
        places: async (fetchJson) => list(await fetchJson(`${LVIV}/pw_cities?pagination=false`)).map((row) => ({ id: row.id, name: row.name, note: row.otg ? row.otg.name : '' })),
        streets: async (fetchJson, [place]) => list(await fetchJson(`${LVIV}/pw_streets?pagination=false&city.id=${place}`)).map((row) => ({ id: row.id, name: String(row.name || '').trim() || '-' })),
        houses: lvivHouses,
    },
    17: {
        places: mykolaivPlaces,
        streets: async (fetchJson, [place]) => list(await fetchJson(`${MYKOLAIV}/ns/${place}/street`)).map((row) => ({ id: row.idstreet, name: String(row.nazstreet || '').trim() || '-' })),
        houses: async (fetchJson, [, street]) => list(await fetchJson(`${MYKOLAIV}/street/${street}/dom`)).map((row) => ({ id: row.iddom, name: String(row.nazdom) })),
        queues: async (fetchJson, house) =>
            list(await fetchJson(`${MYKOLAIV}/dom/${house}/outage-queue`))
                .filter((row) => row.outageType && row.outageType.name === 'ГПВ' && row.outage)
                .map((row) => row.outage.name),
    },
};
function createAddressSearch(fetchJson) {
    const cache = new Map();

    const levelsOf = (uid) => (SOURCES[uid] && SOURCES[uid].levels) || LEVELS;

    function load(uid, path, text = '') {
        const source = SOURCES[uid];
        const levels = levelsOf(uid);
        if (!source || !Array.isArray(path) || path.length >= levels.length || !path.every(Number.isInteger)) throw new Error('unexpected list');
        const key = [uid, ...path, text].join('/');
        if (!cache.has(key)) {
            const loading = source[levels[path.length]](fetchJson, path, text);
            cache.set(key, loading);
            loading.catch(() => cache.delete(key));
            if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value);
        }
        return cache.get(key);
    }

    async function find(uid, path, text) {
        const typed = String(text || '').slice(0, 60);
        const level = Array.isArray(path) ? levelsOf(uid)[path.length] : null;
        const source = SOURCES[uid];
        const simplify = level === 'houses' ? bareHouse : bare;
        if (!source || !source.remote) return pickMatches(await load(uid, path), typed, simplify);
        const word = level === 'houses' ? (/\d+/.exec(typed) || [''])[0] : letters(typed);
        if (!word) return [];
        for (let size = TYPED_LETTERS; level !== 'houses' && size < word.length; size += 1) {
            const known = cache.get([uid, ...path, word.slice(0, size)].join('/'));
            const rows = known && (await known);
            if (rows && rows.length < SURELY_COMPLETE) return pickMatches(rows, typed, simplify);
        }
        const rows = await load(uid, path, word);
        const found = pickMatches(rows, typed, simplify);
        const next = level === 'houses' ? '' : letters(typed.slice(typed.toLowerCase().indexOf(word) + word.length));
        if (found.length || !next || rows.length < SURELY_COMPLETE) return found;
        return pickMatches(await load(uid, path, next), typed, simplify);
    }

    async function queues(uid, path) {
        const last = levelsOf(uid).length - 1;
        if (!SOURCES[uid] || !Array.isArray(path) || path.length !== last + 1) throw new Error('unexpected list');
        if (SOURCES[uid].remote) {
            if (!path.every(Number.isInteger)) throw new Error('unexpected list');
            return (await SOURCES[uid].queues(fetchJson, path[last], path)).filter((name) => QUEUE.test(name));
        }
        const house = (await load(uid, path.slice(0, last))).find((item) => item.id === path[last]);
        if (!house) return [];
        const found = house.queues || (await SOURCES[uid].queues(fetchJson, house.id, path));
        return [...new Set(found)].filter((name) => QUEUE.test(name)).sort();
    }

    return { find, queues };
}

module.exports = { createAddressSearch };
