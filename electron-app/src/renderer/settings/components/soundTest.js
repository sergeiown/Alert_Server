// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

export function setupSoundTest(button, strings, api) {
    const labels = [strings.alertSoundTest, strings.alertSoundTestStop].map((text) => {
        const label = document.createElement('span');
        label.textContent = text;
        return label;
    });
    button.replaceChildren(...labels);

    api.onSoundTestEnded(() => button.classList.remove('running'));
    button.addEventListener('click', async () => {
        const started = await api.testSound();
        button.classList.toggle('running', started);
    });
}
