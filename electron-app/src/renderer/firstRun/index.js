// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { tileSvg } from '../hub/tileIcons.js';
import { listRegionNames } from '../settings/components/RegionTree.js';
import { createRegionPicker, dropCoveredDescendants } from '../settings/components/regionPicker.js';
import { setupSoundTest } from '../settings/components/soundTest.js';

const api = window.alertServer;
const byId = (id) => document.getElementById(id);
const REMOVE_MARK = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>';

function setupSegments(group, label, current, onPick) {
    const buttons = Array.from(group.querySelectorAll('button'));
    const mark = (value) => buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.value === value)));

    group.setAttribute('aria-label', label);
    group.addEventListener('click', ({ target }) => {
        const button = target.closest('button');
        if (!button || button.getAttribute('aria-pressed') === 'true') return;
        mark(button.dataset.value);
        onPick(button.dataset.value);
    });
    mark(current);
}

function setupSound(strings, settings) {
    const volume = byId('volume');
    const test = byId('soundTest');
    const showVolume = () => {
        byId('volumeValue').textContent = `${volume.value}%`;
    };
    const applyMode = (mode) => {
        volume.disabled = mode === 'none';
        test.disabled = mode === 'none';
    };

    setupSegments(byId('soundMode'), strings.firstRunSoundTitle, settings.alertSoundMode, (mode) => {
        api.setSetting('alertSoundMode', mode);
        applyMode(mode);
    });
    volume.value = settings.alertSoundVolume;
    volume.addEventListener('input', showVolume);
    volume.addEventListener('change', () => api.setSetting('alertSoundVolume', Number(volume.value)));
    setupSoundTest(test, strings, api);
    applyMode(settings.alertSoundMode);
    showVolume();
}

async function setupStartup() {
    const input = byId('runAtStartup');
    input.checked = await api.getLoginItem();
    input.addEventListener('change', async () => {
        input.checked = await api.setLoginItem(input.checked);
    });
}

function setupMapName(map, label) {
    map.addEventListener('mouseover', ({ target }) => {
        const title = target.closest('path') && target.closest('path').querySelector('title');
        label.textContent = title ? title.textContent : '';
    });
    map.addEventListener('mouseleave', () => {
        label.textContent = '';
    });
}

function chip(name, title, onRemove) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.title = title;
    button.setAttribute('aria-label', title);
    const text = document.createElement('span');
    text.textContent = name;
    button.append(text);
    button.insertAdjacentHTML('beforeend', REMOVE_MARK);
    button.addEventListener('click', onRemove);
    return button;
}

async function setupRegions(strings, language) {
    const chosen = byId('chosen');
    let names = null;
    let picker = null;

    function showChosen(uids, tree) {
        if (!uids.length) {
            chosen.textContent = strings.firstRunNoRegions;
            return;
        }
        names = names || listRegionNames(tree, language);
        chosen.replaceChildren(
            ...dropCoveredDescendants(uids, tree).map((uid) => {
                const name = names.get(uid) || String(uid);
                return chip(name, strings.firstRunRemoveRegion.replace('{name}', name), () => picker.toggle(uid, false));
            })
        );
    }

    byId('search').placeholder = strings.searchPlaceholder;
    byId('searchClear').title = strings.searchClear;
    byId('searchClear').setAttribute('aria-label', strings.searchClear);
    setupMapName(byId('map-container'), byId('mapName'));

    picker = await createRegionPicker({
        api,
        language,
        elements: { tree: byId('tree'), map: byId('map-container'), search: byId('search'), searchClear: byId('searchClear') },
        onChange: showChosen,
    });
}

(async () => {
    const [strings, settings] = await Promise.all([api.getStrings(), api.getSettings()]);
    document.querySelectorAll('[data-text]').forEach((element) => {
        element.textContent = strings[element.dataset.text];
    });
    document.querySelectorAll('[data-icon]').forEach((element) => {
        element.innerHTML = tileSvg(element.dataset.icon, { size: 34 });
    });

    setupSegments(byId('language'), strings.languageLabel, settings.language, (language) => api.setSetting('language', language));
    setupSound(strings, settings);
    byId('done').addEventListener('click', () => api.finish());

    await Promise.all([setupStartup(), setupRegions(strings, settings.language)]);
})();
