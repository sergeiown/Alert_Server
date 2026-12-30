# <img src="docs/images/icon.png" alt="" width="32" height="32" align="absmiddle" /> Alert Server

[![Windows](https://img.shields.io/badge/platform-windows-0078D6?logo=windows&logoColor=white)](https://en.wikipedia.org/wiki/List_of_Microsoft_Windows_versions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/sergeiown/Alert_Server/blob/main/LICENSE)
[![Release](https://img.shields.io/github/v/release/sergeiown/Alert_Server)](https://github.com/sergeiown/Alert_Server/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/sergeiown/Alert_Server/total)](https://github.com/sergeiown/Alert_Server/releases)

[![English](https://img.shields.io/badge/-English-blue)](https://github.com/sergeiown/Alert_Server/blob/main/README.md)
[![Українська](https://img.shields.io/badge/-%D0%A3%D0%BA%D1%80%D0%B0%D1%97%D0%BD%D1%81%D1%8C%D0%BA%D0%B0-lightgrey)](https://github.com/sergeiown/Alert_Server/blob/main/README-UA.md)

> **Disclaimer. The aggressor state's full-scale war against Ukraine has been ongoing since February 2014 and escalated into a full invasion on February 24, 2022. The entire territory of Ukraine remains a zone of active hostilities and potential missile threat. Stay vigilant, never ignore air raid alerts, and follow safety guidelines.**

A Windows app that keeps an eye on air-raid alerts across Ukraine so you don't have to. It cross-checks three sources - [alerts.in.ua](https://alerts.in.ua/), [UkraineAlarm](https://www.ukrainealarm.com/) and [Neptun](https://neptun.in.ua) - so one of them having a bad day doesn't leave you in the dark, and it tells you what matters for the regions you pick: a notification, a live threat map, a forecast of alerts, the attack statistics, and a few things that matter when the sky is quiet: power outages, severe weather and official messages. It lives in the tray, stays out of your way and speaks up when it should.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/main-window-en-dark.png">
  <img src="docs/images/main-window-en-light.png" alt="main window">
</picture>

## What it does

- **Notifications.** An alert starts or ends in your regions, its level changes, or the forecast says one is near: you get a Windows notification with a small map, an optional siren or voice, and the details one click away. Many alerts at once arrive as a single summary instead of a flood. Emergency-style notifications can even break through Do Not Disturb (Windows asks you to allow that once).
- **Live map.** Alerts by region and district, drones and missiles from Neptun, the front line, the weather in the big cities, and a close-up of Kyiv with threat tracking of its own (more on that below). It also runs in any browser, on a phone too.
- **Alert forecast.** For each of your regions: how long the current alert has lasted, how long such alerts usually last, and the odds of the next one in the coming hours. Statistics, not a crystal ball - see the [methodology](docs/forecast-methodology-en.md).
- **Information.** When the power goes out in your outage group, what the weather is up to, what the authorities have announced, and the attack statistics: today's alerts, threats and weapon usage. A reminder before an outage and a severe weather warning can arrive as notifications, if you ask for them.
- **Tray icon.** Green when it is calm, takes the color of the alert's level when it is not, and turns grey if data stops arriving, so a silent app never looks like a calm one.

## Using it

Left-click the tray icon to open **Current status**: a tile for every region you monitor, calm ones included. The main window behind it is a menu of tiles - status, live map, alert forecast, information, settings, event log and about - and the usual close cross sends it to the tray (a setting decides whether it quits instead). The status tile also keeps an eye on the calendar: it dresses up for holidays, and on days of remembrance it goes quiet and grey instead. There is a switch for that too, no hard feelings.

The **Live map** shows everything at once; the **Kyiv** button zooms into a circle of about 38 km around the capital. There every target heading for the city gets its type, its path so far and a rough idea of where it is going, districts are shaded by their alert level, and a feed keeps the notices of the last 12 hours. Click a target for its details, or zoom in until the bridges get their names. If some sign on the map leaves you puzzled, the **More details** button in the Information panel explains them all, with a separate guide for Kyiv. The feed, the weather, the legend and the other panels can each be switched off in the layers menu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/live-map-en-dark.png">
  <img src="docs/images/live-map-en-light.png" alt="live map">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/live-map-kyiv-en-dark.png">
  <img src="docs/images/live-map-kyiv-en-light.png" alt="live map, Kyiv districts">
</picture>

**Settings** is a carousel of four tiles: the regions to monitor (pick them on the map or in a searchable tree - one tick on a region covers everything inside it), general options, sound (siren or voice, how many repeats, volume, quieting other apps while it plays, a test button, and quiet night hours when only red-level and ballistic alerts get to make a sound) and notifications, including how long each kind stays on screen and whether it is an emergency one.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/settings-carousel-en-dark.png">
  <img src="docs/images/settings-carousel-en-light.png" alt="settings, tile carousel">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/settings-window-en-dark.png">
  <img src="docs/images/settings-window-en-light.png" alt="settings window">
</picture>

**Information** gathers what is worth knowing between the alerts. It has two groups of pages.

*For your regions* (outages and weather can be shown as tiles or as a compact list):

- **Power outages.** Pick your region and outage group and see the hours for today and tomorrow, what is on right now and when the next outage is due. In Kyiv city and in Dnipropetrovsk, Lviv and Mykolaiv regions the group can be found by address. Hours are shown for 11 areas where the power company publishes a schedule a program can read reliably. For the rest there is an honest card with a link to the company's page, because a guessed schedule is worse than none. When emergency outages cancel the schedule, the card says so instead of showing hours nobody follows. Optionally, a notification arrives before the lights go out: 30 minutes ahead by default, anything from 5 minutes to 3 hours if you prefer.
- **Weather and warnings.** Current weather and a two-day outlook for the places you monitor, plus severe weather warnings from the Ukrainian Hydrometeorological Center. Those can come as notifications too, from the level you choose. They wait politely if there is an alert going on.
- **Official messages.** Evacuation, curfew, water, heating, roads and the like, picked automatically from the official channels of regional and Kyiv city administrations, each with a link to the original. The messages are in Ukrainian, and the automatic picker is not infallible.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/info-outages-en-dark.png">
  <img src="docs/images/info-outages-en-light.png" alt="information, power outages">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/info-weather-en-dark.png">
  <img src="docs/images/info-weather-en-light.png" alt="information, weather and warnings">
</picture>

*Attack statistics:* alerts today with a 24-hour dial, threats seen by Neptun over the last 30 days, and weapon usage from a public dataset (see [Data sources & credits](#data-sources--credits)).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/info-stats-en-dark.png">
  <img src="docs/images/info-stats-en-light.png" alt="information, threats over 30 days">
</picture>

A notification looks like this: the affected region on a small map, colored by the alert's level, with the threat named when it is known, and a green one when the alert is over, with how long it lasted. Click it for the location, level, start time and a button to open the map.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/alert-en-dark.png">
  <img src="docs/images/alert-en-light.png" alt="alert notification">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/cancel-en-dark.png">
  <img src="docs/images/cancel-en-light.png" alt="alert over notification">
</picture>

The **Alert forecast** window, the **Event log** (every start, exit, alert, sleep and reconnect, always written in English) and **About** (with a feedback form, in case something bothers you) complete the set.

## How it works

The app doesn't talk to the alert services itself. It talks to a small self-hosted server that does the heavy lifting once for everyone:

- **One watcher instead of three per user.** The server follows all three sources, merges them into a single picture and pushes every change to the apps over a WebSocket. A source that goes quiet is frozen rather than read as an all-clear, so an upstream hiccup never turns into a false "alert cancelled". If the server itself is unreachable, the app switches to Neptun directly and comes back as soon as the server answers.
- **Kyiv gets its own eyes.** For the capital the server runs a monitor of its own. It reads open public channels where monitoring services report air threats in real time, recognises the weapon, the place and the heading in each message and builds tracks out of them. A target gains confidence as independent sources confirm it (a repost of the same message does not count), and one that nobody mentions any more fades away instead of haunting the map forever. Only the processed result reaches the app: no message texts, no channel names. If the monitor goes quiet, the Kyiv view falls back to Neptun by itself and says so. Like any picture built from public reports, it can be late or wrong, so the official alert is still the one that counts.
- **A shared archive.** Every alert and threat the server sees is stored (with daily backups), and the forecast, the statistics and the occupied-territory layer are computed there. That is why a fresh install has a full history and a forecast from the first minute.
- **Outages, weather and messages.** The server collects these too, once for everyone, and hands out ready answers. When a source goes silent, the app says so instead of showing yesterday's schedule as today's.
- **Privacy.** Users are counted by a random installation ID that is tied to neither a person nor a device, and only its hash is stored, with the app version and the country. IP addresses are not stored; they live briefly in memory to limit request rates. Your outage group stays on your computer. An address typed into the outage group search goes from the app straight to the power company's website, bypassing the project's server, and is not saved anywhere by the app.

<p align="center"><img src="docs/images/architecture-en.svg" width="480" alt="Alert Server architecture"></p>

## Web map

No Windows machine at hand? The same live map runs in any browser, on a phone too: **[alert-proxy-ua.duckdns.org/live](https://alert-proxy-ua.duckdns.org/live/)**. Nothing to install, no account, no cookies, no trackers.

- On iOS, iPadOS and Android you can add it to the Home Screen and it launches full screen like an app.
- Ukrainian and English, light, dark or automatic theme, remembered in your own browser only.
- The weather layer is there as well and switches off in the layers menu.
- It is an unofficial source and can lag behind or be incomplete, so always follow the official alert signals.

Its source lives in [web-map/](web-map/) and reuses the desktop app's map code.

## Installation

Download the latest `Alert Server Setup x.x.x.exe` from [Releases](https://github.com/sergeiown/Alert_Server/releases) and run it. It is a standard per-user installer: no administrator rights, a Start Menu shortcut and an uninstaller included.

The first start opens a single page: your regions, the alert sound and autostart. Skip it and nothing breaks - the app keeps an eye on Kyiv until you tell it otherwise.

After that, updates take care of themselves. The app checks for a new version after launch and then every hour (adjustable in Settings), shows what changed and asks whether to update now or later, and never interrupts you while an alert is active in one of your regions. Now and then an update is marked as mandatory, for example when the server depends on it. Alerts keep working throughout.

## Data sources & credits

The current-alerts data comes from three feeds merged on the project's own server and delivered over a persistent WebSocket connection - [alerts.in.ua](https://alerts.in.ua/) (polled at the pace its API allows) and [UkraineAlarm](https://www.ukrainealarm.com/) (a webhook plus regular snapshots, which also carry the severity level and threat description), both used through that server, plus Neptun below. Beyond that:

- **[Neptun](https://neptun.in.ua)** - live threat tracking (drones, missiles) shown on the Live map across the country and as the backup of the Kyiv view, and also the third of the current-alerts feeds (severity levels, and a stand-in if the two above stop responding). Relayed by the project's server so that a single connection serves everyone, with a direct connection as a fallback; its [API terms](https://neptun.in.ua/api-terms) allow free commercial and non-commercial use and ask for a visible link to NEPTUN next to the data, which the map shows in-app and which is given here too.
- **Open public channels** - the raw material of the Kyiv threat view: real-time reports about air threats over the capital that monitoring services publish openly. They are read and processed on the project's own server; only the derived target types and positions are passed on, and the original messages are never republished.
- **[Open-Meteo](https://open-meteo.com/)** - current weather and the short outlook in the Information section, on the status tiles and on the Live map. Weather data by Open-Meteo.com, **licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) - attribution required**, given in-app and here; the free API is for **non-commercial use only**. The numbers are rounded, otherwise shown as received.
- **[MeteoAlarm](https://meteoalarm.org/)** (EUMETNET) - severe weather warnings issued by the Ukrainian Hydrometeorological Center. Data provided by EUMETNET members, **licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) - attribution required**, given in-app and here. The app matches the warnings to your regions and refreshes them every few minutes, so for the very latest version check [meteoalarm.org](https://meteoalarm.org/).
- **Power companies** - the outage schedules, read from what each company publishes itself: Lvivoblenergo, Mykolaivoblenergo, Cherkasyoblenergo, Rivneoblenergo and Khmelnytskoblenergo on their websites, Kharkivoblenergo and Kirovohradoblenergo in their Telegram channels. The four DTEK networks (Kyiv city and Kyiv, Dnipropetrovsk and Odesa regions) come through the open [outage-data-ua](https://github.com/uapowerguardkit/outage-data-ua) mirror, an independent project by Alexander Tartmin (MIT for its own code; the schedules belong to the company). The group by address is looked up in the public directories of Lvivoblenergo, Mykolaivoblenergo and [YASNO](https://yasno.ua/) (Kyiv and Dnipro). Every card names the company and links to its page, which always has the final word.
- **Official channels of regional and Kyiv city military administrations** on Telegram - the Official messages page. Only the messages about safety and utilities are picked, quoted with a link to the original and dropped after one to three days.
- **[DeepState](https://deepstatemap.live/)** - the front line shown on the Live map, mirrored daily via [cyterat/deepstate-map-data](https://github.com/cyterat/deepstate-map-data) (GPL-3.0). Fetched and cached by the project's server as a live data feed, not bundled code. The DeepStateMap.live [license agreement](https://deepstatemap.live/license-en.html) lets anyone reuse its visual and text materials with a link back (given in-app and here) and keeps its API for volunteer and defence projects. This project does not touch that API: it reads the public GitHub mirror, and if the mirror ever goes away the layer simply disappears. The server raises a warning when the mirror stops updating.
- **[OpenStreetMap](https://www.openstreetmap.org/copyright)** (via [Protomaps](https://protomaps.com/) basemap builds, rendered with [protomaps-leaflet](https://github.com/protomaps/protomaps-leaflet)) - the street-level layer of the Live map in the app and in the web map: roads, water, buildings and place names at every zoom, and the Kyiv close-up view. **Data licensed [ODbL](https://opendatacommons.org/licenses/odbl/) - attribution required**, shown on the map and given here. Extracts of Kyiv and of the whole country are hosted on the project's own server, so no third-party tile service ever sees who opens the map. Those extracts (`kyiv-wide.pmtiles` for the Kyiv circle, the trimmed `ukraine-lite.pmtiles` without the layers the map never draws and `ukraine-places.pmtiles` with place names, all publicly downloadable from the project server) and the place-name search index built from them (`names-ukraine.json`), and the list of coordinates the weather is requested for, are derived from OpenStreetMap data, so they stay under ODbL as well.
- **[ESA WorldCover](https://esa-worldcover.org/)** (via the [VersaTiles](https://versatiles.org/) `landcover-vectors` tileset, which also burns in OpenStreetMap land use, hence ODbL applies to it too) - the muted ground colours under the Live map: forests, fields, steppe. © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Hosted on the project server as `landcover.pmtiles`, a cut of that tileset for Ukraine.
- **[Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)** (via the [VersaTiles](https://versatiles.org/) `hillshade-vectors` tileset) - the barely-there relief shading. Mapzen lists the underlying elevation sources and their credits on its attribution page, linked here and in the app. Hosted on the project server as `hillshade.pmtiles`, a cut of that tileset for Ukraine.
- **[slawomirmatuszak/ukrainian_geodata](https://github.com/slawomirmatuszak/ukrainian_geodata)** - region, district, and city/community boundaries used throughout the Live map. **Licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) - attribution required**, given here.
- **[MapSVG](https://mapsvg.com/maps/ukraine)** - the base Ukraine outline used for the region-picker map and notification thumbnails. Free to use, including commercially, no attribution required by its own terms.
- **[Vadimkin/ukrainian-air-raid-sirens-dataset](https://github.com/Vadimkin/ukrainian-air-raid-sirens-dataset)** (MIT) - several years of real nationwide siren history, imported once, at oblast level, into the server's alert archive, so the all-time counters in the Forecast reach back to February 2022. Not bundled with the app, not fetched at runtime.
- **["Massive Missile Attacks on Ukraine"](https://www.kaggle.com/datasets/piterfm/massive-missile-attacks-on-ukraine) by Petro Ivaniuk (piterfm), via Kaggle** - the data behind the Weapon usage page of the Information section, refreshed automatically through the project's server (the Kaggle credentials never leave it). **Licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)**: attribution required, **non-commercial use only**, and share-alike (that page is effectively a derivative presentation of this data). This app is free and non-commercial, which satisfies the NC term, but it's a real constraint worth knowing about. Also worth noting: as of this writing, the dataset's own upstream source (Ukrainian Air Force public reporting) stopped publishing new figures on August 10, 2026, so the automatic refresh may not surface new data past that date until/unless that changes. The dataset marks such rows (`status_data`): rows with hidden or merely inferred counts are left out of the totals, and the page says how many were skipped.
- **[DB-IP](https://db-ip.com)** - the free IP-to-country database the backend uses for anonymous per-country usage statistics (IP Geolocation by DB-IP). **Licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) - attribution required**, given here.
- **Bundled libraries** (Leaflet, protomaps-leaflet and the packages they build on) - copyright notices and license texts are reproduced in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **[Leaflet](https://leafletjs.com/)** (BSD-2-Clause) powers the Live map, together with a [fullscreen control](https://github.com/sergeiown/Leaflet_FullScreen_Button) - an earlier plugin project of mine for Leaflet that turned out to fit right in here.
- **[IBM Plex](https://www.ibm.com/plex/)** (Sans and Mono, [SIL Open Font License 1.1](electron-app/src/renderer/shared/fonts/OFL.txt)) - the typeface of the whole interface: Plex Sans in every app window and in the web map (street labels on the map included), Plex Mono in the event log. The font files travel with the app and with the web map, so no third-party font service ever sees who opens it. Only the native Windows bits (tray menu, system notifications) keep the system font, because Windows does not let apps change those.

## Removal

Use the `Alert Server` entry in Windows Settings → Apps, or the uninstaller shortcut created alongside the Start Menu shortcut.

## Contribution

If you have suggestions or want to propose improvements to the project, please open a pull request.

## License

[Copyright (c) 2024-2027 Serhii I. Myshko](https://github.com/sergeiown/Alert_Server/blob/main/LICENSE) - MIT License

MIT covers the code of this project only. The data and third-party material it shows keep their own licenses and terms, listed above with each source (for example, the weapon usage data is non-commercial only), so check those before reusing or redistributing anything beyond the code.
