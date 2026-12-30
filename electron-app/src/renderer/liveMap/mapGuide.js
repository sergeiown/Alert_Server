// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const LOITER =
    '<svg viewBox="0 0 40 40" width="34" height="34" fill="none" stroke="#cf5400" stroke-width="2.4" stroke-linecap="round"><path d="M20 5a15 15 0 0 1 15 15M20 35A15 15 0 0 1 5 20"/><path d="M31 17l4 5 4-5M1 23l4-5 4 5" stroke-linejoin="round"/></svg>';

const iconTheme = () => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
const swatch = (kind) => `<i class="about-swatch ${kind}"></i>`;

function make(tag, className, ...content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...content);
    return node;
}

function threatPicture(extra, count) {
    const badge = count ? `<span class="threat-cluster-badge">${count}</span>` : '';
    return `<span class="threat-icon threat-icon-palette ${extra}"><svg viewBox="0 0 24 24" width="24" height="24"><use href="#kti-${iconTheme()}-shahed"/></svg>${badge}</span>`;
}

function kyivPicture(key, { turn = 0, count = 0, extra = '' } = {}) {
    const badge = count ? `<span class="kt-cnt">${count}</span>` : '';
    return `<span class="about-target ${extra}"><svg viewBox="0 0 24 24" width="26" height="26" style="overflow: visible; transform: rotate(${turn}deg)"><use href="#kti-${iconTheme()}-${key}"/></svg>${badge}</span>`;
}

function buildSigns(text, { kyivMode, occupied = true, threats = true, kyiv = true }) {
    const toggle = document.querySelector('.leaflet-control-kyiv-toggle svg');
    const button = toggle ? `<b class="about-button">${toggle.outerHTML}</b>` : null;
    const levels = [
        [swatch('red') + swatch('yellow'), text.readLevels],
        [swatch('both'), text.readBoth],
    ];
    const country = [
        occupied && [swatch('occupied'), text.readOccupied],
        threats && [threatPicture('', 3), text.readCluster],
        threats && [threatPicture('threat-icon-uncertain', 0), text.readUncertain],
        kyiv && button && [button, text.readKyiv],
    ];
    const city = [
        [kyivPicture('jet', { turn: 55 }), text.kyivHeading],
        [kyivPicture('shahed', { count: 3 }), text.kyivCount],
        [kyivPicture('jet', { extra: 'stale' }), text.kyivStale],
        [kyivPicture('jet', { extra: 'blink' }), text.kyivBlink],
        [swatch('zone'), text.kyivZone],
        [LOITER, text.kyivLoiter],
        [swatch('outline'), text.kyivOutline],
        button && [button, text.kyivBack],
    ];
    const rows = [...levels, ...(kyivMode ? city : country)].filter(Boolean).map(([html, label]) => {
        const picture = make('span', 'about-sign');
        picture.innerHTML = html;
        return make('li', '', picture, make('span', '', label));
    });
    return make('ul', 'about-signs', ...rows);
}

const TEXTS = [
    'title', 'warningTitle', 'warning', 'readTitle', 'readLevels', 'readBoth', 'readOccupied', 'readCluster', 'readUncertain', 'readKyiv', 'readNote',
    'kyivTitle', 'kyivHeading', 'kyivCount', 'kyivStale', 'kyivBlink', 'kyivZone', 'kyivLoiter', 'kyivOutline', 'kyivBack', 'kyivNote', 'kyivBackup',
    'dataTitle', 'dataAlerts', 'dataThreats', 'dataKyiv', 'dataKyivNote', 'dataFront', 'dataFrontNote', 'dataWeather', 'close', 'more',
];

function readTexts(strings) {
    return Object.fromEntries(TEXTS.map((key) => [key, strings[`liveMapGuide${key[0].toUpperCase()}${key.slice(1)}`]]));
}

function addMapGuide(map, strings, openExternal) {
    const text = readTexts(strings);

    const link = (url, label) => {
        const button = make('button', 'about-link', label);
        button.type = 'button';
        button.addEventListener('click', () => openExternal(url));
        return button;
    };
    const neptun = () => link('https://neptun.in.ua/', 'Neptun');

    const close = make('button', 'about-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', text.close);
    const body = make('div');
    const dialog = make('dialog', '', close, body);
    dialog.id = 'aboutDialog';
    dialog.setAttribute('aria-labelledby', 'aboutTitle');
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });
    document.body.appendChild(dialog);

    const open = () => {
        const kyivMode = map.getContainer().classList.contains('kyiv-mode-active');
        const title = make('h2', '', kyivMode ? text.kyivTitle : text.title);
        title.id = 'aboutTitle';
        const alerts = [text.dataAlerts, [link('https://alerts.in.ua/', 'alerts.in.ua'), ', ', link('https://www.ukrainealarm.com/', 'UkraineAlarm')]];
        const weather = [text.dataWeather, [link('https://open-meteo.com/', 'Open-Meteo')]];
        const threats = kyivMode
            ? [[text.dataThreats, [text.kyivBackup, neptun()]]]
            : [
                  [text.dataThreats, [neptun()]],
                  [text.dataKyiv, [text.dataKyivNote]],
                  [text.dataFront, [link('https://deepstatemap.live/', 'DeepStateMap.live'), text.dataFrontNote]],
              ];
        const sources = [alerts, ...threats, weather].flatMap(([name, parts]) => [make('dt', '', name), make('dd', '', ...parts)]);
        body.replaceChildren(
            title,
            make('p', 'about-warning', make('strong', '', `${text.warningTitle} `), text.warning),
            make('h3', '', text.readTitle),
            buildSigns(text, { kyivMode }),
            make('p', 'about-note', kyivMode ? text.kyivNote : text.readNote),
            make('h3', '', text.dataTitle),
            make('dl', 'about-sources', ...sources)
        );
        dialog.showModal();
        dialog.scrollTop = 0;
    };

    const button = make('button', '', text.more);
    button.type = 'button';
    button.addEventListener('click', open);
    const row = make('div', 'hint-more leaflet-control', button);
    L.DomEvent.disableClickPropagation(row);
    map.attributionControl.getContainer().after(row);
}

export { addMapGuide, buildSigns, readTexts };
