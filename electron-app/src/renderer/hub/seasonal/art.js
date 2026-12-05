// Copyright (c) 2024-2026 Serhii I. Myshko
// Licensed under the MIT License. See LICENSE for details.

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const reseed = (s) => {
  seed = s;
};
const f = (n) => Math.round(n * 10) / 10;

function bezierPoint(p, t) {
  const [a, b, c, d] = p;
  const u = 1 - t;
  return [u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]];
}

const up0 = (a) => Math.sin(a) < -0.2;
function needles(curve, { count, len, dark, spread = 58, scale = 1 }) {
  const deep = dark ? ['#123623', '#17402a'] : ['#0f3320', '#143b26'];
  const mid = dark ? ['#22603a', '#2a6e43', '#2f7a48'] : ['#1d5a32', '#236638', '#2b7240'];
  const tips = dark ? ['#4c9a63', '#5aa871', '#6fb884'] : ['#3f8a55', '#4b9862', '#5fa874'];
  const layers = [[], [], []];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const [x, y] = bezierPoint(curve, t);
    const [x2, y2] = bezierPoint(curve, Math.min(1, t + 0.01));
    const dir = Math.atan2(y2 - y, x2 - x);
    const taper = (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.85))) * scale;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const a = dir + side * ((spread - k * 12 + rnd() * 16 - 8) * Math.PI) / 180;
        const l = len * (0.8 + rnd() * 0.3) * taper * (k === 2 ? 0.8 : 1);
        const bend = side * (1.5 + rnd() * 2.5);
        const ex = x + Math.cos(a) * l;
        const ey = y + Math.sin(a) * l + (up0(a) ? 0 : 2);
        const mx = x + Math.cos(a) * l * 0.5 - Math.sin(a) * bend;
        const my = y + Math.sin(a) * l * 0.5 + Math.cos(a) * bend;
        const up = Math.sin(a) < -0.2;
        const pal = k === 0 ? deep : k === 1 ? (up ? tips : mid) : (up ? tips : mid);
        const c = pal[Math.floor(rnd() * pal.length)];
        const w = (k === 0 ? 2.6 : k === 1 ? 2.1 : 1.5) * Math.max(0.6, taper);
        layers[k].push('<path d="M' + f(x) + ' ' + f(y) + ' Q' + f(mx) + ' ' + f(my) + ' ' + f(ex) + ' ' + f(ey) + '" stroke="' + c + '" stroke-width="' + f(w) + '"/>');
      }
    }
  }
  return '<g fill="none" stroke-linecap="round">' + layers.map((l) => l.join('')).join('') + '</g>';
}

function smooth(pts) {
  let d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    d += ' C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(p1[1] + (p2[1] - p0[1]) / 6) + ', ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(p2[1] - (p3[1] - p1[1]) / 6) + ', ' + f(p2[0]) + ' ' + f(p2[1]);
  }
  return d;
}

function snowOn(curve, { segments, height = 7, dark }) {
  const out = [];
  for (const [t0, t1] of segments) {
    const n = Math.max(10, Math.round((t1 - t0) * 90));
    const top = [];
    const bottom = [];
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n;
      const [x, y] = bezierPoint(curve, t);
      const env = Math.sin((Math.PI * i) / n) ** 1.1;
      const h = height * env * (0.85 + rnd() * 0.3) * (1 - t * 0.35);
      top.push([x, y - 2 * env - h]);
      bottom.push([x, y + env * (1.5 + rnd() * 2.2)]);
    }
    const d = smooth(top) + ' L' + smooth(bottom.reverse()).slice(1) + 'Z';
    out.push('<path d="' + d + '" fill="url(#snowV)"/>');
    out.push('<path d="' + smooth(top.slice(1, -1)) + '" stroke="#fff" stroke-width="1.2" fill="none" opacity="0.9"/>');
    for (let i = 1; i < bottom.length - 1; i += 2) {
      if (rnd() < 0.55) continue;
      const [x, y] = bottom[i];
      out.push('<ellipse cx="' + f(x + rnd() * 3 - 1.5) + '" cy="' + f(y + 1 + rnd() * 3) + '" rx="' + f(1.6 + rnd() * 1.6) + '" ry="' + f(1.3 + rnd() * 1.2) + '" fill="url(#snowG)"/>');
    }
  }
  return '<g filter="url(#snowShadow)">' + out.join('') + '</g>';
}

function bauble(x, y, r, colors, stringFrom, { pattern = 'none', id }) {
  const [light, mid, deep] = colors;
  const capW = r * 0.55;
  const deco =
    pattern === 'band'
      ? `<path d="M${f(x - r)} ${f(y + r * 0.05)} Q${f(x)} ${f(y + r * 0.35)} ${f(x + r)} ${f(y + r * 0.05)}" stroke="#f3e2a8" stroke-width="${f(r * 0.16)}" fill="none" opacity="0.9"/><path d="M${f(x - r * 0.97)} ${f(y - r * 0.22)} Q${f(x)} ${f(y + r * 0.08)} ${f(x + r * 0.97)} ${f(y - r * 0.22)}" stroke="#f3e2a8" stroke-width="${f(r * 0.05)}" fill="none" opacity="0.8"/>`
      : pattern === 'dots'
        ? [0.25, 0.5, 0.75].map((p) => `<circle cx="${f(x - r + 2 * r * p)}" cy="${f(y + r * 0.1)}" r="${f(r * 0.09)}" fill="#fff6d8" opacity="0.85"/>`).join('')
        : '';
  return `<g class="swing" style="transform-origin:${f(stringFrom[0])}px ${f(stringFrom[1])}px;animation-delay:-${f(x / 60)}s">
  <line x1="${f(stringFrom[0])}" y1="${f(stringFrom[1])}" x2="${f(x)}" y2="${f(y - r - r * 0.3)}" stroke="#b79b52" stroke-width="1.1"/>
  <radialGradient id="${id}" cx="34%" cy="30%" r="75%"><stop offset="0" stop-color="${light}"/><stop offset="0.45" stop-color="${mid}"/><stop offset="1" stop-color="${deep}"/></radialGradient>
  <circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#${id})"/>
  ${deco}
  <ellipse cx="${f(x - r * 0.38)}" cy="${f(y - r * 0.42)}" rx="${f(r * 0.26)}" ry="${f(r * 0.16)}" transform="rotate(-35 ${f(x - r * 0.38)} ${f(y - r * 0.42)})" fill="#fff" opacity="0.7"/>
  <circle cx="${f(x + r * 0.45)}" cy="${f(y + r * 0.4)}" r="${f(r * 0.1)}" fill="#fff" opacity="0.25"/>
  <rect x="${f(x - capW / 2)}" y="${f(y - r - r * 0.32)}" width="${f(capW)}" height="${f(r * 0.38)}" rx="${f(r * 0.08)}" fill="url(#capG)"/>
  <path d="M${f(x - capW / 2)} ${f(y - r - r * 0.12)} h${f(capW)}" stroke="#7d6a32" stroke-width="0.8" opacity="0.6"/></g>`;
}

function bow(x, y, s) {
  return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
    '<linearGradient id="ribA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8564a"/><stop offset="0.5" stop-color="#c42f27"/><stop offset="1" stop-color="#86171a"/></linearGradient>' +
    '<linearGradient id="ribB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9c1f1f"/><stop offset="0.5" stop-color="#d6443a"/><stop offset="1" stop-color="#8a1a1a"/></linearGradient>' +
    '<path d="M-3 4 C -8 16, -12 28, -20 40 L -13 37 L -10 44 C -4 30, -1 18, 1 5 Z" fill="url(#ribB)"/>' +
    '<path d="M3 4 C 7 15, 12 26, 17 36 L 21 30 L 25 35 C 18 24, 11 14, 5 3 Z" fill="url(#ribB)"/>' +
    '<path d="M0 0 C -10 -18, -34 -20, -34 -4 C -34 8, -16 8, 0 0 Z" fill="url(#ribA)"/>' +
    '<path d="M0 0 C 10 -18, 34 -20, 34 -4 C 34 8, 16 8, 0 0 Z" fill="url(#ribA)"/>' +
    '<path d="M-4 -1 C -12 -10, -24 -12, -28 -5 C -20 -8, -12 -6, -4 -1 Z" fill="#7a1214" opacity="0.55"/>' +
    '<path d="M4 -1 C 12 -10, 24 -12, 28 -5 C 20 -8, 12 -6, 4 -1 Z" fill="#7a1214" opacity="0.55"/>' +
    '<path d="M-30 -8 C -26 -15, -16 -15, -9 -9" stroke="#ff9d90" stroke-width="1.6" fill="none" opacity="0.75" stroke-linecap="round"/>' +
    '<path d="M10 -10 C 16 -15, 26 -14, 30 -8" stroke="#ff9d90" stroke-width="1.4" fill="none" opacity="0.55" stroke-linecap="round"/>' +
    '<ellipse rx="6.5" ry="7.5" fill="url(#ribA)"/><path d="M-3 -5 C -1 -6, 1 -6, 3 -5" stroke="#ffb3a8" stroke-width="1.2" fill="none"/>' +
    '</g>';
}

function sparkle(x, y, r, o) {
  return '<path transform="translate(' + f(x) + ' ' + f(y) + ')" d="M0 ' + f(-r) + ' Q' + f(r * 0.12) + ' ' + f(-r * 0.12) + ' ' + f(r) + ' 0 Q' + f(r * 0.12) + ' ' + f(r * 0.12) + ' 0 ' + f(r) + ' Q' + f(-r * 0.12) + ' ' + f(r * 0.12) + ' ' + f(-r) + ' 0 Q' + f(-r * 0.12) + ' ' + f(-r * 0.12) + ' 0 ' + f(-r) + 'Z" fill="#fffbe8" opacity="' + o + '"/>';
}

const DEFS = (dark) => `<defs>
  <radialGradient id="snowG" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset="0.7" stop-color="#f4f8fc"/><stop offset="1" stop-color="${dark ? '#cbd7e6' : '#dbe5f0'}"/></radialGradient>
  <linearGradient id="snowV" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#f5f9fd"/><stop offset="1" stop-color="${dark ? '#b9c8dc' : '#cfdbea'}"/></linearGradient>
  <linearGradient id="capG" x1="0" x2="1"><stop offset="0" stop-color="#8c7533"/><stop offset="0.45" stop-color="#f1dd96"/><stop offset="1" stop-color="#9a8238"/></linearGradient>
  <filter id="snowShadow" x="-20%" y="-50%" width="140%" height="200%"><feDropShadow dx="0" dy="1" stdDeviation="0.8" flood-color="#5b6f87" flood-opacity="${dark ? 0.5 : 0.35}"/></filter>
  <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="0.6"/></filter>
</defs>`;

function firBranch(dark, opts = {}) {
  reseed(11);
  const main = [[384, 2], [310, 10], [240, 30], [146, 70]];
  const side1 = [[312, 11], [292, 26], [270, 44], [236, 66]];
  const side2 = [[236, 31], [216, 44], [198, 58], [170, 92]];
  const side3 = [[368, 4], [356, 18], [346, 32], [326, 50]];
  const twig = dark ? '#6e5038' : '#5d4128';
  const limb = (c, w) => '<path d="M' + c[0].join(' ') + ' C' + c[1].join(' ') + ', ' + c[2].join(' ') + ', ' + c[3].join(' ') + '" stroke="' + twig + '" stroke-width="' + w + '" fill="none" stroke-linecap="round"/>';
  const body =
    limb(side3, 2.4) + needles(side3, { count: 34, len: 19, dark, scale: 0.85 }) +
    limb(side1, 2.6) + needles(side1, { count: 44, len: 21, dark, scale: 0.9 }) +
    limb(side2, 2.4) + needles(side2, { count: 44, len: 20, dark, scale: 0.85 }) +
    limb(main, 4) + needles(main, { count: 100, len: 30, dark });
  const snow =
    snowOn(side1, { segments: [[0.15, 0.55]], height: 5, dark }) +
    snowOn(side2, { segments: [[0.1, 0.5]], height: 4.5, dark }) +
    snowOn(main, { segments: [[0.02, 0.3], [0.36, 0.62], [0.68, 0.88]], height: 8, dark });
  const balls =
    bauble(300, 96, 15, ['#ff9a8c', '#d83a2f', '#7d1612'], [300, 16], { pattern: 'band', id: 'b1' }) +
    (opts.centre ? opts.centre(244, 36) : bauble(244, 128, 19, ['#fff1b8', '#e0a72c', '#8a5a0c'], [244, 36], { pattern: 'dots', id: 'b2' })) +
    bauble(186, 108, 12.5, ['#b9d4ff', '#3f73c4', '#173a74'], [186, 66], { id: 'b3' }) +
    bauble(346, 78, 10, ['#d4f2d8', '#3e9a5a', '#14502a'], [346, 26], { id: 'b4' });
  return '<svg width="390" height="170" viewBox="0 0 390 170" overflow="visible">' + DEFS(dark) + body + snow + balls + bow(350, 22, 0.6) + '<g class="twinkle" style="transform-origin:294px 88px">' + sparkle(294, 88, 3.5, 0.85) + '</g></svg>';
}

function crystal(x, y, r, rot, color, o) {
  const arm = '<line x1="0" y1="0" x2="0" y2="' + f(-r) + '"/><path d="M0 ' + f(-r * 0.55) + ' l' + f(r * 0.25) + ' ' + f(-r * 0.2) + ' M0 ' + f(-r * 0.55) + ' l' + f(-r * 0.25) + ' ' + f(-r * 0.2) + ' M0 ' + f(-r * 0.8) + ' l' + f(r * 0.15) + ' ' + f(-r * 0.12) + ' M0 ' + f(-r * 0.8) + ' l' + f(-r * 0.15) + ' ' + f(-r * 0.12) + '"/>';
  return '<g transform="translate(' + f(x) + ' ' + f(y) + ') rotate(' + f(rot) + ')" stroke="' + color + '" stroke-width="' + f(Math.max(0.9, r / 8)) + '" stroke-linecap="round" fill="none" opacity="' + f(o) + '">' + [0, 60, 120, 180, 240, 300].map((a) => '<g transform="rotate(' + a + ')">' + arm + '</g>').join('') + '</g>';
}

function fallingSnow(width, height, n, dark, s = 3, quiet = [0, 0]) {
  reseed(s);
  const flakes = [];
  const fill = dark ? '#eef4ff' : '#ffffff';
  const edge = dark ? 'none' : '#8199bb';
  for (let i = 0; i < n; i++) {
    const x = rnd() * width;
    const y = rnd() * height;
    const inQuiet = x > quiet[0] && x < quiet[1];
    const r = inQuiet ? 0.8 + rnd() * 0.8 : 1 + rnd() * rnd() * 3.4;
    const o = (dark ? 0.35 + rnd() * 0.55 : 0.75 + rnd() * 0.25) * (inQuiet ? 0.6 : 1);
    const blur = r > 2.8 ? ' filter="url(#flakeBlur)"' : '';
    flakes.push('<circle cx="' + f(x) + '" cy="' + f(y) + '" r="' + f(r) + '" fill="' + fill + '" stroke="' + edge + '" stroke-width="0.6" opacity="' + f(o) + '"' + blur + '/>');
  }
  const cColor = dark ? '#dce7f7' : '#7f9bc2';
  for (let i = 0; i < 9; i++) flakes.push(crystal(quiet[1] + 20 + rnd() * (width - quiet[1] - 460), 18 + rnd() * (height - 50), 5 + rnd() * 6, rnd() * 60, cColor, dark ? 0.55 : 0.7));
  return '<svg width="' + width + '" height="' + height + '" style="position:absolute;left:0;top:0"><defs><filter id="flakeBlur"><feGaussianBlur stdDeviation="0.6"/></filter></defs>' + flakes.join('') + '</svg>';
}

function snowDrift(width, height, dark, s = 5) {
  reseed(s);
  const pts = [];
  for (let x = -10; x <= width + 10; x += 30) {
    const rise = 0.35 + 0.65 * (x / width) ** 2;
    pts.push([x, height - (7 + rise * 15) * (0.65 + rnd() * 0.7)]);
  }
  const d = smooth(pts) + ' L' + (width + 10) + ' ' + (height + 2) + ' L-10 ' + (height + 2) + 'Z';
  const sparkles = Array.from({ length: 26 }, () => {
    const p = pts[1 + Math.floor(rnd() * (pts.length - 2))];
    return '<circle cx="' + f(p[0] + rnd() * 20 - 10) + '" cy="' + f(p[1] + 2 + rnd() * 6) + '" r="' + f(0.6 + rnd() * 0.7) + '" fill="' + (dark ? '#ffffff' : '#c3d3e8') + '" opacity="' + f(0.6 + rnd() * 0.4) + '"/>';
  }).join('');
  return '<svg width="' + width + '" height="' + height + '" style="position:absolute;left:0;top:0"><defs><linearGradient id="driftG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="' + (dark ? 0.92 : 1) + '"/><stop offset="1" stop-color="' + (dark ? '#c9d6e8' : '#dbe5f1') + '" stop-opacity="' + (dark ? 0.85 : 1) + '"/></linearGradient><filter id="driftSh" x="-5%" y="-50%" width="110%" height="200%"><feDropShadow dx="0" dy="-1" stdDeviation="1.2" flood-color="' + (dark ? '#000' : '#6f88aa') + '" flood-opacity="' + (dark ? 0.35 : 0.45) + '"/></filter></defs><path d="' + d + '" fill="url(#driftG)" filter="url(#driftSh)"/>' + sparkles + '</svg>';
}

export { snowDrift, sparkle, firBranch, fallingSnow, crystal, rnd, reseed, f, bezierPoint, needles, bauble, bow, DEFS };
