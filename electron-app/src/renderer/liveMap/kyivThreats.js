// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { originEnglish } from './originName.js';
import { CITY_BORDERS } from './cityBorders.js';
import { clockNow } from './clock.js';

const KYIV_CENTER = [50.45003, 30.52414];
const EDGE_KM = 24;
const LOOSE_BEARINGS = [125, 145, 105, 165, 85, 185];
const KYIV_OUTLINE = CITY_BORDERS['Київ'];
const MISSILE_FORECAST_CAP_KM = 15;
const CLUSTER_KM = 0.3;
const VIEW_RADIUS_KM = 37.5;
const TICK_MS = 1000;
const FRESH_MS = 15 * 60000;
const FEED_STORE = 'alertServer.kyivFeedOpen';

const EARTH_KM = 6371.0;
const PRIOR_DRIFT_CAP_KM = 4;
const MOTION_PRIORS = {
    uav: { driftLimitMin: 12 },
    fpv: { driftLimitMin: 4 },
    kab: { driftLimitMin: 5 },
    missile: { driftLimitMin: 8 },
    ballistic: { driftLimitMin: 4 },
    aircraft: { driftLimitMin: 10 },
    recon: { driftLimitMin: 12 },
    unknown: { driftLimitMin: 8 },
};
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const distanceKm = (a, b) => {
    const h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
    return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
};

const destinationPoint = (from, bearing, km) => {
    const d = km / EARTH_KM;
    const la1 = rad(from[0]);
    const lo1 = rad(from[1]);
    const br = rad(bearing);
    const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(br));
    const lo2 = lo1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(la1), Math.cos(d) - Math.sin(la1) * Math.sin(la2));
    return [deg(la2), ((deg(lo2) + 540) % 360) - 180];
};

const estimatePositionNow = (last, motion, now, type) => {
    const prior = MOTION_PRIORS[type] || MOTION_PRIORS.unknown;
    const elapsedMin = Math.max(0, (now - last.t) / 60000);
    const factor = clamp(1 - elapsedMin / prior.driftLimitMin, 0, 1);
    if (!motion || motion.headingDeg === null || motion.headingDeg === undefined || factor === 0 || motion.state === 'loitering') {
        return { lat: last.lat, lon: last.lon, factor };
    }
    const measured = motion.speedBasis === 'observed' || motion.speedBasis === 'clipped';
    const km = Math.min((motion.speedKmh * Math.min(elapsedMin, prior.driftLimitMin)) / 60, measured ? Infinity : PRIOR_DRIFT_CAP_KM);
    const [lat, lon] = destinationPoint([last.lat, last.lon], motion.headingDeg, km);
    return { lat, lon, factor };
};

const coneRing = (forecast, headingDeg) => {
    if (!forecast || forecast.length < 2 || headingDeg === null || headingDeg === undefined) return [];
    const left = forecast.map((p) => destinationPoint([p.lat, p.lon], headingDeg - 90, p.radiusKm));
    const right = forecast.map((p) => destinationPoint([p.lat, p.lon], headingDeg + 90, p.radiusKm));
    return [...left, ...right.reverse()];
};

const etaTicks = (forecast, everyMin = 5) => (forecast || []).filter((p) => p.minutes > 0 && p.minutes % everyMin === 0);

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const ICON_COLORS = {
    light: {
        shahed: ['#ff8a00', '#cf5400'], jet: ['#ff4a12', '#b02800'], cruise: ['#ee2630', '#9c0010'], ballistic: ['#8a3fe0', '#4a0f96'],
        air: ['#2b9bff', '#0058b8'], recon: ['#2cc247', '#0b7a22'], fpv: ['#00bfa6', '#00705f'], kab: ['#f7b500', '#b57400'],
        tu: ['#6670f0', '#2a2f9e'], unk: ['#eef1f4', '#7f8a96'], hyper: ['#c4122f', '#6a0016'], decoy: ['#ffd27a', '#e8a02c'], loiter: ['#a6d93a', '#5c8a00'],
    },
    dark: {
        shahed: ['#ffc24d', '#ff8a00'], jet: ['#ff8f66', '#ff5a1f'], cruise: ['#ff7676', '#ff2e48'], ballistic: ['#d0a8ff', '#a65cff'],
        air: ['#7fd0ff', '#2f9bff'], recon: ['#7df08f', '#2fd152'], fpv: ['#5ff2dc', '#08c4aa'], kab: ['#ffe14d', '#ffb800'],
        tu: ['#a9b4ff', '#6b78ff'], unk: ['#ffffff', '#c8d0d8'], hyper: ['#ff5c7a', '#e0143a'], decoy: ['#ffe9ad', '#ffc24d'], loiter: ['#d4ff6a', '#8fd400'],
    },
};
const SHAHED_PATH = 'M12 1 C12.9 1 13.2 2.2 13.1 4.5 V7.2 L20.5 18.8 C20.6 19 20.65 19.2 20.65 19.4 V23 H20.2 V22 H13.6 L13.4 21.7 H10.6 L10.4 22 H3.8 V23 H3.35 V19.4 C3.35 19.2 3.4 19 3.5 18.8 L10.9 7.2 V4.5 C10.8 2.2 11.1 1 12 1 Z';
const ICON_SHAPES = {
    shahed: `<path d="${SHAHED_PATH}"/><rect x="8" y="22.2" width="8" height="1.6" rx="0.8"/>`,
    jet: '<path d="M12 0.5 L14 8 L21.5 18.5 L21.5 20.5 L14.6 18.6 L13.6 22.2 L15 23.8 H9 L10.4 22.2 L9.4 18.6 L2.5 20.5 L2.5 18.5 L10 8 Z"/>',
    cruise: '<path d="M12 1 L13.3 3.4 V10.8 L18.3 12.7 V14 L13.3 13 V20 L13.9 20.6 V23 H10.1 V20.6 L10.7 20 V13 L5.7 14 V12.7 L10.7 10.8 V3.4 Z"/>',
    ballistic: '<path d="M12 0.5 C12.6 3 13.4 8 13.6 17 L13.8 19.5 L15.4 21.5 V23.5 H8.6 V21.5 L10.2 19.5 L10.4 17 C10.6 8 11.4 3 12 0.5 Z"/>',
    air: '<path d="M12 1 L13 14 L21 21 L21 22.5 L13 18 L13.5 22.5 L16 24 L12 23 L8 24 L10.5 22.5 L11 18 L3 22.5 L3 21 L11 14 Z"/>',
    recon: '<path d="M12 1 L13 12 L22 12 L22 13.5 L13 13.5 L13.5 20.5 L16.5 22.5 L16.5 23.5 L12 22.3 L7.5 23.5 L7.5 22.5 L10.5 20.5 L11 13.5 L2 13.5 L2 12 L11 12 Z"/>',
    fpv: '<line x1="12" y1="12" x2="7" y2="7" stroke-width="2.4"/><line x1="12" y1="12" x2="17" y2="7" stroke-width="2.4"/><line x1="12" y1="12" x2="7" y2="17" stroke-width="2.4"/><line x1="12" y1="12" x2="17" y2="17" stroke-width="2.4"/><circle cx="7" cy="7" r="3.4"/><circle cx="17" cy="7" r="3.4"/><circle cx="7" cy="17" r="3.4"/><circle cx="17" cy="17" r="3.4"/><circle cx="12" cy="12" r="2.6"/>',
    kab: '<ellipse cx="12" cy="15" rx="4.2" ry="7.5"/><polygon points="7.5,8 3,2 8.5,5.5"/><polygon points="16.5,8 21,2 15.5,5.5"/><polygon points="10.5,7 13.5,7 12,1"/>',
    tu: '<path d="M12 0.5 L13 4 V9 L21.5 18.5 V20.2 L13.2 15.5 V19.5 L16.5 22.6 V23.8 L12 22.6 L7.5 23.8 V22.6 L10.8 19.5 V15.5 L2.5 20.2 V18.5 L11 9 V4 Z"/>',
    hyper: '<path d="M12 0.4 C12.9 2.4 13.8 5.6 13.8 9 V18.4 L17.6 22.4 V23.7 L13.3 21.6 V23.6 H10.7 V21.6 L6.4 23.7 V22.4 L10.2 18.4 V9 C10.2 5.6 11.1 2.4 12 0.4 Z"/><path d="M10.2 9.6 H13.8 M10.2 12.6 H13.8" stroke="rgba(0,0,0,0.45)" stroke-width="0.7" fill="none"/>',
    decoy: `<path d="${SHAHED_PATH}"/>`,
    loiter: '<path d="M12 1 L13.2 9 L22 12 L13.2 15 L12 23 L10.8 15 L2 12 L10.8 9 Z"/>',
    unk: `<path d="${SHAHED_PATH}"/><rect x="8" y="22.2" width="8" height="1.6" rx="0.8"/>`,
};
const ICON_SIZES = { shahed: 22, jet: 26, cruise: 28, ballistic: 30, hyper: 28, decoy: 16, loiter: 22, air: 24, recon: 22, fpv: 22, kab: 22, unk: 24, tu: 24 };
const ICON_KEY_BY_CATEGORY = {
    shahed: 'shahed', decoy: 'decoy', loitering: 'loiter', jet_shahed: 'jet', recon_drone: 'recon', fpv: 'fpv', kab: 'kab',
    cruise_missile: 'cruise', missile_other: 'cruise', hypersonic: 'hyper', ballistic: 'ballistic', aircraft: 'air', unknown: 'unk', strategic_bomber: 'tu',
};
const ICON_KEY_BY_TYPE = { uav: 'shahed', missile: 'cruise', ballistic: 'ballistic', recon: 'recon', fpv: 'fpv', kab: 'kab', aircraft: 'air' };
const CARRIER_MISSILE = { 'Ту-160': 'cruise', 'Ту-95МС': 'cruise', 'Ту-22М3': 'cruise', 'МіГ-31К': 'hyper' };
const carrierKeys = (carriers) => [...new Set((Array.isArray(carriers) ? carriers : []).map((name) => CARRIER_MISSILE[name]).filter(Boolean))];
const LEGEND_KEYS = ['shahed', 'jet', 'decoy', 'recon', 'fpv', 'loiter', 'cruise', 'ballistic', 'hyper', 'kab', 'air', 'unk'];

const TL_SIMPLE = { а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'y', і: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ъ: '', "'": '', '’': '', 'ʼ': '' };
const TL_INITIAL = { є: 'ye', ї: 'yi', й: 'y', ю: 'yu', я: 'ya' };
const TL_MEDIAL = { є: 'ie', ї: 'i', й: 'i', ю: 'iu', я: 'ia' };
const translitWord = (word) => {
    let out = '';
    for (let i = 0; i < word.length; i += 1) {
        const ch = word[i];
        const lower = ch.toLowerCase();
        let mapped = (i === 0 ? TL_INITIAL : TL_MEDIAL)[lower];
        if (mapped === undefined) mapped = TL_SIMPLE[lower];
        if (mapped === undefined) {
            out += ch;
            continue;
        }
        if (ch !== lower && mapped) mapped = mapped[0].toUpperCase() + mapped.slice(1);
        out += mapped;
    }
    return out;
};
const CARRIERS_EN = { 'Ту-160': 'Tu-160', 'Ту-95МС': 'Tu-95MS', 'Ту-22М3': 'Tu-22M3', 'МіГ-31К': 'MiG-31K' };
const translit = (text) =>
    String(text || '')
        .split(/([\s-]+)/)
        .map((part) => (/^[\s-]+$/.test(part) ? part : translitWord(part)))
        .join('');

const DICT = {
    uk: {
        locale: 'uk-UA',
        cat: {
            shahed: 'Шахед', jet_shahed: 'Реактивний шахед', decoy: 'Дрон-імітатор', recon_drone: 'Розвідувальний БпЛА', loitering: 'Баражуючий боєприпас', fpv: 'FPV',
            cruise_missile: 'Крилата ракета', hypersonic: 'Гіперзвукова ракета', ballistic: 'Балістична ракета', missile_other: 'Ракета', kab: 'КАБ',
            strategic_bomber: 'Стратегічна авіація', aircraft: 'Невизначена авіаціль', unknown: 'Невизначена ціль',
        },
        legend: { shahed: 'Шахед', jet: 'Реактивний шахед', decoy: 'Дрон-імітатор', recon: 'Розвідувальний БпЛА', fpv: 'FPV', loiter: 'Баражуючий боєприпас', cruise: 'Крилата ракета', ballistic: 'Балістична ракета', hyper: 'Гіперзвукова ракета', kab: 'КАБ', air: 'Невизначена авіаціль', unk: 'Невизначена ціль' },
        sides: ['північ', 'північний схід', 'схід', 'південний схід', 'південь', 'південний захід', 'захід', 'північний захід'],
        inside: 'у межах міста', loiter: 'кружляє', heading: (side, eta) => `курс ${side}${eta ? `, до міста ${eta} хв` : ''}`,
        warn: { missile: 'Можливий ракетний обстріл', drone: 'Можлива атака дронів', air: 'Можлива повітряна загроза' }, from: 'з ',
        launch: (count, eta, carriers) => [count ? `Пуски до ${count} ракет` : 'Пуски ракет', eta ? `підліт до Києва орієнтовно ${eta}` : '', carriers && carriers.length ? `з бортів ${carriers.join(', ')}` : ''].filter(Boolean).join(' · '),
        st: { confirmed: 'підтверджена', doubtful: 'сумнівна', lost: 'втрачено', warnActive: 'загроза активна', warnPast: 'загроза минула' },
        src: (n) => `${n} дж.`, none: 'Нових загроз наразі немає', idle: 'Стрічка: за 12 год подій не було', noPlace: 'без чіткої локалізації', head: (n) => `Стрічка: ${n} за 12 год`, expand: 'розгорнути', collapse: 'згорнути',
        missileThreat: 'Загроза ракетного обстрілу', droneThreat: 'Загроза атаки дронів', reserve: 'Дані для Києва тимчасово з резервного джерела',
        legendTitle: 'Легенда', legendEmpty: 'Цілей у Києві наразі немає', legendConfirmed: 'підтверджена ціль', legendEdge: 'летить на Київ, де саме невідомо (на краю кола)', legendLoose: 'летить на Київ, напрямок невідомий (на межі міста)',
        labels: { position: 'Позиція', type: 'Тип', count: 'Кількість', extra: 'Додатково', place: 'Місце останньої фіксації', precision: 'Точність позиції', heading: 'Курс', speed: 'Швидкість', motion: 'Відносно міста', moved: 'Пройдено', eta: 'До міста', raions: 'Райони на шляху', closest: 'Найближче до центру', origin: 'Звідки', altitude: 'Висота', sources: 'Джерел', status: 'Статус', seen: 'Зафіксовано', confirmed: 'Підтверджено', updated: 'Оновлено' },
        status: { confirmed: 'підтверджена', doubtful: 'сумнівна' },
        motionLabel: { approaching: 'наближається до міста', receding: 'віддаляється від міста', crossing: 'проходить повз місто', loitering: 'кружляє', unknown: 'курс невідомий' },
        headingSource: { stated: 'зазначено в повідомленнях', arrow: 'за стрілкою в повідомленні', destination: 'за пунктом призначення', origin: 'за пунктом відправлення', track: 'за траєкторією', path: 'за маршрутом' },
        speedBasis: { observed: 'виміряна', prior: 'оцінка за типом цілі', clipped: 'виміряна, обмежена типом цілі' },
        quality: { confirmed: 'точна', approx: 'приблизна', area: 'лише район', none: 'невідома' },
        altLevel: { very_low: 'критично низько', low: 'низько', high: 'високо' }, altTrend: { descending: 'зниження', climbing: 'набір висоти' },
        km: 'км', kmh: 'км/год', m: 'м', min: 'хв', sec: 'с', unspecified: 'не уточнено, напрям на Київ', ago: 'тому', stale: (n) => `остання відома, нових повідомлень нема ${n} хв`,
        doubtQuiet: (n) => `тривоги у Києві нема вже ${n} хв`, entry: 'вхід у місто', kyiv: 'Київ', close: 'Закрити',
    },
    en: {
        locale: 'en-GB',
        cat: {
            shahed: 'Shahed', jet_shahed: 'Jet Shahed', decoy: 'Decoy drone', recon_drone: 'Recon UAV', loitering: 'Loitering munition', fpv: 'FPV',
            cruise_missile: 'Cruise missile', hypersonic: 'Hypersonic missile', ballistic: 'Ballistic missile', missile_other: 'Missile', kab: 'Guided bomb',
            strategic_bomber: 'Strategic aviation', aircraft: 'Unidentified aircraft', unknown: 'Unidentified target',
        },
        legend: { shahed: 'Shahed', jet: 'Jet Shahed', decoy: 'Decoy drone', recon: 'Recon UAV', fpv: 'FPV', loiter: 'Loitering munition', cruise: 'Cruise missile', ballistic: 'Ballistic missile', hyper: 'Hypersonic missile', kab: 'Guided bomb', air: 'Unidentified aircraft', unk: 'Unidentified target' },
        sides: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
        inside: 'inside the city', loiter: 'loitering', heading: (side, eta) => `heading ${side}${eta ? `, ${eta} min to city` : ''}`,
        warn: { missile: 'Possible missile attack', drone: 'Possible drone attack', air: 'Possible air threat' }, from: 'from ',
        launch: (count, eta, carriers) => [count ? `Up to ${count} missiles launched` : 'Missiles launched', eta ? `expected over Kyiv around ${eta}` : '', carriers && carriers.length ? `from ${carriers.map((name) => CARRIERS_EN[name] || translit(name)).join(', ')}` : ''].filter(Boolean).join(' · '),
        st: { confirmed: 'confirmed', doubtful: 'doubtful', lost: 'lost', warnActive: 'threat active', warnPast: 'threat past' },
        src: (n) => `${n} ${n === 1 ? 'source' : 'sources'}`, none: 'No new threats for now', idle: 'Feed: nothing in the last 12 h', noPlace: 'location not specific', head: (n) => `Feed: ${n} in 12 h`, expand: 'expand', collapse: 'collapse',
        missileThreat: 'Missile attack threat', droneThreat: 'Drone attack threat', reserve: 'Kyiv data temporarily from the backup source',
        legendTitle: 'Legend', legendEmpty: 'No targets in Kyiv right now', legendConfirmed: 'confirmed target', legendEdge: 'heading to Kyiv, exact position unknown (at the circle edge)', legendLoose: 'heading to Kyiv, direction unknown (on the city border)',
        labels: { position: 'Position', type: 'Type', count: 'Count', extra: 'Details', place: 'Last detected place', precision: 'Position accuracy', heading: 'Heading', speed: 'Speed', motion: 'Relative to the city', moved: 'Covered', eta: 'To the city', raions: 'Districts on the way', closest: 'Closest to the centre', origin: 'From', altitude: 'Altitude', sources: 'Sources', status: 'Status', seen: 'Detected', confirmed: 'Confirmed', updated: 'Updated' },
        status: { confirmed: 'confirmed', doubtful: 'doubtful' },
        motionLabel: { approaching: 'approaching the city', receding: 'moving away from the city', crossing: 'passing by the city', loitering: 'loitering', unknown: 'heading unknown' },
        headingSource: { stated: 'stated in reports', arrow: 'from the arrow in the report', destination: 'from the destination', origin: 'from the origin', track: 'from the track', path: 'from the route' },
        speedBasis: { observed: 'measured', prior: 'estimated from the type', clipped: 'measured, capped by the type' },
        quality: { confirmed: 'exact', approx: 'approximate', area: 'district only', none: 'unknown' },
        altLevel: { very_low: 'critically low', low: 'low', high: 'high' }, altTrend: { descending: 'descending', climbing: 'climbing' },
        km: 'km', kmh: 'km/h', m: 'm', min: 'min', sec: 's', unspecified: 'not specified, heading to Kyiv', ago: 'ago', stale: (n) => `last known, no new reports for ${n} min`,
        doubtQuiet: (n) => `no air alarm in Kyiv for ${n} min`, entry: 'city entry', kyiv: 'Kyiv', close: 'Close',
    },
};

const isDarkTheme = () => Boolean(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
const themeName = () => (isDarkTheme() ? 'dark' : 'light');

let iconDefsReady = false;
function ensureIconDefs() {
    if (iconDefsReady || document.getElementById('kt-icon-defs')) {
        iconDefsReady = true;
        return;
    }
    let out = '';
    for (const theme of ['light', 'dark']) {
        for (const [key, [a, b]] of Object.entries(ICON_COLORS[theme])) {
            const edge = theme === 'light' ? 'stroke="#fff" stroke-width="2.2"' : 'stroke="#fff" stroke-width="2"';
            const inner = theme === 'light' ? 'stroke="rgba(0,0,0,0.45)" stroke-width="0.5"' : 'stroke="rgba(0,0,0,0.6)" stroke-width="0.55"';
            const badge = key === 'unk' ? `<circle cx="19" cy="19" r="6.2" fill="${theme === 'light' ? '#2b3138' : '#0e1216'}" stroke="#fff" stroke-width="1.4"/><text x="19" y="22.6" text-anchor="middle" font-family="IBM Plex Sans,Segoe UI,Arial,sans-serif" font-weight="700" font-size="9.5" fill="#fff">?</text>` : '';
            out += `<linearGradient id="ktg-${theme}-${key}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
            out += `<symbol id="kti-${theme}-${key}" viewBox="0 0 24 24" overflow="visible"><g ${edge} stroke-linejoin="round" stroke-linecap="round" paint-order="stroke" fill="url(#ktg-${theme}-${key})">${ICON_SHAPES[key]}</g><g fill="none" ${inner} stroke-linejoin="round">${ICON_SHAPES[key]}</g>${badge}</symbol>`;
        }
    }
    const holder = document.createElement('div');
    holder.id = 'kt-icon-defs';
    holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    holder.innerHTML = `<svg width="0" height="0"><defs>${out}</defs></svg>`;
    document.body.appendChild(holder);
    iconDefsReady = true;
}

const iconKeyOf = (t) => ICON_KEY_BY_CATEGORY[t.category && t.category.key] || ICON_KEY_BY_TYPE[t.type] || 'unk';
const iconHtml = (key, size, style = '') => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="overflow: visible; ${style}"><use href="#kti-${themeName()}-${key}"/></svg>`;
const ageOpacity = (factor) => Math.round((0.55 + 0.45 * Math.min(1, Math.max(0, factor) / 0.5)) * 100) / 100;
const lineColorOf = (t) => {
    const pair = ICON_COLORS[themeName()][iconKeyOf(t)] || ICON_COLORS.light.unk;
    return isDarkTheme() ? pair[0] : pair[1];
};
const isAdvisory = (t) => Boolean(t.advisory) || Boolean(t.areaOnly) || t.positionQuality === 'area' || t.positionQuality === 'none';
const isConfirmed = (t) => (t.lifecycle === 'confirmed' || Boolean(t.confirmedAt)) && !isAdvisory(t);
const CITY_POINT = [50.45003, 30.52414];
const atCityPoint = (t) => {
    const last = Array.isArray(t.fixes) && t.fixes.length ? t.fixes[t.fixes.length - 1] : null;
    return Boolean(last) && Math.abs(last.lat - CITY_POINT[0]) < 0.00015 && Math.abs(last.lon - CITY_POINT[1]) < 0.00015;
};
const isNoPlace = (t) => Boolean(t.softAnchor || t.noPlace || atCityPoint(t));
const isStrategic = (t) => Boolean(t.category && t.category.key === 'strategic_bomber');
const edgeSide = (t) => {
    const heading = t.motion && t.motion.headingDeg;
    return Number.isFinite(heading) ? (heading + 180) % 360 : null;
};
const lastFixOf = (t) => (t.fixes && t.fixes.length ? t.fixes[t.fixes.length - 1] : null);
const estimateOf = (t, now) => {
    const f = lastFixOf(t);
    if (!f) return t.estimatedNow ? { lat: t.estimatedNow.lat, lon: t.estimatedNow.lon, factor: t.estimatedNow.factor ?? 1 } : null;
    return estimatePositionNow({ t: Date.parse(f.t), lat: f.lat, lon: f.lon }, t.motion, now, t.type);
};

const smoothPath = (points) => {
    let out = points;
    for (let pass = 0; pass < 3 && out.length > 2; pass += 1) {
        const next = [out[0]];
        for (let i = 0; i < out.length - 1; i += 1) {
            const a = out[i];
            const b = out[i + 1];
            next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        }
        next.push(out[out.length - 1]);
        out = next;
    }
    return out;
};

const clipForecast = (points, from, capKm) => {
    const out = [];
    let prev = from;
    let run = 0;
    for (const p of points) {
        const step = distanceKm(prev, [p.lat, p.lon]);
        if (run + step > capKm) break;
        run += step;
        out.push(p);
        prev = [p.lat, p.lon];
    }
    return out;
};

function startKyivThreatsLayer(map, { language = 'Українська', onSourceChange = () => {}, onLegendChange = () => {}, onCountChange = () => {}, onPlacelessChange = () => {}, onFeedLayout = () => {}, viewCenter = KYIV_CENTER, refitBase = () => {} } = {}) {
    const L = window.L;
    const lang = language === 'English' ? 'en' : 'uk';
    ensureIconDefs();
    const d = DICT[lang];
    const container = map.getContainer();
    const layers = { tracks: L.layerGroup(), marks: L.layerGroup(), fx: L.layerGroup() };
    const state = { data: null, active: false, selectedId: null, feedOpen: false, feedHtml: null, hlId: null, source: 'pending', hidden: false, feedOff: false };
    try {
        state.feedOpen = localStorage.getItem(FEED_STORE) === '1';
    } catch (error) {
        state.feedOpen = false;
    }
    let markers = new Map();
    const persistMarks = new Map();
    let usedMarks = new Set();

    const make = (className) => {
        const el = document.createElement('div');
        el.className = className;
        el.hidden = true;
        container.appendChild(el);
        L.DomEvent.disableClickPropagation(el);
        L.DomEvent.disableScrollPropagation(el);
        return el;
    };
    const alertsBox = make('kt-alerts');
    const feedBox = make('kt-threats');
    const infoBox = make('kt-info');
    const reserveBox = make('kt-reserve');

    const feedPlace = (place) => {
        if (!place) return '';
        const parts = [place.locality, place.district].filter(Boolean);
        const list = parts.length ? parts : [place.region].filter(Boolean);
        return [...new Set(list)].map((name) => (lang === 'uk' ? name : /\sрайон$/i.test(name) ? `${translit(name.replace(/\sрайон$/i, ''))} District` : translit(name))).join(', ');
    };
    const feedSentence = (n) => {
        if (n.kind === 'warning' && n.warnType) return (n.launch ? d.launch(n.launchCount, n.etaKyiv, Array.isArray(n.carriers) ? n.carriers : null) : d.warn[n.warnType] || d.warn.air) + (n.origin ? ` · ${d.from}${lang === 'uk' ? n.origin : originEnglish(n.origin, translit)}` : '');
        if (!n.category || !n.place) return '';
        const name = (d.cat[n.category] || n.category) + (n.count > 1 ? ` ×${n.count}` : '');
        let motion = '';
        if (n.motion === 'inside' && !n.noPlace) motion = d.inside;
        else if (n.motion === 'loiter') motion = d.loiter;
        else if (n.motion === 'heading') motion = d.heading(d.sides[n.side], n.etaMin);
        const where = n.noPlace ? d.kyiv : feedPlace(n.place);
        return [name, where, n.noPlace ? d.noPlace : '', motion].filter(Boolean).join(' · ');
    };
    const timeOf = (iso) => new Date(iso).toLocaleTimeString(d.locale, { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' });

    const insideView = (point) => distanceKm(point, viewCenter) <= VIEW_RADIUS_KM;
    const groupSizeOf = (t) => {
        const own = t.count > 1 ? t.count : t.groupSize > 1 ? t.groupSize : 1;
        const total = own + (t.__extra || 0);
        return total > 1 ? total : 0;
    };
    const clusterTracks = (list, now) => {
        const kept = [];
        for (const t of [...list].sort((a, b) => (b.sourceCount || 1) - (a.sourceCount || 1) || String(a.id).localeCompare(String(b.id)))) {
            t.__extra = 0;
            t.__members = [];
            const est = isNoPlace(t) || t.type === 'ballistic' ? null : estimateOf(t, now);
            const spot = est ? [est.lat, est.lon] : null;
            const host = spot && kept.find((k) => k.__spot && iconKeyOf(k) === iconKeyOf(t) && distanceKm(k.__spot, spot) <= CLUSTER_KM);
            if (host) {
                host.__extra += t.count > 1 ? t.count : t.groupSize > 1 ? t.groupSize : 1;
                host.__members.push(t.id);
                continue;
            }
            t.__spot = spot;
            kept.push(t);
        }
        return kept;
    };

    const trackIcon = (t, heading, extraClass) => {
        ensureIconDefs();
        const key = iconKeyOf(t);
        const size = Math.round(ICON_SIZES[key] * 1.1);
        const turn = key !== 'unk' && Number.isFinite(heading) ? `transform: rotate(${heading}deg); ` : '';
        const shadow = isDarkTheme() ? 'filter: drop-shadow(0 0 2px rgba(255,255,255,.5)) drop-shadow(0 2px 1.5px rgba(0,0,0,.85)); ' : 'filter: drop-shadow(0 3px 2.5px rgba(0,0,0,.5)); ';
        const count = groupSizeOf(t);
        return L.divIcon({
            className: extraClass ? `kt-arrow ${extraClass}` : 'kt-arrow',
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
            html: iconHtml(key, size, `${turn}${shadow}`) + (count > 1 ? `<span class="kt-cnt">${count}</span>` : ''),
        });
    };
    const loiterIcon = (color) =>
        L.divIcon({
            className: 'kt-arrow',
            iconSize: [64, 64],
            iconAnchor: [32, 32],
            html: `<svg width="64" height="64" viewBox="0 0 64 64" style="overflow: visible"><circle cx="32" cy="32" r="29" fill="${color}" fill-opacity="0.1"/><g opacity="0.5"><path d="M32 3 A29 29 0 0 1 61 32" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/><polygon points="61,38 56,30 66,30" fill="${color}"/><path d="M32 61 A29 29 0 0 1 3 32" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/><polygon points="3,26 -2,34 8,34" fill="${color}"/></g></svg>`,
        });
    const sigOf = (t, heading, extra) => [iconKeyOf(t), groupSizeOf(t), Number.isFinite(heading) ? Math.round(heading / 3) : 'x', themeName(), extra || ''].join('|');

    const putMarker = (id, latlng, icon, sig, onClick, opacity) => {
        let rec = persistMarks.get(id);
        if (rec) {
            rec.marker.setLatLng(latlng);
            if (rec.sig !== sig) {
                rec.marker.setIcon(icon);
                rec.sig = sig;
            }
            rec.marker.off('click');
            rec.marker.on('click', onClick);
        } else {
            const marker = L.marker(latlng, { icon, zIndexOffset: 500 }).on('click', onClick).addTo(layers.marks);
            rec = { marker, sig };
            persistMarks.set(id, rec);
        }
        rec.marker.setOpacity(opacity);
        usedMarks.add(id);
        return rec.marker;
    };

    const drawImpactZone = (t, color, doubtful, dest, sel, now) => {
        const est = estimateOf(t, now) || { lat: KYIV_CENTER[0], lon: KYIV_CENTER[1] };
        const center = dest || [est.lat, est.lon];
        const last = lastFixOf(t);
        const unc = last ? last.uncertaintyKm : null;
        const radiusKm = Math.min(15, Math.max(2.5, Number.isFinite(unc) ? unc : 3));
        L.circle(center, { radius: radiusKm * 1000, color, weight: 2, opacity: doubtful ? 0.6 : 0.9, dashArray: '6 5', fillColor: color, fillOpacity: 0.14, interactive: false }).addTo(layers.tracks);
        const heading = t.motion && t.motion.headingDeg;
        const marker = putMarker(t.id, center, trackIcon(t, Number.isFinite(heading) ? heading : null), sigOf(t, heading, 'zone'), sel, doubtful ? 0.7 : 0.95);
        markers.set(t.id, { marker, track: t, fixed: true });
    };

    const bearingOf = (point) => {
        const dLon = ((point[1] - KYIV_CENTER[1]) * Math.PI) / 180;
        const lat1 = (KYIV_CENTER[0] * Math.PI) / 180;
        const lat2 = (point[0] * Math.PI) / 180;
        const y = Math.sin(dLon) * Math.cos(lat2);
        const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
        return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    };
    const outlinePointAt = (bearing) => {
        let best = KYIV_OUTLINE[0];
        let bestDiff = Infinity;
        for (const point of KYIV_OUTLINE) {
            const diff = Math.abs(((bearingOf(point) - bearing + 540) % 360) - 180);
            if (diff < bestDiff) {
                best = point;
                bestDiff = diff;
            }
        }
        return best;
    };
    let looseIndex = 0;
    const drawLooseIndicator = (t) => {
        if (looseIndex === 0) {
            const color = lineColorOf(t);
            L.polygon(KYIV_OUTLINE, { color, weight: 3, opacity: 0.9, fillColor: color, fillOpacity: 0.06, interactive: false, className: 'kt-city-pulse' }).addTo(layers.tracks);
        }
        const point = outlinePointAt(LOOSE_BEARINGS[looseIndex % LOOSE_BEARINGS.length]);
        looseIndex += 1;
        const marker = putMarker(t.id, point, trackIcon(t, null, 'kt-slowblink'), sigOf(t, null, 'loose'), () => select(t.id), 0.95);
        markers.set(t.id, { marker, track: t, fixed: true });
    };

    const drawEdgeIndicator = (t) => {
        const side = edgeSide(t);
        if (side === null) {
            drawLooseIndicator(t);
            return;
        }
        const point = destinationPoint(KYIV_CENTER, side, EDGE_KM);
        const heading = t.motion.headingDeg;
        const marker = putMarker(t.id, point, trackIcon(t, heading, 'kt-slowblink'), sigOf(t, heading, 'edge'), () => select(t.id), 0.95);
        markers.set(t.id, { marker, track: t, fixed: true });
    };

    const drawTrack = (t, now) => {
        if (isStrategic(t)) return;
        if (isNoPlace(t)) {
            drawEdgeIndicator(t);
            return;
        }
        const doubtful = Boolean(t.doubt);
        const color = doubtful ? '#8b93a1' : lineColorOf(t);
        const group = layers.tracks;
        const sel = () => select(t.id);
        const pts = t.fixes.map((f) => [f.lat, f.lon]);
        const detailed = state.selectedId === t.id || (t.__members || []).includes(state.selectedId);
        const dest = Array.isArray(t.destination) ? [t.destination[0], t.destination[1]] : null;
        const zoneOnly = t.type === 'ballistic' || (t.type === 'missile' && t.fixes.length < 2 && !dest);
        if (zoneOnly) {
            drawImpactZone(t, color, doubtful, dest, sel, now);
            return;
        }
        const est = estimateOf(t, now);
        if (!est) return;
        const nowPoint = [est.lat, est.lon];
        const motion = t.motion || {};
        const isMissile = t.type === 'missile';
        const loitering = motion.state === 'loitering';
        const capKm = isMissile ? (dest ? distanceKm(nowPoint, dest) : MISSILE_FORECAST_CAP_KM) : Infinity;
        if (loitering) {
            let spread = 0;
            for (const f of t.fixes) spread = Math.max(spread, distanceKm(nowPoint, [f.lat, f.lon]));
            const lastFix = lastFixOf(t);
            const unc = lastFix ? lastFix.uncertaintyKm : null;
            const orbitKm = Math.min(10, Math.max(2, spread, Number.isFinite(unc) ? unc : 0));
            if (detailed) L.circle(nowPoint, { radius: orbitKm * 1000, color, weight: 1.5, opacity: 0.8, dashArray: '4 5', fillColor: color, fillOpacity: 0.07, interactive: false }).addTo(group);
            L.marker(nowPoint, { icon: loiterIcon(color), interactive: false, keyboard: false, zIndexOffset: 400 }).addTo(group);
        }
        if (!loitering && detailed && pts.length) {
            const path = smoothPath([...pts, nowPoint]);
            if (path.length > 2 && distanceKm(pts[0], nowPoint) > 0.4) L.polyline(path, { color, weight: 2.5, opacity: isDarkTheme() ? 0.85 : 0.5, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(group);
        }
        if (detailed) {
            if (!loitering && Number.isFinite(motion.headingDeg) && t.fixes.length > 1) {
                const marks = Math.min(4, t.fixes.length - 1);
                for (let i = 1; i <= marks; i += 1) {
                    const p = t.fixes[Math.round(((t.fixes.length - 1) * i) / (marks + 1))];
                    L.circleMarker([p.lat, p.lon], { radius: 3.5, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 1, interactive: false }).addTo(group);
                }
            }
            const last = lastFixOf(t);
            if (last && Number.isFinite(last.uncertaintyKm)) L.circle([last.lat, last.lon], { radius: last.uncertaintyKm * 1000, stroke: false, fillColor: color, fillOpacity: 0.1, interactive: false }).addTo(group);
        }
        const forecast = loitering ? [] : isMissile && t.forecast ? clipForecast(t.forecast, nowPoint, capKm) : t.forecast;
        if (detailed && forecast && forecast.length > 1) {
            const line = forecast.map((p) => [p.lat, p.lon]);
            if (isMissile && dest && distanceKm(line[line.length - 1], dest) < capKm) line.push(dest);
            L.polyline(smoothPath(line), { color, weight: 1.6, opacity: isDarkTheme() ? 0.75 : 0.4, dashArray: '2 7', lineCap: 'round', interactive: false }).addTo(group);
            const ring = coneRing(forecast.map((p) => ({ ...p, radiusKm: p.radiusKm * 0.7 })), motion.headingDeg);
            if (ring.length) L.polygon(ring, { stroke: false, fillColor: color, fillOpacity: isDarkTheme() ? 0.14 : 0.08, interactive: false }).addTo(group);
            for (const tick of etaTicks(forecast).filter((p) => insideView([p.lat, p.lon]))) {
                L.circleMarker([tick.lat, tick.lon], { radius: 2.5, color, weight: 1, fillColor: '#fff', fillOpacity: 1, interactive: false }).bindTooltip(`+${tick.minutes} ${d.min}`, { permanent: true, direction: 'top', opacity: 0.9, className: 'kt-tip' }).addTo(group);
            }
            const entry = t.zone && t.zone.entry;
            if (entry && !t.zone.insideCity && insideView([entry.lat, entry.lon]) && distanceKm(nowPoint, [entry.lat, entry.lon]) <= capKm + 0.5) {
                const eta = Number.isFinite(t.zone.etaCityMin) ? ` · ${Math.round(t.zone.etaCityMin)} ${d.min}` : '';
                L.circleMarker([entry.lat, entry.lon], { radius: 5, color: '#fff', weight: 2, fillColor: color, fillOpacity: 1, interactive: false }).bindTooltip(`${d.entry}${eta}`, { permanent: true, direction: 'right', opacity: 0.9, className: 'kt-tip' }).addTo(group);
            }
        }
        const heading = loitering ? null : motion.headingDeg;
        const icon = trackIcon(t, heading, est.factor <= 0 ? 'kt-stale' : undefined);
        if (!insideView(nowPoint)) return;
        const marker = putMarker(t.id, nowPoint, icon, sigOf(t, heading, est.factor <= 0 ? 's' : ''), sel, ageOpacity(est.factor));
        markers.set(t.id, { marker, track: t });
    };

    const spawnBoom = (latlng) => {
        const marker = L.marker(latlng, { icon: L.divIcon({ className: 'kt-boom', iconSize: [28, 28], iconAnchor: [14, 14], html: '' }), interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(layers.fx);
        const el = marker.getElement();
        if (!el) return;
        const duration = (base, spread) => Math.round(base + (Math.random() * 2 - 1) * spread);
        const burst = document.createElement('div');
        burst.className = 'threat-explosion';
        const flashMs = duration(950, 150);
        const flash = document.createElement('span');
        flash.className = 'threat-explosion-flash';
        flash.style.transition = `transform ${flashMs}ms ease-in-out, opacity ${flashMs}ms ease-in-out`;
        burst.appendChild(flash);
        const pieces = [];
        let longest = 0;
        for (let i = 0; i < 9; i += 1) {
            const angle = (Math.PI * 2 * i) / 9 + (Math.random() - 0.5) * 0.7;
            const distance = 28 + Math.random() * 26;
            const size = 5 + Math.random() * 3.5;
            const ms = duration(1900, 250);
            longest = Math.max(longest, ms);
            const piece = document.createElement('span');
            piece.className = 'threat-debris';
            piece.style.width = `${size}px`;
            piece.style.height = `${size}px`;
            piece.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
            piece.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
            piece.style.setProperty('--rot', `${(Math.random() - 0.5) * 360}deg`);
            piece.style.transition = `transform ${ms}ms ease-in-out, opacity ${ms}ms ease-in-out`;
            burst.appendChild(piece);
            pieces.push(piece);
        }
        el.appendChild(burst);
        requestAnimationFrame(() =>
            requestAnimationFrame(() => {
                flash.classList.add('exploding');
                pieces.forEach((p) => p.classList.add('exploding'));
            }),
        );
        setTimeout(() => layers.fx.removeLayer(marker), Math.max(flashMs, longest) + 100);
    };

    const FEED_GAP_PX = 16;
    const FEED_MIN_PX = 120;
    const STACKED_LIST_PX = 190;
    const fitFeedHeight = () => {
        const list = feedBox.querySelector('.kt-feedlist');
        if (!list) return;
        const mapRect = container.getBoundingClientRect();
        const listTop = list.getBoundingClientRect().top - mapRect.top;
        let bottomLimit = mapRect.height - FEED_GAP_PX;
        const hint = container.querySelector('.leaflet-bottom.leaflet-right .threat-hint');
        if (hint && hint.offsetParent) bottomLimit = hint.getBoundingClientRect().top - mapRect.top - FEED_GAP_PX;
        const stacked = feedBox.getBoundingClientRect().width > mapRect.width * 0.6 || (mapRect.width < 720 && mapRect.width < mapRect.height * 0.95);
        if (stacked) bottomLimit = Math.min(bottomLimit, Math.max(mapRect.height - mapRect.width, listTop + STACKED_LIST_PX));
        const room = Math.max(FEED_MIN_PX, bottomLimit - listTop);
        list.style.maxHeight = `${Math.round(room)}px`;
    };
    const published = () => (state.data && Array.isArray(state.data.tracks) ? state.data.tracks : []);

    const renderBanners = () => {
        const warnings = (state.data && state.data.warnings) || [];
        const tracks = published();
        const notices = tracks.filter((t) => isAdvisory(t) && (t.sourceCount ?? 1) >= 2);
        const drawn = tracks.filter((t) => !isStrategic(t) && (isNoPlace(t) ? t.lifecycle === 'confirmed' && !t.doubt && edgeSide(t) !== null : isConfirmed(t)));
        const loose = tracks.filter((t) => !isStrategic(t) && isNoPlace(t) && t.lifecycle === 'confirmed' && !t.doubt && edgeSide(t) === null);
        const isMissile = (x) => x.type === 'ballistic' || x.type === 'missile';
        const missileOnMap = drawn.some(isMissile);
        const droneOnMap = drawn.some((t) => t.type === 'uav' || t.type === 'recon' || t.type === 'fpv');
        const missile = !missileOnMap && (warnings.some(isMissile) || notices.some(isMissile) || loose.some(isMissile));
        const drone = !droneOnMap && (warnings.some((w) => w.type === 'uav') || notices.some((t) => t.type === 'uav') || loose.some((t) => t.type === 'uav'));
        const missileKeys = () => {
            const known = new Set();
            for (const w of warnings) if (w.type === 'ballistic') known.add('ballistic');
            for (const t of [...notices, ...loose]) {
                if (!isMissile(t)) continue;
                const key = iconKeyOf(t);
                const specific = t.type === 'ballistic' || (t.category && t.category.model) || key === 'hyper' || key === 'ballistic';
                if (specific && ['cruise', 'ballistic', 'hyper'].includes(key)) known.add(key);
            }
            return known.size ? [...known] : ['cruise', 'ballistic', 'hyper'];
        };
        const badge = (keys, text, type) => {
            const icon = iconHtml(keys[0], 20).replace('<svg ', keys.length > 1 ? `<svg data-cycle="${keys.join(',')}" ` : '<svg ');
            return `<div class="kt-threat" data-warn="${type}">${icon}<span>${esc(text)}</span></div>`;
        };
        const html = (missile ? badge(missileKeys(), d.missileThreat, 'missile') : '') + (drone ? badge(['shahed'], d.droneThreat, 'drone') : '');
        if (alertsBox.innerHTML !== html) alertsBox.innerHTML = html;
        alertsBox.hidden = !html;
        requestAnimationFrame(placeTopBadges);
        return { missile, drone };
    };

    const renderFeed = (shownBadges) => {
        const feed = (state.data && state.data.feed) || [];
        const open = state.feedOpen;
        const fresh = feed.filter((n) => clockNow() - Date.parse(n.at) < FRESH_MS);
        const selTrack = state.selectedId ? published().find((x) => x.id === state.selectedId) : null;
        const selRef = selTrack && selTrack.ref ? selTrack.ref : null;
        let shown = open ? feed : fresh.slice(0, 3);
        if (!open && selRef) {
            const selRow = feed.find((n) => n.ref === selRef);
            if (selRow && !shown.includes(selRow)) shown = [selRow, ...shown].slice(0, 3);
        }
        const onMap = (n) => Boolean(n.ref) && [...markers.values()].some((e) => e.track && e.track.ref === n.ref);
        const warnPast = (n) => n.state === 'past' || shownBadges[n.warnType] === false;
        const stKey = (n) => (n.kind === 'warning' ? (warnPast(n) ? 'warnPast' : 'warnActive') : n.state || 'confirmed');
        const iconKeysFor = (n) => {
            if (n.kind !== 'warning') return [ICON_KEY_BY_CATEGORY[n.category] || 'unk'];
            if (n.warnType === 'drone') return ['shahed'];
            const byCarrier = n.launch ? carrierKeys(n.carriers) : [];
            if (byCarrier.length) return byCarrier;
            if (n.weapon === 'ballistic') return ['ballistic'];
            return n.warnType === 'missile' ? ['cruise', 'ballistic', 'hyper'] : ['cruise'];
        };
        const feedIcon = (n) => {
            const keys = iconKeysFor(n);
            const icon = iconHtml(keys[0], 22);
            return keys.length > 1 ? icon.replace('<svg ', `<svg data-cycle="${keys.join(',')}" `) : icon;
        };
        const row = (n) => {
            const go = onMap(n);
            const cls = ['kt-over', go ? 'kt-go' : '', n.id === state.hlId ? 'kt-hl' : '', selRef && n.ref === selRef ? 'kt-sel' : ''].filter(Boolean).join(' ');
            const sources = Number.isFinite(n.sources) ? ` · ${esc(d.src(n.sources))}` : '';
            return `<div class="${cls}" data-nid="${esc(n.id)}"${go ? ` data-ref="${esc(n.ref)}"` : ''}>${feedIcon(n)}<div class="kt-ot">${esc(feedSentence(n))}</div><div class="kt-oside"><span class="kt-otime">${esc(timeOf(n.at))}${sources}</span><span class="kt-st ${esc(stKey(n))}">${esc(d.st[stKey(n)] || '')}</span></div></div>`;
        };
        const body = shown.length ? shown.map(row).join('') : `<div class="kt-over kt-none"><div class="kt-ot">${esc(d.none)}</div></div>`;
        const idle = !feed.length && !state.feedOff && state.source === 'primary' ? `<div class="kt-feedbox"><div class="kt-feedhead kt-feedidle"><span>${esc(d.idle)}</span></div></div>` : '';
        const html = feed.length && !state.feedOff ? `<div class="kt-feedbox"><button type="button" class="kt-feedhead" data-feed-toggle aria-expanded="${open}"><span>${esc(d.head(feed.length))}</span><span>${open ? d.collapse : d.expand}</span></button><div class="kt-feedlist">${body}</div></div>` : idle;
        feedBox.className = `kt-threats tr${isDarkTheme() ? ' dark' : ''}`;
        feedBox.hidden = !html;
        if (state.feedHtml === html) {
            fitFeedHeight();
            return;
        }
        const oldList = feedBox.querySelector('.kt-feedlist');
        let anchor = null;
        if (oldList && oldList.scrollTop > 0) {
            const top = oldList.getBoundingClientRect().top;
            const first = [...oldList.querySelectorAll('[data-nid]')].find((r) => r.getBoundingClientRect().bottom > top + 1);
            if (first) anchor = { id: first.dataset.nid, offset: first.getBoundingClientRect().top - top };
        }
        state.feedHtml = html;
        feedBox.innerHTML = html;
        fitFeedHeight();
        const list = feedBox.querySelector('.kt-feedlist');
        if (list && anchor) {
            const same = [...list.querySelectorAll('[data-nid]')].find((r) => r.dataset.nid === anchor.id);
            if (same) list.scrollTop += same.getBoundingClientRect().top - list.getBoundingClientRect().top - anchor.offset;
        }
    };

    const renderInfoCard = () => {
        const t = state.selectedId ? published().find((x) => x.id === state.selectedId) : null;
        if (!t) {
            infoBox.hidden = true;
            return;
        }
        const nowMs = clockNow();
        const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString(d.locale, { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' }) : null);
        const ago = (iso) => {
            const sec = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 1000));
            return `${sec < 90 ? `${sec} ${d.sec}` : `${Math.round(sec / 60)} ${d.min}`} ${d.ago}`;
        };
        const raionName = (name) => (lang === 'uk' ? name : `${translit(String(name).replace(/\sрайон$/i, ''))} District`);
        const m = t.motion || {};
        const z = t.zone || {};
        const cat = t.category || {};
        const status = !t.doubt && (t.lifecycle === 'confirmed' || t.confirmedAt) ? 'confirmed' : 'doubtful';
        const rows = [];
        const row = (key, value) => {
            if (value !== null && value !== undefined && value !== '') rows.push(`<div class="kt-ir"><b>${esc(d.labels[key])}:</b>${esc(value)}</div>`);
        };
        row('type', cat.model || null);
        row('count', t.count > 1 ? `×${t.count}` : null);
        row('place', isNoPlace(t) ? d.unspecified : feedPlace({ locality: t.locality, district: t.district, region: t.region }));
        const last = lastFixOf(t);
        if (last) {
            const est = estimateOf(t, nowMs);
            if (est && est.factor <= 0) row('position', d.stale(Math.round((nowMs - Date.parse(last.t)) / 60000)));
        }
        row('precision', Number.isFinite(t.uncertaintyKm) && !isNoPlace(t) ? `±${t.uncertaintyKm} ${d.km} (${d.quality[t.positionQuality] || d.quality.none})` : null);
        const altitude = t.altitudeM ? `${t.altitudeM} ${d.m}` : t.altitudeLevel ? d.altLevel[t.altitudeLevel] : '';
        row('altitude', altitude ? altitude + (t.altitudeTrend && d.altTrend[t.altitudeTrend] ? ` · ${d.altTrend[t.altitudeTrend]}` : '') : null);
        row('heading', Number.isFinite(m.headingDeg) ? `${Math.round(m.headingDeg)}° ${d.sides[Math.round(m.headingDeg / 45) % 8]}${m.headingSource && d.headingSource[m.headingSource] ? ` · ${d.headingSource[m.headingSource]}` : ''}` : null);
        row('speed', Number.isFinite(m.speedKmh) ? `${Math.round(m.speedKmh)} ${d.kmh} · ${d.speedBasis[m.speedBasis] || ''}` : null);
        row('motion', d.motionLabel[m.state] || null);
        row('moved', Number.isFinite(m.displacementKm) && m.displacementKm > 0.2 ? `${Math.round(m.displacementKm * 10) / 10} ${d.km}` : null);
        row('eta', z.insideCity ? d.inside : Number.isFinite(z.etaCityMin) ? `${Math.round(z.etaCityMin)} ${d.min}` : null);
        row('raions', z.raions && z.raions.length ? z.raions.slice(0, 5).map((r) => `${raionName(r.name)} ${Math.round(r.etaMin)} ${d.min}`).join(' › ') : null);
        row('closest', Number.isFinite(z.closestApproachKm) && z.closestApproachKm < 30 ? `${z.closestApproachKm} ${d.km}${Number.isFinite(z.closestAtMin) ? ` · ${Math.round(z.closestAtMin)} ${d.min}` : ''}` : null);
        row('origin', t.origin ? (lang === 'uk' ? `з ${t.origin}` : translit(String(t.origin))) : null);
        row('sources', Number.isFinite(t.independentSources) ? String(t.independentSources) : Number.isFinite(t.sourceCount) ? String(t.sourceCount) : null);
        row('status', d.status[status] + (t.doubt && Number.isFinite(t.doubt.quietMinutes) ? ` · ${d.doubtQuiet(t.doubt.quietMinutes)}` : ''));
        row('seen', clock(t.createdAt));
        row('confirmed', clock(t.confirmedAt));
        row('updated', t.updatedAt ? ago(t.updatedAt) : null);
        const name = (cat.key && d.cat[cat.key]) || d.cat.unknown;
        infoBox.className = `kt-info${isDarkTheme() ? ' dark' : ''}`;
        infoBox.innerHTML = `<button type="button" class="kt-close" data-close aria-label="${esc(d.close)}" title="${esc(d.close)}">×</button><h4>${iconHtml(iconKeyOf(t), 20)}<span>${esc(name)}</span></h4>${rows.join('')}`;
        infoBox.hidden = false;
    };

    const renderReserve = () => {
        const show = state.active && state.source === 'reserve' && Boolean(state.data && state.data.updatedAt !== undefined);
        reserveBox.textContent = d.reserve;
        reserveBox.className = `kt-reserve${isDarkTheme() ? ' dark' : ''}`;
        reserveBox.hidden = !show;
        if (show) requestAnimationFrame(placeTopBadges);
    };

    const clearAll = () => {
        layers.tracks.clearLayers();
        layers.marks.clearLayers();
        layers.fx.clearLayers();
        persistMarks.clear();
        markers = new Map();
        alertsBox.hidden = true;
        feedBox.hidden = true;
        infoBox.hidden = true;
        state.feedHtml = null;
    };

    const TOP_BADGE_GAP_PX = 8;
    const placeTopBadges = () => {
        const shown = [reserveBox, alertsBox].filter((el) => !el.hidden);
        if (!shown.length) return;
        const box = container.getBoundingClientRect();
        const controls = container.querySelector('.leaflet-top.leaflet-left');
        const leftEdge = controls ? controls.getBoundingClientRect().right - box.left : 0;
        const panels = [document.getElementById('statusBar'), feedBox].filter((el) => el && !el.hidden && el.offsetWidth).map((el) => el.getBoundingClientRect());
        const rightEdge = panels.length ? Math.min(...panels.map((r) => r.left)) - box.left : box.width;
        const widest = Math.max(...shown.map((el) => el.offsetWidth));
        const besidePanels = rightEdge - leftEdge >= widest + TOP_BADGE_GAP_PX * 2;
        const centerX = besidePanels ? (leftEdge + rightEdge) / 2 : (leftEdge + box.width) / 2;
        let top = besidePanels || !panels.length ? 10 : Math.max(...panels.map((r) => r.bottom)) - box.top + TOP_BADGE_GAP_PX;
        for (const el of shown) {
            el.style.left = `${Math.round(centerX)}px`;
            el.style.top = `${Math.round(top)}px`;
            top += el.offsetHeight + 4;
        }
    };
    if (window.ResizeObserver) {
        const observer = new ResizeObserver(() => placeTopBadges());
        [feedBox, alertsBox, reserveBox].forEach((el) => observer.observe(el));
        const statusBar = document.getElementById('statusBar');
        if (statusBar) observer.observe(statusBar);
    }

    const render = () => {
        renderReserve();
        if (!state.active || state.source !== 'primary' || state.hidden) {
            clearAll();
            publishLegend();
            return;
        }
        const now = clockNow();
        const previous = markers;
        layers.tracks.clearLayers();
        markers = new Map();
        usedMarks = new Set();
        looseIndex = 0;
        const drawable = (t) => (isNoPlace(t) ? t.lifecycle === 'confirmed' && !t.doubt : isConfirmed(t));
        for (const t of clusterTracks(published().filter(drawable), now)) drawTrack(t, now);
        for (const [id, rec] of [...persistMarks]) {
            if (usedMarks.has(id)) continue;
            layers.marks.removeLayer(rec.marker);
            persistMarks.delete(id);
        }
        const lost = new Set((state.data && state.data.lostIds) || []);
        const present = new Set(published().map((t) => t.id));
        for (const [id, entry] of previous) {
            if (present.has(id) || markers.has(id) || !lost.has(id) || (entry.track && isNoPlace(entry.track))) continue;
            spawnBoom(entry.marker.getLatLng());
        }
        if (((state.data && state.data.warnings) || []).some((x) => x.circle)) {
            L.polygon(KYIV_OUTLINE, { color: '#d97706', weight: 2.5, opacity: 0.9, dashArray: '8 6', fill: false, interactive: false }).addTo(layers.tracks);
        }
        const badges = renderBanners();
        renderFeed(badges);
        onFeedLayout();
        renderInfoCard();
        publishLegend();
        const visible = (t) => !isStrategic(t) && (drawable(t) || (isAdvisory(t) && (t.sourceCount ?? 1) >= 2));
        onCountChange(published().filter(visible).length, state.data && Number.isFinite(state.data.peakToday) ? state.data.peakToday : null);
    };

    const tick = () => {
        if (!state.active || state.source !== 'primary' || state.hidden) return;
        const now = clockNow();
        for (const { marker, track, fixed } of markers.values()) {
            if (fixed) continue;
            const est = estimateOf(track, now);
            if (!est) continue;
            const el = marker.getElement();
            if (el) el.style.visibility = insideView([est.lat, est.lon]) ? '' : 'hidden';
            marker.setLatLng([est.lat, est.lon]);
            marker.setOpacity(ageOpacity(est.factor));
            if (el) el.classList.toggle('kt-stale', est.factor <= 0);
        }
    };

    const CENTER_FROM_ZOOM_STEP = 0.3;
    const PANEL_GAP_PX = 16;
    let balanced = false;
    const centerOnSelected = () => {
        const entry = state.selectedId ? markers.get(state.selectedId) : null;
        if (!entry) return;
        const atBase = map.getZoom() < map.getMinZoom() + CENTER_FROM_ZOOM_STEP;
        const size = map.getSize();
        const box = container.getBoundingClientRect();
        const infoRect = infoBox.hidden ? null : infoBox.getBoundingClientRect();
        const infoBottom = Boolean(infoRect && infoRect.width > size.x * 0.6 && infoRect.bottom > box.top + size.y * 0.6);
        const infoLeft = Boolean(infoRect && !infoBottom && infoRect.left - box.left < 80);
        const infoRight = Boolean(infoRect && !infoBottom && !infoLeft && box.right - infoRect.right < 80);
        const left = infoLeft ? infoRect.right - box.left + PANEL_GAP_PX : 0;
        const feedRect = feedBox.hidden ? null : feedBox.getBoundingClientRect();
        const feedWide = Boolean(feedRect && feedRect.width > size.x * 0.6);
        const feedRight = feedRect && feedRect.width && !feedWide ? feedRect.left - box.left - PANEL_GAP_PX : size.x;
        const right = infoRight ? Math.min(feedRight, infoRect.left - box.left - PANEL_GAP_PX) : feedRight;
        const targetX = right > left ? (left + right) / 2 : size.x / 2;
        const top = feedWide ? feedRect.bottom - box.top + PANEL_GAP_PX : 0;
        const bottom = infoBottom ? infoRect.top - box.top - PANEL_GAP_PX : size.y;
        const targetY = bottom > top ? (top + bottom) / 2 : size.y / 2;
        if (atBase && infoBottom) {
            const point = map.latLngToContainerPoint(entry.marker.getLatLng());
            map.setMaxBounds(null);
            map.panBy([0, point.y - targetY], { animate: true });
            balanced = true;
            return;
        }
        if (atBase) {
            const circle = map.latLngToContainerPoint(viewCenter);
            map.setMaxBounds(null);
            map.panBy([circle.x - targetX, 0], { animate: true });
            balanced = true;
            return;
        }
        const point = map.latLngToContainerPoint(entry.marker.getLatLng());
        map.panBy([point.x - targetX, point.y - targetY], { animate: true });
    };
    const restoreBase = () => {
        if (!balanced) return;
        balanced = false;
        if (map.getZoom() < map.getMinZoom() + CENTER_FROM_ZOOM_STEP) refitBase();
    };

    const select = (id) => {
        state.selectedId = id;
        state.feedHtml = null;
        render();
        if (id) requestAnimationFrame(centerOnSelected);
        else restoreBase();
    };

    const setData = (data) => {
        state.data = data || null;
        const source = data && data.source === 'primary' ? 'primary' : 'reserve';
        if (source !== state.source) {
            state.source = source;
            onSourceChange(source);
        }
        if (state.selectedId && !published().some((t) => t.id === state.selectedId)) {
            state.selectedId = null;
            restoreBase();
        }
        render();
    };

    const setFeedOpen = (open) => {
        state.feedOpen = open;
        try {
            localStorage.setItem(FEED_STORE, open ? '1' : '0');
        } catch (error) {
            state.feedOpen = Boolean(open);
        }
        state.feedHtml = null;
        render();
    };
    window.addEventListener('alert-hint-toggled', (event) => {
        if (event.detail && event.detail.expanded && state.feedOpen) setFeedOpen(false);
    });
    infoBox.addEventListener('click', (event) => {
        if (event.target.closest('[data-close]')) select(null);
    });
    feedBox.addEventListener('click', (event) => {
        const goRow = event.target.closest('[data-ref]');
        if (goRow) {
            const entry = [...markers.values()].find((e) => e.track && e.track.ref === goRow.dataset.ref);
            if (entry) select(entry.track.id);
            return;
        }
        if (event.target.closest('[data-feed-toggle]')) {
            setFeedOpen(!state.feedOpen);
            window.dispatchEvent(new CustomEvent('alert-feed-toggled', { detail: { expanded: state.feedOpen } }));
        }
    });
    alertsBox.addEventListener('click', (event) => {
        const plaque = event.target.closest('.kt-threat[data-warn]');
        if (!plaque) return;
        const type = plaque.dataset.warn;
        const cats = type === 'missile' ? ['cruise_missile', 'hypersonic', 'ballistic', 'missile_other'] : ['shahed', 'jet_shahed', 'decoy', 'loitering', 'recon_drone', 'fpv'];
        const feed = (state.data && state.data.feed) || [];
        const row = feed.find((n) => n.kind === 'warning' && n.warnType === type && n.state === 'active') || feed.find((n) => n.kind === 'active' && cats.includes(n.category));
        if (!row) return;
        state.hlId = row.id;
        state.feedOpen = true;
        state.feedHtml = null;
        render();
        setTimeout(() => {
            if (state.hlId !== row.id) return;
            state.hlId = null;
            state.feedHtml = null;
            render();
        }, 4200);
    });
    map.on('click', () => {
        if (state.active && state.selectedId) select(null);
    });
    map.on('resize', () => {
        if (state.active) fitFeedHeight();
        placeTopBadges();
    });
    window.addEventListener('resize', () => {
        if (state.active) fitFeedHeight();
    });
    map.on('zoomstart', () => container.classList.add('kt-nomove'));
    map.on('zoomend', () => setTimeout(() => container.classList.remove('kt-nomove'), 50));
    map.on('moveend', () => {
        if (state.active && state.source === 'primary') {
            state.feedHtml = null;
            renderFeed(renderBanners());
        }
    });

    setInterval(() => {
        [...alertsBox.querySelectorAll('svg[data-cycle]'), ...feedBox.querySelectorAll('svg[data-cycle]')].forEach((cycle) => {
            const keys = cycle.dataset.cycle.split(',');
            const use = cycle.querySelector('use');
            if (!use) return;
            const current = (use.getAttribute('href') || '').split('-').pop();
            const next = keys[(keys.indexOf(current) + 1) % keys.length];
            use.setAttribute('href', `#kti-${themeName()}-${next}`);
        });
    }, 1600);
    setInterval(tick, TICK_MS);

    const setKyivMode = (active) => {
        state.active = active;
        if (active) {
            layers.tracks.addTo(map);
            layers.marks.addTo(map);
            layers.fx.addTo(map);
        } else {
            map.removeLayer(layers.tracks);
            map.removeLayer(layers.marks);
            map.removeLayer(layers.fx);
            state.selectedId = null;
        }
        render();
    };

    let lastLegend = null;
    const legendHtml = () => {
        if (!state.active || state.source !== 'primary' || state.hidden) return null;
        const view = map.getBounds();
        const shown = [...markers.values()].filter((e) => e.track && view.contains(e.marker.getLatLng())).map((e) => e.track);
        if (!shown.length) return `<div class="legend-title">${esc(d.legendTitle)}</div><div class="kt-legend-row kt-legend-empty">${esc(d.legendEmpty)}</div>`;
        ensureIconDefs();
        const keys = new Set(shown.filter((t) => !isNoPlace(t)).map(iconKeyOf));
        const items = LEGEND_KEYS.filter((key) => keys.has(key)).map((key) => `<div class="kt-legend-row">${iconHtml(key, 18)}<span>${esc(d.legend[key])}</span></div>`).join('');
        const noteRows = (pick, text) =>
            LEGEND_KEYS.filter((key) => shown.some((t) => isNoPlace(t) && pick(t) && iconKeyOf(t) === key))
                .map((key) => `<div class="kt-legend-row kt-legend-note">${iconHtml(key, 18, 'opacity: 0.6')}<span>${esc(d.legend[key])} · ${esc(text)}</span></div>`)
                .join('');
        const note = noteRows((t) => edgeSide(t) !== null, d.legendEdge) + noteRows((t) => edgeSide(t) === null, d.legendLoose);
        return `<div class="legend-title">${esc(d.legendTitle)}</div>${items}${note}`;
    };
    const publishLegend = () => {
        onPlacelessChange(state.active && state.source === 'primary' && !state.hidden ? [...markers.values()].filter((e) => e.fixed && !map.getBounds().contains(e.marker.getLatLng())).length : 0);
        const html = legendHtml();
        if (html === lastLegend) return;
        lastLegend = html;
        onLegendChange(html);
    };

    map.on('moveend', publishLegend);
    if (window.alertServerLiveMap.getKyivTracks) window.alertServerLiveMap.getKyivTracks().then(setData).catch(() => setData(null));
    if (window.alertServerLiveMap.onKyivTracksUpdated) window.alertServerLiveMap.onKyivTracksUpdated(setData);

    return {
        setKyivMode,
        isPrimary: () => state.source !== 'reserve',
        rebalance: () => {
            if (state.active && state.selectedId) centerOnSelected();
        },
        setFeedVisible: (value) => {
            state.feedOff = !value;
            state.feedHtml = null;
            render();
        },
        setHidden: (value) => {
            state.hidden = Boolean(value);
            state.feedHtml = null;
            render();
        },
        legendHtml,
        setData,
    };
}

export { startKyivThreatsLayer, ensureIconDefs, themeName };
