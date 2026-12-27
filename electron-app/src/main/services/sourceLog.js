// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const { createOutageLog } = require('./outageLog');

function createSourceLog(label, { log, now } = {}) {
    const write = log || ((message) => require('./logger').logEvent(message, 'NETWORK'));
    const outage = createOutageLog({ label, log: write, now });
    const shown = new Map();

    function update(name, text) {
        if (shown.get(name) === text) return;
        shown.set(name, text);
        write(`Update (${name}): ${text}`);
    }

    return {
        update,
        ok: () => outage.isActive() && outage.recover(`${label}: restored`),
        fail: (reason) => outage.fail(`${label}: fetch failed: ${reason}`),
    };
}

module.exports = { createSourceLog };
