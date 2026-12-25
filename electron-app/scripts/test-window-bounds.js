// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const assert = require('assert');
const { keepOnScreen } = require('../src/main/windows/windowBounds');

const main = { x: 0, y: 0, width: 1920, height: 1040 };
const second = { x: 1920, y: 0, width: 1280, height: 984 };
const check = (name, fn) => {
    fn();
    console.log(`ok - ${name}`);
};
const window = (x, y, width = 1360, height = 880) => ({ x, y, width, height });

check('a window on a screen stays exactly where it was', () => {
    [window(100, 60), window(1900, 40), window(-1000, 200), window(1600, 900)].forEach((bounds) => {
        assert.strictEqual(keepOnScreen(bounds, [main, second], main), bounds, JSON.stringify(bounds));
    });
});

check('a window left on a disconnected screen comes back whole', () => {
    assert.deepStrictEqual(keepOnScreen(window(2400, 100), [main], main), window(560, 100));
    assert.deepStrictEqual(keepOnScreen(window(-1900, -300), [main], main), window(0, 0));
});

check('a window whose header is above the screen can be grabbed again', () => {
    assert.deepStrictEqual(keepOnScreen(window(200, -60), [main], main), window(200, 0));
});

check('a window bigger than the screen left is fitted to it', () => {
    assert.deepStrictEqual(keepOnScreen(window(4000, 4000, 2500, 1400), [second], second), { x: 1920, y: 0, width: 1280, height: 984 });
});
