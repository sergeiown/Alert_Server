// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { parseChannel, topicOf } = require('../src/authorityParse');
const { createAuthorities, Refused } = require('../src/authorities');

const wanted = {
    road: ['З 09:30 рух усіма мостами Києва тимчасово перекрито у зв’язку з повітряною тривогою червоного рівня небезпеки.', 'Північний міст тимчасово перекритий в обох напрямках.', 'Увага! Рух мостами Києва відновлено.'],
    power: ['Понад 50 тисяч споживачів залишилися без електропостачання внаслідок російської атаки.', 'В столиці діють екстрені відключення.', 'Маємо масштабне знеструмлення в частині області.', 'Уже відновили електропостачання в районі.', 'Повернути світло в оселі планують до 17:00.'],
    heat: ['Частина міста залишилася без централізованого опалення.', 'Газопостачання у Хортицькому районі відновлено.'],
    water: ['У Дніпрі тимчасово припинено водопостачання на лівому березі.', 'Воду з-під крана потрібно кип’ятити.'],
    evacuation: ['Оголошено обов’язкову евакуацію з п’яти сіл.'],
    curfew: ['Комендантську годину в новорічну ніч скорочено.', 'Змінено тривалість комендантської години.'],
    danger: ['Через пожежу на складі зачиніть вікна.'],
    blast: ['Сьогодні проводитимуть планові вибухи на полігоні.'],
};
Object.entries(wanted).forEach(([topic, texts]) => texts.forEach((text) => assert.strictEqual(topicOf(text), topic, text)));
[
    '🟡 Жовтий рівень небезпеки\nОголошено повітряну тривогу. Рух мостами обмежено.',
    '🟢 Відбій повітряної тривоги.',
    'Провів селектор. Перш за все – відновлення. Тисячі людей залишилися без світла.',
    'Програма «Державні маршрути підтримки»: рух автобусів відновлено.',
    'З 01:00 розпочалася комендантська година. Вона триватиме до 5:00.',
    'Вітаємо з Різдвом Христовим!',
    'Місто без світла. '.repeat(80),
].forEach((text) => assert.strictEqual(topicOf(text), null, text.slice(0, 60)));

const NOW = Date.parse('2026-12-27T18:00:00Z');
const page = (title, posts) =>
    `<meta property="og:title" content="${title}">${posts.map(([id, text, time]) => `<div class="tgme_widget_message_wrap"><div data-post="ch/${id}"><div class="tgme_widget_message_text js-message_text" dir="auto">${text}</div><time datetime="${time}" class="time"></time></div></div>`).join('')}`;
const parsed = parseChannel(page('КМВА', [[7, 'Перший<br/>рядок &quot;тут&quot;', '2026-12-27T17:00:00+00:00']]));
assert.deepStrictEqual(parsed, { title: 'КМВА', posts: [{ id: 7, at: Date.parse('2026-12-27T17:00:00Z'), text: 'Перший\nрядок "тут"' }] });

(async () => {
    let clock = NOW;
    let pages = {};
    const warnings = [];
    const load = async (name) => {
        if (pages[name] instanceof Error) throw pages[name];
        return pages[name];
    };
    const service = createAuthorities({ channels: { a: 31, b: 14 }, load, now: () => clock, warn: (text) => warnings.push(text) });
    const bridge = 'Рух мостами перекрито.';
    pages = {
        a: page('КМВА', [[1, 'Вітаємо!', '2026-12-27T10:00:00+00:00'], [2, bridge, '2026-12-27T11:00:00+00:00']]),
        b: page('Київська ОВА', [[5, bridge, '2026-12-27T11:05:00+00:00'], [6, 'Оголошено обов’язкову евакуацію.', '2026-12-25T11:00:00+00:00'], [4, 'Місто без світла.', '2026-12-26T11:00:00+00:00']]),
    };
    assert.strictEqual(await service.refresh('a'), true);
    await service.refresh('b');
    const { messages } = service.describe();
    assert.deepStrictEqual(messages.map((item) => [item.topic, item.uids]), [['road', [31, 14]], ['evacuation', [14]]]);
    assert.strictEqual(messages[0].url, 'https://t.me/a/2');

    pages.a = page('КМВА', [[8, 'Відбій повітряної тривоги.', '2026-12-27T15:00:00+00:00']]);
    await service.refresh('a');
    assert.strictEqual(service.states.get('a').items.length, 1);
    pages.a = page('КМВА', [[1, 'Вітаємо!', '2026-12-27T10:00:00+00:00'], [8, 'Відбій повітряної тривоги.', '2026-12-27T15:00:00+00:00']]);
    await service.refresh('a');
    assert.strictEqual(service.states.get('a').items.length, 0);

    const copy = createAuthorities({ channels: { b: 14 }, load, now: () => clock });
    copy.restore(JSON.parse(JSON.stringify(service.snapshot())));
    assert.strictEqual(copy.describe().messages.length, 2);
    copy.restore({ b: { items: [{ at: 'x' }, null] } });
    assert.strictEqual(copy.describe().messages.length, 0);

    pages.b = page('Канал продається', [[9, 'Рух мостами перекрито.', '2026-12-27T17:00:00+00:00']]);
    await service.refresh('b');
    assert.strictEqual(service.describe().messages.length, 0);
    pages.a = new Refused('status 429');
    assert.strictEqual(await service.refresh('a'), false);
    pages.a = new Error('network');
    assert.strictEqual(await service.refresh('a'), true);
    assert.strictEqual(warnings.length, 0);
    clock += 60 * 60 * 1000;
    await service.refresh('a');
    await service.refresh('b');
    assert.strictEqual(warnings.length, 2);
    console.log('authorities: ok');
})();
