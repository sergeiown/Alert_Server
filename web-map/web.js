// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

(function () {
    'use strict';

    const web = window.alertMapWeb;
    const isEnglish = web.language === 'English';

    const text = isEnglish
        ? {
              notice: 'Unofficial source: data may be delayed or incomplete. Always follow the official air-raid sirens.',
              about: 'About',
              creditsShort: '© OpenStreetMap · all sources',
              statusLive: 'Live',
              statusPolling: 'Updating',
              statusStale: 'Data is stale',
              statusTitle: 'Connection status',
              title: 'About this map',
              warningTitle: 'Important',
              warning:
                  'This is an unofficial, informational map. It is not an official alert system and must not be your only source or used for critical decisions. Updates can be delayed and data can contain errors. When the official siren sounds, go to a shelter.',
              dataTitle: 'Data',
              alertsLine: 'Alerts:',
              alertsNote: 'merged on the server and pushed to this page as soon as they change.',
              neptunLine: 'Threat data:',
              neptunNote: 'Data: Air alert map',
              kyivLine: 'Threats over Kyiv:',
              kyivNote: 'our own monitoring of public reports by monitoring services, processed on the project server; NEPTUN steps in as a backup if it goes quiet.',
              frontLine: 'Front line: open data from',
              frontNote: 'read from a public GitHub mirror of the DeepStateMap.live data, updated daily.',
              mapTitle: 'Map',
              mapText:
                  'Streets, water and place names come from OpenStreetMap (ODbL) via Protomaps, ground colours from ESA WorldCover (CC BY 4.0), relief shading from Mapzen, region and district boundaries from slawomirmatuszak/ukrainian_geodata (CC BY 4.0). The map engine is Leaflet (BSD-2-Clause), the font is IBM Plex (OFL). All map files are served from the project server, so no third-party service sees who opens the map.',
              privacyTitle: 'Privacy',
              privacyText:
                  'No cookies and no trackers. Your language, theme and layer choices are kept only in your browser. IP addresses are not written to logs or a database; they are held briefly in memory only to limit abusive request rates. Only anonymous per-page counters are kept.',
              openSourceTitle: 'Open source',
              openSourceText: 'The code of this map and its server is open (the Kyiv monitoring itself is not):',
              close: 'Close',
              updateAvailable: 'A new version of the map is available',
              updateAction: 'Update',
          }
        : {
              notice: 'Неофіційне джерело: дані можуть запізнюватись або бути неповними. Завжди дотримуйтесь офіційних сигналів тривоги.',
              about: 'Про сервіс',
              creditsShort: '© OpenStreetMap · усі джерела',
              statusLive: 'Наживо',
              statusPolling: 'Оновлення',
              statusStale: 'Дані застаріли',
              statusTitle: 'Стан з’єднання',
              title: 'Про цю мапу',
              warningTitle: 'Важливо',
              warning:
                  'Це неофіційна інформаційна мапа. Вона не є офіційною системою оповіщення, не має бути вашим єдиним джерелом і не призначена для критичних рішень. Оновлення можуть запізнюватись, а дані містити помилки. Коли лунає офіційна сирена, прямуйте в укриття.',
              dataTitle: 'Дані',
              alertsLine: 'Тривоги:',
              alertsNote: 'зводяться на сервері й надсилаються на цю сторінку одразу, щойно змінюються.',
              neptunLine: 'Дані про загрози:',
              neptunNote: 'Дані: Карта повітряних тривог',
              kyivLine: 'Загрози над Києвом:',
              kyivNote: 'власний моніторинг публічних повідомлень моніторингових служб, обробляється на сервері проєкту; якщо він замовкне, на заміну автоматично стає NEPTUN.',
              frontLine: 'Лінія фронту: відкриті дані',
              frontNote: 'береться з публічного дзеркала даних DeepStateMap.live на GitHub, оновлюється щодня.',
              mapTitle: 'Мапа',
              mapText:
                  'Вулиці, вода й назви - з OpenStreetMap (ODbL) через Protomaps, кольори поверхні - з ESA WorldCover (CC BY 4.0), тіні рельєфу - з Mapzen, кордони областей і районів - з slawomirmatuszak/ukrainian_geodata (CC BY 4.0). Рушій мапи - Leaflet (BSD-2-Clause), шрифт - IBM Plex (OFL). Усі файли мапи віддає сервер проєкту, тож жоден сторонній сервіс не бачить, хто її відкриває.',
              privacyTitle: 'Приватність',
              privacyText:
                  'Без cookies і трекерів. Вибір мови, теми та шарів зберігається лише у вашому браузері. IP-адреси не записуються в журнали чи базу даних; вони короткочасно лишаються в пам’яті лише для обмеження надмірної частоти запитів. Зберігаються тільки знеособлені лічильники за сторінками.',
              openSourceTitle: 'Відкритий код',
              openSourceText: 'Код цієї мапи та її сервера відкритий (крім самого моніторингу Києва):',
              close: 'Закрити',
              updateAvailable: 'Доступна нова версія мапи',
              updateAction: 'Оновити',
          };

    function el(tag, attrs, children) {
        const node = document.createElement(tag);
        Object.keys(attrs || {}).forEach((key) => {
            if (key === 'text') node.textContent = attrs[key];
            else node.setAttribute(key, attrs[key]);
        });
        (children || []).forEach((child) => {
            node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
        });
        return node;
    }

    function link(href, label) {
        return el('a', { href, target: '_blank', rel: 'noopener noreferrer', text: label });
    }

    function syncThemeColor() {
        const color = getComputedStyle(document.body).backgroundColor;
        if (!color) return;
        document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.remove());
        document.head.appendChild(el('meta', { name: 'theme-color', content: color }));
    }

    syncThemeColor();
    window.matchMedia('(max-width: 560px), (max-height: 500px)').addEventListener('change', syncThemeColor);

    document.getElementById('webNotice').textContent = text.notice;

    const root = document.documentElement;
    if (!(root.requestFullscreen || root.webkitRequestFullscreen)) root.classList.add('no-fullscreen');

    const fullscreenProto = L.Control.FullScreenButton && L.Control.FullScreenButton.prototype;
    if (fullscreenProto) {
        const enterOrExit = fullscreenProto._toggleFullScreenElement;
        fullscreenProto._toggleFullScreenElement = function (element, enter) {
            return enterOrExit.call(this, document.documentElement, enter);
        };
    }

    const darkQuery = web.nativeMatchMedia('(prefers-color-scheme: dark)');
    if (web.theme === 'auto' && typeof darkQuery.addEventListener === 'function') {
        darkQuery.addEventListener('change', () => {
            location.reload();
        });
    }

    const resetViewport = () => {
        window.scrollTo(0, 0);
        window.dispatchEvent(new Event('resize'));
    };
    window.addEventListener('orientationchange', () => {
        [100, 400, 900].forEach((delay) => setTimeout(resetViewport, delay));
    });
    window.addEventListener('pageshow', resetViewport);

    const bar = document.getElementById('webBar');
    function syncBarHeight() {
        const below = parseFloat(getComputedStyle(bar).marginBottom) || 0;
        document.documentElement.style.setProperty('--web-bar-height', `${bar.offsetHeight + below}px`);
    }
    syncBarHeight();
    if (typeof ResizeObserver === 'function') new ResizeObserver(syncBarHeight).observe(bar);

    const SETTINGS_KEY = 'alertmap.settings';
    function loadSettings() {
        try {
            return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {};
        } catch (err) {
            return {};
        }
    }
    function saveSettings(settings) {
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        } catch (err) {}
    }

    const threatSheet = document.getElementById('threatSheet');
    const threatSheetBody = document.getElementById('threatSheetBody');
    const threatClose = document.getElementById('threatClose');
    threatClose.setAttribute('aria-label', text.close);

    let sheetShowsThreat = false;
    function hideThreatSheet() {
        threatSheet.hidden = true;
        sheetShowsThreat = false;
    }

    threatClose.addEventListener('click', hideThreatSheet);
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') hideThreatSheet();
    });

    const phoneLayout = () => window.matchMedia('(max-width: 560px), (max-height: 500px)').matches;

    web.whenMapReady((api) => {
        const showSheet = (info, latlng, updateOnly) => {
            threatSheetBody.innerHTML = info;
            threatSheet.hidden = false;
            if (!updateOnly && latlng && !api.map.getContainer().classList.contains('kyiv-mode-active')) {
                const sideLayout = window.matchMedia('(max-height: 500px)').matches;
                api.map.panInside(
                    latlng,
                    sideLayout
                        ? { paddingTopLeft: [70, 40], paddingBottomRight: [threatSheet.offsetWidth + 24, 24] }
                        : { paddingTopLeft: [70, 110], paddingBottomRight: [30, threatSheet.offsetHeight + 24] }
                );
            }
        };

        window.alertMapWeb.setThreatSelectHandler((info, latlng, updateOnly) => {
            if (!info) {
                if (sheetShowsThreat) hideThreatSheet();
                return;
            }
            if (updateOnly && (threatSheet.hidden || !sheetShowsThreat)) return;
            sheetShowsThreat = true;
            showSheet(info, latlng, updateOnly);
        });

        api.map.on('popupopen', (event) => {
            const popup = event.popup;
            if (!phoneLayout() || !popup.isOpen()) return;
            const content = popup.getElement() && popup.getElement().querySelector('.leaflet-popup-content');
            if (!content) return;
            const info = content.innerHTML;
            const latlng = popup.getLatLng();
            api.map.closePopup(popup);
            sheetShowsThreat = false;
            api.map.fire('threatdeselect');
            showSheet(info, latlng, false);
        });

        new MutationObserver(() => {
            const card = document.querySelector('.kt-info');
            if (card && !card.hidden) hideThreatSheet();
        }).observe(api.map.getContainer(), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
    });

    web.whenMapReady((api) => {
        const credits = api.map.attributionControl && api.map.attributionControl.getContainer();
        const creditsBox = document.getElementById('webCredits');
        if (credits) creditsBox.appendChild(credits);
        const creditsToggle = el('button', { type: 'button', id: 'webCreditsShort', 'aria-expanded': 'false', text: text.creditsShort });
        creditsToggle.addEventListener('click', () => creditsToggle.setAttribute('aria-expanded', String(creditsBox.classList.toggle('open'))));
        creditsBox.prepend(creditsToggle);

        const settings = loadSettings();
        const saved = settings.layers || {};

        if (api.map.hasLayer(api.layers.hints)) api.map.removeLayer(api.layers.hints);
        api.layersControl.removeLayer(api.layers.hints);
        delete api.layers.hints;

        const touchDevice = window.matchMedia('(pointer: coarse)').matches;

        Object.keys(api.layers).forEach((name) => {
            const wanted = name in saved ? saved[name] : name !== 'legend' || !touchDevice;
            if (!wanted && api.map.hasLayer(api.layers[name])) api.map.removeLayer(api.layers[name]);
        });

        api.map.on('overlayadd overlayremove', (event) => {
            const classes = api.map.getContainer().classList;
            if (classes.contains('kyiv-mode-active') || classes.contains('map-transitioning')) return;

            const name = Object.keys(api.layers).find((key) => {
                return api.layers[key] === event.layer;
            });
            if (!name) return;

            const current = loadSettings();
            current.layers = current.layers || {};
            current.layers[name] = event.type === 'overlayadd';
            saveSettings(current);
        });
    });

    const languageBox = document.getElementById('webLanguage');
    [
        ['Ukrainian', 'UA'],
        ['English', 'EN'],
    ].forEach((entry) => {
        const button = el('button', { type: 'button', text: entry[1], 'aria-pressed': String(web.language === entry[0]) });
        button.addEventListener('click', () => {
            if (web.language !== entry[0]) web.setLanguage(entry[0]);
        });
        languageBox.appendChild(button);
    });

    const THEME_ORDER = ['auto', 'light', 'dark'];
    const THEME_ICON = {
        auto: '<circle cx="8" cy="8" r="6"/><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor"/>',
        light: '<circle cx="8" cy="8" r="3"/><path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M13 3l-1.4 1.4M4.4 11.6 3 13"/>',
        dark: '<path d="M13.5 9.6A6 6 0 0 1 6.4 2.5a6 6 0 1 0 7.1 7.1z"/>',
    };
    const themeLabels = isEnglish
        ? { auto: 'Theme: automatic', light: 'Theme: light', dark: 'Theme: dark' }
        : { auto: 'Тема: автоматична', light: 'Тема: світла', dark: 'Тема: темна' };
    const themeButton = document.getElementById('webTheme');
    themeButton.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${THEME_ICON[web.theme]}</svg>`;
    themeButton.title = themeLabels[web.theme];
    themeButton.setAttribute('aria-label', themeLabels[web.theme]);
    themeButton.addEventListener('click', () => {
        web.setTheme(THEME_ORDER[(THEME_ORDER.indexOf(web.theme) + 1) % THEME_ORDER.length]);
    });

    const statusButton = document.getElementById('webStatus');
    statusButton.title = text.statusTitle;
    web.onStatus((status) => {
        const mode = status.stale ? 'stale' : status.live ? 'live' : 'polling';
        statusButton.className = `web-chip${mode === 'stale' ? ' stale' : ''}`;
        statusButton.replaceChildren(
            el('span', { class: 'dot' }),
            el('span', { class: 'label', text: mode === 'stale' ? text.statusStale : mode === 'live' ? text.statusLive : text.statusPolling })
        );
    });

    const aboutButton = document.getElementById('webAbout');
    aboutButton.textContent = text.about;

    const dialog = document.getElementById('aboutDialog');
    document.getElementById('aboutClose').setAttribute('aria-label', text.close);

    function buildAbout() {
        const features = web.getFeatures();
        const dataList = el('ul', {}, [
            el('li', {}, [`${text.alertsLine} `, link('https://alerts.in.ua/', 'alerts.in.ua'), ', ', link('https://www.ukrainealarm.com/', 'UkraineAlarm'), ` - ${text.alertsNote}`]),
        ]);

        if (features.threats) {
            dataList.appendChild(el('li', {}, [`${text.neptunLine} `, link('https://neptun.in.ua/', 'NEPTUN'), ` (${text.neptunNote} - NEPTUN)`]));
        }
        if (features.kyiv) {
            dataList.appendChild(el('li', {}, [`${text.kyivLine} ${text.kyivNote}`]));
        }
        if (features.occupied) {
            dataList.appendChild(el('li', {}, [`${text.frontLine} `, link('https://deepstatemap.live/', 'DeepStateMap.live'), ` - ${text.frontNote}`]));
        }

        const body = document.getElementById('aboutBody');
        body.replaceChildren(
            el('h2', { id: 'aboutTitle', text: text.title }),
            el('div', { class: 'about-warning' }, [el('strong', { text: `${text.warningTitle}. ` }), text.warning]),
            el('h3', { text: text.dataTitle }),
            dataList,
            el('h3', { text: text.mapTitle }),
            el('p', { text: text.mapText }),
            el('h3', { text: text.privacyTitle }),
            el('p', { text: text.privacyText }),
            el('h3', { text: text.openSourceTitle }),
            el('p', {}, [`${text.openSourceText} `, link('https://github.com/sergeiown/Alert_Server', 'github.com/sergeiown/Alert_Server')])
        );
    }

    aboutButton.addEventListener('click', () => {
        buildAbout();
        if (typeof dialog.showModal === 'function') dialog.showModal();
    });

    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });

    const HAPTIC_TARGETS = [
        '#webChrome button',
        '#webChrome a',
        '#threatClose',
        '#aboutClose',
        '#updateBanner button',
        '.leaflet-control a',
        '.leaflet-control-layers label',
        '.hint-head',
        '.kt-close',
        '.kt-threat[data-warn]',
        '[data-feed-toggle]',
        '[data-ref]',
    ].join(',');
    const appleTouch = /iP(?:hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    function addHapticSwitch(control) {
        if (control.querySelector(':scope > .haptic-switch')) return;
        if (getComputedStyle(control).position === 'static') control.style.position = 'relative';
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.setAttribute('switch', '');
        toggle.className = 'haptic-switch';
        toggle.tabIndex = -1;
        toggle.setAttribute('aria-hidden', 'true');
        toggle.addEventListener('click', (event) => {
            event.stopPropagation();
            control.click();
        });
        control.appendChild(toggle);
    }

    function setUpHaptics() {
        if (!window.matchMedia('(pointer: coarse)').matches) return;
        if (!appleTouch) {
            if (typeof navigator.vibrate !== 'function') return;
            document.addEventListener(
                'click',
                (event) => {
                    if (event.target instanceof Element && event.target.closest(HAPTIC_TARGETS)) navigator.vibrate(8);
                },
                true
            );
            return;
        }
        let queued = false;
        const scan = () => {
            queued = false;
            document.querySelectorAll(HAPTIC_TARGETS).forEach(addHapticSwitch);
        };
        scan();
        new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(scan);
        }).observe(document.body, { childList: true, subtree: true });
    }

    setUpHaptics();

    const VERSION_CHECK_MS = 10 * 60 * 1000;
    let loadedVersion = null;
    let updateBanner = null;

    function fetchVersion() {
        return fetch('version.json', { cache: 'no-store' })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => (data && data.v ? data.v : null))
            .catch(() => null);
    }

    function showUpdateBanner() {
        if (updateBanner) return;
        const button = el('button', { type: 'button', text: text.updateAction });
        button.addEventListener('click', () => location.reload());
        updateBanner = el('div', { id: 'updateBanner', role: 'status' }, [el('span', { text: text.updateAvailable }), button]);
        document.body.appendChild(updateBanner);
    }

    function checkVersion() {
        if (loadedVersion === null || updateBanner) return;
        fetchVersion().then((version) => {
            if (version && version !== loadedVersion) showUpdateBanner();
        });
    }

    fetchVersion().then((version) => {
        loadedVersion = version;
    });
    setInterval(() => {
        if (!document.hidden) checkVersion();
    }, VERSION_CHECK_MS);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) checkVersion();
    });
})();
