// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const parse = require('../src/outageParse');
const { createOutages, getResponse, REGIONS, LIMITED } = require('../src/outages');

const NOW = Date.parse('2026-12-27T18:00:00+02:00');
const day = (result, date) => result.days.find((entry) => entry.date === date);

assert.deepStrictEqual(parse.parseHours('16:00 - 18:00, 20-24'), [[960, 1080, 'off'], [1200, 1440, 'off']]);
assert.deepStrictEqual(parse.parseHours('20:30-00:00.'), [[1230, 1440, 'off']]);
assert.deepStrictEqual(parse.parseHours('08:00-10:00, 10:00-12:00'), [[480, 720, 'off']]);
assert.deepStrictEqual(parse.parseHours('-'), []);
assert.deepStrictEqual(parse.parseHours('не вимикається'), []);
['', '17:00:20:30', '18-18', '22:00-06:00', '10:00-25:00', 'уточнюється', '10:00-12:00 крім лікарень'].forEach((text) => assert.strictEqual(parse.parseHours(text), null, text));

const hours = (changes) => Object.fromEntries(Array.from({ length: 24 }, (item, index) => [String(index + 1), changes[index + 1] || 'yes']));
const midnight = Date.parse('2026-12-27T00:00:00+02:00') / 1000;
const dtekFile = (text, groups) => ({ fact: { update: '27.12.2026 16:15', data: { [midnight]: groups } }, attention: { text } });
const dtek = parse.parseDtek(dtekFile('', { 'GPV1.1': hours({ 1: 'no', 2: 'first', 9: 'second', 10: 'maybe' }), 'GPV2.1': hours({ 3: 'surprise' }) }));
assert.deepStrictEqual(day(dtek, '2026-12-27').queues, { '1.1': [[0, 90, 'off'], [510, 540, 'off'], [540, 600, 'maybe']], '2.1': null });
assert.strictEqual(dtek.days[0].updatedAt, Date.parse('2026-12-27T16:15:00+02:00'));
assert.strictEqual(dtek.emergency, null);
const group = { 'GPV1.1': hours({}) };
assert.strictEqual(parse.parseDtek(dtekFile('Застосовано екстрені відключення', group)).emergency.partial, false);
assert.strictEqual(parse.parseDtek(dtekFile('Аварійні відключення у м. Вишневе', group)).emergency.partial, true);
assert.strictEqual(parse.parseDtek(dtekFile('Триватимуть технічні роботи', group)).emergency, null);
assert.throws(() => parse.parseDtek({ fact: {} }));

const HOUR = 60 * 60 * 1000;
const dtekPost = (text, hoursAgo) => parse.readDtekPost({ text, at: NOW - hoursAgo * HOUR });
const areas = (text) => dtekPost(text, 1).map(({ uid, active, partial }) => `${uid} ${active ? (partial ? 'part' : 'full') : 'over'}`);
const REMINDER = '\n\nНагадаємо, під час екстрених відключень графіки не діють.';
assert.deepStrictEqual(areas(`‼️Київ, а також Броварський і Бориспільський райони Київщини: за командою Укренерго застосовані екстрені відключення${REMINDER}`), ['14 part', '31 full']);
assert.deepStrictEqual(areas(`‼️Київ, а також Броварський, Бориспільський, Вишгородський та Бучанський райони області: за командою Укренерго застосовані екстрені відключення${REMINDER}`), ['14 part', '31 full']);
assert.deepStrictEqual(areas(`‼️Київська область: за командою Укренерго також запроваджені екстрені відключення${REMINDER}`), ['14 full']);
assert.deepStrictEqual(areas('Київ: повертаємо світло після нової атаки\n\nЧастина Лівого берега досі без світла. По всьому Києву діють екстрені відключення.'), ['31 full']);
assert.deepStrictEqual(areas('‼️Київ: в частині Подільського та Оболонського районів застосовані екстрені відключення'), ['31 part']);
assert.deepStrictEqual(areas('💡Дніпропетровщина: енергетикам вдалося стабілізувати ситуацію\n\nДіють графіки відключень.\n‼️В Павлограді тривають екстрені відключення.'), ['9 part']);
assert.deepStrictEqual(areas('💡Київ: повертаємось до графіків, екстрені відключення скасовано'), ['31 over']);
assert.deepStrictEqual(areas('Київ: що робити, якщо довго немає світла\n\nПеревірте, чи є за вашою адресою екстрене або аварійне відключення.'), []);
assert.deepStrictEqual(areas('‼️Дніпропетровщина: через масштабну атаку на енергосистему України сталася аварія. З ночі область без світла.\n\nТам, де це можливо, будуть задіяні резервні схеми заживлення.'), ['9 full']);
assert.deepStrictEqual(areas('‼️Одещина: фіксуються відключення світла під час повітряної тривоги\n\nБез світла частина Одеського району.'), []);
const kyivEmergency = dtekPost('Київ: діють екстрені відключення', 20);
assert.strictEqual(parse.dtekEmergencyAt(kyivEmergency, 31, NOW).partial, false);
assert.strictEqual(parse.dtekEmergencyAt(kyivEmergency, 31, NOW + 10 * HOUR).partial, true);
assert.strictEqual(parse.dtekEmergencyAt(kyivEmergency, 31, NOW + 20 * HOUR), null);
assert.strictEqual(parse.dtekEmergencyAt(kyivEmergency, 14, NOW), null);
assert.strictEqual(parse.dtekEmergencyAt([...kyivEmergency, ...dtekPost('Київ: повертаємось до графіків відключень', 2)], 31, NOW), null);
assert.throws(() => parse.parseDtekChannel('<html></html>'));

const lviv = parse.parseLviv([
    { rawHtml: '<p><b>Графік погодинних відключень на 27.12.2026</b></p><p>Інформація станом на 14:07 27.12.2026</p><p>Група 1.1. Електроенергія є.</p><p>Група 1.2. Електроенергії немає з 17:00 до 20:00, з 22:00 до 24:00.</p>' },
    { rawHtml: '' },
]);
assert.deepStrictEqual(day(lviv, '2026-12-27').queues['1.1'], []);
assert.deepStrictEqual(day(lviv, '2026-12-27').queues['1.2'], [[1020, 1200, 'off'], [1320, 1440, 'off']]);
assert.strictEqual(day(lviv, '2026-12-27').queues['6.2'], null);
assert.strictEqual(day(lviv, '2026-12-27').updatedAt, Date.parse('2026-12-27T14:07:00+02:00'));
assert.throws(() => parse.parseLviv([{ rawHtml: '<p>Технічні роботи</p>' }]));

const queueNames = parse.TWELVE.map((name, index) => ({ id: 14 + index, name }));
const cell = (slot, queue, type) => ({ time_series_id: slot, outage_queue_id: queue, type });
const mykolaiv = parse.parseMykolaiv(queueNames, [{ from: '2026-12-26T22:00:00Z', series: [cell(1, 14, 'POSSIBLE_OUTAGE'), cell(1, 14, 'OFF'), cell(2, 14, 'OFF'), cell(3, 15, 'PROBABLY_OFF'), cell(4, 16, 'ENABLE'), cell(4, 17, 'NEW_TYPE')] }]);
assert.deepStrictEqual(day(mykolaiv, '2026-12-27').queues['1.1'], [[0, 60, 'off']]);
assert.deepStrictEqual(day(mykolaiv, '2026-12-27').queues['1.2'], [[60, 90, 'maybe']]);
assert.deepStrictEqual(day(mykolaiv, '2026-12-27').queues['2.1'], []);
assert.strictEqual(day(mykolaiv, '2026-12-27').queues['2.2'], null);

const cherkasy = parse.parseCherkasy(
    [
        { title: 'Оновлено графік ГПВ на 27 грудня', publishedAt: '2026-12-27T10:00:00', content: '<p><span>1.1</span> 16:00 - 18:00</p>' },
        { title: 'Графік погодинних відключень (ГПВ) на 27 грудня', publishedAt: '2026-12-26T21:56:00', content: '<p>1.1 08:00 - 10:00</p>' },
    ],
    NOW
);
assert.deepStrictEqual(day(cherkasy, '2026-12-27').queues['1.1'], [[960, 1080, 'off']]);
assert.deepStrictEqual(day(cherkasy, '2026-12-27').queues['3.1'], []);
assert.strictEqual(parse.isCherkasySchedule('Графік обмеження потужності (ГОП) на 27 грудня'), false);
assert.strictEqual(parse.dateFromWords('на 1 січня', NOW), '2027-01-01');
assert.strictEqual(parse.dateFromWords('на 31 грудня', Date.parse('2027-01-01T10:00:00Z')), '2026-12-31');

const rivne = (row) => `<p>Оновлено: 27.12.2026 17:00</p><table><tr><td>Дата</td>${parse.TWELVE.map((name) => `<td>${name}</td>`).join('')}</tr><tr><td>27.12.2026</td>${row}</tr></table>`;
const rivneDay = parse.parseRivne(rivne(`<td><p>08:00-10:00</p><p>16:00-18:00</p></td>${'<td>Очікується</td>'.repeat(11)}`), NOW);
assert.deepStrictEqual(day(rivneDay, '2026-12-27').queues['1.1'], [[480, 600, 'off'], [960, 1080, 'off']]);
assert.strictEqual(day(rivneDay, '2026-12-27').queues['1.2'], null);
assert.deepStrictEqual(parse.parseRivne(rivne('<td>Очікується</td>'.repeat(12)), NOW).days, []);
assert.throws(() => parse.parseRivne('<html></html>', NOW));

const khmelnytskyi = parse.parseKhmelnytskyi([{ title: 'Прогноз ГПВ на 28 грудня', html: '<p>Підчерга 1.1 – 20:00-22:00.</p><p>Підчерга 1.2 – вимкнень немає.</p>' }], NOW);
assert.deepStrictEqual(day(khmelnytskyi, '2026-12-28').queues['1.1'], [[1200, 1320, 'off']]);
assert.deepStrictEqual(day(khmelnytskyi, '2026-12-28').queues['1.2'], []);

const post = (text, time) => `<div class="tgme_widget_message_wrap"><div class="tgme_widget_message_text js-message_text" dir="auto">${text}</div><time datetime="${time}" class="time"></time></div>`;
const kharkiv = parse.parseKharkiv(
    post('У неділю, 27 грудня, діятимуть графіки погодинних відключень (ГПВ)<br/>1.1 не вимикається<br/>2.1 14:30-18:00<br/>2.2 17:00:20:30', '2026-12-26T19:28:51+00:00'),
    NOW
);
assert.deepStrictEqual(day(kharkiv, '2026-12-27').queues['2.1'], [[870, 1080, 'off']]);
assert.deepStrictEqual(day(kharkiv, '2026-12-27').queues['1.1'], []);
assert.strictEqual(day(kharkiv, '2026-12-27').queues['2.2'], null);

const first = post('27.12.2026 за розпорядженням НЕК "Укренерго" буде діяти наступний графік погодинних відключень (ГПВ):<br/>Черга 1.1: 10-12, 20-22', '2026-12-26T19:00:00+00:00');
const update = post('На 27.12.2026 за розпорядженням НЕК "Укренерго" внесено зміни до графіка погодинних відключень (ГПВ) станом на 15:31 27.12.2026:<br/>Черга 1.1: 20-22', '2026-12-27T13:31:43+00:00');
const cancel = post('За розпорядженням НЕК "Укренерго" 27.12.2026 застосування графіка погодинних відключень (ГПВ) скасовано.', '2026-12-27T14:00:00+00:00');
assert.deepStrictEqual(day(parse.parseKropyvnytskyi(first + update, NOW), '2026-12-27').queues['1.1'], [[1200, 1320, 'off']]);
assert.deepStrictEqual(day(parse.parseKropyvnytskyi(first + update + cancel, NOW), '2026-12-27').queues['1.1'], []);
assert.throws(() => parse.parseKropyvnytskyi(post('Графік погодинних відключень:<br/>Черга 1.1: 20-22', '2026-12-27T13:31:43+00:00'), NOW));
assert.throws(() => parse.parseKropyvnytskyi('<html></html>', NOW));

Object.keys(REGIONS).forEach((uid) => assert.ok(!(uid in LIMITED)));
assert.strictEqual(Object.keys(REGIONS).length + Object.keys(LIMITED).length, 24);
assert.strictEqual(JSON.parse(getResponse().body).regions.length, 24);
Object.values(LIMITED).forEach((entry) => assert.match(entry.url, /^https:\/\//));

(async () => {
    let clock = NOW;
    let broken = false;
    const warnings = [];
    const region = { operator: 'x', url: null, load: async () => { if (broken) throw new Error('down'); return { days: [{ date: '2026-12-27', updatedAt: 1, queues: { '10.1': [], '2.1': [] } }], emergency: null }; } };
    const service = createOutages({ regions: { 31: region }, now: () => clock, warn: (text) => warnings.push(text) });
    assert.strictEqual(service.describe('31').checkedAt, null);
    await service.refreshAll();
    assert.deepStrictEqual(service.describe('31').queues, ['2.1', '10.1']);
    broken = true;
    clock += 60 * 60 * 1000;
    await service.refreshAll();
    assert.strictEqual(warnings.length, 0);
    clock += 60 * 60 * 1000;
    await service.refreshAll();
    await service.refreshAll();
    assert.strictEqual(service.describe('31').checkedAt, NOW);
    assert.strictEqual(warnings.length, 1);
    clock += 24 * 60 * 60 * 1000;
    assert.deepStrictEqual(service.describe('31').days, []);

    clock = NOW;
    broken = false;
    let silent = false;
    const channel = { name: 'channel', load: async () => { if (silent) throw new Error('down'); return dtekPost('Київ: діють екстрені відключення', 1); } };
    const warned = createOutages({ regions: { 31: region, 14: region }, channel, now: () => clock, warn: () => {} });
    await warned.refreshAll();
    assert.strictEqual(warned.describe('31').emergency.partial, false);
    assert.strictEqual(warned.describe('14').emergency, null);
    const mirrored = createOutages({ regions: { 31: { ...region, load: async () => ({ days: [], emergency: { text: 'x', partial: false } }) }, 14: { ...region, load: async () => ({ days: [], emergency: { text: 'x', partial: false } }) } }, channel, now: () => clock, warn: () => {} });
    await mirrored.refreshAll();
    assert.strictEqual(mirrored.describe('31').emergency.at, warned.describe('31').emergency.at);
    assert.ok(mirrored.describe('31').emergency.at);
    assert.deepStrictEqual(mirrored.describe('14').emergency, { text: 'x', partial: false, at: null });
    silent = true;
    clock += HOUR;
    await warned.refreshAll();
    assert.strictEqual(warned.describe('31').emergency.partial, false);
    assert.strictEqual(warned.describe('31').checkedAt, clock);
    assert.strictEqual(warned.getStatusInfo().sources.length, 3);
    console.log('outages: ok');
})();
