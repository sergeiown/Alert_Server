// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { parseChannel } = require('./authorityParse');

const TWELVE = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'];
const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const DAY_MS = 24 * 60 * 60 * 1000;
const NOT_OFF = /^(-|не вимика\S*|вимкнень немає|електроенергія є|відключень немає)$/i;

const kyivDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' });
const dateKey = (ms) => kyivDay.format(new Date(ms));
const plainDate = (day, month, year) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

function dateFromDigits(text) {
    const match = /(\d{2})\.(\d{2})\.(\d{4})/.exec(text);
    return match ? plainDate(match[1], match[2], match[3]) : null;
}

function dateFromWords(text, now) {
    const match = new RegExp(`(\\d{1,2})\\s+(${MONTHS.join('|')})`, 'i').exec(text);
    if (!match) return null;
    const month = MONTHS.indexOf(match[2].toLowerCase()) + 1;
    const year = Number(dateKey(now).slice(0, 4));
    return [year - 1, year, year + 1]
        .map((y) => plainDate(match[1], month, y))
        .sort((a, b) => Math.abs(Date.parse(a) - now) - Math.abs(Date.parse(b) - now))[0];
}

function kyivStamp(date, time) {
    const guess = Date.parse(`${date}T${time.padStart(5, '0')}:00Z`);
    const shown = new Date(guess).toLocaleString('sv-SE', { timeZone: 'Europe/Kyiv' }).replace(' ', 'T');
    return guess - (Date.parse(`${shown}Z`) - guess);
}

function toText(html) {
    return String(html || '')
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
        .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;|\u00a0/g, ' ')
        .replace(/&quot;|&laquo;|&raquo;|&#171;|&#187;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/[ \t]+/g, ' ');
}

function joinIntervals(intervals) {
    const joined = [];
    [...intervals].sort((a, b) => a[0] - b[0]).forEach(([from, to, kind]) => {
        const last = joined[joined.length - 1];
        if (last && last[2] === kind && from <= last[1]) last[1] = Math.max(last[1], to);
        else joined.push([from, to, kind]);
    });
    return joined;
}

function parseHours(raw) {
    const text = raw.trim().replace(/[.;,\s]+$/, '').trim();
    if (NOT_OFF.test(text)) return [];
    const list = text.replace(/^електроенергії немає\s*/i, '').replace(/(?:з\s+)?(\d{1,2}:\d{2})\s+до\s+(\d{1,2}:\d{2})/gi, '$1-$2');
    const intervals = [];
    const rest = list.replace(/(\d{1,2})(?::(\d{2}))?\s*[-–—]\s*(\d{1,2})(?::(\d{2}))?/g, (whole, h1, m1, h2, m2) => {
        const from = Number(h1) * 60 + Number(m1 || 0);
        const to = Number(h2) * 60 + Number(m2 || 0) || 24 * 60;
        intervals.push([from, to, 'off']);
        return '';
    });
    const valid = intervals.length && !/[^\s,;]/.test(rest) && intervals.every(([from, to]) => from < to && to <= 24 * 60);
    return valid ? joinIntervals(intervals) : null;
}

function readQueueLines(text, names = TWELVE) {
    const found = {};
    text.split('\n').forEach((line) => {
        const match = /^\s*(?:черга|підчерга|група)?\s*(\d)\.(\d)\s*(?:[.:–—-]\s+|\s+|:|$)(.*)$/i.exec(line.trim());
        if (!match) return;
        const name = `${match[1]}.${match[2]}`;
        if (!names.includes(name)) return;
        found[name] = name in found ? null : parseHours(match[3]);
    });
    return found;
}

function fillQueues(found, missing) {
    return Object.fromEntries(TWELVE.map((name) => [name, name in found ? found[name] : missing]));
}

function newestPerDay(days) {
    const byDate = new Map();
    days.filter((day) => day && day.date).forEach((day) => {
        const existing = byDate.get(day.date);
        if (!existing || (day.updatedAt || 0) >= (existing.updatedAt || 0)) byDate.set(day.date, day);
    });
    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

const HOUR_CODES = {
    yes: [null, null],
    no: ['off', 'off'],
    first: ['off', null],
    second: [null, 'off'],
    maybe: ['maybe', 'maybe'],
    mfirst: ['maybe', null],
    msecond: [null, 'maybe'],
};

function dtekQueue(hours) {
    const intervals = [];
    for (let hour = 1; hour <= 24; hour += 1) {
        const halves = HOUR_CODES[hours[hour]];
        if (!halves) return null;
        halves.forEach((kind, half) => {
            const from = (hour - 1) * 60 + half * 30;
            if (kind) intervals.push([from, from + 30, kind]);
        });
    }
    return joinIntervals(intervals);
}

function dtekEmergency(text) {
    const clean = toText(text).replace(/\s+/g, ' ').trim();
    if (!/(екстрен|аварійн)\S*\s+(відключен|вимкнен)/i.test(clean) || /скасован|завершен/i.test(clean)) return null;
    return { text: clean.slice(0, 400), partial: /(^|\s)(м\.|місті|район\S*|громад\S*|області)(\s|$)/i.test(clean) };
}

function parseDtek(file) {
    const fact = file && file.fact;
    if (!fact || !fact.data || typeof fact.data !== 'object') throw new Error('unexpected DTEK shape');
    const update = /(\d{2}\.\d{2}\.\d{4})\s+(\d{2}:\d{2})/.exec(fact.update || '');
    const updatedAt = update ? kyivStamp(dateFromDigits(update[1]), update[2]) : null;
    const days = Object.entries(fact.data).map(([unix, groups]) => {
        const queues = {};
        Object.entries(groups).forEach(([key, hours]) => {
            const match = /^GPV(\d{1,2}\.\d)$/.exec(key);
            if (match) queues[match[1]] = dtekQueue(hours);
        });
        if (!Object.keys(queues).length) throw new Error('DTEK day without queues');
        return { date: dateKey(Number(unix) * 1000), updatedAt, queues };
    });
    return { days, emergency: dtekEmergency(file.attention && file.attention.text) };
}

function parseLvivItem(html) {
    const text = toText(html);
    if (!text.trim()) return null;
    const date = dateFromDigits(text);
    const stamp = /станом на (\d{1,2}:\d{2}) (\d{2}\.\d{2}\.\d{4})/i.exec(text);
    const found = readQueueLines(text);
    if (!date || !Object.keys(found).length) throw new Error('unexpected Lviv text');
    return { date, updatedAt: stamp ? kyivStamp(dateFromDigits(stamp[2]), stamp[1]) : null, queues: fillQueues(found, null) };
}

function parseLviv(items) {
    return { days: newestPerDay(items.map((item) => parseLvivItem(item && item.rawHtml))), emergency: null };
}

const MYKOLAIV_TYPES = { OFF: 'off', SURE_OFF: 'off', PROBABLY_OFF: 'maybe', POSSIBLE_OUTAGE: 'maybe', ENABLE: null };
const MYKOLAIV_WEIGHT = { off: 2, maybe: 1 };

function parseMykolaiv(names, active) {
    if (!Array.isArray(names) || !Array.isArray(active)) throw new Error('unexpected Mykolaiv shape');
    const nameById = new Map(names.filter((queue) => TWELVE.includes(queue.name)).map((queue) => [queue.id, queue.name]));
    if (nameById.size !== TWELVE.length) throw new Error('unexpected Mykolaiv queues');
    const days = active.map((schedule) => {
        const cells = Object.fromEntries(TWELVE.map((name) => [name, Array(48).fill(null)]));
        const unreadable = new Set();
        let updatedAt = 0;
        schedule.series.forEach((cell) => {
            const name = nameById.get(cell.outage_queue_id);
            const slot = cell.time_series_id - 1;
            if (!name || !(slot >= 0 && slot < 48)) return;
            if (!(cell.type in MYKOLAIV_TYPES)) unreadable.add(name);
            const kind = MYKOLAIV_TYPES[cell.type];
            if (kind && (MYKOLAIV_WEIGHT[kind] || 0) > (MYKOLAIV_WEIGHT[cells[name][slot]] || 0)) cells[name][slot] = kind;
            updatedAt = Math.max(updatedAt, Date.parse(cell.updated_at) || 0);
        });
        const queues = Object.fromEntries(TWELVE.map((name) => [name, unreadable.has(name) ? null : joinIntervals(cells[name].map((kind, slot) => [slot * 30, slot * 30 + 30, kind]).filter(([, , kind]) => kind))]));
        return { date: dateKey(Date.parse(schedule.from) + DAY_MS / 2), updatedAt: updatedAt || null, queues };
    });
    return { days: newestPerDay(days), emergency: null };
}

function parseCherkasy(posts, now) {
    const days = posts.map(({ title, publishedAt, content }) => {
        const text = toText(content);
        const found = readQueueLines(text);
        const [date, time] = String(publishedAt).split('T');
        const queues = Object.keys(found).length ? fillQueues(found, []) : null;
        if (!queues) throw new Error('Cherkasy post without queues');
        return { date: dateFromWords(title, now), updatedAt: kyivStamp(date, time.slice(0, 5)), queues };
    });
    return { days: newestPerDay(days), emergency: null };
}

const isCherkasySchedule = (title) => /ГПВ/.test(title) && !/ГОП/.test(title) && /\d/.test(title);

function parseRivne(html, now) {
    const stamp = /Оновлено:\s*(\d{2}\.\d{2}\.\d{4})\s+(\d{1,2}:\d{2})/.exec(toText(html));
    const updatedAt = stamp ? kyivStamp(dateFromDigits(stamp[1]), stamp[2]) : null;
    const rows = [...String(html).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((cell) => toText(cell[1]).trim()));
    const header = rows.find((cells) => cells.includes('1.1') && cells.includes('6.2'));
    if (!header) throw new Error('unexpected Rivne table');
    const names = header.filter((cell) => TWELVE.includes(cell));
    const days = rows
        .filter((cells) => cells.length === names.length + 1 && /^\d{2}\.\d{2}\.\d{4}$/.test(cells[0]))
        .filter((cells) => !cells.slice(1).every((cell) => /очікується/i.test(cell)))
        .map((cells) => ({ date: dateFromDigits(cells[0]), updatedAt, queues: Object.fromEntries(names.map((name, index) => [name, parseHours(cells[index + 1].split('\n').join(','))])) }));
    if (!stamp || now - updatedAt > 3 * DAY_MS) throw new Error('Rivne page is not updated');
    return { days: newestPerDay(days), emergency: null };
}

const khmelnytskyiLinks = (html) => [...String(html).matchAll(/<div class="heading">\s*<a href="(\/post\/[\w.-]+)">([^<]*)<\/a>/g)].filter(([, , title]) => /ГПВ|погодинн/i.test(title) && /\d/.test(title)).map(([, href, title]) => ({ href, title }));

function parseKhmelnytskyi(posts, now) {
    const days = posts.map(({ title, html }) => {
        const text = toText(html);
        const found = readQueueLines(text);
        if (!Object.keys(found).length) throw new Error('Khmelnytskyi post without queues');
        return { date: dateFromWords(title, now), updatedAt: null, queues: fillQueues(found, []) };
    });
    return { days: newestPerDay(days), emergency: null };
}

function telegramPosts(html) {
    const posts = String(html).split('tgme_widget_message_wrap').slice(1).map((block) => {
        const text = /tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/.exec(block);
        const time = [...block.matchAll(/<time datetime="([^"]+)"/g)].pop();
        return text && time ? { text: toText(text[1]), at: Date.parse(time[1]) } : null;
    });
    const readable = posts.filter(Boolean);
    if (!readable.length) throw new Error('no posts on the channel page');
    return readable;
}

function parseTelegram(html, readDate, missing, now) {
    const posts = telegramPosts(html);
    const days = [];
    let emergency = null;
    let undatedAt = 0;
    posts.forEach(({ text, at }) => {
        const found = readQueueLines(text);
        const forecastOnly = /попередній прогноз|прогнозовано/i.test(text);
        const date = readDate(text, at);
        if (Object.keys(found).length >= 1 && /погодинн/i.test(text) && !forecastOnly) {
            if (date) days.push({ date, updatedAt: at, queues: fillQueues(found, missing) });
            else undatedAt = at;
            return;
        }
        if (date && /застосування графіка погодинних[^.]*скасовано/i.test(text)) {
            days.push({ date, updatedAt: at, queues: fillQueues({}, []) });
            return;
        }
        if (/ГПВ|погодинн/i.test(text) && /скасован|не діятим|не застосовуватим|припинен/i.test(text)) {
            const day = [...days].reverse().find((entry) => entry.date === (date || dateKey(at)));
            if (day) day.changed = true;
        }
        if (/(екстрен|аварійн)\S*\s+(відключен|вимкнен)/i.test(text)) emergency = /скасован|завершен|припинен/i.test(text) ? null : { text: text.replace(/\s+/g, ' ').trim().slice(0, 400), at, partial: true };
    });
    if (undatedAt && !days.some((day) => day.updatedAt > undatedAt)) throw new Error('newest schedule has no readable date');
    if (emergency && now - emergency.at > 12 * 60 * 60 * 1000) emergency = null;
    return { days: newestPerDay(days), emergency };
}

const parseKharkiv = (html, now) => parseTelegram(html, (text, at) => dateFromWords(text, at), null, now);
const parseKropyvnytskyi = (html, now) =>
    parseTelegram(
        html,
        (text) => {
            const match = /^\s*(?:На )?(\d{2}\.\d{2}\.\d{4})/.exec(text) || /Укренерго"?\s+(?:на\s+)?(\d{2}\.\d{2}\.\d{4})/.exec(text);
            return match ? dateFromDigits(match[1]) : null;
        },
        [],
        now
    );

const EMERGENCY_FULL_MS = DAY_MS;
const EMERGENCY_KEEP_MS = 1.5 * DAY_MS;
const NOT_LETTER = '(?![а-яіїєґ])';
const DTEK_AREAS = {
    31: { name: new RegExp(`Київ${NOT_LETTER}|Києв[іау]|столиц`, 'i'), part: /(?:Голосіївськ|Дарницьк|Деснянськ|Дніпровськ|Оболонськ|Печерськ|Подільськ|Святошинськ|Солом.?янськ|Шевченківськ)\S*(?:[^.!?\n]*)район|частин\S* (?:Києва|столиці|міста)/i },
    14: { name: /Київщин|Київськ\S+ област|(?:Білоцерківськ|Бориспільськ|Броварськ|Бучанськ|Вишгородськ|Обухівськ|Фастівськ)\S*/i, part: /район|частин/i },
    9: { name: new RegExp(`Дніпро${NOT_LETTER}|Дніпрі|Дніпропетровщ`, 'i'), part: /район|частин|міст[оіа]|Дніпрі|Дніпро(?![а-яіїєґ])/i },
    18: { name: /Одес|Одещин/i, part: /район|частин|Одес[аіи]/i },
};

const BLACKOUT = /(?:^|\s)область\s+(?:повністю\s+|майже\s+)?(?:залиш\S+\s+)?без світла|повн\S+\s+знеструмлен|блекаут/i;

function readDtekPost({ text, at }) {
    const sentences = text.split(/[\n.!?‼]+/).map((line) => line.trim()).filter(Boolean);
    const headline = sentences.find((line) => /[а-яіїєґ]{3}/i.test(line)) || '';
    const active = sentences.filter((line) => BLACKOUT.test(line) || /екстрен\S*\s+(?:відключен|вимкнен)/i.test(line) && /діють|діяти|запровадж|застосован|введен|трива/i.test(line) && !/скасов|якщо|під час екстрен|там, де/i.test(line));
    const over = /скасован|поверта\S+ до графік/i.test(headline) || sentences.some((line) => /(?:діють|працюють) графік\S+ відключ/i.test(line));
    if (!active.length && !over) return [];
    const scope = active.length ? [headline, ...active].join('. ') : headline;
    const everywhere = /по вс(?:ій|ьому)/i.test(scope);
    return Object.entries(DTEK_AREAS)
        .filter(([, { name }]) => name.test(scope))
        .map(([uid, { part }]) => ({ uid, at, active: active.length > 0, partial: over || (!everywhere && part.test(scope)), text: scope.slice(0, 400) }));
}

function parseDtekChannel(html) {
    const { title, posts } = parseChannel(html);
    if (!/ДТЕК/i.test(title) || !posts.length) throw new Error('unexpected DTEK channel page');
    return posts.flatMap(readDtekPost).sort((a, b) => a.at - b.at);
}

function dtekEmergencyAt(events, uid, now) {
    const last = events.filter((event) => event.uid === String(uid) && event.at <= now).pop();
    if (!last || !last.active || now - last.at > EMERGENCY_KEEP_MS) return null;
    return { text: last.text, at: last.at, partial: last.partial || now - last.at > EMERGENCY_FULL_MS };
}

function nearDays(days, now) {
    const wanted = [dateKey(now), dateKey(now + DAY_MS)];
    return days.filter((day) => wanted.includes(day.date));
}

module.exports = {
    TWELVE,
    parseHours,
    parseDtek,
    readDtekPost,
    parseDtekChannel,
    dtekEmergencyAt,
    parseLviv,
    parseLvivItem,
    parseMykolaiv,
    parseCherkasy,
    isCherkasySchedule,
    parseRivne,
    khmelnytskyiLinks,
    parseKhmelnytskyi,
    parseKharkiv,
    parseKropyvnytskyi,
    dateFromWords,
    dateKey,
    nearDays,
};
