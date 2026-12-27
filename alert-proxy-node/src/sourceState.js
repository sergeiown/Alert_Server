// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const logbook = require('./logbook');

const MINUTE_MS = 60 * 1000;

function createSourceState(name, { now = Date.now, warn = console.warn, info = logbook.info } = {}) {
    const state = { name, okAt: null, error: null, failedSince: null };
    return {
        ok() {
            if (state.error) info(`${name}: works again after ${Math.max(1, Math.round((now() - state.failedSince) / MINUTE_MS))} min`);
            Object.assign(state, { okAt: now(), error: null, failedSince: null });
        },
        fail(message) {
            if (state.error !== message) warn(`${name}: ${message}`);
            if (!state.error) state.failedSince = now();
            state.error = message;
        },
        restore(okAt) {
            state.okAt = okAt;
        },
        get okAt() {
            return state.okAt;
        },
        get error() {
            return state.error;
        },
        describe() {
            return { okAgeMs: state.okAt === null ? null : now() - state.okAt, failingMs: state.failedSince === null ? null : now() - state.failedSince, error: state.error };
        },
    };
}

module.exports = { createSourceState };
