// Slimes (drawn pixel by pixel so they can squash, stretch and grow parts)
// and enemy sprites.

import { C, px, sprite, silhouette, flipX, BAYER, mk } from './core.js';

// Small caches so the per-pixel glow and jelly body are drawn once, not every frame.
const glowCache = new Map(), bodyCache = new Map();
const cached = (map, key, make) => { let c = map.get(key); if (!c) { if (map.size > 400) map.clear(); c = make(); map.set(key, c); } return c; };

// Colour sets for each player, at normal and evolved (crystal) form.
export const PALETTES = [
  { c: '#0099db', l: '#2ce8f5', d: '#124e89', o: '#0b2f5c', core: '#073a6b', glow: '#2ce8f5', name: 'blue' },
  { c: '#f6757a', l: '#ffc3c0', d: '#b5404a', o: '#5e1a26', core: '#7a2430', glow: '#f6757a', name: 'pink' },
  { c: '#63c74d', l: '#c6f37a', d: '#2f7a3a', o: '#163d22', core: '#1c4d2a', glow: '#9cc94a', name: 'green' },
  { c: '#f7c548', l: '#fff1a8', d: '#b97a1c', o: '#5a3510', core: '#7a4a12', glow: '#fee761', name: 'yellow' },
  { c: '#b07ee8', l: '#e2c8ff', d: '#6a45a8', o: '#2e1a52', core: '#3e2470', glow: '#c9a6ff', name: 'lilac' }
];
export const EVOLVED = [
  { c: '#7b4fd0', l: '#b59cf5', d: '#46308f', o: '#221647', core: '#2ce8f5', glow: '#2ce8f5' },
  { c: '#e8597a', l: '#ffb3c6', d: '#9e2f52', o: '#4a1226', core: '#fff3b0', glow: '#ffb3c6' },
  { c: '#2fbf8a', l: '#a8ffd8', d: '#1a7a5a', o: '#0b3a2a', core: '#fff3b0', glow: '#a8ffd8' },
  { c: '#f7a428', l: '#fee761', d: '#b5651d', o: '#5b2d0b', core: '#fff3b0', glow: '#fee761' },
  { c: '#5a6fe8', l: '#b8c4ff', d: '#2f3c9e', o: '#141a4a', core: '#2ce8f5', glow: '#b8c4ff' }
];
export const SLOT_COLORS = ['#9fe8ff', '#ffc3c0', '#c6f37a', '#fff1a8', '#e2c8ff'];

const SIZE = { 1: [9, 8], 2: [11, 9.5], 3: [13, 11] };

// Draws a slime with its bottom centre at (cx, cy).
// o: { t, sq (squash), lift, big, glow, mouth, inside (sprite being eaten), flash, look (-1|1),
//      parts: { horns, wings, crystals, cap, fin }, stage, puddle }
export function drawSlime(g, pal, cx, cy, o) {
  const [bw, bh] = SIZE[o.stage || 1];
  const sq = o.sq || 0, big = o.big || 1, t = o.t || 0, parts = o.parts || {};
  const boost = k => parts.branch === k ? 2 : 1; // the branch's own feature is drawn bigger
  let w = bw * (1 + sq) * big, h = bh * (1 - sq) * big;
  if (o.puddle) { w = bw * 1.5; h = 2.5; }
  const lift = o.lift || 0, by = cy - lift;
  cx = Math.round(cx);

  // shadow on the ground
  const sw = Math.max(3, w * (1 - Math.min(lift, 16) / 32));
  g.globalAlpha = 0.32; g.fillStyle = C.ink; g.beginPath(); g.ellipse(cx, Math.round(cy), sw, 2.4, 0, 0, 7); g.fill(); g.globalAlpha = 1;

  // soft dithered glow
  const gr = Math.round(w * 1.8), lvl = Math.round((o.glow || 0.5) * 10);
  const glow = cached(glowCache, pal.glow + gr + '|' + lvl, () => {
    const c = mk(gr * 2 + 1, gr * 2 + 1), gg = c.getContext('2d'); gg.fillStyle = pal.glow;
    for (let yy = -gr; yy <= gr; yy++) for (let xx = -gr; xx <= gr; xx++) {
      const d = Math.hypot(xx, yy * 1.2) / gr;
      if (d < 1 && (1 - d) * lvl / 10 * 16 > BAYER[((xx + gr) & 3) + ((yy + gr) & 3) * 4]) gg.fillRect(xx + gr, yy + gr, 1, 1);
    }
    return c;
  });
  g.globalAlpha = 0.26; g.drawImage(glow, cx - gr, Math.round(by - h) - gr); g.globalAlpha = 1;

  // bat wings behind the body
  if (parts.wings && !o.puddle) {
    const up = Math.sin(t * 14) > 0;
    const wing = boost('bat') > 1 ? (up ? ['.......ww', '....wwwwm', '..wwwmmmm', '.wwmmmmm.', 'wwmmm....', 'wm.......'] : ['wm.......', 'wwmmm....', '.wwmmmmm.', '..wwwmmmm', '....wwwwm', '.......ww'])
      : up ? ['.....ww', '...wwwm', '.wwwmmm', 'wwmmm..', 'wm.....'] : ['wm.....', 'wwmm...', '.wwmmm.', '...wwmm', '.....ww'];
    wing.forEach((r, j) => [...r].forEach((ch, i) => {
      if (ch === '.') return;
      const col = ch === 'w' ? '#561723' : C.mag;
      const off = wing[0].length - 1;
      px(g, col, Math.round(cx - w - off + i), Math.round(by - h - 3 + j));
      px(g, col, Math.round(cx + w + off - i), Math.round(by - h - 3 + j));
    }));
  }

  // lizard tail curling out behind
  if (parts.tail && !o.puddle) {
    const L = 5 * boost('lizard'), sway = Math.sin(t * 5) * 1.5;
    for (let i = 0; i < L; i++) { const tx = Math.round(cx + w - 1 + i), ty = Math.round(by - 2 - i * 0.6 + Math.sin(i * 0.8 + t * 5) * 0.8 * sway / 1.5); px(g, C.ink, tx, ty - 1, 1, 3); px(g, i > L - 2 ? '#f2d27a' : '#d9a441', tx, ty); }
  }
  // jelly body
  const tip = 0.6;
  const inside = (dx, dy) => { const ny = dy / h, nx = dx / (w * (ny < -0.55 ? 1 - (-ny - 0.55) * tip : 1)); return nx * nx + Math.abs(ny) ** (ny > 0 ? 4 : 2) < 1; };
  const X0 = cx, Y0 = Math.round(by - h);
  const H2 = Math.ceil(h) + 1, W2 = Math.ceil(w) + 1;
  // quantise the squash so a handful of body shapes cover every frame
  const qw = Math.round(w * 2) / 2, qh = Math.round(h * 2) / 2;
  const body = cached(bodyCache, pal.c + qw + '|' + qh + (o.flash ? 'f' : '') + (o.puddle ? 'p' : ''), () => {
    const c = mk(W2 * 2 + 1, H2 * 2 + 1), bg = c.getContext('2d');
    const ins = (dx, dy) => { const ny = dy / qh, nx = dx / (qw * (ny < -0.55 ? 1 - (-ny - 0.55) * tip : 1)); return nx * nx + Math.abs(ny) ** (ny > 0 ? 4 : 2) < 1; };
    for (let yy = -H2; yy <= H2; yy++) for (let xx = -W2; xx <= W2; xx++) {
      if (!ins(xx, yy)) continue;
      const edge = !ins(xx - 1, yy) || !ins(xx + 1, yy) || !ins(xx, yy - 1) || !ins(xx, yy + 1);
      const ny = yy / qh, nx = xx / qw, l = -nx * 0.55 - ny * 0.75;
      const col = o.flash ? C.wh : edge ? pal.o : ny > 0.55 ? pal.d : l > 0.5 ? pal.l : pal.c;
      bg.globalAlpha = edge || o.flash ? 1 : 0.9; px(bg, col, xx + W2, yy + H2);
    }
    return c;
  });
  g.drawImage(body, X0 - W2, Y0 - H2);
  if (o.puddle) return { top: Y0 - 2 };

  // core, with whatever is being digested inside it
  const cr = Math.max(2, w * 0.28), ccx = X0 + Math.round(Math.sin(t * 1.7) * w * 0.15), ccy = Y0 + Math.round(h * 0.25);
  g.globalAlpha = o.stage === 3 ? 0.85 : 0.45; g.fillStyle = pal.core;
  for (let yy = -cr; yy <= cr; yy++) for (let xx = -cr; xx <= cr; xx++) if (xx * xx + yy * yy <= cr * cr) g.fillRect(ccx + xx, ccy + yy, 1, 1);
  g.globalAlpha = 1;
  if (o.stage === 3) { px(g, C.wh, ccx - 1, ccy - 1, 2, 1); }
  if (o.inside) {
    const s = o.inside.s, im = o.inside.img, iw = Math.max(1, Math.round(im.width * s)), ih = Math.max(1, Math.round(im.height * s));
    g.globalAlpha = 0.5 + s * 0.3; g.drawImage(im, ccx - (iw >> 1), ccy - (ih >> 1), iw, ih); g.globalAlpha = 1;
  }

  // shine
  px(g, C.wh, X0 - Math.round(w * 0.5), Y0 - Math.round(h * 0.55), 2, 1);
  px(g, C.wh, X0 - Math.round(w * 0.5) - 1, Y0 - Math.round(h * 0.55) + 1);

  // eyes look the way the slime moves
  const look = Math.round((o.lookX || 0) * 1.5), lookY = Math.round((o.lookY || 0));
  const blink = (t * 0.9 + cx * 0.13) % 4 < 0.12, ey = Y0 - Math.round(h * 0.12) + lookY, ex = Math.max(2, Math.round(w * 0.32));
  for (const s of [-1, 1]) {
    const ax = X0 + s * ex - (s < 0 ? 1 : 0) + look;
    if (o.hurt) { px(g, C.ink, ax, ey, 1, 1); px(g, C.ink, ax + 1, ey + 1, 1, 1); px(g, C.ink, ax + 1, ey, 1, 1); px(g, C.ink, ax, ey + 1); }
    else if (blink) px(g, C.ink, ax, ey + 1, 2, 1);
    else { px(g, C.ink, ax, ey, 2, 3); px(g, C.wh, ax, ey, 1, 1); }
  }
  if (o.mouth) px(g, C.ink, X0 - 1 + look, ey + 4, 3, 2); else px(g, pal.o, X0 + look, ey + 3);

  let top = Y0 - 2;
  // horns from the boar: curved, outlined, bigger for a horned slime
  if (parts.horns) {
    const big = boost('boar') > 1;
    const rows = big ? ['....w', '...ws', '..ss.', '.ss..', '.ss..', 'ss...'] : ['..w', '.s.', 's..'];
    const hy = Y0 - Math.round(h * 0.55) - rows.length + 1;
    for (const s of [-1, 1]) {
      const hx = X0 + s * Math.round(w * 0.45);
      const cell = (i, j, col) => px(g, col, s > 0 ? hx + i : hx - i, hy + j);
      rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (!(rows[j + dj] || '')[i + di] || rows[j + dj][i + di] === '.') cell(i + di, j + dj, C.ink); } }));
      rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') cell(i, j, ch === 'w' ? C.wh : C.sand); }));
    }
    top = Math.min(top, hy - 2);
  }
  // little mushroom cap from the spore mushroom
  if (parts.cap) {
    const cy2 = Y0 - Math.round(h * 0.9) + 1, cx2 = X0 + Math.round(w * 0.35);
    const capRows = boost('mushroom') > 1 ? ['..rrrr..', '.rrwrrrr.', 'rrrrrrwrr', 'rwrrrrrrr', '..s..s...'] : ['.rrr.', 'rwrrr', 'rrrwr'];
    const cw = capRows[0].length;
    capRows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') px(g, ch === 'r' ? C.red : ch === 's' ? C.sand : C.wh, cx2 - (cw >> 1) + i, cy2 - capRows.length + 1 + j); }));
    top = Math.min(top, cy2 - 4);
  }
  // water fin from the frog
  if (parts.fin) {
    const fx = X0 - Math.round(w * 0.3), fy = Y0 - Math.round(h * 0.75);
    const finRows = boost('frog') > 1 ? [[0, 0, 6], [0, -1, 5], [1, -2, 4], [1, -3, 3], [2, -4, 2], [2, -5, 1]] : [[0, 0, 3], [0, -1, 2], [1, -2, 1]];
    finRows.forEach(([a, b, l]) => { px(g, C.w2, fx + a, fy + b, l, 1); });
    px(g, C.wh, fx + 1, fy - 2); if (boost('frog') > 1) px(g, C.w0, fx + 3, fy - 1, 2, 1);
  }
  // wolf ears
  if (parts.ears) {
    const big = boost('wolf') > 1, ey = Y0 - Math.round(h * 0.75);
    for (const s of [-1, 1]) {
      const ex2 = X0 + s * Math.round(w * 0.5), rows = big ? ['.e.', 'eie', 'eie', 'eee'] : ['e', 'e'];
      rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') px(g, ch === 'i' ? C.pk : '#c0cbdc', ex2 - (r.length >> 1) + i, ey - rows.length + j); }));
      px(g, C.ink, ex2, ey - rows.length - 1);
    }
  }
  // imp flame on the head
  if (parts.flame) {
    const fx = X0 - Math.round(w * 0.2), fy = Y0 - Math.round(h * 0.95), big = boost('imp') > 1, fl = Math.sin(t * 12) > 0 ? 1 : 0;
    const rows = big ? ['..y..', '.yoy.', 'yooo' + (fl ? 'y' : '.'), '.ooo.'] : ['.y.', 'yoy', '.o.'];
    rows.forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== '.') px(g, ch === 'y' ? C.yel : C.org, fx + i - (r.length >> 1) + (j === 0 ? fl : 0), fy - rows.length + j); }));
  }
  // beetle shell plates on the back
  if (parts.shell) {
    const big = boost('beetle') > 1, sy = Y0 - Math.round(h * 0.2);
    for (let i = -1; i <= 1; i++) { const sx2 = X0 + i * Math.round(w * 0.45); px(g, C.ink, sx2 - 2, sy - 3, 5, big ? 4 : 3); px(g, '#5a4a66', sx2 - 1, sy - 2, 3, big ? 2 : 1); if (big) px(g, C.org, sx2, sy - 2); }
  }
  // roots: a little sprout on top
  if (parts.sprout) { const sx = X0 + Math.round(w * 0.25), sy = Y0 - Math.round(h * 0.95); px(g, '#3d6b2f', sx, sy - 3, 1, 3); px(g, '#63c74d', sx - 2, sy - 4, 2, 1); px(g, '#63c74d', sx + 1, sy - 5, 2, 1); }
  // hex: a small witch hat
  if (parts.hat) { const hx = X0 - 1, hy = Y0 - Math.round(h * 0.9); px(g, C.ink, hx - 6, hy - 1, 13, 3); px(g, '#5a2a6a', hx - 5, hy, 11, 1);
    for (let j = 1; j <= 5; j++) { const ww = Math.max(1, 7 - j * 1.4) | 0; px(g, C.ink, hx - (ww >> 1) - 1 + (j >> 2), hy - j - 1, ww + 2, 1); px(g, '#5a2a6a', hx - (ww >> 1) + (j >> 2), hy - j - 1, ww, 1); } px(g, C.yel, hx - 2, hy - 2, 5, 1); }
  // shell guard bubble
  if (parts.guard) { g.globalAlpha = 0.5; g.strokeStyle = '#f77622'; g.lineWidth = 1; g.beginPath(); g.ellipse(cx, by - h, w + 5, h + 5, 0, 0, 7); g.stroke(); g.globalAlpha = 1; }
  // frost: a floating ring of snowflakes
  if (parts.frost) {
    const n = boost('wisp') > 1 ? 5 : 3;
    for (let m = 0; m < n; m++) { const a = t * 1.2 + m * 6.28 / n, fx = Math.round(cx + Math.cos(a) * (w + 3)), fy = Math.round(by - h * 1.6 + Math.sin(a) * 2); px(g, '#bfe6ff', fx - 1, fy, 3, 1); px(g, '#bfe6ff', fx, fy - 1, 1, 3); px(g, C.wh, fx, fy); }
  }
  // spider eyes: a row of small extra eyes
  if (parts.eyes && boost('spider') > 1) {
    const n = boost('spider') > 1 ? 4 : 2, ey2 = Y0 - Math.round(h * 0.45);
    for (let i = 0; i < n; i++) { const ax = X0 - n + 1 + i * 2; px(g, C.ink, ax, ey2, 1, 1); if (boost('spider') > 1) px(g, C.red, ax, ey2 - 1); }
    if (boost('spider') > 1) for (let i = 0; i < 4; i++) px(g, '#e8e8f0', Math.round(cx - w + i * w / 2), Math.round(by - 1 - (i % 2)), 1, 1);
  }
  // crystals and orbiting motes after the final evolution
  if (parts.crystals) {
    const cy2 = Y0 - Math.round(h * 0.8);
    [[-4, 5], [0, 8], [4, 5]].forEach(([a, hh]) => {
      for (let j = 0; j < hh; j++) { const ww = j < 2 ? 0 : 1; px(g, C.ink, X0 + a - ww - 1, cy2 - j, ww * 2 + 3, 1); }
      for (let j = 0; j < hh; j++) { const ww = j < 2 ? 0 : 1; px(g, j > hh - 3 ? C.wh : pal.l, X0 + a - ww, cy2 - j, ww * 2 + 1, 1); if (ww) px(g, pal.c, X0 + a + 1, cy2 - j); }
    });
    for (let m = 0; m < 3; m++) {
      const a = t * 1.6 + m * 2.1, mx = Math.round(cx + Math.cos(a) * (w + 6)), my = Math.round(by - h + Math.sin(a) * 5);
      px(g, pal.glow, mx, my); if (Math.sin(a) > 0) px(g, C.wh, mx, my - 1);
    }
    top = Math.min(top, cy2 - 9);
  }
  return { top };
}

// ---------- enemy sprites ----------
export const ENEMY_ART = {};

export function buildEnemyArt() {
  const A = ENEMY_ART;
  const two = (a, b) => { const fr = [a, b]; return { r: fr, l: fr.map(flipX), wr: fr.map(f => silhouette(f, C.wh)), wl: fr.map(f => silhouette(flipX(f), C.wh)) }; };

  const mp = { r: C.red, w: C.wh, o: C.red0, s: C.sand, k: C.ink };
  A.mushroom = two(
    sprite(['...rrrr...', '.rrwrrrrr.', 'rrrrrrwrrr', 'rwwrrrrrrr', 'rrrrrwrrwr', 'oooooooooo', '..ssssss..', '..sksksss.', '..ssssss..', '..s....s..'], mp),
    sprite(['...rrrr...', '.rrwrrrrr.', 'rrrrrrwrrr', 'rwwrrrrrrr', 'rrrrrwrrwr', 'oooooooooo', '..ssssss..', '..sksksss.', '..ssssss..', '...s..s...'], mp));

  const bp = { b: C.d0, l: C.d1, n: C.pk, w: C.wh, k: C.ink, d: C.cl0, t: C.d1, h: C.cl0 };
  A.boar = two(
    sprite(['......h..h......', '...bbbbbbbbbbb..', '..bbbbbbbbbbbbb.', '.kbbbbbbbbbbbbbt', 'wbbbbbbbbbbbbbb.', 'nwlllbbbbbbbbbb.', '.nlll.bbbbbbbbb.', '..lllllllllll...', '..dd.dd...dd.dd.'], bp),
    sprite(['......h..h......', '...bbbbbbbbbbb..', '..bbbbbbbbbbbbb.', '.kbbbbbbbbbbbbbt', 'wbbbbbbbbbbbbbb.', 'nwlllbbbbbbbbbb.', '.nlll.bbbbbbbbb.', '..lllllllllll...', '...dd.dd.dd.dd..'], bp));

  const bt = { b: C.pur, w: C.mag, e: C.gold };
  A.bat = two(
    sprite(['w..........w', 'ww........ww', 'www.bbbb.www', '.wwbebbebww.', '..wbbbbbbw..', '....bbbb....', '.....bb.....'], bt),
    sprite(['............', '....bbbb....', '...bebbeb...', '.wwbbbbbbww.', 'wwwwbbbbwwww', 'ww..bbbb..ww', 'w....bb....w'], bt));

  const fp = { g: C.g3, l: C.g4, e: C.wh, k: C.ink, m: C.g1, f: C.g2, y: C.yel };
  A.frog = two(
    sprite(['..ee....ee..', '.ekeggggeke.', '.gggggggggg.', 'gggmmmmmmggg', 'gyllllllllyg', '.gllllllllg.', 'ff.gggggg.ff'], fp),
    sprite(['..ee....ee..', '.ekeggggeke.', '.gggggggggg.', 'gggmmmmmmggg', 'gyllllllllyg', 'fgllllllllgf', 'f..gggggg..f'], fp));

  const sp = { b: '#2b1d3a', l: '#4a3466', e: C.red, k: C.ink, m: C.mag };
  A.spider = two(
    sprite(['l.l......l.l', '.l.lbbbbl.l.', '..lbbbbbbl..', 'l.bbebbebb.l', '.lbbbmmbbbl.', 'l..bbbbbb..l', '..l......l..'], sp),
    sprite(['.l.l....l.l.', 'l..lbbbbl..l', '..lbbbbbbl..', '.lbbebbebbl.', 'l.bbbmmbbb.l', '.l.bbbbbb.l.', 'l..........l'], sp));
  const lp = { g: '#d9a441', l: '#f2d27a', d: '#8a5a24', e: C.ink, s: '#b5793a', t: C.red };
  A.lizard = two(
    sprite(['..gg..........', '.gegg...gg.....', 'ggggggggggggg..', 'tlllgggsgsgggdd', '.lll.ggggggg..d', '..d.d...d.d....'], lp),
    sprite(['..gg..........', '.gegg...gg.....', 'ggggggggggggg.d', 'tlllgggsgsgggd.', '.lll.ggggggg...', '...d.d.d.d.....'], lp));
  const gp = { s: C.s2, l: C.s3, d: C.s1, c: C.w2, m: C.moss, k: C.s0, g: C.g3 };
  const golemRows = [
    '........mmgmmmmm........', '......mmssssssssmm......', '.....sslllsssssssds.....', '.....slsscccsscccsd.....', '.....ssssssssssssdd.....',
    '......ssskkkkkksdd......', '..ss...dssssssddd...ss..', '.slls.sssssssssssd.slsd.', 'sllssssslllscssssdsssddd', 'slssdsslllcccsssdddsdddd',
    'sssdd.sslllcsssssd.ssddd', '.sdd..ssssssssssdd..sdd.', '.....sssssssssssddd.....', '.....ssssddddsssddd.....', '....sssdd....ssssdd.....',
    '....sssd......sssdd.....', '...ssssd......ssssdd....', '...ddddd......dddddd....'];
  const golemB = golemRows.slice(0, 14).concat(['....sssdd....ssssdd.....', '...sssd.......sssdd.....', '...ssssd.......ssssdd...', '...ddddd.......dddddd...']);
  A.golem = two(sprite(golemRows, gp), sprite(golemB, gp));
  const sleepRows = golemRows.map(r => r.replace(/c/g, 'd'));
  A.golemSleep = sprite(sleepRows, gp);

  const wp = { e: '#c0cbdc', l: '#ffffff', k: C.ink, n: C.ink, w: '#eef6ff', t: '#8b9bb4', d: '#5a6988' };
  A.wolf = two(
    sprite(['..e.e...........', '.eeee.......ttt.', 'wkeeeeeeeeeeet..', 'neeeeeeeeeeeee..', '.wllleeeeeeeee..', '..dd.dd....dd.dd'], wp),
    sprite(['..e.e...........', '.eeee........ttt', 'wkeeeeeeeeeeet..', 'neeeeeeeeeeeee..', '.wllleeeeeeeee..', '...dd.dd..dd.dd.'], wp));
  const ip = { c: '#2ce8f5', w: '#bfe6ff', b: C.ink, l: C.wh };
  A.wisp = two(
    sprite(['...cccc...', '..cwlwwc..', '.cwwbwbwc.', '.cwwwwwwc.', '..cwwwwc..', '...cwwc...', '....cc....', '...c..c...'], ip, false),
    sprite(['...cccc...', '..cwlwwc..', '.cwwbwbwc.', '.cwwwwwwc.', '..cwwwwc..', '...cwwc...', '...c.cc...', '....c..c..'], ip, false));
  const yp = { w: '#eef6ff', s: '#b7d6f2', f: '#7fa6cf', k: C.ink, m: '#2c3a52', t: C.wh, h: '#4d75a3', e: '#2ce8f5' };
  const yeti = ['.......wwwwwww........', '.....wwwwwwwwwww......', '....wwwfffffffwww.....', '....wwfefffffefww.....', '....wwfffffffffww.....', '....wwffmmmmmffww.....',
    '..wwwwwfftfftffwwww...', '.wwwwwwwwwwwwwwwwwww..', 'wwswwwwwwwwwwwwwwwswww', 'wswwwwwwwwwwwwwwwwwsww', 'wwwww.wwwwswwwwww.wwww', '.hhh..wwwwwwwwwww..hhh',
    '......wwwwwwwwwww.....', '......wwwww.wwwww.....', '.....swwww...wwwws....', '.....hhhhh...hhhhh....'];
  const yetiB = yeti.slice(0, 13).concat(['......wwwww.wwwww.....', '......swwww..wwwws....', '......hhhhh..hhhhh....']);
  A.yeti = two(sprite(yeti, yp), sprite(yetiB, yp));
  A.yetiSleep = sprite(yeti.map(r => r.replace(/e/g, 'f')), yp);
  const mp2 = { r: '#e43b44', d: '#9e2835', h: '#feae34', k: C.ink, y: '#fee761', w: '#3e2731' };
  A.imp = two(
    sprite(['h......h', 'hh....hh', '.rrrrrr.', 'rryrryrr', 'rrrrrrrr', '.rrkkrr.', 'w.rrrr.w', '..r..r..'], mp2),
    sprite(['h......h', 'hh....hh', '.rrrrrr.', 'rryrryrr', 'rrrrrrrr', '.rrkkrr.', '.wrrrrw.', '.r....r.'], mp2));
  const bp2 = { k: C.ink, s: '#3e3248', h: '#5a4a66', l: '#4a3a56', o: '#f77622', y: '#fee761', d: '#160c0e' };
  A.beetle = two(sprite([".......k........", "....kkkhkkk....k", "..kkhhhdohhkk.ky", ".khhossdosshhkyk", ".ksssysdsysoslyk", "khsssosdsossslok", ".kssssodsssssllk", ".ksssssdssssskk.", "..kdkkkdkdkkkd..", "...d..d..d..d..."], bp2), sprite([".......k........", "....kkkhkkk....k", "..kkhhhdohhkk.ky", ".khhossdosshhkyk", ".ksssysdsysoslyk", "khsssosdsossslok", ".kssssodsssssllk", ".ksssssdssssskk.", "..kkdkd.kkdkd...", "...d..d..d..d..."], bp2));
  // the ember drake, side view, made from simple shapes with an outline and a lit top edge; two wing frames
  const dp = { k: C.ink, r: '#9e2835', l: '#e43b44', h: '#f6757a', o: '#f77622', y: '#fee761', w: '#ffffff', m: '#3a1220', v: '#7a2638' };
  const drakeUp = ["...........k......kk..............", "........k.khkk.kkkvhk.kkk..k......", ".......kmk.khvkmmvllkkyyvkkyk.....", "........kmkklvvmvvlvvkvvykykkk....", "........kmmmlvvvvvlvvvvvlhlhhhkkk.", ".........kmmmlvvvvlvvvlllllywlhhhk", ".........kmmmlvvvvlvvvlvllllllllk.", "..........kmmmlvvvlvvllllllllllllk", "...........kmmlvvllvlvvlllloowowok", ".k.........kmmvlvlvvlvllokkkkkkkk.", "kyk.....kkkkhhllvlvlvvllok........", "yrk..kkkrrhhllllllllllllok........", "rrkkkrrrrllllllllllllllok.........", "kkrrrrrrkllllllllllllllok.........", ".krrrkkkhlllllllllllllllk.........", "..kkk...kllloooooooolllk..........", "........klollloooooolllk..........", "........krollloooooolllk..........", "........krrllloooooolllk..........", "........krrlllkkkkrrlllk..........", "........krrlllk..krrlllk..........", ".........kkkkk....kkkkk...........", "........kykykyk..kykykyk..........", ".........k.k.k....k.k.k..........."];
  const drakeDown = ["..................................", "......................kk...k......", ".....................kyyk.kyk.....", "......................kkykykkk....", ".......................klhlhhhkkk.", "..........kkkk...k....khlllywlhhhk", ".......kkkmmmmkkkmk.kkklllllllllk.", "......kmmmmmvvvhmmmkvhhllllllllllk", ".......kkhhvvvvlmmvvllllllloowowok", ".k.......kmmlvvvhvvvlvllokkkkkkkk.", "kyk.....kkkkllllvlvvlvllok........", "yrk..kkkrrhhllllllllllllok........", "rrkkkrrrrllllllllllllllok.........", "kkrrrrrrkllllllllllllllok.........", ".krrrkkkhlllllllllllllllk.........", "..kkk...kllloooooooolllk..........", "........klollloooooolllk..........", "........krollloooooolllk..........", "........krrllloooooolllk..........", "........krrlllkkkkrrlllk..........", "........krrlllk..krrlllk..........", ".........kkkkk....kkkkk...........", "........kykykyk..kykykyk..........", ".........k.k.k....k.k.k..........."];
  A.drake = two(sprite(drakeUp, dp), sprite(drakeDown, dp));
  A.drakeSleep = sprite(["..................................", "......................kk...k......", ".....................kyyk.kyk.....", "......................kkykykkk....", ".......................klhlhhhkkk.", "..........kkkk...k....khlllkklhhhk", ".......kkkmmmmkkkmk.kkklllllllllk.", "......kmmmmmvvvhmmmkvhhllllllllllk", ".......kkhhvvvvlmmvvlllllllooooook", ".k.......kmmlvvvhvvvlvllokkkkkkkk.", "kyk.....kkkkllllvlvvlvllok........", "yrk..kkkrrhhllllllllllllok........", "rrkkkrrrrllllllllllllllok.........", "kkrrrrrrkllllllllllllllok.........", ".krrrkkkhlllllllllllllllk.........", "..kkk...kllloooooooolllk..........", "........klollloooooolllk..........", "........krollloooooolllk..........", "........krrllloooooolllk..........", "........krrlllkkkkrrlllk..........", "........krrlllk..krrlllk..........", ".........kkkkk....kkkkk...........", "........kykykyk..kykykyk..........", ".........k.k.k....k.k.k..........."], dp);
  A.fireball = sprite(['.yy.', 'yoyo', 'oyoo', '.oo.'], { y: '#fee761', o: '#f77622' });
  const ghp = { k: C.ink, w: '#c0f0e0', h: '#ffffff', t: '#7ab8a8' };
  A.ghost = two(sprite(["...kkkkk...", "..khhhhhk..", ".khwwwwwhk.", ".kwwwwwwwk.", "khwkwwwkwhk", "kwwkwwwkwwk", "kwwwwwwwwwk", "kttttkttttk", "ktttttttttk", "ktttttttttk", ".kkkkkkkkk.", "..........."], ghp), sprite(["...kkkkk...", "..khhhhhk..", ".khwwwwwhk.", ".kwwwwwwwk.", "khwkwwwkwhk", "kwwkwwwkwwk", "kwwwwwwwwwk", "kttttkttttk", "ktttttttttk", "ktttttttttk", ".kkkkkkkkk.", "..........."], ghp));
  const trp = { k: C.ink, g: '#3e8948', G: '#63c74d', b: '#733e39', d: '#3e2731', y: '#fee761' };
  A.treant = two(sprite(["...kkkkkkkkk..", "..kGGGGGGGGGk.", ".kGGggggggGgGk", ".kgggggggGgggk", ".kggGggGgggggk", "kGgggggggggggk", "kbkgbbbbbdgggk", ".kbkbbbbbdkkbk", ".kbbbybbydbbk.", "..kkbbbbbdbk..", "...kbkkkkdk...", "...kbbbbbdk...", "...kbbbbbdk...", "...kbbkkbdk...", "..kbbbkkbdbk..", "...kkk..kkk..."], trp), sprite(["...kkkkkkkkk..", "..kGGGGGGGGGk.", ".kGGggggggGgGk", ".kgggggggGgggk", ".kggGggGgggggk", ".kgggggggggggk", "kGkgbbbbbdggbk", "kbkkbbbbbdkbk.", ".kbbbybbydbbk.", "..kbbbbbbdkk..", "...kbkkkkdk...", "...kbbbbbdk...", "...kbbbbbdk...", "...kbbkkbdk...", "..kbbbkkbdbk..", "...kkk..kkk..."], trp));
  const wtp = { k: C.ink, y: '#fee761', r: '#3e2a48', q: '#68386c', f: '#8fc46a', n: '#5a8a3a', m: '#2a2236', p: '#5a2a6a', s: '#733e39', o: '#63c74d', h: '#ffffff' };
  A.witch = two(sprite(["............kpk.......", "...........kpk........", "..........kppk........", ".........kppppk.......", "........kpppppk.......", "........kpppppk....k..", "........kpppppk...kok.", "....kkkkyyyyyyykkkohok", "...kppppppppppppppoook", "....kkkmkfffffkmkkkok.", "......kmfyfffyfmk.ksk.", "......kmfffnfffmk.ksk.", ".....kmmkfknkfkmmkksk.", "......krqrfffrqkk.ksk.", "....kkkrrrrqrrrk.kfsk.", "...kffqrrrrqrrrqk.ksk.", "....kkrrrrrqrrrrk.ksk.", ".....krrrrrqrrrrk.ksk.", "....kqrrrrrqrrrrqkksk.", "....krrrrrrqrrrrrkksk.", "....krrrrrrqrrrrrkksk.", "...kqrrrrrrqrrrrrqksk.", "...kqqqqqqqqqqqqqqksk.", "....kkkkkkkkkkkkkkksk.", "..................ksk.", "...................k.."], wtp), sprite(["............kpk.......", "...........kpk........", "..........kppk........", ".........kppppk.......", "........kpppppk.......", "........kpppppk....k..", "........kpppppk...kok.", "....kkkkyyyyyyykkkohok", "...kppppppppppppppoook", "....kkkmkfffffkmkkkok.", "......kmfyfffyfmk.ksk.", "......kmfffnfffmk.ksk.", ".....kmmkfknkfkmmkksk.", "......krqrfffrqkk.ksk.", "....kkkrrrrqrrrk..ksk.", "...kffqrrrrqrrrqkkfsk.", "....kkrrrrrqrrrrk.ksk.", ".....krrrrrqrrrrk.ksk.", "....kqrrrrrqrrrrqkksk.", "....krrrrrrqrrrrrkksk.", "....krrrrrrqrrrrrkksk.", "...kqrrrrrrqrrrrrqksk.", "...kqqqqqqqqqqqqqqksk.", "....kkkkkkkkkkkkkkksk.", "..................ksk.", "...................k.."], wtp));
  A.witchSleep = sprite(["............kpk.......", "...........kpk........", "..........kppk........", ".........kppppk.......", "........kpppppk.......", "........kpppppk....k..", "........kpppppk...kok.", "....kkkkyyyyyyykkkohok", "...kppppppppppppppoook", "....kkkmkfffffkmkkkok.", "......kmfkfffkfmk.ksk.", "......kmfffnfffmk.ksk.", ".....kmmkfknkfkmmkksk.", "......krqrfffrqkk.ksk.", "....kkkrrrrqrrrk.kfsk.", "...kffqrrrrqrrrqk.ksk.", "....kkrrrrrqrrrrk.ksk.", ".....krrrrrqrrrrk.ksk.", "....kqrrrrrqrrrrqkksk.", "....krrrrrrqrrrrrkksk.", "....krrrrrrqrrrrrkksk.", "...kqrrrrrrqrrrrrqksk.", "...kqqqqqqqqqqqqqqksk.", "....kkkkkkkkkkkkkkksk.", "..................ksk.", "...................k.."], wtp);
  A.hex = sprite(['.pp.', 'pggp', 'pggp', '.pp.'], { p: '#7b4fd0', g: '#b59cf5' });
  A.curse = sprite(['.kgk.', 'kgGgk', 'gGwGg', 'kgGgk', '.kgk.'], { k: '#1e4d3a', g: '#3e8948', G: '#63c74d', w: '#d8ffb0' });
  A.ember = sprite(['.o.', 'oyo', '.o.'], { o: '#e4572e', y: '#feae34' });
  A.icicle = sprite(['wcw', 'wcw', '.c.', '.c.'], { w: '#eef6ff', c: '#8ec5ec' });
  A.frostbolt = sprite(['.c.', 'cwc', '.c.'], { c: '#2ce8f5', w: C.wh });
  A.shardIce = sprite(['w', 'c'], { w: C.wh, c: '#8ec5ec' }, false);

  A.pebble = two(
    sprite(['.sss.', 'slcss', 'sssds', '.d.d.'], { s: C.s2, l: C.s3, d: C.s1, c: C.w2 }),
    sprite(['.sss.', 'slcss', 'sssds', 'd...d'], { s: C.s2, l: C.s3, d: C.s1, c: C.w2 }));

  // projectiles and pickups
  A.water = sprite(['.w.', 'wlw', '.w.'], { w: C.w1, l: C.wh });
  A.spit = sprite(['.w.', 'wlw', '.w.'], { w: '#6fb3d2', l: C.wh });
  A.web = sprite(['w.w.w', '.www.', 'wwlww', '.www.', 'w.w.w'], { w: '#e8e8f0', l: C.wh }, false);
  A.shard = sprite(['l', 'c', 'c'], { l: C.wh, c: C.lil });
  A.rock = sprite(['.ss.', 'slss', 'sssd', '.dd.'], { s: C.s2, l: C.s3, d: C.s1 });
  A.orb = sprite(['.g.', 'glg', '.g.'], { g: C.w2, l: C.wh }, false);
  A.icelance = sprite(['......cc', 'ccccccwc', 'ccccccwc', '......cc'], { c: '#2ce8f5', w: C.wh });
  A.burnnet = sprite(['o.y.o', '.oyo.', 'yyoyy', '.oyo.', 'o.y.o'], { o: '#f77622', y: '#fee761' }, false);
  return A;
}

// Icons for the skill bar, as data URLs.
export function skillIcons() {
  const url = c => c.toDataURL();
  return {
    bounce: url(sprite(['...bb...', '..bllb..', '.blllb..', 'bllllbb.', 'bbbbbbbb', '.bbbbbb.'], { b: C.w1, l: C.w2 })),
    spore: url(sprite(['..rrrr..', '.rwrrwr.', 'rrrrrrrr', 'oooooooo', '..ssss..', '..ssss..', '..s..s..'], { r: C.red, w: C.wh, o: C.red0, s: C.sand })),
    horn: url(sprite(['s......s', 'ss....ss', '.ss..ss.', '.sssssss', '..sssss.'], { s: C.sand })),
    wings: url(sprite(['w......', 'ww.....', 'wmw....', 'wmmw...', '.wmmw..', '..wwww.'], { w: '#561723', m: C.mag })),
    water: url(sprite(['...w...', '..wlw..', '.wwlww.', 'wwwwwww', 'wwwwwww', '.wwwww.'], { w: C.w1, l: C.wh })),
    web: url(sprite(['w..w..w', '.w.w.w.', '..www..', 'wwwlwww', '..www..', '.w.w.w.', 'w..w..w'], { w: '#e8e8f0', l: C.mag }, false)),
    tail: url(sprite(['....ggg', '...gl..', '..gl...', '.gl....', 'gg.....', 'g......'], { g: '#d9a441', l: '#f2d27a' })),
    pounce: url(sprite(['s.s.s..', 's.s.s..', '.s.s.s.', '.s.s.s.', '..s.s.s', '..s.s.s'], { s: C.wh })),
    frost: url(sprite(['...c...', '.c.c.c.', '..ccc..', 'cccwccc', '..ccc..', '.c.c.c.', '...c...'], { c: '#2ce8f5', w: C.wh }, false)),
    fireball: url(sprite(['...yy..', '..yoyy.', '.yooyoy', 'yoooooy', '.oooooo', '..ooooo', '...ooo.'], { y: '#fee761', o: '#f77622' })),
    shell: url(sprite(['..sss..', '.slsls.', 'slsssls', 'sssssss', '.ssssss'], { s: '#5a4a66', l: '#f77622' })),
    inferno: url(sprite(['.o.o.o.', 'oyoyoyo', 'yooooyo', 'o.....o', 'yooooyo', 'oyoyoyo'], { y: '#fee761', o: '#e4572e' })),
    phase: url(sprite(['..ww...', '.wkwk..', 'wwwww.w', 'wwwww.w', 'w.w.w.w'], { w: '#c0f0e0', k: C.ink })),
    roots: url(sprite(['.g...g.', '.gg.gg.', '..bgb..', 'b.bbb.b', 'bbbbbbb'], { g: '#63c74d', b: '#733e39' })),
    hex: url(sprite(['...p...', '..ppp..', '.ppgpp.', 'pyyyyyp', '..ggg..'], { p: '#7b4fd0', y: '#fee761', g: '#63c74d' })),
    icelance: url(sprite(['......cw', '.....cwc', '....cwc.', '...cwc..', 'b.cwc...', '.bbc....', '.bb.....', 'b..b....'], { c: '#2ce8f5', w: C.wh, b: C.w1 })),
    burnnet: url(sprite(['o..y..o', '.o.y.o.', '..yyy..', 'yyywyyy', '..yyy..', '.o.y.o.', 'o..y..o'], { o: '#f77622', y: '#fee761', w: C.wh }, false)),
    rhino: url(sprite(['.......s', '......ss', '..ppppss', '.pllllp.', 'pllllllp', 'pppppppp', '.p.p.p.p'], { s: C.sand, p: '#5a4a66', l: '#f77622' })),
    thorns: url(sprite(['g..p..g', '.g.g.g.', '..bpb..', 'pgbbbgp', '..bbb..', '.g.b.g.', 'g..p..g'], { g: '#63c74d', b: '#733e39', p: C.red })),
    shadow: url(sprite(['..kkk..', '.kpppk.', 'kpypypk', 'kpppppk', 'kpkpkpk', 'k.k.k.k'], { k: C.ink, p: '#7b4fd0', y: '#fee761' })),
    ...Object.fromEntries([['stone', '#8b9bb4', '#c0cbdc'], ['frost', '#0099db', '#bfe6ff'], ['ember', '#e4572e', '#fee761'], ['bog', '#3e8948', '#d8ffb0']].map(([n, a, b]) =>
      ['core_' + n, url(sprite(['...kk...', '..kaak..', '.kabbak.', 'kaabbaak', 'kaaaaaak', '.kaaaak.', '..kaak..', '...kk...'], { k: C.ink, a, b }))])),
    book: url(sprite(['.kkkkkk.', 'krrrrrrk', 'krryyrrk', 'krryyrrk', 'krrrrrrk', 'kwwwwwwk', '.kkkkkk.'], { k: C.ink, r: '#9e2835', y: C.gold, w: '#ead4aa' })),
    blizzard: url(sprite(['..cccc..', '.cwwwwc.', 'cwwwwwwc', '.cccccc.', 'w.w..w.w', '.w..w..w'], { c: '#8ec5ec', w: C.wh })),
    crystal: url(sprite(['..c..', '.clc.', '.clc.', 'cclcc', 'clccc', '.ccc.'], { c: C.vio, l: C.lil })),
    lock: url(sprite(['.sss.', 's...s', 'sssss', 'ssdss', 'sssss'], { s: C.s2, d: C.s0 })),
    heart: url(sprite(['.rr.rr.', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], { r: C.red, w: C.pk })),
    half: url(sprite(['.rr.ss.', 'rwrssss', 'rrrssss', '.rrsss.', '..rss..', '...s...'], { r: C.red, w: C.pk, s: C.s1 })),
    empty: url(sprite(['.ss.ss.', 'sssssss', 'sssssss', '.sssss.', '..sss..', '...s...'], { s: C.s1 }))
  };
}
