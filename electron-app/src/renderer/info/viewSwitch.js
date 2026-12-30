// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

export function readView(key) {
    try {
        return localStorage.getItem(key) === 'list' ? 'list' : 'tiles';
    } catch (err) {
        return 'tiles';
    }
}

function saveView(key, view) {
    try {
        localStorage.setItem(key, view);
    } catch (err) {
        void err;
    }
}

export function buildViewSwitch(key, strings, onChange) {
    const tabs = document.createElement('div');
    tabs.className = 'ui-tabs view-switch';
    tabs.setAttribute('role', 'group');
    const buttons = [['tiles', strings.statusViewTiles], ['list', strings.statusViewList]].map(([view, text]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ui-tab';
        button.textContent = text;
        button.addEventListener('click', () => {
            if (readView(key) === view) return;
            saveView(key, view);
            mark();
            onChange(view);
        });
        tabs.appendChild(button);
        return [view, button];
    });
    const mark = () =>
        buttons.forEach(([view, button]) => {
            const active = readView(key) === view;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
        });
    mark();
    return tabs;
}
