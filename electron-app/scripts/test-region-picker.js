// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');

const COMPONENTS = path.join(__dirname, '..', 'src', 'renderer', 'settings', 'components');
const load = (name) => import(pathToFileURL(path.join(COMPONENTS, name)).href);
const tree = require('../resources/data/locations.json');

(async () => {
    const { dropCoveredDescendants } = await load('regionPicker.js');
    const kyivRegion = tree.states.find((state) => state.uid === 14);
    const [district] = kyivRegion.districts;
    const [community] = district.communities;
    assert.deepStrictEqual(dropCoveredDescendants([22, district.uid, community.uid, 14], tree), [22, 14]);
    assert.deepStrictEqual(dropCoveredDescendants([community.uid, district.uid], tree), [district.uid]);
    assert.deepStrictEqual(dropCoveredDescendants(['31', String(community.uid)], tree), [31, community.uid]);
    console.log('ok - an area covered by a bigger chosen one is not listed twice');

    const { listRegionNames } = await load('RegionTree.js');
    const [uk, en] = ['Ukrainian', 'English'].map((language) => listRegionNames(tree, language));
    assert.deepStrictEqual([uk.get(31), en.get(31)], ['м. Київ', 'Kyiv City']);
    assert.deepStrictEqual([uk.get(district.uid), uk.get(community.uid)], [district.districtName, community.communityName]);
    assert.strictEqual(uk.size, en.size);
    assert.ok([...uk.values(), ...en.values()].every((name) => typeof name === 'string' && name.length > 0));
    console.log('ok - every area has a name in both languages');
})().catch((error) => {
    console.error(error);
    process.exit(1);
});
