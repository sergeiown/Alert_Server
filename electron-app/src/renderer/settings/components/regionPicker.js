// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { createRegionTree } from './RegionTree.js';
import { createUkraineMap } from './UkraineMap.js';

const SEARCH_DELAY_MS = 150;

export function dropCoveredDescendants(uids, tree) {
    const selected = new Set(uids.map(Number));
    const covered = new Set();
    tree.states.forEach((state) => {
        const stateSelected = selected.has(state.uid);
        state.districts.forEach((district) => {
            const districtSelected = selected.has(district.uid);
            if (stateSelected) covered.add(district.uid);
            district.communities.forEach((community) => {
                if (stateSelected || districtSelected) covered.add(community.uid);
            });
        });
    });
    return uids.map(Number).filter((uid) => !covered.has(uid));
}

function setupSearch(input, clearButton, onQuery) {
    let timer = null;

    function clear() {
        input.value = '';
        clearButton.hidden = true;
        clearTimeout(timer);
        onQuery('');
        input.focus();
    }

    input.addEventListener('input', () => {
        clearButton.hidden = !input.value;
        clearTimeout(timer);
        timer = setTimeout(() => onQuery(input.value), SEARCH_DELAY_MS);
    });
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && input.value) {
            event.preventDefault();
            clear();
        }
    });
    clearButton.addEventListener('click', clear);
}

export async function createRegionPicker({ api, language, elements, onChange }) {
    const [tree, stored, mapSvg] = await Promise.all([api.getRegionTree(), api.getSelectedRegions(), api.getMapSvg()]);
    const initial = dropCoveredDescendants(stored, tree);
    if (initial.length !== stored.length) await api.setSelectedRegions(initial);

    const selected = new Set(initial);
    const report = () => onChange(Array.from(selected), tree);

    function show(uid, checked) {
        regionTree.setUidChecked(uid, checked);
        map.setSelected(uid, checked);
    }

    async function toggle(uid, checked = !selected.has(uid)) {
        if (selected.has(uid) === checked) return checked;
        if (checked) selected.add(uid);
        else selected.delete(uid);

        await api.setSelectedRegions(Array.from(selected));
        report();
        show(uid, checked);
        return checked;
    }

    async function clear() {
        const removed = Array.from(selected);
        selected.clear();
        await api.setSelectedRegions([]);
        removed.forEach((uid) => show(uid, false));
        report();
    }

    const regionTree = createRegionTree(elements.tree, tree, initial, language, toggle);
    const map = createUkraineMap(elements.map, mapSvg, tree, initial, language, (uid) => toggle(uid));
    setupSearch(elements.search, elements.searchClear, (query) => regionTree.setQuery(query));
    report();

    return { toggle, clear, isEmpty: () => selected.size === 0 };
}
