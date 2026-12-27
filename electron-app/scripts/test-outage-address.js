// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('node:assert');
const { createAddressSearch } = require('../src/main/services/outageAddressCore');

const asked = [];
const answers = [
    [/regionId=25.*streets|streets\?regionId=25.*query=%D1%81%D0%BE%D0%BB/, [{ id: 7, value: 'вул. Солом’янська' }, { id: 8, value: 'пл. Солом’янська' }, { id: 9, value: 'вул. Соловцова' }]],
    [/streets\?regionId=25/, []],
    [/houses\?regionId=25&dsoId=902&streetId=7&query=36$/, [{ id: 71, value: '36' }, { id: 72, value: '36А' }]],
    [/group\?regionId=25&dsoId=902&streetId=7&houseId=71$/, { group: 28, subgroup: 1 }],
    [/cities\?regionId=3/, [{ id: 6, value: 'м. Дніпро' }]],
    [/streets\?regionId=3&dsoId=301&cityId=6/, [{ id: 40, value: 'вул. Січова' }]],
    [/houses\?regionId=3&dsoId=301&cityId=6&streetId=40/, [{ id: 50, value: '1' }]],
    [/pw_cities/, [{ id: 692, name: 'Сороки-Львівські', otg: { name: 'Мурованська' } }, { id: 693, name: 'Львів', otg: { name: 'Львівська' } }, { id: 966, name: 'Ульвівок', otg: { name: 'Сокальська' } }]],
    [/pw_streets/, { 'hydra:member': [{ id: 1, name: 'Стрийська - Наукова ' }, { id: 2, name: 'Наукова' }, { id: 3, name: '' }] }],
    [/pw_accounts/, [['96', '3.1'], ['96', '3.1'], ['3/5А', '4.1'], ['3/5А', '3.1'], ['9', '1.1'], ['12', 'Не входить']].map(([buildingName, chergGpv]) => ({ buildingName, chergGpv }))],
    [/filii$/, Array.from({ length: 6 }, (item, index) => ({ idfilial: index + 1, fullname: `Дільниця ${index + 1}` }))],
    [/filii\/2\/ns/, [{ idnaspunkt: 171, naznaspunkt: 'м. Миколаїв' }]],
    [/filii\/\d\/ns/, []],
    [/ns\/171\/street/, [{ idstreet: 5, nazstreet: 'вул. Соборна' }, { idstreet: 6, nazstreet: 'пл. Соборна' }]],
    [/street\/5\/dom/, [{ iddom: 1, nazdom: '10А' }, { iddom: 2, nazdom: '10' }]],
    [/dom\/2\/outage-queue/, [{ outage: { name: '2' }, outageType: { name: 'СГАВ' } }, { outage: { name: '2.2' }, outageType: { name: 'ГПВ' } }]],
    [/dom\/1\/outage-queue/, []],
];
let broken = false;
const fetchJson = async (url) => {
    asked.push(url);
    if (broken) throw new Error('status 500');
    if (/houseId=50/.test(url)) throw new Error('status 404');
    return answers.find(([pattern]) => pattern.test(url))[1];
};
const names = (items) => items.map((item) => item.name);

(async () => {
    const search = createAddressSearch(fetchJson);
    broken = true;
    await assert.rejects(search.find(27, [], 'льв'));
    broken = false;
    assert.deepStrictEqual(names(await search.find(27, [], 'льв')), ['Львів', 'Сороки-Львівські', 'Ульвівок']);
    assert.deepStrictEqual(names(await search.find(27, [693], 'вул. наукова')), ['Наукова', 'Стрийська - Наукова']);
    assert.deepStrictEqual(names(await search.find(27, [693], '-')), ['-', 'Стрийська - Наукова']);
    assert.deepStrictEqual(names(await search.find(27, [693, 2], '9')), ['9', '96']);
    assert.deepStrictEqual(names(await search.find(27, [693, 2], '3/5 а')), ['3/5А']);
    const before = asked.length;
    assert.deepStrictEqual(await search.queues(27, [693, 2, '96']), ['3.1']);
    assert.deepStrictEqual(await search.queues(27, [693, 2, '3/5А']), ['3.1', '4.1']);
    assert.deepStrictEqual(await search.queues(27, [693, 2, '12']), []);
    assert.deepStrictEqual(await search.queues(27, [693, 2, '777']), []);
    assert.strictEqual(asked.length, before);

    const [city] = await search.find(17, [], 'миколаїв');
    assert.deepStrictEqual(city, { id: 171, name: 'м. Миколаїв', note: 'Дільниця 2' });
    assert.deepStrictEqual(names(await search.find(17, [171], 'соб')), ['вул. Соборна', 'пл. Соборна']);
    assert.deepStrictEqual(names(await search.find(17, [171, 5], '10-а')), ['10А']);
    assert.deepStrictEqual(await search.queues(17, [171, 5, 2]), ['2.2']);
    assert.deepStrictEqual(await search.queues(17, [171, 5, 1]), []);
    const early = asked.length;
    assert.deepStrictEqual(await search.find(31, [], 'со'), []);
    assert.strictEqual(asked.length, early);
    assert.deepStrictEqual(names(await search.find(31, [], 'солом')), ['вул. Солом’янська', 'пл. Солом’янська']);
    assert.deepStrictEqual(names(await search.find(31, [], "вул. Солом'янська")), ['вул. Солом’янська', 'пл. Солом’янська']);
    assert.strictEqual(asked.length, early + 1);
    assert.deepStrictEqual(names(await search.find(31, [7], '36а')), ['36А']);
    assert.deepStrictEqual(await search.queues(31, [7, 71]), ['28.1']);
    assert.strictEqual(asked.length, early + 3);
    assert.deepStrictEqual(names(await search.find(9, [], 'дніпро')), ['м. Дніпро']);
    assert.deepStrictEqual(names(await search.find(9, [6], 'січова')), ['вул. Січова']);
    assert.deepStrictEqual(await search.queues(9, [6, 40, 50]), []);
    await assert.rejects(search.find(20, [], 'київ'));
    await assert.rejects(search.find(27, ['../x'], 'а'));
    console.log('outage address: ok');
})();
