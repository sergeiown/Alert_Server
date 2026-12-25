// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const ENOUGH_TO_DOUBT = 3;
const CONFIRM_MS = 60 * 1000;

function createEmptyGuard() {
    let emptySince = 0;

    return {
        accepts(count, { before, elsewhere, continued, now }) {
            if (count > 0 || before < ENOUGH_TO_DOUBT) return true;
            if (!continued) emptySince = now;
            return elsewhere < ENOUGH_TO_DOUBT && now - emptySince >= CONFIRM_MS;
        },
    };
}

module.exports = { createEmptyGuard };
