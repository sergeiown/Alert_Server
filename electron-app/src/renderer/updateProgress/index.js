// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const icon = document.getElementById('icon');
const statusText = document.getElementById('statusText');
const progressBar = document.getElementById('progressBar');
const percentText = document.getElementById('percentText');
const failureText = document.getElementById('failureText');

window.alertServerUpdate.onProgress((percent) => {
    const rounded = Math.round(percent);
    progressBar.value = rounded;
    percentText.textContent = `${rounded}%`;
});

window.alertServerUpdate.onStatus((text) => {
    statusText.textContent = text;
});

window.alertServerUpdate.onFailed(({ title, body }) => {
    statusText.textContent = title;
    failureText.textContent = body;
    failureText.hidden = false;
    progressBar.hidden = true;
    percentText.hidden = true;
});

async function main() {
    const strings = await window.alertServerUpdate.getStrings();
    icon.src = await window.alertServerUpdate.getIcon();

    document.title = strings.appName;
    if (!statusText.textContent) statusText.textContent = strings.updateProgressTitle;
}

main();
