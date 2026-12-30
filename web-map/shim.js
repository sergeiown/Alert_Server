// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

(function () {
    'use strict';

    const LANGUAGE_KEY = 'alertmap.language';
    const POLL_MS = 10000;
    const MAX_RECONNECT_MS = 60000;
    const ALLOWED_LINK_HOSTS = ['www.openstreetmap.org', 'neptun.in.ua', 'alerts.in.ua', 'deepstatemap.live', 'github.com', 'creativecommons.org', 'www.ukrainealarm.com', 'open-meteo.com'];

    function detectLanguage() {
        let stored = null;
        try {
            stored = localStorage.getItem(LANGUAGE_KEY);
        } catch (err) {}
        if (stored === 'English' || stored === 'Ukrainian') return stored;
        const browser = (navigator.language || 'uk').toLowerCase();
        return browser.indexOf('uk') === 0 || browser.indexOf('ru') === 0 ? 'Ukrainian' : 'English';
    }

    const THEME_KEY = 'alertmap.theme';
    const nativeMatchMedia = window.matchMedia.bind(window);

    function detectTheme() {
        let stored = null;
        try {
            stored = localStorage.getItem(THEME_KEY);
        } catch (err) {}
        return stored === 'light' || stored === 'dark' ? stored : 'auto';
    }

    const themePreference = detectTheme();
    if (themePreference !== 'auto') document.documentElement.setAttribute('data-theme', themePreference);

    function effectiveDark() {
        return themePreference === 'auto' ? nativeMatchMedia('(prefers-color-scheme: dark)').matches : themePreference === 'dark';
    }

    window.matchMedia = function (query) {
        if (/prefers-color-scheme:\s*dark/.test(query)) {
            return {
                matches: effectiveDark(),
                media: query,
                onchange: null,
                addEventListener () {},
                removeEventListener () {},
                addListener () {},
                removeListener () {},
            };
        }
        return nativeMatchMedia(query);
    };

    const language = detectLanguage();
    document.documentElement.lang = language === 'English' ? 'en' : 'uk';

    let state = null;
    let features = { threats: false, occupied: false };
    let threats = [];
    let occupied = { geojson: null, date: null };
    const alertTypes = {};
    const threatListeners = [];
    const kyivListeners = [];
    let kyiv = null;
    let kyivTimer = null;
    const KYIV_POLL_MS = 5000;
    let socket = null;
    let reconnectAttempts = 0;
    let pollTimer = null;
    const statusListeners = [];
    const connection = { live: false, stale: true };
    const CLOCK_SAMPLES = 9;
    const clockOffsets = [];
    let threatsConfirmedAt = null;

    function noteServerTime(response, startedAt) {
        const offset = Date.parse(response.headers.get('Date')) + 500 - (startedAt + Date.now()) / 2;
        if (!Number.isFinite(offset) || Date.now() - startedAt > 5000) return;
        clockOffsets.push(offset);
        if (clockOffsets.length > CLOCK_SAMPLES) clockOffsets.shift();
    }

    function noteThreatsAge(ageMs) {
        if (Number.isFinite(ageMs)) threatsConfirmedAt = Date.now() - ageMs;
        else if (ageMs === undefined) threatsConfirmedAt = Date.now();
    }

    function fetchJson(url) {
        const startedAt = Date.now();
        return fetch(url, { cache: 'no-cache' }).then((response) => {
            noteServerTime(response, startedAt);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        });
    }

    function typeName(id) {
        if (!id) return null;
        if (language === 'English') return id;
        return alertTypes[id] || id;
    }

    function withNames(entry) {
        return Object.assign({}, entry, {
            alertTypeName: entry.alertType ? typeName(entry.alertType) : null,
            threats: (entry.threats || []).map((threat) => {
                return { level: threat.level, description: threat.description || (threat.alertType ? typeName(threat.alertType) : null) };
            }),
        });
    }

    function notifyStatus() {
        statusListeners.forEach((listener) => {
            listener({ live: connection.live, stale: connection.stale || (state ? state.stale : true) });
        });
    }

    function applyState(next) {
        state = next;
        features = next.features || features;
        if (features.kyiv) startKyivPolling();
        connection.stale = Boolean(next.stale);
        noteThreatsAge(next.threatsAgeMs);
        notifyStatus();
    }

    function applyThreats(payload) {
        threats = (payload && payload.threats) || [];
        threatListeners.forEach((listener) => {
            listener(threats);
        });
    }

    function pollKyiv() {
        if (!features.kyiv) return Promise.resolve();
        return fetchJson('/public/kyiv')
            .then((payload) => {
                kyiv = payload;
                kyivListeners.forEach((listener) => {
                    listener(kyiv);
                });
            })
            .catch(() => {});
    }

    function startKyivPolling() {
        if (kyivTimer || !features.kyiv) return;
        pollKyiv();
        kyivTimer = setInterval(pollKyiv, KYIV_POLL_MS);
    }

    function refreshOccupied() {
        if (!features.occupied) return Promise.resolve();
        return fetchJson('/public/occupied')
            .then((geojson) => {
                occupied = { geojson, date: null };
            })
            .catch(() => {});
    }

    const languageCode = language === 'English' ? 'en' : 'uk';
    let firstPoll = true;

    function poll() {
        const query = `?l=${languageCode}${firstPoll ? '&s=1' : ''}`;
        firstPoll = false;
        return fetchJson(`/public/state${query}`)
            .then(applyState)
            .then(() => {
                if (features.threats) return fetchJson('/public/threats').then(applyThreats);
            })
            .catch(() => {
                connection.stale = true;
                notifyStatus();
            });
    }

    function startPolling() {
        if (pollTimer) return;
        pollTimer = setInterval(poll, POLL_MS);
    }

    function stopPolling() {
        if (!pollTimer) return;
        clearInterval(pollTimer);
        pollTimer = null;
    }

    function connectSocket() {
        const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        let ws;
        try {
            ws = new WebSocket(`${protocol}//${location.host}/public/ws?l=${languageCode}`);
        } catch (err) {
            scheduleReconnect();
            return;
        }
        socket = ws;

        ws.addEventListener('open', () => {
            reconnectAttempts = 0;
            connection.live = true;
            stopPolling();
            notifyStatus();
        });

        ws.addEventListener('message', (event) => {
            let message;
            try {
                message = JSON.parse(event.data);
            } catch (err) {
                return;
            }
            if (message.type === 'state') applyState(message.data);
            else if (message.type === 'threats') applyThreats(message.data);
            else if (message.type === 'ping') {
                connection.stale = Boolean(message.stale);
                noteThreatsAge(message.threatsAgeMs);
                notifyStatus();
            }
        });

        ws.addEventListener('close', () => {
            if (socket !== ws) return;
            connection.live = false;
            notifyStatus();
            startPolling();
            scheduleReconnect();
        });

        ws.addEventListener('error', () => {});
    }

    function scheduleReconnect() {
        const delay = Math.min(3000 * Math.pow(2, reconnectAttempts), MAX_RECONNECT_MS);
        reconnectAttempts += 1;
        setTimeout(connectSocket, delay);
    }

    let mapApi = null;
    const mapReadyListeners = [];

    let strings = null;
    const ready = Promise.all([
        fetchJson(`i18n/${language === 'English' ? 'en' : 'uk'}.json`).then((data) => {
            strings = data;
        }),
        fetchJson('data/alertTypes.json')
            .then((list) => {
                list.forEach((entry) => {
                    alertTypes[entry.id] = entry.name;
                });
            })
            .catch(() => {}),
    ]);

    const firstData = poll().then(refreshOccupied);

    setInterval(refreshOccupied, 30 * 60 * 1000);
    connectSocket();
    startPolling();

    function openExternal(url) {
        try {
            const parsed = new URL(url);
            if (parsed.protocol !== 'https:' || ALLOWED_LINK_HOSTS.indexOf(parsed.hostname) === -1) return Promise.resolve();
            window.open(parsed.href, '_blank', 'noopener,noreferrer');
        } catch (err) {}
        return Promise.resolve();
    }

    let threatSelectHandler = null;

    function kyivFitInsets() {
        const mapEl = document.getElementById('map');
        const bar = document.getElementById('statusBar');
        if (!mapEl || !bar) return null;
        const mapRect = mapEl.getBoundingClientRect();
        const barRect = bar.getBoundingClientRect();
        if (window.innerWidth <= 560) {
            const head = document.querySelector('.kt-feedhead');
            const feedHeight = head ? head.getBoundingClientRect().height : 36;
            return { topLeft: [0, barRect.bottom - mapRect.top + feedHeight + 14], bottomRight: [0, 0] };
        }
        if (window.innerHeight <= 500) return { topLeft: [56, 0], bottomRight: [barRect.width + 20, 0] };
        return null;
    }

    const THUMBNAIL_WIDTH = 240;
    let snapshotLib = null;

    function loadSnapshotLib() {
        if (!snapshotLib) {
            snapshotLib = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'vendor/html-to-image.js';
                script.onload = () => resolve(window.htmlToImage);
                script.onerror = () => {
                    snapshotLib = null;
                    reject(new Error('snapshot library not loaded'));
                };
                document.head.appendChild(script);
            });
        }
        return snapshotLib;
    }

    let fontCss = null;

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
    }

    function loadFontCss() {
        if (!fontCss) {
            const base = new URL('fonts/fonts.css', location.href);
            fontCss = fetch(base)
                .then((response) => response.text())
                .then(async (css) => {
                    const urls = [...new Set([...css.matchAll(/url\(['"]?([^'")]+)['"]?\)/g)].map((match) => match[1]))];
                    const data = await Promise.all(urls.map((url) => fetch(new URL(url, base)).then((response) => response.blob()).then(blobToDataUrl)));
                    return urls.reduce((text, url, index) => text.split(url).join(data[index]), css);
                })
                .catch(() => {
                    fontCss = null;
                    return '';
                });
        }
        return fontCss;
    }

    async function captureMap() {
        const [lib, fontEmbedCSS] = await Promise.all([loadSnapshotLib(), loadFontCss()]);
        const mapEl = document.getElementById('map');
        const defs = document.getElementById('kt-icon-defs');
        const home = defs && defs.parentNode;
        if (defs) mapEl.appendChild(defs);
        try {
            return await lib.toCanvas(mapEl, {
                pixelRatio: window.devicePixelRatio || 1,
                backgroundColor: getComputedStyle(mapEl).backgroundColor,
                fontEmbedCSS,
                filter: (node) => node.id !== 'screenshotToast',
            });
        } finally {
            if (defs && home) home.appendChild(defs);
        }
    }

    function thumbnailOf(canvas) {
        const thumb = document.createElement('canvas');
        thumb.width = THUMBNAIL_WIDTH;
        thumb.height = Math.max(1, Math.round((canvas.height / canvas.width) * THUMBNAIL_WIDTH));
        thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
        return thumb.toDataURL('image/png');
    }

    function saveFile(blob) {
        const link = document.createElement('a');
        const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
        link.href = URL.createObjectURL(blob);
        link.download = `alert-map-${stamp}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }

    function takeScreenshot() {
        const canvasPromise = captureMap();
        const blobPromise = canvasPromise.then((canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty image'))), 'image/png')));
        let copied;
        try {
            copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]).then(() => true, () => false);
        } catch (err) {
            copied = Promise.resolve(false);
        }
        return Promise.all([canvasPromise, blobPromise, copied])
            .then(([canvas, blob, ok]) => {
                if (!ok) saveFile(blob);
                return { ok: true, saved: !ok, thumbnail: thumbnailOf(canvas) };
            })
            .catch(() => false);
    }

    window.alertServerLiveMap = {
        kyivFitInsets,
        hasKyivSource: () => Boolean(features.kyiv),
        kyivTilesUrl: new URL('tiles/kyiv-wide.pmtiles', location.href).href,
        detailTilesUrl: new URL('tiles/ukraine-lite.pmtiles', location.href).href,
        landcoverTilesUrl: new URL('tiles/landcover.pmtiles', location.href).href,
        namesBaseUrl: new URL('tiles/', location.href).href,
        hillshadeTilesUrl: new URL('tiles/hillshade.pmtiles', location.href).href,
        regionsRefreshMs: 5000,
        onThreatSelect: (info, latlng, updateOnly) => {
            if (threatSelectHandler) threatSelectHandler(info, latlng, updateOnly);
        },
        minZoom: 3,
        get threatIconScale() {
            return window.matchMedia('(max-width: 560px), (max-height: 500px)').matches ? 0.75 : 1;
        },
        get clusterIconScale() {
            return window.matchMedia('(max-width: 560px), (max-height: 500px)').matches ? 0.7 : 1;
        },
        getStrings () {
            return ready.then(() => {
                return strings;
            });
        },
        getSettings () {
            return Promise.resolve({ language, theme: 'system' });
        },
        getBaseMapUrl () {
            return Promise.resolve(effectiveDark() ? 'basemap-dark.svg' : 'basemap-light.svg');
        },
        isDataLoaded () {
            return ready.then(() => Boolean(state));
        },
        getActiveAlertCount () {
            return ready.then(() => {
                return state ? state.total : 0;
            });
        },
        getDailyPeaks () {
            return ready.then(() => {
                return state ? state.peaks : { alertPeak: 0, threatPeak: 0 };
            });
        },
        getAlertedRegions () {
            return ready.then(() => {
                const regions = state ? state.regions : { oblasts: [], raions: [], kyivRaions: [] };
                return {
                    oblasts: regions.oblasts.map(withNames),
                    raions: regions.raions.map(withNames),
                    kyivRaions: regions.kyivRaions || [],
                };
            });
        },
        getOccupiedTerritory () {
            return Promise.all([ready, firstData]).then(() => {
                return occupied;
            });
        },
        getWeather () {
            return fetchJson('/public/weather').catch(() => null);
        },
        getThreats () {
            return ready.then(() => {
                return threats;
            });
        },
        getThreatsConfirmedAt () {
            return ready.then(() => (features.threats ? threatsConfirmedAt : Date.now()));
        },
        getClockOffset () {
            const sorted = [...clockOffsets].sort((a, b) => a - b);
            return Promise.resolve(sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0);
        },
        onThreatsUpdated (callback) {
            threatListeners.push(callback);
        },
        getKyivTracks () {
            return ready.then(() => {
                return features.kyiv ? pollKyiv().then(() => kyiv) : null;
            });
        },
        onKyivTracksUpdated (callback) {
            kyivListeners.push(callback);
        },
        takeScreenshot,
        openExternal,
        onForceKyivMode () {},
        onFocusRegion () {},
        consumePendingFocusRegion () {
            return Promise.resolve(null);
        },
        onMapReady (api) {
            mapApi = api;
            mapReadyListeners.forEach((listener) => {
                listener(api);
            });
        },
        consumePendingKyivMode () {
            return Promise.resolve(location.hash === '#kyiv');
        },
    };

    function reloadKeepingMode() {
        const kyiv = Boolean(document.querySelector('.kyiv-mode-active'));
        history.replaceState(null, '', location.pathname + location.search + (kyiv ? '#kyiv' : ''));
        location.reload();
    }

    window.alertMapWeb = {
        setThreatSelectHandler: (handler) => {
            threatSelectHandler = handler;
        },
        language,
        theme: themePreference,
        nativeMatchMedia,
        setTheme (next) {
            try {
                localStorage.setItem(THEME_KEY, next);
            } catch (err) {}
            reloadKeepingMode();
        },
        setLanguage (next) {
            try {
                localStorage.setItem(LANGUAGE_KEY, next);
            } catch (err) {}
            reloadKeepingMode();
        },
        ready,
        whenMapReady (listener) {
            if (mapApi) listener(mapApi);
            else mapReadyListeners.push(listener);
        },
        getFeatures () {
            return features;
        },
        onStatus (listener) {
            statusListeners.push(listener);
            listener({ live: connection.live, stale: connection.stale });
        },
    };
})();
