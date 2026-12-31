// Copyright (c) 2024-2027 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

const GAP = 8;
const tip = document.createElement('div');
tip.className = 'bar-tip';
tip.setAttribute('aria-hidden', 'true');
let owner = null;

function hide() {
    owner = null;
    tip.remove();
}

document.addEventListener('pointerover', (event) => {
    if (owner && !owner.contains(event.target)) hide();
});
document.documentElement.addEventListener('pointerleave', hide);
document.addEventListener('scroll', hide, true);

export function attachBarTip(bar, textAt) {
    const show = (event) => {
        const box = bar.getBoundingClientRect();
        const share = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 0.9999);
        const [title, note] = textAt(share);
        const heading = document.createElement('strong');
        heading.textContent = title;
        tip.replaceChildren(heading, note);
        if (!tip.isConnected) document.body.appendChild(tip);
        owner = bar;
        const left = Math.min(Math.max(event.clientX - tip.offsetWidth / 2, GAP), document.documentElement.clientWidth - tip.offsetWidth - GAP);
        const above = box.top - tip.offsetHeight - GAP;
        tip.style.left = `${left}px`;
        tip.style.top = `${above >= GAP ? above : box.bottom + GAP}px`;
    };
    bar.addEventListener('pointerenter', show);
    bar.addEventListener('pointermove', show);
    bar.addEventListener('pointerleave', hide);
}
