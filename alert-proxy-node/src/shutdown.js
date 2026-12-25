// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const GRACE_MS = 3000;

function installShutdown({ server, closeSockets, steps, exit = (code) => process.exit(code), graceMs = GRACE_MS }) {
    let stopping = false;
    let finished = false;

    const finish = () => {
        if (finished) return;
        finished = true;
        steps.forEach(([label, step]) => {
            try {
                step();
            } catch (err) {
                console.error(`[shutdown] ${label}`, err && err.stack ? err.stack : err);
            }
        });
        exit(0);
    };

    const stop = (signal) => {
        if (stopping) return;
        stopping = true;
        console.log(`[shutdown] ${signal}: closing connections`);
        setTimeout(finish, graceMs);
        server.close(finish);
        closeSockets();
    };

    ['SIGTERM', 'SIGINT'].forEach((signal) => process.on(signal, () => stop(signal)));
    return { stop };
}

module.exports = { installShutdown };
