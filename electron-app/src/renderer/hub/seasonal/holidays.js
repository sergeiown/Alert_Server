// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

import * as A from './art.js';
import { bouquet, tulipDefs } from './tulips.js';

const { f, rnd, reseed, bezierPoint } = A;
const W = 1200;
const H = 180;
const f2 = (n) => Math.round(n * 100) / 100;
const pts = (arr) => arr.map(([x, y]) => `${f(x)},${f(y)}`).join(' ');
const cubic = (c) => `M${c[0]} C${c[1]} ${c[2]} ${c[3]}`;
const svg = (body, defs = '') => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0" overflow="hidden"><defs>${defs}</defs>${body}</svg>`;

let ribbonSeq = 0;
const anim = (cls, ox, oy, body, delay = 0) => `<g class="${cls}" style="transform-origin:${f(ox)}px ${f(oy)}px;animation-delay:${f2(-delay)}s">${body}</g>`;

function ribbon(curve, { width, twists, phase = 0.4, colors, n = 120, notch = false, frames = 0, wave = 6, dur = 7 }) {
  const id = 'rbShade' + ribbonSeq++;
  const x0 = curve[0][0];
  const x1 = curve[3][0];
  const F = frames || 1;
  const geo = (k) => {
    const ang = (2 * Math.PI * k) / F;
    const c2 = frames ? curve.map((p, i) => (i === 0 ? p : [p[0], p[1] + wave * (i === 3 ? 0.6 : 1) * Math.sin(ang + i * 1.7)])) : curve;
    const ph = phase + (frames ? (Math.PI * k) / F : 0);
    const e1 = [];
    const e2 = [];
    const mid = [];
    const ops = [];
    const offs = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = bezierPoint(c2, t);
      const q = bezierPoint(c2, Math.min(1, t + 0.003));
      const r = bezierPoint(c2, Math.max(0, t - 0.003));
      const tx = q[0] - r[0];
      const ty = q[1] - r[1];
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      const c = Math.abs(Math.cos(ph + t * twists * Math.PI));
      const half = (width / 2) * (0.38 + 0.62 * c);
      const centre = notch && i === n ? [p[0] - (tx / len) * width * 0.5, p[1] - (ty / len) * width * 0.5] : p;
      const up = ny > 0 ? -1 : 1;
      e1.push([p[0] + nx * half * up, p[1] + ny * half * up]);
      e2.push([p[0] - nx * half * up, p[1] - ny * half * up]);
      mid.push(centre);
      if (i % 4 === 0) {
        ops.push(f2((1 - c) * 0.42));
        offs.push(f2((p[0] - x0) / (x1 - x0)));
      }
    }
    return { top: pts([...e1, ...mid.slice().reverse()]), bottom: pts([...mid, ...e2.slice().reverse()]), outline: pts([...e1, mid[mid.length - 1], ...e2.slice().reverse()]), edge: pts(e1), ops, offs };
  };
  const g = Array.from({ length: F }, (_, k) => geo(k));
  const an = (attr, key) => (frames ? `<animate attributeName="${attr}" dur="${dur}s" repeatCount="indefinite" values="${[...g.map((x) => x[key]), g[0][key]].join(';')}"/>` : '');
  const stops = g[0].offs.map((o, i) => `<stop offset="${o}" stop-color="#000" stop-opacity="${g[0].ops[i]}">${frames ? `<animate attributeName="stop-opacity" dur="${dur}s" repeatCount="indefinite" values="${[...g.map((x) => x.ops[i]), g[0].ops[i]].join(';')}"/>` : ''}</stop>`).join('');
  return `<g><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="0" x2="${x1}" y2="0">${stops}</linearGradient><polygon points="${g[0].top}" fill="${colors[0]}">${an('points', 'top')}</polygon><polygon points="${g[0].bottom}" fill="${colors[1]}">${an('points', 'bottom')}</polygon><polygon points="${g[0].outline}" fill="url(#${id})">${an('points', 'outline')}</polygon><polyline points="${g[0].edge}" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="0.8">${an('points', 'edge')}</polyline></g>`;
}

const heartD = (s) => `M0 ${f(s * 0.95)} C ${f(-s * 1.25)} ${f(s * 0.05)}, ${f(-s * 0.75)} ${f(-s * 0.95)}, 0 ${f(-s * 0.35)} C ${f(s * 0.75)} ${f(-s * 0.95)}, ${f(s * 1.25)} ${f(s * 0.05)}, 0 ${f(s * 0.95)} Z`;

function leaf(x, y, l, w, ang, fill, vein, bend = 0) {
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})"><path d="M0 0 C ${f(l * 0.25)} ${f(-w * 1.1 + bend)}, ${f(l * 0.7)} ${f(-w * 0.9 + bend)}, ${f(l)} ${f(bend)} C ${f(l * 0.7)} ${f(w * 0.9 + bend)}, ${f(l * 0.25)} ${f(w * 1.1 + bend)}, 0 0 Z" fill="${fill}"/>${vein ? `<path d="M${f(l * 0.05)} 0 Q ${f(l * 0.5)} ${f(bend * 0.6)} ${f(l * 0.9)} ${f(bend * 0.95)}" stroke="${vein}" stroke-width="0.7" fill="none" opacity="0.8"/>` : ''}</g>`;
}

const GRAIN = `<linearGradient id="grain" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3cf7a"/><stop offset="0.5" stop-color="#d39a36"/><stop offset="1" stop-color="#93601c"/></linearGradient>`;

function wheatEar(x, y, len, ang, dark, stem = 40) {
  const n = 9;
  const g = [];
  const awn = dark ? '#e9c98a' : '#b98a3e';
  g.push(`<path d="M0 ${stem} Q 2 ${stem / 2} 0 0" stroke="${dark ? '#c9a45a' : '#a77c33'}" stroke-width="1.6" fill="none"/>`);
  for (let k = 0; k < n; k++) {
    const yk = -k * (len / n);
    const s = 1 - k * 0.05;
    for (const side of [-1, 1]) {
      g.push(`<path d="M${f(side * 2.2)} ${f(yk - 6 * s)} l ${f(side * 5)} ${f(-15 * s)}" stroke="${awn}" stroke-width="0.6" opacity="0.85"/>`);
      g.push(`<ellipse cx="${f(side * 2.6 * s)}" cy="${f(yk - 2)}" rx="${f(2.7 * s)}" ry="${f(5.2 * s)}" transform="rotate(${side * 22} ${f(side * 2.6 * s)} ${f(yk - 2)})" fill="url(#grain)" stroke="#7d521a" stroke-width="0.35"/>`);
    }
  }
  g.push(`<ellipse cx="0" cy="${f(-len - 1)}" rx="2.2" ry="5" fill="url(#grain)"/><path d="M0 ${f(-len - 5)} l 0 -16" stroke="${awn}" stroke-width="0.6"/>`);
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)})">${g.join('')}</g>`;
}

function sunflower(x, y, r) {
  const petals = [];
  for (const [ring, col, off] of [[0, '#e89a00', 0], [1, '#f7bd12', 8]]) {
    for (let i = 0; i < 22; i++) {
      const a = (i * 360) / 22 + off;
      petals.push(`<g transform="rotate(${f(a)})">${leaf(r * 0.5, 0, r * (0.62 - ring * 0.06), r * 0.13, 0, col, ring ? '#d98c00' : null)}</g>`);
    }
  }
  const seeds = [];
  for (let i = 1; i < 170; i++) {
    const a = (i * 137.508 * Math.PI) / 180;
    const rad = r * 0.5 * Math.sqrt(i / 170);
    seeds.push(`<circle cx="${f(Math.cos(a) * rad)}" cy="${f(Math.sin(a) * rad)}" r="${f(0.55 + (i / 170) * 0.6)}" fill="${i % 3 ? '#2e1c0c' : '#5b3a18'}"/>`);
  }
  return `<g transform="translate(${x} ${y})">${petals.join('')}<circle r="${f(r * 0.53)}" fill="url(#sfC)"/>${seeds.join('')}<circle r="${f(r * 0.53)}" fill="none" stroke="#3a240f" stroke-width="1"/></g>`;
}

function egg(x, y, w, h, rot, kind, id) {
  const d = `M0 ${-h / 2} C ${w * 0.42} ${-h / 2}, ${w / 2} ${-h * 0.05}, ${w / 2} ${h * 0.12} C ${w / 2} ${h * 0.36}, ${w * 0.28} ${h / 2}, 0 ${h / 2} C ${-w * 0.28} ${h / 2}, ${-w / 2} ${h * 0.36}, ${-w / 2} ${h * 0.12} C ${-w / 2} ${-h * 0.05}, ${-w * 0.42} ${-h / 2}, 0 ${-h / 2} Z`;
  const zig = (yy, amp, step, col, sw) => {
    let p = `M${-w} ${yy}`;
    for (let xx = -w, k = 0; xx <= w; xx += step, k++) p += ` L${f(xx)} ${f(yy + (k % 2 ? -amp : amp))}`;
    return `<path d="${p}" stroke="${col}" stroke-width="${sw}" fill="none" stroke-linejoin="round"/>`;
  };
  const star = (cx, cy, r, c1, c2) => `<g transform="translate(${cx} ${cy})">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path transform="rotate(${a})" d="M0 0 L${f(r * 0.28)} ${f(-r * 0.42)} L0 ${f(-r)} L${f(-r * 0.28)} ${f(-r * 0.42)} Z" fill="${a % 90 ? c2 : c1}"/>`).join('')}<circle r="${f(r * 0.16)}" fill="#fff6dc"/></g>`;
  let pat = '';
  if (kind === 0) {
    pat = `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" fill="#b3201d"/>
      <rect x="${-w}" y="${f(-h * 0.1)}" width="${2 * w}" height="${f(h * 0.24)}" fill="#1c1716"/>
      ${zig(h * 0.02, h * 0.07, w * 0.14, '#f2c94c', 1.4)}
      <line x1="${-w}" x2="${w}" y1="${f(-h * 0.16)}" y2="${f(-h * 0.16)}" stroke="#f6edd8" stroke-width="1.2"/>
      <line x1="${-w}" x2="${w}" y1="${f(h * 0.2)}" y2="${f(h * 0.2)}" stroke="#f6edd8" stroke-width="1.2"/>
      ${[-0.36, 0.36].map((yy) => [-0.3, -0.1, 0.1, 0.3].map((xx) => `<circle cx="${f(xx * w)}" cy="${f(yy * h)}" r="1.4" fill="#f2c94c"/>`).join('')).join('')}
      ${star(0, -h * 0.34, h * 0.11, '#f6edd8', '#f2c94c')}`;
  } else if (kind === 1) {
    pat = `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" fill="#e7b13a"/>
      ${star(0, h * 0.04, h * 0.24, '#b3201d', '#1c1716')}
      <path d="M${-w} ${f(-h * 0.3)} Q 0 ${f(-h * 0.42)} ${w} ${f(-h * 0.3)}" stroke="#1c1716" stroke-width="1.6" fill="none"/>
      <path d="M${-w} ${f(h * 0.34)} Q 0 ${f(h * 0.46)} ${w} ${f(h * 0.34)}" stroke="#1c1716" stroke-width="1.6" fill="none"/>
      ${zig(-h * 0.36, h * 0.03, w * 0.1, '#b3201d', 1)}`;
  } else {
    pat = `<rect x="${-w}" y="${-h}" width="${2 * w}" height="${2 * h}" fill="#1f1a1a"/>
      ${zig(-h * 0.22, h * 0.06, w * 0.16, '#d6332b', 2)}
      ${zig(-h * 0.06, h * 0.05, w * 0.12, '#f0c64a', 1.3)}
      ${zig(h * 0.1, h * 0.06, w * 0.16, '#d6332b', 2)}
      ${zig(h * 0.26, h * 0.04, w * 0.1, '#7fb24a', 1.1)}
      ${star(0, -h * 0.38, h * 0.08, '#f0c64a', '#d6332b')}`;
  }
  return `<g transform="translate(${x} ${y}) rotate(${rot})">
    <clipPath id="${id}"><path d="${d}"/></clipPath>
    <g clip-path="url(#${id})">${pat}<path d="${d}" fill="url(#eggShade)"/></g>
    <ellipse cx="${f(-w * 0.18)}" cy="${f(-h * 0.24)}" rx="${f(w * 0.1)}" ry="${f(h * 0.12)}" transform="rotate(20 ${f(-w * 0.18)} ${f(-h * 0.24)})" fill="#fff" opacity="0.4"/>
  </g>`;
}

function catkin(x, y, ang, s) {
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(ang)}) scale(${f2(s)})"><ellipse cx="0" cy="-1" rx="2.4" ry="2.2" fill="#6b3a24"/><ellipse cx="0" cy="-8" rx="4.4" ry="7.2" fill="url(#catk)"/><ellipse cx="-1.3" cy="-10" rx="1.4" ry="3" fill="#fff" opacity="0.7"/></g>`;
}

function pompon(x, y, r) {
  const fuzz = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rnd() * 0.3;
    fuzz.push(`<line x1="${f(x + Math.cos(a) * r * 0.7)}" y1="${f(y + Math.sin(a) * r * 0.7)}" x2="${f(x + Math.cos(a) * r * 1.3)}" y2="${f(y + Math.sin(a) * r * 1.3)}" stroke="#f6d231" stroke-width="0.8" stroke-linecap="round"/>`);
  }
  return `${fuzz.join('')}<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#pom)"/>`;
}

function featherLeaf(curve, n, len, colors) {
  const out = [`<path d="${cubic(curve)}" stroke="${colors[2]}" stroke-width="0.9" fill="none"/>`];
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const [x, y] = bezierPoint(curve, t);
    const [x2, y2] = bezierPoint(curve, Math.min(1, t + 0.01));
    const dir = Math.atan2(y2 - y, x2 - x);
    const l = len * (0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
    for (const side of [-1, 1]) {
      const a = dir + side * 1.15;
      out.push(`<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + Math.cos(a) * l)}" y2="${f(y + Math.sin(a) * l)}" stroke="${colors[i % 2]}" stroke-width="1.5" stroke-linecap="round"/>`);
    }
  }
  return out.join('');
}

function chamomile(x, y, r, dark) {
  const p = [];
  for (let i = 0; i < 18; i++) p.push(`<g transform="rotate(${f(i * 20 + rnd() * 6)})">${leaf(r * 0.25, 0, r * 0.85, r * 0.16, 0, '#ffffff', null)}</g>`);
  return `<g transform="translate(${x} ${y})" ${dark ? '' : 'style="filter:drop-shadow(0 0 0.6px #8c99a8)"'}>${p.join('')}<circle r="${f(r * 0.3)}" fill="url(#chC)"/></g>`;
}

function cornflower(x, y, r) {
  const p = [];
  for (let i = 0; i < 10; i++) {
    const a = i * 36 + rnd() * 10;
    p.push(`<path transform="rotate(${f(a)})" d="M0 -2 L${f(r * 0.7)} ${f(-r * 0.32)} L${f(r)} ${f(-r * 0.36)} L${f(r * 0.9)} ${f(-r * 0.1)} L${f(r * 1.02)} 0 L${f(r * 0.9)} ${f(r * 0.1)} L${f(r)} ${f(r * 0.36)} L${f(r * 0.7)} ${f(r * 0.32)} L0 2 Z" fill="url(#cfB)"/>`);
  }
  return `<g transform="translate(${x} ${y})">${p.join('')}<circle r="${f(r * 0.28)}" fill="#3b2a6e"/></g>`;
}

function mapleLeaf(x, y, s, rot, col, o) {
  const lobes = [0, 52, -52, 112, -112];
  const p = [];
  for (let i = 0; i < 72; i++) {
    const ang = -180 + i * 5;
    let m = 0;
    for (const l of lobes) m = Math.max(m, Math.exp(-(((ang - l) / (Math.abs(l) > 100 ? 13 : 17)) ** 2)) * (Math.abs(l) > 100 ? 0.75 : 1));
    const r = s * (0.32 + 0.68 * m) * (1 + (i % 2 ? 0.07 : -0.03) * m);
    const rad = ((ang - 90) * Math.PI) / 180;
    p.push([Math.cos(rad) * r, Math.sin(rad) * r]);
  }
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})" opacity="${o}"><polygon points="${pts(p)}" fill="${col}" stroke-linejoin="round"/><path d="M0 ${f(s * 0.7)} L0 ${f(-s * 0.8)} M0 0 L${f(s * 0.6)} ${f(-s * 0.4)} M0 0 L${f(-s * 0.6)} ${f(-s * 0.4)}" stroke="#000" stroke-opacity="0.25" stroke-width="0.7" fill="none"/></g>`;
}

function bat(x, y, s, col) {
  return `<path transform="translate(${x} ${y}) scale(${s})" stroke="${col === '#0d0b12' ? '#7a8296' : 'none'}" stroke-width="0.7" d="M0 -3 C 2 -6, 3 -6, 3 -3 C 7 -9, 13 -9, 18 -5 C 15 -4, 14 -1, 15 2 C 12 0, 9 1, 8 4 C 6 2, 3 2, 1 4 C 0 3, 0 3, -1 4 C -3 2, -6 2, -8 4 C -9 1, -12 0, -15 2 C -14 -1, -15 -4, -18 -5 C -13 -9, -7 -9, -3 -3 C -3 -6, -2 -6, 0 -3 Z" fill="${col}"/>`;
}

function crossStitchBand(dark, cell = 2.4) {
  const red = '#c4232b';
  const blk = dark ? '#eadfc6' : '#1c1a1a';
  const rows = 6;
  const out = [];
  const cols = Math.ceil(W / cell);
  for (let cx = 0; cx < cols; cx++) {
    for (let dy = -rows; dy <= rows; dy++) {
      const m = ((cx % 16) + 16) % 16;
      const dx = m - 8;
      const a = Math.abs(dx);
      const b = Math.abs(dy);
      const d = a + b;
      let col = null;
      if (b === rows) col = cx % 4 < 2 ? red : null;
      else if (b === rows - 1) col = null;
      else if (d === 0) col = blk;
      else if (d === 1) col = red;
      else if (d === 3 || d === 4) col = red;
      else if (a === b && a >= 3 && a <= 4) col = blk;
      else if (a === 8 && b <= 1) col = blk;
      else if (a === 7 && b === 0) col = blk;
      else if (d === 6 && (a === 0 || b === 0)) col = red;
      if (!col) continue;
      const x = cx * cell;
      const y = (dy + rows) * cell + 3;
      const i = 0.35;
      out.push(`<path d="M${f2(x + i)} ${f2(y + i)} L${f2(x + cell - i)} ${f2(y + cell - i)} M${f2(x + cell - i)} ${f2(y + i)} L${f2(x + i)} ${f2(y + cell - i)}" stroke="${col}"/>`);
    }
  }
  return `<g stroke-width="0.9" stroke-linecap="round" fill="none">${out.join('')}</g>`;
}

const COMMON_DEFS = (dark) => `${GRAIN}
  <radialGradient id="sfC" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#7a4e22"/><stop offset="1" stop-color="#3a220d"/></radialGradient>
  <radialGradient id="eggShade" cx="32%" cy="25%" r="85%"><stop offset="0" stop-color="#fff" stop-opacity="0.32"/><stop offset="0.45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
  <radialGradient id="catk" cx="38%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#dfe3e9"/><stop offset="1" stop-color="#9ea6b2"/></radialGradient>
  <radialGradient id="pom" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#fff59a"/><stop offset="0.55" stop-color="#f4c814"/><stop offset="1" stop-color="#c99400"/></radialGradient>
  <radialGradient id="chC" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#e0a300"/></radialGradient>
  <linearGradient id="cfB" x1="0" x2="1"><stop offset="0" stop-color="#2f4fb8"/><stop offset="1" stop-color="#5d8df0"/></linearGradient>
  <radialGradient id="hR" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ff8a98"/><stop offset="0.5" stop-color="#df2a44"/><stop offset="1" stop-color="#8c0f22"/></radialGradient>
  <radialGradient id="hP" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#ffd3db"/><stop offset="0.5" stop-color="#f27a95"/><stop offset="1" stop-color="#b8375a"/></radialGradient>
  <radialGradient id="poppy" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#5a0a10"/><stop offset="0.3" stop-color="#b3141c"/><stop offset="0.75" stop-color="#e2342a"/><stop offset="1" stop-color="#f0614a"/></radialGradient>
  <radialGradient id="poppyBack" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#3e070b"/><stop offset="0.6" stop-color="#9c1118"/><stop offset="1" stop-color="#c62a22"/></radialGradient>
  <radialGradient id="blot" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#0d0606"/><stop offset="0.7" stop-color="#140707" stop-opacity="0.9"/><stop offset="1" stop-color="#140707" stop-opacity="0"/></radialGradient>
  <radialGradient id="pump" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffb04a"/><stop offset="0.6" stop-color="#ec7a12"/><stop offset="1" stop-color="#a94a06"/></radialGradient>
  <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffd36b" stop-opacity="${dark ? 0.55 : 0.35}"/><stop offset="1" stop-color="#ffb02e" stop-opacity="0"/></radialGradient>
  <radialGradient id="flame" cx="50%" cy="70%" r="60%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#fff2a8"/><stop offset="0.75" stop-color="#ffb52e"/><stop offset="1" stop-color="#f07a12"/></radialGradient>
  <linearGradient id="wax" x1="0" x2="1"><stop offset="0" stop-color="#d9cdb4"/><stop offset="0.4" stop-color="#fbf5e6"/><stop offset="1" stop-color="#c2b394"/></linearGradient>
  <linearGradient id="glass" x1="0" x2="1"><stop offset="0" stop-color="#16202c"/><stop offset="0.35" stop-color="#3a4d63"/><stop offset="1" stop-color="#121a24"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff1b0"/><stop offset="0.5" stop-color="#e2ab2c"/><stop offset="1" stop-color="#8f5d0a"/></linearGradient>
  <filter id="soft2"><feGaussianBlur stdDeviation="1.2"/></filter>`;

function birchTwig(x, y, len, sway, dark) {
  const c = [[x, y], [x - sway * 0.3, y + len * 0.35], [x - sway, y + len * 0.7], [x - sway * 0.8, y + len]];
  const out = [`<path d="${cubic(c)}" stroke="${dark ? '#8a6a55' : '#6b4a3a'}" stroke-width="1.1" fill="none"/>`];
  const greens = ['#7cbf4a', '#5ea83c', '#4b8f33', '#8fcf5c'];
  for (let t = 0.08; t < 1; t += 0.085) {
    const [px, py] = bezierPoint(c, t);
    const side = Math.round(t * 100) % 2 ? 1 : -1;
    out.push(leaf(px, py, 11 + rnd() * 4, 4.2, 90 + side * (35 + rnd() * 15), greens[Math.floor(rnd() * 4)], '#3c7a2a'));
  }
  return out.join('');
}

function grass(x0, x1, dark) {
  const out = [];
  for (let i = 0; i < 18; i++) {
    const x = x0 + rnd() * (x1 - x0);
    const h = 30 + rnd() * 45;
    const lean = (rnd() - 0.5) * 30;
    out.push(`<path d="M${f(x - 2)} ${H} Q ${f(x + lean * 0.3)} ${f(H - h * 0.6)} ${f(x + lean)} ${f(H - h)} Q ${f(x + lean * 0.3 + 2)} ${f(H - h * 0.6)} ${f(x + 2)} ${H} Z" fill="${['#5a9a3a', '#6fb04a', '#4a8530'][i % 3]}" opacity="${dark ? 0.9 : 1}"/>`);
  }
  return out.join('');
}

function laurel(curve, dark) {
  const out = [`<path d="${cubic(curve)}" stroke="${dark ? '#8a7a4a' : '#5f5a2e'}" stroke-width="2" fill="none"/>`];
  const greens = dark ? ['#7f9a52', '#6a8644', '#93ad62'] : ['#56702e', '#486226', '#6a843a'];
  for (let t = 0.04; t < 0.98; t += 0.07) {
    const [x, y] = bezierPoint(curve, t);
    const [x2, y2] = bezierPoint(curve, t + 0.01);
    const dir = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
    for (const side of [-1, 1]) out.push(leaf(x, y, 24 * (1 - t * 0.35), 5.5, dir + side * 38, greens[Math.floor(rnd() * 3)], dark ? '#c9d69a' : '#3a4a1c', side * 1.5));
    if (rnd() < 0.3) out.push(`<circle cx="${f(x + 4)}" cy="${f(y + 6)}" r="2.6" fill="#2b2f4f"/><circle cx="${f(x + 3.3)}" cy="${f(y + 5.2)}" r="0.8" fill="#fff" opacity="0.6"/>`);
  }
  const [ex, ey] = bezierPoint(curve, 1);
  out.push(leaf(ex, ey, 18, 4.5, -150, greens[0], null));
  return out.join('');
}

function quill(dark) {
  const base = [1118, 136];
  const tip = [968, 6];
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const L = Math.hypot(dx, dy);
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const out = [];
  const col = dark ? ['#efe4cf', '#d8c6a4', '#b89f78'] : ['#c9a978', '#a8875a', '#7e6141'];
  for (let i = 0; i < 120; i++) {
    const t = 0.24 + (i / 120) * 0.76;
    const px = base[0] + dx * t;
    const py = base[1] + dy * t;
    const env = Math.sin(Math.PI * ((t - 0.24) / 0.76) ** 0.8);
    for (const side of [-1, 1]) {
      const l = (side < 0 ? 26 : 15) * env * (0.92 + rnd() * 0.16);
      if (l < 1) continue;
      const ex = px + (nx * side * l - ux * l * 0.45);
      const ey = py + (ny * side * l - uy * l * 0.45);
      out.push(`<path d="M${f(px)} ${f(py)} Q ${f(px + nx * side * l * 0.6)} ${f(py + ny * side * l * 0.6)} ${f(ex)} ${f(ey)}" stroke="${col[Math.floor(rnd() * 3)]}" stroke-width="0.8" fill="none"/>`);
    }
  }
  for (let i = 0; i < 8; i++) {
    const t = 0.18 + rnd() * 0.08;
    const px = base[0] + dx * t;
    const py = base[1] + dy * t;
    out.push(`<path d="M${f(px)} ${f(py)} q ${f(nx * 8 - ux * 2)} ${f(ny * 8 - uy * 2 + 3)} ${f(nx * 10 + rnd() * 4)} ${f(ny * 10 + 6)}" stroke="${col[0]}" stroke-width="0.6" fill="none" opacity="0.8"/>`);
  }
  out.push(`<line x1="${base[0]}" y1="${base[1]}" x2="${f(base[0] + dx * 0.98)}" y2="${f(base[1] + dy * 0.98)}" stroke="${dark ? '#f6efe0' : '#8d7350'}" stroke-width="1.4" stroke-linecap="round"/>`);
  return out.join('');
}

function candle(x, dark) {
  const top = 98;
  return `<g class="pulse" style="transform-origin:${x}px ${top - 18}px"><circle cx="${x}" cy="${top - 18}" r="70" fill="url(#glow)"/></g>
    <rect x="${x - 14}" y="${top}" width="28" height="${H - top + 4}" rx="3" fill="url(#wax)"/>
    <path d="M${x - 14} ${top + 3} Q ${x - 14} ${top} ${x - 10} ${top} L ${x + 10} ${top} Q ${x + 14} ${top} ${x + 14} ${top + 3} L ${x + 14} ${top + 9} Q ${x + 11} ${top + 12} ${x + 9} ${top + 9} Q ${x + 8} ${top + 22} ${x + 5} ${top + 22} Q ${x + 2} ${top + 22} ${x + 2} ${top + 10} Q ${x - 2} ${top + 6} ${x - 14} ${top + 8} Z" fill="#fffaf0" opacity="0.9"/>
    <ellipse cx="${x}" cy="${top + 1}" rx="13" ry="2.4" fill="#efe4cc"/>
    <path d="M${x} ${top} q 1 -5 0 -8" stroke="#2b2118" stroke-width="1.4" fill="none"/>
    <g class="flicker" style="transform-origin:${x}px ${top - 7}px"><path d="M${x} ${top - 34} C ${x + 7} ${top - 22}, ${x + 7} ${top - 10}, ${x} ${top - 7} C ${x - 7} ${top - 10}, ${x - 7} ${top - 22}, ${x} ${top - 34} Z" fill="url(#flame)"/>
    <path d="M${x} ${top - 22} C ${x + 2.5} ${top - 16}, ${x + 2.5} ${top - 11}, ${x} ${top - 9} C ${x - 2.5} ${top - 11}, ${x - 2.5} ${top - 16}, ${x} ${top - 22} Z" fill="#7fb0ff" opacity="${dark ? 0.55 : 0.4}"/></g>`;
}

function starOrnament() {
  return (x, y) => {
    const sy = 124;
    const ray = (a, r, w) => `<g transform="rotate(${a})"><path d="M0 0 L${w} ${-w} L0 ${-r} Z" fill="#fff0b0"/><path d="M0 0 L${-w} ${-w} L0 ${-r} Z" fill="#c88a14"/></g>`;
    return anim('swing', x, y, `<line x1="${x}" y1="${y}" x2="${x}" y2="${sy - 26}" stroke="#b79b52" stroke-width="1.1"/>
      <g transform="translate(${x} ${sy})">${[0, 90, 180, 270].map((a) => ray(a, 27, 5.5)).join('')}${[45, 135, 225, 315].map((a) => ray(a, 15, 4)).join('')}<circle r="3.2" fill="#fff8dc"/></g>`, 1.3) + `
      ${anim('twinkle', x + 12, sy - 14, A.sparkle(x + 12, sy - 14, 4.5, 0.95))}`;
  };
}

function giftOrnament() {
  return (x, y) => {
    const by = 112;
    return anim('swing', x, y, `<line x1="${x}" y1="${y}" x2="${x}" y2="${by - 8}" stroke="#b79b52" stroke-width="1.1"/>
      <g transform="translate(${x} ${by}) rotate(-6)">
        <rect x="-15" y="0" width="30" height="26" rx="2.5" fill="url(#giftR)"/>
        <rect x="-17" y="-3" width="34" height="8" rx="2" fill="#c42f2a"/>
        <rect x="-3" y="-3" width="6" height="29" fill="url(#gold)"/>
        <rect x="-17" y="0" width="34" height="3.5" fill="url(#gold)" opacity="0.9"/>
        <path d="M0 -3 C -6 -14, -16 -10, -9 -4 Z M0 -3 C 6 -14, 16 -10, 9 -4 Z" fill="url(#gold)" stroke="#8f5d0a" stroke-width="0.5"/>
        <rect x="-15" y="0" width="30" height="26" rx="2.5" fill="url(#eggShade)" opacity="0.6"/>
      </g>`, 1.3);
  };
}

const GIFT_DEFS = `<linearGradient id="giftR" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8564a"/><stop offset="1" stop-color="#9c1b18"/></linearGradient>`;

const winter = (opts) => (dark) => ({
  branch: A.firBranch(dark, opts),
  layers: A.snowDrift(W, H, dark),
  fall: { svg: A.fallingSnow(W, H, 110, dark, 3, [20, 470]), dir: 'down', dur: 16 },
});

const HOLIDAYS = [
  {
    key: 'mykolai', color: ['#a2731b', '#e3c97a'],
    draw: (dark) => winter({ centre: giftOrnament() })(dark),
  },
  { key: 'christmas', color: ['#a2731b', '#e3c97a'], draw: (dark) => winter({ centre: starOrnament() })(dark) },
  { key: 'newyear', color: ['#a2731b', '#e3c97a'], draw: (dark) => winter({})(dark) },
  {
    key: 'sobornist', color: ['#1c5bb0', '#86b6f5'],
    draw: (dark) => ({
      layers: svg(ribbon([[1215, 8], [1060, 150], [900, -40], [700, 70]], { width: 26, twists: 2.4, colors: ['#0a5bc4', '#ffd51f'], notch: true, frames: 24, wave: 8, dur: 8 })),
      fall: { svg: A.fallingSnow(W, H, 60, dark, 9, [20, 470]), dir: 'down', dur: 20 },
    }),
  },
  {
    key: 'flag', color: ['#1c5bb0', '#86b6f5'],
    draw: () => ({
      layers: svg(ribbon([[1215, 8], [1060, 150], [900, -40], [700, 70]], { width: 26, twists: 2.4, colors: ['#0a5bc4', '#ffd51f'], notch: true, frames: 24, wave: 8, dur: 8 })),
    }),
  },
  {
    key: 'valentine', color: ['#c0263c', '#ff8fa0'],
    draw: (dark) => {
      reseed(21);
      const out = [`<path d="M690 -4 Q 950 78 1210 -2" stroke="${dark ? '#c9a3ad' : '#9c6b77'}" stroke-width="1.1" fill="none"/>`];
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const x = (1 - t) ** 2 * 690 + 2 * (1 - t) * t * 950 + t * t * 1210;
        const y = (1 - t) ** 2 * -4 + 2 * (1 - t) * t * 78 + t * t * -2;
        const drop = 14 + (i % 3) * 9;
        const s = 8 + (i % 2) * 3 + rnd() * 2;
        out.push(anim('swing', x, y, `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x)}" y2="${f(y + drop)}" stroke="${dark ? '#c9a3ad' : '#9c6b77'}" stroke-width="0.8"/><g transform="translate(${f(x)} ${f(y + drop + s * 0.4)}) rotate(${f((rnd() - 0.5) * 24)})"><path d="${heartD(s)}" fill="url(#${i % 2 ? 'hR' : 'hP'})"/><ellipse cx="${f(-s * 0.45)}" cy="${f(-s * 0.25)}" rx="${f(s * 0.22)}" ry="${f(s * 0.14)}" transform="rotate(-35 ${f(-s * 0.45)} ${f(-s * 0.25)})" fill="#fff" opacity="0.6"/></g>`, i * 0.7));
      }
      const floating = [];
      for (let i = 0; i < 9; i++) {
        const s = 4 + rnd() * 5;
        floating.push(`<g transform="translate(${f(500 + rnd() * 560)} ${f(30 + rnd() * 130)}) rotate(${f((rnd() - 0.5) * 40)})" opacity="${f2(0.25 + rnd() * 0.35)}"><path d="${heartD(s)}" fill="url(#${i % 2 ? 'hR' : 'hP'})"/></g>`);
      }
      return { layers: svg(out.join(''), COMMON_DEFS(dark)), fall: { svg: svg(floating.join('')), dir: 'up', dur: 18 } };
    },
  },
  {
    key: 'march8', color: ['#c0305a', '#ff9ab8'],
    draw: (dark) => ({ layers: svg(bouquet(dark), COMMON_DEFS(dark) + tulipDefs()) }),
  },
  {
    key: 'easter', color: ['#a5281f', '#f08a76'],
    draw: (dark) => {
      reseed(41);
      const twig = [[1212, 2], [1120, 30], [1010, 34], [900, 64]];
      const twig2 = [[1090, 30], [1060, 54], [1030, 62], [990, 92]];
      const sw = [`<path d="${cubic(twig)}" stroke="#7a3826" stroke-width="2.6" fill="none" stroke-linecap="round"/>`, `<path d="${cubic(twig2)}" stroke="#7a3826" stroke-width="1.8" fill="none" stroke-linecap="round"/>`];
      for (const [c, step, sc] of [[twig, 0.085, 1], [twig2, 0.15, 0.85]]) {
        let side = 1;
        for (let t = 0.06; t < 0.97; t += step) {
          const [x, y] = bezierPoint(c, t);
          const [x2, y2] = bezierPoint(c, t + 0.01);
          const dir = (Math.atan2(y2 - y, x2 - x) * 180) / Math.PI;
          sw.push(catkin(x, y, dir + side * 32 + 90, sc * (1.25 + rnd() * 0.3)));
          side = -side;
        }
      }
      const out = [anim('sway-s', 1212, 2, sw.join(''))];
      out.push(grass(960, 1200, dark));
      out.push(egg(1012, 152, 31, 40, -18, 2, 'e3'));
      out.push(egg(1128, 150, 34, 44, 12, 1, 'e2'));
      out.push(egg(1070, 146, 38, 50, -6, 0, 'e1'));
      return { layers: svg(out.join(''), COMMON_DEFS(dark)) };
    },
  },
  {
    key: 'memory', color: ['#6b6f78', '#a9afba'],
    draw: (dark) => {
      reseed(51);
      const cx = 1090;
      const cy = 70;
      const r = 36;
      const petal = (a, rr, fill, off) => {
        const p = [];
        for (let i = 0; i < 28; i++) {
          const th = (i / 28) * Math.PI * 2;
          const wob = 1 + 0.05 * Math.sin(th * 7 + a) + 0.03 * Math.sin(th * 13);
          p.push([Math.cos(th) * rr * wob, Math.sin(th) * rr * 0.9 * wob]);
        }
        const rad = (a * Math.PI) / 180;
        return `<path transform="translate(${f(cx + Math.cos(rad) * off)} ${f(cy + Math.sin(rad) * off)}) rotate(${a})" d="M${pts(p).split(' ').join(' L')} Z" fill="${fill}"/>`;
      };
      const out = [];
      const flower = [];
      flower.push(`<path d="M${cx + 4} ${cy + 26} C ${cx + 10} ${cy + 60}, ${cx + 2} ${cy + 90}, ${cx + 14} ${H + 4}" stroke="${dark ? '#7f9a5e' : '#5d7a45'}" stroke-width="3" fill="none"/>`);
      const bud = [];
      bud.push(`<path d="M${cx + 70} ${H + 4} C ${cx + 66} ${cy + 70}, ${cx + 58} ${cy + 50}, ${cx + 46} ${cy + 44}" stroke="${dark ? '#7f9a5e' : '#5d7a45'}" stroke-width="2" fill="none"/>`);
      bud.push(`<ellipse cx="${cx + 42}" cy="${cy + 50}" rx="6" ry="9" transform="rotate(40 ${cx + 42} ${cy + 50})" fill="${dark ? '#7f9a5e' : '#5d7a45'}"/><path d="M${cx + 39} ${cy + 46} q 3 8 9 9" stroke="#c62a22" stroke-width="1.6" fill="none"/>`);
      for (const a of [-130, -40]) flower.push(petal(a, r * 0.66, 'url(#poppyBack)', r * 0.38));
      for (const a of [140, 40]) flower.push(petal(a, r * 0.7, 'url(#poppy)', r * 0.36));
      flower.push(`<circle cx="${cx}" cy="${cy}" r="${f(r * 0.42)}" fill="url(#blot)"/>`);
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * Math.PI * 2;
        const rr = r * (0.22 + rnd() * 0.1);
        flower.push(`<circle cx="${f(cx + Math.cos(a) * rr)}" cy="${f(cy + Math.sin(a) * rr)}" r="1.1" fill="#120808"/>`);
      }
      flower.push(`<circle cx="${cx}" cy="${cy}" r="${f(r * 0.17)}" fill="#55613f"/>`);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        flower.push(`<line x1="${cx}" y1="${cy}" x2="${f(cx + Math.cos(a) * r * 0.16)}" y2="${f(cy + Math.sin(a) * r * 0.16)}" stroke="#2a2f20" stroke-width="0.9"/>`);
      }
      out.push(anim('nod', cx + 70, H + 4, bud.join(''), 2) + anim('sway-s', cx + 14, H + 4, flower.join('')));
      return { layers: svg(out.join(''), COMMON_DEFS(dark)) };
    },
  },
  { key: 'vyshyvanka', color: ['#b3262d', '#f0898c'], draw: (dark) => {
    const band = crossStitchBand(dark);
    const mask = band.replace(/stroke="#[0-9a-f]{6}"/g, 'stroke="#fff"');
    const defs = `<mask id="stitchMask" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="60">${mask}</mask><linearGradient id="shine" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="${dark ? 0.75 : 0.85}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
    return { layers: svg(band + `<g mask="url(#stitchMask)"><g class="shimmer"><rect x="-220" y="0" width="200" height="40" fill="url(#shine)"/></g></g>`, defs) };
  } },
  {
    key: 'trinity', color: ['#3b7d2e', '#8fd17a'],
    draw: (dark) => {
      reseed(61);
      const out = [];
      for (const [x, len, sway] of [[1190, 120, 30], [1140, 95, 24], [1090, 70, 18], [1040, 52, 12], [1165, 60, 10]]) out.push(anim('sway', x, -2, birchTwig(x, -2, len, sway, dark), x * 0.013));
      out.push(grass(930, 1200, dark));
      out.push(anim('nod', 990, 180, cornflower(990, 150, 9), 0.4) + anim('nod', 1036, 180, chamomile(1036, 136, 12, dark), 1.6) + anim('nod', 1104, 180, cornflower(1104, 128, 10), 2.4) + anim('nod', 1150, 180, chamomile(1150, 150, 10, dark), 0.9) + anim('nod', 960, 180, chamomile(960, 160, 8, dark), 3.1));
      return { layers: svg(out.join(''), COMMON_DEFS(dark)) };
    },
  },
  {
    key: 'independence', color: ['#1c5bb0', '#ffd54a'],
    draw: (dark) => {
      reseed(71);
      const out = [ribbon([[1215, 6], [1080, 110], [920, -50], [640, 64]], { width: 28, twists: 2.2, colors: ['#0a5bc4', '#ffd51f'], notch: true, frames: 24, wave: 9, dur: 7 })];
      const ears = [];
      for (let i = 0; i < 7; i++) ears.push(wheatEar(1160 + (i - 3) * 4, 200, 62 + rnd() * 14, -42 + i * 9 + (rnd() - 0.5) * 4, dark, 40));
      out.push(anim('sway-s', 1160, 200, ears.join('')));
      out.push(anim('nod', 1052, 185, sunflower(1052, 142, 34)));
      return { layers: svg(out.join(''), COMMON_DEFS(dark)) };
    },
  },
  {
    key: 'defenders', color: ['#4d6b2e', '#c2d68e'],
    draw: (dark) => {
      reseed(81);
      const out = [laurel([[1094, 160], [1012, 152], [994, 52], [1056, 14]], dark), laurel([[1106, 160], [1176, 152], [1192, 60], [1138, 14]], dark)];
      out.push(ribbon([[1098, 162], [1088, 170], [1076, 176], [1062, 192]], { width: 11, twists: 0.6, colors: ['#0a5bc4', '#ffd51f'], notch: true, frames: 16, wave: 6, dur: 3.2 }));
      out.push(ribbon([[1102, 162], [1114, 170], [1124, 176], [1140, 192]], { width: 11, twists: 0.6, phase: 1.2, colors: ['#0a5bc4', '#ffd51f'], notch: true, frames: 16, wave: 6, dur: 2.7 }));
      out.push(`<ellipse cx="1100" cy="161" rx="8" ry="6.5" fill="#0a5bc4"/><path d="M1092 161 a8 6.5 0 0 0 16 0 Z" fill="#ffd51f"/><ellipse cx="1097" cy="158" rx="3" ry="1.6" fill="#fff" opacity="0.35"/>`);
      return { layers: svg(out.join(''), COMMON_DEFS(dark)) };
    },
  },
  {
    key: 'halloween', color: ['#c2570c', '#ff9c40'],
    draw: (dark) => {
      reseed(91);
      const out = [];
      const web = dark ? '#c9d0dc' : '#7d8696';
      const cx = 1202;
      const cy = -4;
      const angs = [92, 108, 124, 140, 156, 172];
      for (const a of angs) {
        const rad = (a * Math.PI) / 180;
        out.push(`<line x1="${cx}" y1="${cy}" x2="${f(cx + Math.cos(rad) * 170)}" y2="${f(cy + Math.sin(rad) * 170)}" stroke="${web}" stroke-width="0.8" opacity="0.7"/>`);
      }
      for (let r = 18; r < 160; r += 15) {
        let d = '';
        angs.forEach((a, i) => {
          const rad = (a * Math.PI) / 180;
          const x = cx + Math.cos(rad) * r;
          const y = cy + Math.sin(rad) * r;
          if (i === 0) d = `M${f(x)} ${f(y)}`;
          else {
            const pr = ((a - 8) * Math.PI) / 180;
            d += ` Q ${f(cx + Math.cos(pr) * r * 0.9)} ${f(cy + Math.sin(pr) * r * 0.9)} ${f(x)} ${f(y)}`;
          }
        });
        out.push(`<path d="${d}" stroke="${web}" stroke-width="0.7" fill="none" opacity="0.65"/>`);
      }
      out.push(`<line x1="1124" y1="40" x2="1124" y2="92" stroke="${web}" stroke-width="0.7"><animate attributeName="y2" dur="6s" repeatCount="indefinite" values="92;120;92" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"/></line><g transform="translate(1124 100)" fill="#1d1a22"><animateTransform attributeName="transform" type="translate" additive="sum" dur="6s" repeatCount="indefinite" values="0 0;0 28;0 0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1"/>${[-1, 1].map((s) => [0, 1, 2, 3].map((k) => `<path d="M0 ${k * 2 - 3} q ${s * 8} ${-6 + k * 3} ${s * 13} ${2 + k * 4}" stroke="#1d1a22" stroke-width="1.1" fill="none"/>`).join('')).join('')}<ellipse cy="-6" rx="4.5" ry="5"/><ellipse cy="3" rx="6.5" ry="7.5"/><circle cx="-1.6" cy="-7" r="1" fill="#ff5a3a"/><circle cx="1.6" cy="-7" r="1" fill="#ff5a3a"/></g>`);
      out.push(anim('pulse', 1056, 144, `<circle cx="1056" cy="144" r="54" fill="url(#glow)"/>`));
      const px = 1056;
      const py = 146;
      out.push(`<path d="M${px - 2} ${py - 28} q 2 -12 10 -14" stroke="#4a6b2a" stroke-width="5" fill="none" stroke-linecap="round"/>`);
      for (const [ox, rx] of [[-26, 20], [26, 20], [-13, 22], [13, 22], [0, 22]]) out.push(`<ellipse cx="${px + ox}" cy="${py}" rx="${rx}" ry="29" fill="url(#pump)" stroke="#a54806" stroke-width="0.8"/>`);
      out.push(`<g class="pulse"><g fill="#ffd25a" ${dark ? 'style="filter:drop-shadow(0 0 4px #ffb02e)"' : ''}><path d="M${px - 20} ${py - 6} l 8 -11 l 8 11 Z"/><path d="M${px + 4} ${py - 6} l 8 -11 l 8 11 Z"/><path d="M${px - 3} ${py + 2} l 3 -5 l 3 5 Z"/><path d="M${px - 22} ${py + 8} Q ${px} ${py + 26} ${px + 22} ${py + 8} L ${px + 16} ${py + 12} L ${px + 12} ${py + 9} L ${px + 6} ${py + 14} L ${px} ${py + 10} L ${px - 6} ${py + 14} L ${px - 12} ${py + 9} L ${px - 16} ${py + 12} Z"/></g></g>`);
      const batCol = dark ? '#0d0b12' : '#2a2433';
      out.push([[880, 40, 1.1, 0], [940, 22, 0.8, 3], [830, 74, 0.7, 6]].map(([bx, by, bs, d]) => anim('fly', bx, by, anim('flap', bx, by, bat(bx, by, bs, batCol), d * 0.1), d)).join(''));
      const leaves = [];
      for (let i = 0; i < 7; i++) leaves.push(mapleLeaf(520 + rnd() * 480, 20 + rnd() * 140, 9 + rnd() * 5, rnd() * 360, ['#d9661c', '#b8401a', '#c98a1c'][i % 3], f2(0.45 + rnd() * 0.35)));
      return { layers: svg(out.join(''), COMMON_DEFS(dark)), fall: { svg: svg(leaves.join('')), dir: 'down', dur: 22 } };
    },
  },
  {
    key: 'writing', color: ['#6b4e2e', '#d7b98a'],
    draw: (dark) => {
      reseed(101);
      const letters = [['Ґ', 640, 120, 64], ['Ї', 760, 80, 52], ['Є', 860, 140, 58], ['Щ', 930, 70, 40]]
        .map(([c, x, y, s], i) => anim('fade', x, y, `<text x="${x}" y="${y}" font-family="'Times New Roman', Georgia, serif" font-size="${s}" fill="${dark ? '#d7b98a' : '#6b4e2e'}" opacity="0.16">${c}</text>`, i * 1.6))
        .join('');
      const ink = `<g transform="translate(1120 150)"><path d="M-27 28 L-24 -2 Q -24 -8 -16 -9 L 16 -9 Q 24 -8 24 -2 L 27 28 Z" fill="url(#glass)"/><rect x="-12" y="-17" width="24" height="9" rx="2" fill="#2a3442"/><ellipse cx="0" cy="-17" rx="12" ry="2.6" fill="#0b0f15"/><path d="M-20 0 L-18 22" stroke="#fff" stroke-width="2" opacity="0.25" stroke-linecap="round"/><ellipse cx="0" cy="24" rx="24" ry="3" fill="#0b0f15" opacity="0.6"/></g>`;
      return { layers: svg(letters + anim('dip', 1118, 140, quill(dark)) + ink, COMMON_DEFS(dark)) };
    },
  },
  {
    key: 'holodomor', color: ['#6b6f78', '#a9afba'],
    draw: (dark) => {
      reseed(111);
      const ears = [wheatEar(1064, 186, 66, -34, dark, 30), wheatEar(1076, 188, 62, -20, dark, 30), wheatEar(1054, 190, 58, -48, dark, 30)].join('');
      return { layers: svg(ears + candle(1120, dark), COMMON_DEFS(dark)) };
    },
  },
];

export { HOLIDAYS, W, H, COMMON_DEFS, GIFT_DEFS };
