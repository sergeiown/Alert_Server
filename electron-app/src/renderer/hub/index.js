// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { tileSvg } from './tileIcons.js';
import { seasonalScene } from './seasonal/index.js';
import { isUnknown, overviewText } from '../shared/overviewText.js';

const hub = window.alertServerHub;

const SUMMARY_REFRESH_MS = 5000;

const home = document.getElementById('home');
const sectionTitle = document.getElementById('sectionTitle');
const backButton = document.getElementById('backButton');
const menuButton = document.getElementById('menuButton');
const updateButton = document.getElementById('updateButton');
const updateToast = document.getElementById('updateToast');
const maximizeGlyph = document.getElementById('maximizeGlyph');
const restoreGlyph = document.getElementById('restoreGlyph');
const maximizeButton = document.getElementById('maximizeButton');
const statusTile = document.querySelector('.status-tile');
const seasonalLayer = document.getElementById('seasonalLayer');
const statusGreeting = document.getElementById('statusGreeting');
const darkScheme = window.matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let strings = null;
let currentView = 'home';
let seasonalDecor = 'auto';
let decorHidden = true;
let statusView = 'status';
let shownSceneKey = null;

const TILE_CAPTION_KEYS = {
    firstRun: 'firstRunTitle',
    status: 'menuStatus',
    liveMap: 'menuLiveMap',
    forecast: 'menuForecast',
    trends: 'menuTrends',
    settings: 'menuSettings',
    log: 'menuLog',
    about: 'menuAbout',
};

function renderTiles() {
    document.querySelectorAll('.tile').forEach((tile) => {
        const name = tile.dataset.view;
        tile.querySelector('.tile-icon').innerHTML = tileSvg(name);
        tile.querySelector('.tile-caption').textContent = strings[TILE_CAPTION_KEYS[name]];
        tile.addEventListener('click', () => hub.navigate(name === 'status' ? statusView : name));
    });
}

function sectionName(view) {
    if (view === 'home') return strings.hubMenu;
    return strings[TILE_CAPTION_KEYS[view]];
}

function applyState(state) {
    currentView = state.view;
    home.hidden = state.view !== 'home';
    sectionTitle.textContent = sectionName(state.view);
    document.title = `Alert Server - ${sectionName(state.view)}`;
    backButton.disabled = !state.canGoBack;
    menuButton.classList.toggle('active', state.view === 'home');
    maximizeGlyph.hidden = state.maximized;
    restoreGlyph.hidden = !state.maximized;
    maximizeButton.title = state.maximized ? strings.hubRestore : strings.hubMaximize;
    if (state.view === 'home') refreshSummary();
}

function clearSeasonal() {
    shownSceneKey = null;
    seasonalLayer.replaceChildren();
    statusGreeting.hidden = true;
}

function applyMotionPreference() {
    const svg = seasonalLayer.querySelector('svg');
    if (!svg) return;
    if (reducedMotion.matches) svg.pauseAnimations();
    else svg.unpauseAnimations();
}

function renderSeasonal() {
    if (seasonalDecor === 'off' || decorHidden) {
        clearSeasonal();
        return;
    }
    const scene = seasonalScene(new Date(), darkScheme.matches);
    if (!scene) {
        clearSeasonal();
        return;
    }
    if (scene.key === shownSceneKey) return;
    shownSceneKey = scene.key;
    seasonalLayer.innerHTML = scene.svg;
    statusGreeting.textContent = `✦ ${strings[scene.captionKey] || ''}`;
    statusGreeting.style.color = scene.color;
    statusGreeting.hidden = false;
    applyMotionPreference();
}

async function refreshSummary() {
    const [summary, settings] = await Promise.all([hub.getSummary(), hub.getSettings()]);
    seasonalDecor = settings.seasonalDecor;
    const alerting = summary.activeCount > 0;
    const unknown = !alerting && isUnknown(summary.state);
    decorHidden = alerting || unknown;
    statusView = unknown && summary.state === 'noRegions' ? 'settings' : 'status';
    renderSeasonal();
    const yellowOnly = alerting && summary.level === 'yellow';
    statusTile.classList.toggle('alerting', alerting);
    statusTile.classList.toggle('unknown', unknown);
    statusTile.classList.toggle('level-yellow', yellowOnly);
    document.getElementById('statusIcon').innerHTML = tileSvg(unknown ? 'statusUnknown' : !alerting ? 'status' : yellowOnly ? 'statusYellow' : 'statusAlert');
    if (unknown) {
        const text = overviewText(strings, summary, settings.language);
        document.getElementById('statusLine').textContent = text.title;
        document.getElementById('statusHint').textContent = text.hint;
        return;
    }
    document.getElementById('statusLine').textContent = alerting
        ? strings.hubStatusActive.replace('{count}', summary.activeCount)
        : strings.hubStatusCalm;
    document.getElementById('statusHint').textContent = alerting ? strings.hubStatusActiveHint : strings.hubStatusCalmHint;
}

let toastTimer = null;

function showToast(text) {
    updateToast.textContent = text;
    updateToast.hidden = false;
    sectionTitle.style.visibility = 'hidden';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        updateToast.hidden = true;
        sectionTitle.style.visibility = '';
    }, 7000);
}

async function checkForUpdates() {
    updateButton.disabled = true;
    showToast(strings.aboutUpdateChecking);
    const result = await hub.checkForUpdates();
    const messages = {
        available: strings.aboutUpdateFound.replace('{version}', result.version || ''),
        upToDate: strings.aboutUpdateUpToDate,
        busy: strings.aboutUpdateBusy,
        unavailable: strings.aboutUpdateUnavailable,
        error: strings.aboutUpdateError,
    };
    showToast(messages[result.status] || messages.error);
    updateButton.disabled = false;
}

async function main() {
    strings = await hub.getStrings();
    const settings = await hub.getSettings();

    document.getElementById('appIcon').src = await hub.getIcon();
    document.getElementById('menuLabel').textContent = strings.hubMenu;
    document.getElementById('backLabel').textContent = strings.hubBack;
    document.getElementById('feedbackLabel').textContent = strings.hubFeedback;
    document.getElementById('updateLabel').textContent = strings.aboutCheckUpdates;
    document.getElementById('closeButton').title = strings.hubClose;
    document.getElementById('welcome').textContent = strings.hubWelcome;
    document.getElementById('showOnStartupLabel').textContent = strings.hubShowOnStartup;
    document.getElementById('minimizeButton').title = strings.hubMinimize;

    const startupInput = document.getElementById('showOnStartup');
    startupInput.checked = settings.showHubOnStartup;
    startupInput.addEventListener('change', () => hub.setSetting('showHubOnStartup', startupInput.checked));

    renderTiles();

    menuButton.addEventListener('click', () => hub.navigate('home'));
    backButton.addEventListener('click', () => hub.back());
    document.getElementById('feedbackButton').addEventListener('click', () => hub.openFeedback());
    updateButton.addEventListener('click', checkForUpdates);
    document.getElementById('closeButton').addEventListener('click', () => hub.close());
    document.getElementById('minimizeButton').addEventListener('click', () => hub.minimize());
    maximizeButton.addEventListener('click', () => hub.toggleMaximize());

    seasonalDecor = settings.seasonalDecor;
    darkScheme.addEventListener('change', renderSeasonal);
    reducedMotion.addEventListener('change', applyMotionPreference);

    hub.onConnectionChange(refreshSummary);
    hub.onState(applyState);
    applyState(await hub.getState());
    refreshSummary();
    setInterval(() => {
        if (currentView === 'home') refreshSummary();
    }, SUMMARY_REFRESH_MS);
}

main();
