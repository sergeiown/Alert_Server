// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import { mountStats } from './stats.js';
import { buildAuthoritiesTab } from './authorities.js';
import { buildOutagesTab } from './outages.js';
import { buildWeatherTab } from './weather.js';

const REFRESH_MS = 5 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const SOON_MS = 8 * 1000;

async function main() {
    const strings = await window.alertServerInfo.getStrings();
    const settings = await window.alertServerInfo.getSettings();
    const isEnglish = settings.language === 'English';
    const content = document.getElementById('content');
    const menu = document.getElementById('menu');
    const header = document.getElementById('infoHeader');
    const notify = document.getElementById('notifyLine');

    document.title = strings.infoWindowTitle;

    let leave = null;
    let opened = null;

    const notifyText = {
        outages: (now) => now.outageNotifyEnabled && strings.infoNotifyOutage.replace('{minutes}', now.outageNotifyMinutes),
        weather: (now) => now.weatherNotifyEnabled && strings.infoNotifyWeather.replace('{levels}', strings[`weatherNotifyFrom${now.weatherNotifyLevel}`]),
    };
    async function showNotifyLine() {
        const tab = opened;
        if (!notifyText[tab]) {
            notify.hidden = true;
            return;
        }
        const now = await window.alertServerInfo.getSettings().catch(() => null);
        if (!now || tab !== opened) return;
        notify.querySelector('span').textContent = (now.visualNotificationsEnabled && notifyText[tab](now)) || strings.infoNotifyOff;
        notify.hidden = false;
    }
    notify.querySelector('button').textContent = strings.infoNotifySetup;
    notify.querySelector('button').addEventListener('click', () => window.alertServerInfo.openNotifySettings(opened));
    window.addEventListener('focus', showNotifyLine);
    document.addEventListener('visibilitychange', () => !document.hidden && showNotifyLine());

    const message = (text) => {
        content.innerHTML = '';
        const p = document.createElement('p');
        p.className = 'info-note';
        p.textContent = text;
        content.appendChild(p);
    };

    function showWeather() {
        let shown = true;
        let soon = null;
        const draw = async (first) => {
            if (first) message(strings.trendsLoading);
            const data = await window.alertServerInfo.getWeather().catch(() => null);
            if (!shown) return;
            if (!data || !data.weather) {
                message(strings.infoWeatherNoData);
                return;
            }
            const opened = content.querySelector('details[open]') !== null;
            const top = content.scrollTop;
            content.innerHTML = '';
            content.appendChild(buildWeatherTab(data, strings, isEnglish));
            if (opened && content.querySelector('details')) content.querySelector('details').open = true;
            content.scrollTop = top;
            if (data.weather.waiting) {
                clearTimeout(soon);
                soon = setTimeout(() => draw(false), SOON_MS);
            }
        };
        draw(true);
        const timer = setInterval(() => draw(false), REFRESH_MS);
        return () => {
            shown = false;
            clearInterval(timer);
            clearTimeout(soon);
        };
    }

    function showOutages() {
        let shown = true;
        const draw = async (first, changed = false) => {
            if (first) message(strings.trendsLoading);
            const data = await window.alertServerInfo.getOutages().catch(() => null);
            if (!shown || (!first && !changed && content.querySelector('.outage-search')) || (!first && content.contains(document.activeElement) && document.activeElement.tagName === 'SELECT')) return;
            if (!data || !data.outages) {
                message(strings.infoOutagesNoData);
                return;
            }
            const top = content.scrollTop;
            content.innerHTML = '';
            content.appendChild(
                buildOutagesTab(data, strings, isEnglish, async (picks) => {
                    document.activeElement.blur();
                    await window.alertServerInfo.setOutagePicks(picks);
                    draw(false, true);
                }, () => draw(false, true))
            );
            content.scrollTop = top;
        };
        draw(true);
        const timer = setInterval(() => draw(false), MINUTE_MS);
        return () => {
            shown = false;
            clearInterval(timer);
        };
    }

    const openedMessages = new Set();

    function showAuthorities() {
        let shown = true;
        const draw = async (first) => {
            if (first) message(strings.trendsLoading);
            const data = await window.alertServerInfo.getAuthorities().catch(() => null);
            if (!shown) return;
            if (!data || !data.authorities) {
                message(strings.infoAuthoritiesNoData);
                return;
            }
            const opened = content.querySelector('details[open]') !== null;
            const top = content.scrollTop;
            content.innerHTML = '';
            content.appendChild(buildAuthoritiesTab(data, strings, isEnglish, openedMessages));
            if (opened && content.querySelector('details')) content.querySelector('details').open = true;
            content.scrollTop = top;
        };
        draw(true);
        const timer = setInterval(() => draw(false), REFRESH_MS);
        return () => {
            shown = false;
            clearInterval(timer);
        };
    }

    const stats = (kind) => () => mountStats({ content, kind, strings, isEnglish });
    const groups = [
        [
            strings.infoGroupStats,
            [
                ['today', strings.trendsTabToday, stats('today')],
                ['threats', strings.trendsTabThreats, stats('threats')],
                ['weapons', strings.trendsTabAllTime, stats('weapons')],
            ],
        ],
        [
            strings.infoGroupRegions,
            [
                ['outages', strings.infoTabOutages, showOutages],
                ['weather', strings.infoTabWeather, showWeather],
                ['authorities', strings.infoTabAuthorities, showAuthorities],
            ],
        ],
    ];
    const buttons = new Map();
    const openTab = (name) => {
        const wanted = buttons.has(name) ? name : [...buttons.keys()][0];
        buttons.forEach(({ button }, key) => {
            button.classList.toggle('active', key === wanted);
            if (key === wanted) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        });
        const { label, show } = buttons.get(wanted);
        if (leave) leave();
        header.textContent = label;
        opened = wanted;
        showNotifyLine();
        content.innerHTML = '';
        content.scrollTop = 0;
        leave = show();
    };
    menu.setAttribute('aria-label', strings.infoHeader);
    groups.forEach(([title, items]) => {
        const heading = document.createElement('h2');
        heading.textContent = title;
        menu.appendChild(heading);
        items.forEach(([key, label, show]) => {
            const button = document.createElement('button');
            button.className = 'menu-item';
            button.type = 'button';
            button.textContent = label;
            button.addEventListener('click', () => openTab(key));
            buttons.set(key, { button, label, show });
            menu.appendChild(button);
        });
    });
    window.alertServerInfo.onShowTab(openTab);
    openTab(await window.alertServerInfo.takeTab());
}

main();
