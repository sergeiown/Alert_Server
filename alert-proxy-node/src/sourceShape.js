// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const ITEM = '[]';
const MAX_FIELDS = 400;
const MAX_VALUES = 150;
const MAX_VALUE_LENGTH = 120;

function typeOf(value) {
    if (value === null || value === undefined) return 'null';
    return Array.isArray(value) ? 'array' : typeof value;
}

function parentOf(path) {
    if (path.endsWith(ITEM)) return null;
    const dot = path.lastIndexOf('.');
    return dot === -1 ? '' : path.slice(0, dot);
}

function createPaths() {
    const known = new Map();
    return (path, step) => {
        if (!known.has(path)) known.set(path, new Map());
        const steps = known.get(path);
        if (!steps.has(step)) steps.set(step, step === ITEM || !path ? `${path}${step}` : `${path}.${step}`);
        return steps.get(step);
    };
}

function describe(root, valuePaths = []) {
    const watched = new Set(valuePaths);
    const inside = createPaths();
    const fields = new Map();
    const objects = new Map();
    const values = new Map();

    const noteField = (path, type) => {
        if (!fields.has(path)) fields.set(path, { types: new Set(), count: 0 });
        const field = fields.get(path);
        field.types.add(type);
        field.count += 1;
    };

    const noteValue = (path, value) => {
        if (!watched.has(path) || value === null || value === undefined || typeof value === 'object') return;
        if (!values.has(path)) values.set(path, new Set());
        values.get(path).add(String(value).slice(0, MAX_VALUE_LENGTH));
    };

    const walk = (path, value) => {
        const type = typeOf(value);
        noteValue(path, value);
        if (type === 'array') {
            const inner = inside(path, ITEM);
            value.forEach((item) => {
                noteField(inner, typeOf(item));
                walk(inner, item);
            });
        } else if (type === 'object') {
            objects.set(path, (objects.get(path) || 0) + 1);
            Object.keys(value).forEach((key) => {
                const inner = inside(path, key);
                noteField(inner, typeOf(value[key]));
                walk(inner, value[key]);
            });
        }
    };

    walk('', root);
    return { root: typeOf(root), fields, objects, values };
}

function contractProblems(shape, { root, required = {} }) {
    if (root && shape.root !== root) return [{ path: '', problem: 'type', found: shape.root, expected: root }];

    return Object.entries(required).flatMap(([path, expected]) => {
        const total = shape.objects.get(parentOf(path)) || 0;
        const field = shape.fields.get(path);
        const count = field ? field.count : 0;
        if (count < total) return [{ path, problem: 'missing', count: total - count, total }];
        const wrong = field ? [...field.types].filter((type) => !expected.includes(type)) : [];
        return wrong.length ? [{ path, problem: 'type', found: wrong.join(', '), expected: expected.join(', ') }] : [];
    });
}

const own = (map, key) => (Object.hasOwn(map, key) ? map[key] : undefined);

const emptyMemory = (now) => ({ since: now, samples: 0, at: 0, fields: {}, objects: {}, values: {} });

function learnFields(memory, shape, now) {
    const news = [];
    shape.fields.forEach(({ types, count }, path) => {
        const parent = parentOf(path);
        const everywhere = parent !== null && count === shape.objects.get(parent);
        const known = own(memory.fields, path);
        if (!known) {
            if (Object.keys(memory.fields).length >= MAX_FIELDS) return;
            memory.fields[path] = { types: [...types], always: everywhere && !own(memory.objects, parent), last: now };
            news.push({ kind: 'field', path, value: [...types].join(', ') });
            return;
        }
        known.last = now;
        [...types].filter((type) => !known.types.includes(type)).forEach((type) => {
            known.types.push(type);
            news.push({ kind: 'type', path, value: type });
        });
    });
    return news;
}

function learnAbsences(memory, shape) {
    return Object.entries(memory.fields).flatMap(([path, known]) => {
        if (!known.always) return [];
        const total = shape.objects.get(parentOf(path)) || 0;
        const field = shape.fields.get(path);
        const count = field ? field.count : 0;
        if (count >= total) return [];
        known.always = false;
        return [{ kind: 'missing', path, value: `${total - count}/${total}` }];
    });
}

function learnValues(memory, shape, now) {
    const news = [];
    shape.values.forEach((seen, path) => {
        if (!own(memory.values, path)) memory.values[path] = {};
        const known = memory.values[path];
        seen.forEach((value) => {
            if (own(known, value) === undefined) {
                if (Object.keys(known).length >= MAX_VALUES) return;
                news.push({ kind: 'value', path, value });
            }
            known[value] = now;
        });
    });
    return news;
}

function learn(memory, shape, now) {
    const news = [...learnAbsences(memory, shape), ...learnFields(memory, shape, now), ...learnValues(memory, shape, now)];
    shape.objects.forEach((_, path) => (memory.objects[path] = now));
    memory.samples += 1;
    memory.at = now;
    return news;
}

module.exports = { describe, contractProblems, emptyMemory, learn };
