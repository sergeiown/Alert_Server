// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const logbook = require('./logbook');

const MINUTE_MS = 60 * 1000;
const QUIET_MS = 60 * MINUTE_MS;

function createSourceState(name, { now = Date.now, warn = console.warn, info = logbook.info } = {}) {
    const state = { name, okAt: null, error: null, failedSince: null, reported: false };
    const minutesDown = () => Math.round((now() - state.failedSince) / MINUTE_MS);
    return {
        ok() {
            if (state.reported) info(`${name}: works again after ${minutesDown()} min`);
            Object.assign(state, { okAt: now(), error: null, failedSince: null, reported: false });
        },
        fail(message) {
            if (state.failedSince === null) state.failedSince = now();
            state.error = message;
            if (state.reported || now() - state.failedSince < QUIET_MS) return;
            state.reported = true;
            warn(`${name}: no data for ${minutesDown()} min, ${message}`);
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
