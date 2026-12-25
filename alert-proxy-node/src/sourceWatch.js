// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const crypto = require('node:crypto');
const store = require('./store');
const lib = require('./lib');
const perfStats = require('./perfStats');
const { getLocationLookup } = require('./locations');
const { describe, contractProblems, emptyMemory, learn } = require('./sourceShape');
const { SOURCES, PAGES } = require('./sourceSpecs');

const SHAPES_KEY = 'sourceWatchShapes';
const NEWS_KEY = 'sourceWatchNews';
const PAGES_KEY = 'sourceWatchPages';
const LEARNING_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_EVERY_MS = 10 * 60 * 1000;
const PAGE_TIMEOUT_MS = 30 * 1000;
const DAILY_FROM_HOUR = 5;
const DEFAULT_PATIENCE = 3;
const MAX_NEWS = 200;
const MAX_CHANGED_LINES = 20;
const MAX_LINE_LENGTH = 300;

const memories = store.get(SHAPES_KEY) || {};
const pages = store.get(PAGES_KEY) || {};
let news = store.get(NEWS_KEY) || [];
const observedAt = new Map();
const contracts = new Map();
let savedAt = Date.now();

const shortHash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 16);

const isLearning = (memory, now) => now - memory.since < LEARNING_MS;
const sourceOf = (name) => SOURCES[name] || {};

function isBroken(name) {
    const contract = contracts.get(name);
    return Boolean(contract && contract.badInRow >= (sourceOf(name).patience || DEFAULT_PATIENCE));
}

function addNews(item, now) {
    const id = shortHash([item.source, item.kind, item.path, item.value].join('|'));
    const known = news.find((entry) => entry.id === id);
    if (known) {
        known.count += 1;
        known.lastAt = now;
        return;
    }
    news = [...news, { id, ...item, count: 1, firstAt: now, lastAt: now }].slice(-MAX_NEWS);
    store.put(NEWS_KEY, news);
    console.log(`[sources] ${item.source}: new ${item.kind} ${[item.path, item.value].filter(Boolean).join(' = ')}`);
}

function noteContract(name, problems, now) {
    const wasBroken = isBroken(name);
    const before = contracts.get(name);
    if (!problems.length) {
        contracts.delete(name);
        if (wasBroken) console.log(`[sources] ${name}: the expected fields are back`);
        return;
    }
    contracts.set(name, { badInRow: before ? before.badInRow + 1 : 1, since: before ? before.since : now, problems });
}

function save() {
    savedAt = Date.now();
    store.put(SHAPES_KEY, memories);
}

function study(name, readSample, now) {
    let sample;
    try {
        sample = readSample();
    } catch (err) {
        noteContract(name, [{ path: '', problem: 'unreadable' }], now);
        return;
    }

    const spec = sourceOf(name);
    const shape = describe(sample, spec.values);
    noteContract(name, contractProblems(shape, spec), now);

    if (!memories[name]) memories[name] = emptyMemory(now);
    const learning = isLearning(memories[name], now);
    const found = learn(memories[name], shape, now);
    if (!learning) found.forEach((item) => addNews({ source: name, ...item }, now));
    if (found.length || now - savedAt >= SAVE_EVERY_MS) save();
}

function observe(name, readSample, lane = '') {
    const now = Date.now();
    const key = `${name} ${lane}`;
    if (now - (observedAt.get(key) || 0) < sourceOf(name).everyMs) return;
    observedAt.set(key, now);
    try {
        perfStats.timed('sources: observe', () => study(name, readSample, now));
    } catch (err) {
        console.error(`[sources] ${name}`, err && err.stack ? err.stack : err);
    }
}

function changedLines(before, after) {
    const had = new Set(before);
    const has = new Set(after);
    const added = after.filter((line) => !had.has(line));
    const removed = before.filter((line) => !has.has(line));
    const shorten = (lines) => lines.slice(0, MAX_CHANGED_LINES).map((line) => line.slice(0, MAX_LINE_LENGTH));
    return { added: shorten(added), removed: shorten(removed), addedCount: added.length, removedCount: removed.length };
}

async function readPage(page, readers) {
    if (page.reader) return readers[page.reader]();
    const response = await fetch(page.url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
}

async function checkPage(page, readers, day) {
    const known = pages[page.key] || {};
    try {
        const lines = page.lines(await readPage(page, readers));
        if (!lines.length) throw new Error('nothing to compare');
        const now = Date.now();
        const value = shortHash(lines.join('\n'));
        const changed = known.value !== undefined && known.value !== value;
        if (changed) addNews({ source: page.key, kind: 'page', path: page.url || '', value, details: changedLines(known.lines, lines) }, now);
        pages[page.key] = { value, lines, day, checkedAt: now, changedAt: changed ? now : known.changedAt || null, error: null };
    } catch (err) {
        pages[page.key] = { ...known, error: err.message };
    }
}

async function runDailyIfDue(readers) {
    const now = new Date();
    const today = lib.kyivDateKey(now);
    const timeHasCome = lib.kyivHour(now.toISOString()) >= DAILY_FROM_HOUR;
    const due = PAGES.filter(({ key }) => !pages[key] || !pages[key].day || (timeHasCome && pages[key].day !== today));
    for (const page of due) await checkPage(page, readers, today);
    if (due.length) store.put(PAGES_KEY, pages);
}

function accept(payload) {
    const ids = Array.isArray(payload && payload.ids) ? new Set(payload.ids.map(String)) : null;
    if (!ids && !(payload && payload.all === true)) return false;
    news = ids ? news.filter((item) => !ids.has(item.id)) : [];
    store.put(NEWS_KEY, news);
    return true;
}

function describeSource(name, now) {
    const memory = memories[name];
    const contract = isBroken(name) ? contracts.get(name) : null;
    return {
        name,
        official: Boolean(sourceOf(name).official),
        samples: memory ? memory.samples : 0,
        lastAt: memory && memory.at ? memory.at : null,
        learningUntil: memory && isLearning(memory, now) ? memory.since + LEARNING_MS : null,
        fields: memory ? Object.entries(memory.fields).map(([path, field]) => ({ path, types: field.types, always: field.always, last: field.last })) : [],
        values: memory ? Object.entries(memory.values).map(([path, seen]) => ({ path, values: Object.keys(seen) })) : [],
        problems: contract ? contract.problems : [],
        brokenSince: contract ? contract.since : null,
    };
}

function isOurRegion(line) {
    const [id] = line.split(' ');
    return lib.UKRAINEALARM_IGNORED_REGION_IDS.has(id) || getLocationLookup().has(String(lib.ukraineAlarmUid(id)));
}

function describePage(page) {
    const known = pages[page.key] || {};
    const unknown = page.directory && known.lines ? known.lines.filter((line) => !isOurRegion(line)) : null;
    return {
        name: page.key,
        url: page.url || null,
        checkedAt: known.checkedAt || null,
        changedAt: known.changedAt || null,
        error: known.error || null,
        lineCount: known.lines ? known.lines.length : 0,
        ...(unknown ? { unknownCount: unknown.length, unknown: unknown.slice(0, MAX_CHANGED_LINES) } : {}),
    };
}

function getReport() {
    const now = Date.now();
    return {
        generatedAt: new Date(now).toISOString(),
        sources: Object.keys(SOURCES).map((name) => describeSource(name, now)),
        pages: PAGES.map(describePage),
        news: [...news].sort((a, b) => b.firstAt - a.firstAt),
    };
}

function getSummary() {
    const broken = Object.keys(SOURCES)
        .filter(isBroken)
        .map((name) => ({ name, official: Boolean(sourceOf(name).official), path: contracts.get(name).problems[0].path, problem: contracts.get(name).problems[0].problem }));
    return { news: news.length, broken };
}

module.exports = { observe, save, runDailyIfDue, accept, getReport, getSummary };
