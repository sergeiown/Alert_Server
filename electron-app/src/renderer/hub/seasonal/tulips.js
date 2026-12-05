// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import * as A from './art.js';

const { f, bezierPoint } = A;
const pts = (arr) => arr.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');

const SETS = {
  red: ['#ff9a86', '#e2342e', '#8f1216'],
  pink: ['#ffdbe4', '#f27b9c', '#b23c66'],
  yellow: ['#fff6c2', '#f7c93a', '#c98514'],
  peach: ['#ffe6cf', '#f6a067', '#c25d28'],
};

function tulipDefs() {
  return Object.entries(SETS)
    .map(([k, [l, m, d]]) => `<linearGradient id="tF-${k}" x1="0" y1="1" x2="0.15" y2="0"><stop offset="0" stop-color="${d}"/><stop offset="0.45" stop-color="${m}"/><stop offset="1" stop-color="${l}"/></linearGradient><linearGradient id="tB-${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${d}"/><stop offset="1" stop-color="${m}"/></linearGradient><linearGradient id="tS-${k}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${d}"/><stop offset="0.6" stop-color="${m}"/><stop offset="1" stop-color="${l}"/></linearGradient>`)
    .join('') + `<linearGradient id="stemG" x1="0" x2="1"><stop offset="0" stop-color="#3f7a33"/><stop offset="0.5" stop-color="#6aa856"/><stop offset="1" stop-color="#3a6e2e"/></linearGradient>
    <linearGradient id="ribP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd6e2"/><stop offset="0.5" stop-color="#f29ab4"/><stop offset="1" stop-color="#c35e80"/></linearGradient>`;
}

function head(x, y, s, ang, k) {
  const S = (v) => f(v * s);
  const back = `<path d="M${S(-0.3)} ${S(0.28)} C ${S(-0.46)} ${S(-0.1)}, ${S(-0.22)} ${S(-0.56)}, 0 ${S(-0.64)} C ${S(0.22)} ${S(-0.56)}, ${S(0.46)} ${S(-0.1)}, ${S(0.3)} ${S(0.28)} Z" fill="url(#tB-${k})"/>`;
  const left = `<path d="M${S(0.04)} ${S(0.44)} C ${S(-0.44)} ${S(0.42)}, ${S(-0.52)} ${S(-0.04)}, ${S(-0.38)} ${S(-0.52)} C ${S(-0.26)} ${S(-0.36)}, ${S(-0.06)} ${S(-0.2)}, ${S(0.06)} ${S(0.06)} Z" fill="url(#tS-${k})"/>`;
  const right = `<path d="M${S(-0.04)} ${S(0.44)} C ${S(0.44)} ${S(0.42)}, ${S(0.52)} ${S(-0.04)}, ${S(0.38)} ${S(-0.52)} C ${S(0.26)} ${S(-0.36)}, ${S(0.06)} ${S(-0.2)}, ${S(-0.06)} ${S(0.06)} Z" fill="url(#tB-${k})"/>`;
  const front = `<path d="M${S(-0.27)} ${S(0.26)} C ${S(-0.33)} ${S(-0.1)}, ${S(-0.14)} ${S(-0.5)}, ${S(0.02)} ${S(-0.6)} C ${S(0.15)} ${S(-0.48)}, ${S(0.33)} ${S(-0.1)}, ${S(0.27)} ${S(0.26)} C ${S(0.2)} ${S(0.46)}, ${S(-0.2)} ${S(0.46)}, ${S(-0.27)} ${S(0.26)} Z" fill="url(#tF-${k})"/>`;
  const veins = [-0.12, 0, 0.12].map((v) => `<path d="M${S(v * 0.6)} ${S(0.36)} Q ${S(v * 1.3)} ${S(-0.1)} ${S(v + 0.02)} ${S(-0.46)}" stroke="#fff" stroke-opacity="0.18" stroke-width="0.7" fill="none"/>`).join('');
  const gloss = `<path d="M${S(-0.2)} ${S(0.18)} C ${S(-0.24)} ${S(-0.08)}, ${S(-0.12)} ${S(-0.36)}, ${S(-0.02)} ${S(-0.48)}" stroke="#fff" stroke-opacity="0.45" stroke-width="${f(Math.max(1, s * 0.035))}" fill="none" stroke-linecap="round"/>`;
  const shadowFold = `<path d="M${S(0.06)} ${S(0.42)} C ${S(0.2)} ${S(0.2)}, ${S(0.24)} ${S(-0.1)}, ${S(0.16)} ${S(-0.42)}" stroke="#000" stroke-opacity="0.14" stroke-width="${f(s * 0.05)}" fill="none" stroke-linecap="round"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})">${back}${right}${left}${front}${veins}${shadowFold}${gloss}</g>`;
}

function blade(curve, width, dark, flip = false) {
  const n = 40;
  const e1 = [];
  const e2 = [];
  const mid = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = bezierPoint(curve, t);
    const q = bezierPoint(curve, Math.min(1, t + 0.01));
    const r = bezierPoint(curve, Math.max(0, t - 0.01));
    const tx = q[0] - r[0];
    const ty = q[1] - r[1];
    const len = Math.hypot(tx, ty) || 1;
    const w = width * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)) ** 0.7 * (1 - t * 0.25);
    const nx = (-ty / len) * w * 0.5;
    const ny = (tx / len) * w * 0.5;
    e1.push([p[0] + nx, p[1] + ny]);
    e2.push([p[0] - nx, p[1] - ny]);
    mid.push([p[0] + nx * 0.15, p[1] + ny * 0.15]);
  }
  const light = dark ? '#74b05e' : '#62a04c';
  const deep = dark ? '#4a8a3c' : '#3c7432';
  const [a, b] = flip ? [deep, light] : [light, deep];
  return `<polygon points="${pts([...e1, ...mid.slice().reverse()])}" fill="${a}"/><polygon points="${pts([...mid, ...e2.slice().reverse()])}" fill="${b}"/><polyline points="${pts(mid)}" stroke="#fff" stroke-opacity="0.18" stroke-width="0.6" fill="none"/>`;
}

function stem(from, to, bend) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const c = `M${f(x1)} ${f(y1)} C ${f(x1 + bend)} ${f(y1 + (y2 - y1) * 0.4)}, ${f(x2 - bend * 0.3)} ${f(y2 - (y2 - y1) * 0.35)}, ${f(x2)} ${f(y2)}`;
  return `<path d="${c}" stroke="url(#stemG)" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
}

function bouquet(dark) {
  const base = [1138, 160];
  const flowers = [
    [1162, 38, 34, 12, 'red', 6],
    [1056, 40, 36, -14, 'pink', -10],
    [1108, 30, 34, 0, 'yellow', -4],
    [1000, 72, 33, -28, 'red', -14],
    [1078, 88, 31, -12, 'peach', -6],
    [1140, 84, 30, 8, 'pink', 4],
    [1030, 112, 29, -24, 'yellow', -12],
  ];
  const tip = (x, y, s, ang) => {
    const rad = (ang * Math.PI) / 180;
    return [x - Math.sin(rad) * s * 0.42, y + Math.cos(rad) * s * 0.42];
  };
  const out = [];
  out.push(blade([[1132, 190], [1080, 150], [1010, 128], [952, 140]], 17, dark));
  out.push(blade([[1150, 190], [1182, 140], [1196, 96], [1182, 64]], 14, dark, true));
  for (const [x, y, s, ang, , bend] of flowers) out.push(stem(tip(x, y, s, ang), [base[0] + bend * 0.4, 200], bend));
  out.push(blade([[1136, 190], [1110, 150], [1060, 112], [1030, 118]], 14, dark, true));
  flowers.forEach(([x, y, s, ang, k], i) => {
    const [tx, ty] = tip(x, y, s, ang);
    out.push(`<g class="nod" style="transform-origin:${f(tx)}px ${f(ty)}px;animation-delay:-${i * 0.9}s">${head(x, y, s, ang, k)}</g>`);
  });
  out.push(blade([[1144, 192], [1150, 160], [1168, 128], [1206, 118]], 13, dark));
  out.push(`<g transform="translate(${base[0]} ${base[1]})">
    <path d="M-15 -5 Q 0 -9 15 -5 L 15 5 Q 0 1 -15 5 Z" fill="url(#ribP)"/>
    <path d="M-1 -1 C -10 -16, -30 -14, -26 -2 C -23 7, -10 4, -1 -1 Z" fill="url(#ribP)"/>
    <path d="M1 -1 C 10 -16, 30 -14, 26 -2 C 23 7, 10 4, 1 -1 Z" fill="url(#ribP)"/>
    <path d="M-4 -2 C -12 -10, -21 -10, -22 -4" stroke="#a84a6c" stroke-opacity="0.45" stroke-width="1.2" fill="none"/>
    <path d="M4 -2 C 12 -10, 21 -10, 22 -4" stroke="#a84a6c" stroke-opacity="0.45" stroke-width="1.2" fill="none"/>
    <path d="M-2 2 C -6 10, -10 16, -16 22 L -10 22 C -5 16, -2 10, 0 3 Z" fill="#e889a6"/>
    <path d="M2 2 C 6 10, 10 15, 15 20 L 18 14 C 12 11, 6 7, 3 2 Z" fill="#d7708f"/>
    <ellipse rx="5" ry="5.5" fill="#f4a8be"/><path d="M-2.5 -3 q 2.5 -1.5 5 0" stroke="#fff" stroke-opacity="0.7" stroke-width="1" fill="none"/>
  </g>`);
  return `<g class="sway-s" style="transform-origin:1138px 200px">${out.join('')}</g>`;
}

export { bouquet, tulipDefs };
