// Draws the zone: a pre-rendered ground layer, live animated water, and
// sprites for every object kind. All art is drawn in code from the palette.

import { C, T, mk, px, rng, noise2, sprite, BAYER } from './core.js';
import { TILE, isWater } from './worldgen.js';

const { DEEP, WATER, SAND, GRASS, PATH, STONE, CLIFF, CAVE, FOREST, BRIDGE, ICE } = TILE;

// Frostfen is the same art with a winter palette swap, like old consoles did.
const FROST = {
  '#193c3e': '#3a5a7a', '#265c42': '#8aa8c4', '#3e8948': '#dce9f3', '#63c74d': '#ffffff', '#9cc94a': '#eef6ff', '#47924e': '#e6f0f7', '#377f43': '#cddde9',
  '#56a845': '#c4dbee', '#4f7a3a': '#a9cde8', '#3d6b2f': '#5f84a6', '#6a9a3a': '#b9d3e8', '#1e4d3a': '#2f5170',
  '#733e39': '#6d7f94', '#b86f50': '#9aa9ba', '#e4a672': '#c3d0dc', '#3e2731': '#2c3a52', '#ead4aa': '#d4ecfb', '#d9b98a': '#a9d2ee',
  '#3a4466': '#4d75a3', '#5a6988': '#7fa6cf', '#8b9bb4': '#b7d6f2', '#2a2236': '#1d2a45'
};
const KEEP = new Set(['#181425', '#ffffff', '#e43b44', '#9e2835', '#f6757a', '#fee761', '#feae34', '#f77622', '#b59cf5', '#7b4fd0', '#124e89', '#0099db', '#2ce8f5', '#b55088', '#68386c', '#262b44', '#c0cbdc']);
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const key = h => { const [r, g, b] = rgb(h); return (r << 16) | (g << 8) | b; };
const KEEP_KEYS = new Set([...KEEP].map(key));
export function recolor(cv, theme = 'frost') {
  const FROST_RGB = MAP_RGB[theme], ember = theme === 'ember', bog = theme === 'bog';
  const g = cv.getContext('2d'), img = g.getImageData(0, 0, cv.width, cv.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2], m = FROST_RGB.get(k);
    if (m) { d[i] = m[0]; d[i + 1] = m[1]; d[i + 2] = m[2]; }
    else if (!KEEP_KEYS.has(k)) { const L = d[i] * 0.3 + d[i + 1] * 0.55 + d[i + 2] * 0.15; if (ember) { d[i] = Math.min(255, L * 0.9 + 10); d[i + 1] = L * 0.55; d[i + 2] = L * 0.5; } else if (bog) { d[i] = L * 0.72; d[i + 1] = Math.min(255, L * 0.86); d[i + 2] = L * 0.78; } else { d[i] = Math.min(255, L * 0.82); d[i + 1] = Math.min(255, L * 0.95); d[i + 2] = Math.min(255, L * 1.2 + 20); } }
  }
  g.putImageData(img, 0, 0);
  return cv;
}
// The Ember caves: ash, charred trees, obsidian and lava.
const EMBER = {
  '#193c3e': '#1e0f10', '#265c42': '#3a201c', '#3e8948': '#4e3229', '#63c74d': '#7a4a36', '#9cc94a': '#9a5a3c', '#47924e': '#58392d', '#377f43': '#432a22',
  '#56a845': '#6b3a2a', '#4f7a3a': '#8a3a20', '#3d6b2f': '#3a1c18', '#6a9a3a': '#7a3424', '#1e4d3a': '#2a1412',
  '#733e39': '#2e2020', '#b86f50': '#6d5850', '#e4a672': '#8a7268', '#3e2731': '#160c0e', '#ead4aa': '#3a2c2c', '#d9b98a': '#2a1e20',
  '#3a4466': '#2a2034', '#5a6988': '#3e3248', '#8b9bb4': '#5a4a66', '#2a2236': '#140a0c'
};
// The Gloom marsh: murky greens, grey stone and black water.
const BOG = {
  '#193c3e': '#121a1c', '#265c42': '#1e2c2a', '#3e8948': '#334236', '#63c74d': '#4c5c42', '#9cc94a': '#66744a', '#47924e': '#3a4a3a', '#377f43': '#2e3c32',
  '#56a845': '#42523c', '#4f7a3a': '#3e5a36', '#3d6b2f': '#2a3a2a', '#6a9a3a': '#5a6a3a', '#1e4d3a': '#1a2a24',
  '#733e39': '#3e2a30', '#b86f50': '#5e4a4e', '#e4a672': '#7a6a6e', '#3e2731': '#1e1418', '#ead4aa': '#5a6a5a', '#d9b98a': '#4a5a4a',
  '#3a4466': '#343a4a', '#5a6988': '#4a5266', '#8b9bb4': '#6a7488', '#2a2236': '#1a1a26'
};
const MAPS = { frost: FROST, ember: EMBER, bog: BOG };
const MAP_RGB = {};
for (const [name, m] of Object.entries(MAPS)) MAP_RGB[name] = new Map(Object.entries(m).map(([a, b]) => [key(a), rgb(b)]));
// Colours drawn straight into objects (grass tufts, reeds, moss) per theme.
let K = C;
const KF = { ...C, g0: '#3a5a7a', g1: '#8aa8c4', g2: '#dce9f3', g3: '#ffffff', g4: '#eef6ff', moss: '#a9cde8' };
const KB = { ...C, g0: '#141c1e', g1: '#22342e', g2: '#4e6440', g3: '#7a8a52', g4: '#9aa86a', moss: '#3e5a36' };
const KE = { ...C, g0: '#1e0f10', g1: '#3a201c', g2: '#6b3a2a', g3: '#c25a2a', g4: '#e4783a', moss: '#8a3a20' };

// ---------- ground layer (drawn once) ----------
export function renderGround(world) {
  const { w, h, get } = world;
  const cv = mk(w * T, h * T), g = cv.getContext('2d');
  const R = rng(world.seed + 5), fl = noise2(world.seed + 31), shade = noise2(world.seed + 47);
  const r = n => Math.floor(R() * n);

  for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
    const t = get(tx, ty), ox = tx * T, oy = ty * T;
    const nb = (i, j) => get(tx + i, ty + j);
    if (t === GRASS) drawGrass(g, ox, oy, R, fl(tx * 0.18, ty * 0.18) > 0.64, (a, b) => shade((ox + a) / T * 0.12, (oy + b) / T * 0.12));
    else if (t === FOREST) drawForest(g, ox, oy, R);
    else if (t === SAND) drawSand(g, ox, oy, R, nb);
    else if (t === PATH) drawPath(g, ox, oy, R, nb);
    else if (t === STONE) drawStone(g, ox, oy, R, nb);
    else if (t === CLIFF) drawCliff(g, ox, oy, R, nb, tx, ty);
    else if (t === CAVE) drawCave(g, ox, oy, R, nb);
    else if (t === BRIDGE) drawBridge(g, ox, oy, nb);
    else if (isWater(t) || t === ICE) px(g, C.w0, ox, oy, T, T);

    // Soft blending: grass blades creep onto neighbouring sand, path and stone.
    if (t === SAND || t === PATH || t === STONE) {
      const greenCol = t === STONE ? C.moss : C.g2;
      const edge = (i, j, fx) => { const n = nb(i, j); if (n === GRASS || n === FOREST) for (let k = 0; k < T; k++) if (R() < 0.45) fx(k, 1 + r(3)); };
      edge(-1, 0, (k, d) => px(g, greenCol, ox, oy + k, d, 1));
      edge(1, 0, (k, d) => px(g, greenCol, ox + T - d, oy + k, d, 1));
      edge(0, -1, (k, d) => px(g, greenCol, ox + k, oy, 1, d));
      edge(0, 1, (k, d) => px(g, greenCol, ox + k, oy + T - d, 1, d));
    }
    // Forest floor fades into grass with a dithered edge.
    if (t === GRASS) {
      for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (nb(i, j) === FOREST)
        for (let k = 0; k < 14; k++) { const a = i === 0 ? r(T) : i < 0 ? r(4) : T - 1 - r(4), b = j === 0 ? r(T) : j < 0 ? r(4) : T - 1 - r(4); px(g, C.g1, ox + a, oy + b); }
    }
    // Cliff faces cast a shadow on the tile below them.
    if (t !== CLIFF && nb(0, -1) === CLIFF) { g.globalAlpha = 0.35; px(g, C.ink, ox, oy, T, 3); g.globalAlpha = 0.18; px(g, C.ink, ox, oy + 3, T, 2); g.globalAlpha = 1; }
  }
  if (world.theme === 'ember') recolor(cv, 'ember');
  if (world.theme === 'bog') recolor(cv, 'bog');
  if (world.theme === 'frost') {
    recolor(cv, 'frost');
    for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) if (get(tx, ty) === ICE) drawIce(g, tx * T, ty * T, R, (i, j) => get(tx + i, ty + j));
  }
  return cv;
}

// Frozen lake: pale ice with cracks and a few shiny streaks.
function drawIce(g, ox, oy, R, nb) {
  px(g, '#bfe3fb', ox, oy, T, T);
  for (let k = 0; k < 6; k++) px(g, '#d9f0ff', ox + Math.floor(R() * T), oy + Math.floor(R() * T), 2, 1);
  if (R() < 0.6) { let x = ox + Math.floor(R() * T), y = oy + Math.floor(R() * T); for (let k = 0; k < 7; k++) { px(g, '#8ec5ec', x, y); x += R() < 0.5 ? 1 : -1; y += R() < 0.6 ? 1 : 0; if (x < ox || x >= ox + T || y >= oy + T) break; } }
  if (R() < 0.25) { const a = ox + 3 + Math.floor(R() * 8), b = oy + 3 + Math.floor(R() * 8); for (let k = 0; k < 4; k++) px(g, '#ffffff', a + k, b - k); }
  for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (nb(i, j) === TILE.WATER) { px(g, '#ffffff', ox + (i > 0 ? T - 1 : 0), oy + (j > 0 ? T - 1 : 0), i ? 1 : T, j ? 1 : T); }
}

function drawGrass(g, ox, oy, R, flowers, sh) {
  px(g, C.g2, ox, oy, T, T);
  // gentle light and dark patches that run across tiles, dithered at the edges
  for (let b = 0; b < T; b += 2) for (let a = 0; a < T; a += 2) {
    const v = sh(a, b) + ((BAYER[((ox + a) >> 1 & 3) + ((oy + b) >> 1 & 3) * 4] / 16) - 0.5) * 0.08;
    if (v > 0.58) px(g, '#47924e', ox + a, oy + b, 2, 2); else if (v < 0.41) px(g, '#377f43', ox + a, oy + b, 2, 2);
  }
  for (let k = 0; k < 4; k++) { const a = ox + Math.floor(R() * 13), c = oy + Math.floor(R() * 14); px(g, C.g1, a, c, 3, 1); px(g, C.g1, a + 1, c + 1, 2, 1); }
  for (let k = 0; k < 6; k++) px(g, C.g3, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  for (let k = 0; k < (R() < 0.5 ? 1 : 3); k++) {
    const a = ox + 1 + Math.floor(R() * 13), b = oy + 2 + Math.floor(R() * 12);
    px(g, C.g3, a, b); px(g, C.g3, a + 2, b); px(g, C.g3, a + 1, b + 1); px(g, C.g1, a + 1, b + 2);
  }
  if (flowers) for (let k = 0; k < 3; k++) {
    if (R() < 0.3) continue;
    const a = ox + 2 + Math.floor(R() * 12), b = oy + 2 + Math.floor(R() * 12), f = [C.yel, C.wh, C.pk, C.lil][Math.floor(R() * 4)];
    px(g, C.g1, a, b + 2); px(g, f, a, b - 1); px(g, f, a - 1, b); px(g, f, a + 1, b); px(g, f, a, b + 1); px(g, C.gold, a, b);
  }
}

function drawForest(g, ox, oy, R) {
  px(g, C.g1, ox, oy, T, T);
  for (let k = 0; k < 10; k++) px(g, C.g0, ox + Math.floor(R() * T), oy + Math.floor(R() * T), 2, 1);
  for (let k = 0; k < 3; k++) px(g, C.g2, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  for (let k = 0; k < 2; k++) if (R() < 0.6) { const a = ox + Math.floor(R() * 14), b = oy + Math.floor(R() * 14); px(g, R() < 0.5 ? C.d1 : C.org, a, b, 2, 1); px(g, C.d0, a, b + 1); }
}

function drawSand(g, ox, oy, R, nb) {
  px(g, C.sand, ox, oy, T, T);
  for (let k = 0; k < 12; k++) px(g, R() < 0.6 ? C.sand2 : C.wh, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  // Wet, darker sand right next to the water.
  const wet = (i, j) => isWater(nb(i, j));
  if (wet(-1, 0)) px(g, C.sand2, ox, oy, 2, T);
  if (wet(1, 0)) px(g, C.sand2, ox + T - 2, oy, 2, T);
  if (wet(0, -1)) px(g, C.sand2, ox, oy, T, 2);
  if (wet(0, 1)) px(g, C.sand2, ox, oy + T - 2, T, 2);
  if (R() < 0.15) { const a = ox + 3 + Math.floor(R() * 9), b = oy + 3 + Math.floor(R() * 9); px(g, C.pk, a, b, 2, 1); px(g, C.wh, a, b - 1); } // tiny shell
}

function drawPath(g, ox, oy, R, nb) {
  px(g, C.d1, ox, oy, T, T);
  for (let k = 0; k < 10; k++) px(g, R() < 0.6 ? C.d2 : C.d0, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  if (R() < 0.4) { const a = ox + 2 + Math.floor(R() * 11), b = oy + 2 + Math.floor(R() * 11); px(g, C.s3, a, b, 2, 1); px(g, C.s2, a, b + 1, 2, 1); }
}

function drawStone(g, ox, oy, R) {
  px(g, C.s2, ox, oy, T, T);
  for (const [a, c] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
    if (R() < 0.12) { px(g, C.g1, ox + a, oy + c, 8, 8); for (let k = 0; k < 5; k++) px(g, C.g2, ox + a + Math.floor(R() * 8), oy + c + Math.floor(R() * 8)); continue; } // missing slab
    px(g, C.s3, ox + a, oy + c, 8, 1); px(g, C.s3, ox + a, oy + c, 1, 8);
    px(g, C.s1, ox + a + 7, oy + c, 1, 8); px(g, C.s1, ox + a, oy + c + 7, 8, 1);
  }
  for (let k = 0; k < 7; k++) px(g, R() < 0.6 ? C.moss : C.g3, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  if (R() < 0.5) { const a = ox + 3 + Math.floor(R() * 8), c = oy + 3 + Math.floor(R() * 8); px(g, C.s0, a, c); px(g, C.s0, a + 1, c + 1); px(g, C.s0, a + 1, c + 2); px(g, C.s0, a + 2, c + 3); }
}

function drawCliff(g, ox, oy, R, nb) {
  const below = nb(0, 1), face = below !== CLIFF && below !== -1;
  if (!face) {
    // Plateau top: dark grass with rock showing through.
    px(g, C.g0, ox, oy, T, T);
    for (let k = 0; k < 8; k++) px(g, C.g1, ox + Math.floor(R() * T), oy + Math.floor(R() * T), 2, 1);
    if (R() < 0.3) { const a = ox + 3 + Math.floor(R() * 8), b = oy + 3 + Math.floor(R() * 8); px(g, C.s1, a, b, 4, 3); px(g, C.s2, a, b, 3, 1); }
    // Lower plateau edge darkens toward the face.
    if (nb(0, 2) !== CLIFF) { g.globalAlpha = 0.4; px(g, C.ink, ox, oy + T - 3, T, 3); g.globalAlpha = 1; }
    return;
  }
  // Rock face with strata, a grass lip on top and moss running down.
  px(g, C.d0, ox, oy, T, T);
  for (let k = 3; k < T; k += 4) px(g, C.cl0, ox, oy + k, T, 1);
  for (let k = 0; k < 10; k++) px(g, R() < 0.5 ? C.d1 : C.cl0, ox + Math.floor(R() * T), oy + 2 + Math.floor(R() * 13), 2, 1);
  for (let k = 0; k < 3; k++) { const a = ox + Math.floor(R() * 15); px(g, C.cl0, a, oy + 4, 1, 6 + Math.floor(R() * 6)); px(g, C.d1, a + 1, oy + 4, 1, 4); }
  px(g, C.g1, ox, oy, T, 2);
  for (let k = 0; k < T; k++) if (R() < 0.5) px(g, C.g1, ox + k, oy + 2, 1, 1 + Math.floor(R() * 3));
  px(g, C.g2, ox, oy, T, 1);
  if (nb(-1, 0) !== CLIFF) { px(g, C.cl0, ox, oy, 2, T); }
  if (nb(1, 0) !== CLIFF) { px(g, C.cl0, ox + T - 2, oy, 2, T); }
  px(g, C.cl0, ox, oy + T - 1, T, 1);
}

function drawCave(g, ox, oy, R, nb) {
  px(g, '#2a2236', ox, oy, T, T);
  for (let k = 0; k < 10; k++) px(g, R() < 0.6 ? C.s0 : C.cl0, ox + Math.floor(R() * T), oy + Math.floor(R() * T), 2, 1);
  for (let k = 0; k < 2; k++) if (R() < 0.5) px(g, C.s1, ox + Math.floor(R() * T), oy + Math.floor(R() * T));
  if (R() < 0.2) { const a = ox + 2 + Math.floor(R() * 10), b = oy + 2 + Math.floor(R() * 10); px(g, C.ink, a, b, 3, 1); px(g, C.ink, a + 2, b + 1, 2, 1); px(g, C.ink, a + 3, b + 2); }
  for (const [i, j] of [[-1, 0], [1, 0], [0, -1]]) if (nb(i, j) === CLIFF) { g.globalAlpha = 0.45; px(g, C.ink, ox + (i > 0 ? T - 3 : 0), oy, i === 0 ? T : 3, j < 0 ? 4 : T); g.globalAlpha = 1; }
}

function drawBridge(g, ox, oy, nb) {
  const across = isWater(nb(0, -1)) || isWater(nb(0, 1)); // water above/below: path runs sideways
  px(g, C.w0, ox, oy, T, T);
  if (!across) {
    for (let k = 0; k < T; k += 4) { px(g, C.d1, ox + k, oy, 3, T); px(g, C.d2, ox + k, oy, 1, T); px(g, C.d0, ox + k + 3, oy, 1, T); }
    px(g, C.d0, ox, oy + 1, T, 2); px(g, C.d0, ox, oy + T - 3, T, 2);
  } else {
    for (let k = 0; k < T; k += 4) { px(g, C.d1, ox, oy + k, T, 3); px(g, C.d2, ox, oy + k, T, 1); px(g, C.d0, ox, oy + k + 3, T, 1); }
    px(g, C.cl0, ox + 1, oy, 2, T); px(g, C.cl0, ox + T - 3, oy, 2, T);
  }
}

// ---------- water (drawn every frame for the visible tiles) ----------
export function drawWater(g, world, x0, y0, x1, y1, camX, camY, t) {
  const { get } = world;
  if (world.theme === 'ember') return drawLava(g, world, x0, y0, x1, y1, camX, camY, t);
  if (world.theme === 'bog') return drawBog(g, world, x0, y0, x1, y1, camX, camY, t);
  const tick = Math.floor(t * 4), foam = Math.floor(t * 5);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const tl = get(tx, ty);
    if (!isWater(tl)) continue;
    const ox = tx * T - camX, oy = ty * T - camY, deep = tl === DEEP;
    px(g, deep ? C.w0 : '#0b7fc0', ox, oy, T, T);
    if (!deep) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (get(tx + i, ty + j) === DEEP) {
      for (let k = 0; k < 10; k++) { const a = (k * 5 + tx * 3) % T, b = (k * 7 + ty * 5) % 4; px(g, C.w0, ox + (i === 0 ? a : i > 0 ? T - 1 - b : b), oy + (j === 0 ? a : j > 0 ? T - 1 - b : b)); }
    }
    for (let k = 0; k < 4; k++) {
      const sx = (k * 7 + tx * 5 + tick + k) % 13, sy = (k * 5 + ty * 3 + k * 4) % 14;
      px(g, deep ? '#1a64a8' : C.w1, ox + sx, oy + sy + 1, 3, 1);
    }
    if ((tx * 7 + ty * 13 + tick) % 17 === 0) px(g, C.wh, ox + (tx * 5) % 12 + 2, oy + (ty * 3) % 10 + 3, 1, 1);
    // Foam where water meets land, and wet light at the edge.
    const land = (i, j) => { const n = get(tx + i, ty + j); return n >= 0 && !isWater(n) && n !== BRIDGE; };
    const fcol = k => (k + foam + tx + ty) % 6 < 2 ? C.wh : C.w2;
    if (land(0, -1)) for (let k = 0; k < T; k++) { px(g, fcol(k), ox + k, oy, 1, 1); if ((k + foam) % 5 === 0) px(g, C.w2, ox + k, oy + 1); }
    if (land(0, 1)) for (let k = 0; k < T; k++) px(g, fcol(k + 3), ox + k, oy + T - 1, 1, 1);
    if (land(-1, 0)) for (let k = 0; k < T; k++) px(g, fcol(k + 1), ox, oy + k, 1, 1);
    if (land(1, 0)) for (let k = 0; k < T; k++) px(g, fcol(k + 2), ox + T - 1, oy + k, 1, 1);
    if (get(tx, ty - 1) === BRIDGE) { g.globalAlpha = 0.4; px(g, C.ink, ox, oy, T, 4); g.globalAlpha = 1; }
  }
}

// Lava: slow bright churning with a glowing crust edge.
function drawLava(g, world, x0, y0, x1, y1, camX, camY, t) {
  const { get } = world, tick = Math.floor(t * 2.5);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const tl = get(tx, ty); if (!isWater(tl)) continue;
    const ox = tx * T - camX, oy = ty * T - camY, deep = tl === DEEP;
    px(g, deep ? '#9e2835' : '#e4572e', ox, oy, T, T);
    for (let k = 0; k < 4; k++) { const sx = (k * 7 + tx * 5 + tick + k * 3) % 13, sy = (k * 5 + ty * 3 + k * 4 + (tick >> 1)) % 14; px(g, deep ? '#e4572e' : C.gold, ox + sx, oy + sy + 1, 3, 1); }
    if ((tx * 7 + ty * 13 + tick) % 11 === 0) { px(g, C.yel, ox + (tx * 5) % 12 + 2, oy + (ty * 3) % 10 + 3, 2, 2); }
    const land = (i, j) => { const n = get(tx + i, ty + j); return n >= 0 && !isWater(n) && n !== BRIDGE; };
    const c = k => (k + tick + tx + ty) % 5 < 2 ? C.yel : C.org;
    if (land(0, -1)) for (let k = 0; k < T; k++) px(g, c(k), ox + k, oy, 1, 1);
    if (land(0, 1)) for (let k = 0; k < T; k++) px(g, c(k + 3), ox + k, oy + T - 1, 1, 1);
    if (land(-1, 0)) for (let k = 0; k < T; k++) px(g, c(k + 1), ox, oy + k, 1, 1);
    if (land(1, 0)) for (let k = 0; k < T; k++) px(g, c(k + 2), ox + T - 1, oy + k, 1, 1);
  }
}

// Bog: dark still water, slow bubbles and a scummy edge.
function drawBog(g, world, x0, y0, x1, y1, camX, camY, t) {
  const { get } = world, tick = Math.floor(t * 1.5);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const tl = get(tx, ty); if (!isWater(tl)) continue;
    const ox = tx * T - camX, oy = ty * T - camY, deep = tl === DEEP;
    px(g, deep ? '#101618' : '#24302a', ox, oy, T, T);
    for (let k = 0; k < 3; k++) { const sx = (k * 7 + tx * 5 + tick + k * 3) % 13, sy = (k * 5 + ty * 3 + k * 4) % 14; px(g, deep ? '#1c2826' : '#34443a', ox + sx, oy + sy + 1, 3, 1); }
    const b = (tx * 7 + ty * 13 + tick) % 23; if (b < 2) { px(g, '#7a8a52', ox + (tx * 5) % 12 + 2, oy + (ty * 3) % 10 + 3 - b, 2, 1); px(g, '#9aa86a', ox + (tx * 5) % 12 + 2, oy + (ty * 3) % 10 + 2 - b); }
    const land = (i, j) => { const n = get(tx + i, ty + j); return n >= 0 && !isWater(n) && n !== BRIDGE; };
    const c = k => (k + tx + ty) % 4 < 2 ? '#5a6e46' : '#3e5a36';
    if (land(0, -1)) for (let k = 0; k < T; k++) px(g, c(k), ox + k, oy, 1, 2);
    if (land(0, 1)) for (let k = 0; k < T; k++) px(g, c(k + 3), ox + k, oy + T - 1, 1, 1);
    if (land(-1, 0)) for (let k = 0; k < T; k++) px(g, c(k + 1), ox, oy + k, 1, 1);
    if (land(1, 0)) for (let k = 0; k < T; k++) px(g, c(k + 2), ox + T - 1, oy + k, 1, 1);
  }
}

// ---------- object sprites ----------
const ART = {};
const ART_BY_THEME = {};
export function setTheme(theme) {
  K = theme === 'frost' ? KF : theme === 'ember' ? KE : theme === 'bog' ? KB : C;
  if (!ART_BY_THEME[theme]) {
    const base = ART_BY_THEME.green, out = {};
    for (const [k, v] of Object.entries(base)) out[k] = Array.isArray(v) ? v.map(c => recolor(copy(c), theme)) : recolor(copy(v), theme);
    ART_BY_THEME[theme] = out;
  }
  for (const k of Object.keys(ART)) delete ART[k];
  Object.assign(ART, ART_BY_THEME[theme]);
}
const copy = c => { const d = mk(c.width, c.height); d.getContext('2d').drawImage(c, 0, 0); return d; };
export function buildArt(seed) {
  const R = rng(seed + 99);
  const tree = (variant) => {
    const can = mk(32, 30), g = can.getContext('2d');
    const pal = variant === 2 ? [C.g0, '#3d6b2f', '#6a9a3a', C.g4] : [C.g0, C.g1, C.g2, C.g3];
    const lobes = [[16, 15, 15, 13.5], [8, 18, 8, 8], [24, 18, 8, 8], [16, 7, 10, 7]];
    for (let y = 0; y < 30; y++) for (let x = 0; x < 32; x++) {
      let best = 9;
      for (const [cx, cy, rx, ry] of lobes) best = Math.min(best, ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2);
      if (best < 1) {
        const l = -(x - 16) / 15 * 0.6 - (y - 14) / 13 * 0.8 + (R() - 0.5) * 0.5;
        px(g, best > 0.82 ? pal[0] : l > 0.55 ? pal[3] : l > -0.1 ? pal[2] : pal[1], x, y);
      }
    }
    for (let k = 0; k < 8; k++) { const a = 5 + Math.floor(R() * 20), c = 4 + Math.floor(R() * 14); px(g, pal[3], a, c, 2, 1); px(g, pal[1], a, c + 1, 2, 1); }
    if (variant === 1) for (let k = 0; k < 5; k++) { const a = 6 + Math.floor(R() * 20), c = 8 + Math.floor(R() * 14); px(g, C.red, a, c, 2, 2); px(g, C.pk, a, c); }
    return can;
  };
  const trunk = () => { const c = mk(32, 14), g = c.getContext('2d'); px(g, C.ink, 12, 0, 8, 12); px(g, C.d0, 13, 0, 6, 11); px(g, C.d1, 13, 1, 2, 9); px(g, C.cl0, 17, 2, 1, 8); px(g, C.ink, 10, 10, 3, 2); px(g, C.ink, 19, 10, 3, 2); px(g, C.d0, 11, 10, 2, 1); px(g, C.d0, 19, 10, 2, 1); return c; };
  ART.tree = [0, 1, 2].map(tree); ART.trunk = trunk();
  ART.pine = [0, 1, 2].map(v => {
    const c = mk(26, 42), g = c.getContext('2d');
    px(g, C.ink, 11, 30, 4, 10); px(g, C.d0, 12, 30, 2, 9);
    for (let layer = 0; layer < 4; layer++) {
      const top = 2 + layer * 7, hgt = 12, half = 5 + layer * 2.4;
      for (let y = 0; y < hgt; y++) {
        const wdt = Math.round(half * (y / hgt) + 1);
        for (let x = -wdt; x <= wdt; x++) {
          const edge = Math.abs(x) === wdt || y === hgt - 1;
          px(g, edge ? C.g0 : x < -wdt / 3 ? C.g2 : x > wdt / 3 ? '#1e4d3a' : C.g1, 13 + x, top + y);
        }
      }
      for (let k = 0; k < 3; k++) px(g, C.g2, 13 - Math.floor(R() * half), top + 4 + Math.floor(R() * 7));
    }
    if (v === 2) { px(g, C.wh, 12, 3, 2, 1); px(g, C.wh, 9, 11, 2, 1); px(g, C.wh, 16, 18, 2, 1); }
    return c;
  });
  ART.bush = [0, 1].map(v => sprite(v ? ['..ggg.gg..', '.glrggrgg.', 'gglgrgglgg', 'ggrggggrgd', '.ggdgrgdd.', '..dddddd..'] : ['..ggg.gg..', '.gllggggg.', 'gglgggglgg', 'gggggggggd', '.ggdgggdd.', '..dddddd..'], { g: '#56a845', l: C.g4, d: C.g1, r: C.red }));
  ART.rock = [sprite(['..sss..', '.sllss.', 'sllsssd', 'ssssddd', '.sdddd.'], { s: C.s2, l: C.s3, d: C.s1 }), sprite(['...mmm...', '.mmsllss.', 'msllsssdd', 'sssssdddd', '.ssddddd.'], { s: C.s2, l: C.s3, d: C.s1, m: C.moss })];
  ART.stump = sprite(['.dddddd.', 'dlwlwlld', 'dllwwlld', 'bdddddbb', 'bbbbbbbb', 'b.bbbb.b'], { d: C.d1, l: C.d2, w: C.d0, b: C.d0 });
  ART.log = sprite(['.bbbbbbbbbbbbbdd.', 'bbdbbbbbdbbbbdlwd', 'bbbbbmmbbbbbbdwld', 'cbbcbbbbbcbbbdlwd', '.ccccccccccccdd..'], { b: C.d0, d: C.d1, l: C.d2, w: C.cl0, c: C.cl0, m: C.moss });
  ART.shrooms = [0, 1, 2].map(v => sprite(v === 0 ? ['.rr...', 'rwrr..', '.s..rr', '.s.rwr', '....s.'] : v === 1 ? ['....bb.', '.bb.bbb', 'bbbb.s.', '.s...s.', '.s.....'] : ['.yy..', 'yyyy.', '.s.yy', '.s.s.'], { r: C.red, w: C.wh, s: C.sand, b: C.d1, y: C.gold }));
  ART.pebbles = [sprite(['s..l.', '..s..', 'l...s'], { s: C.s2, l: C.s3 }, false), sprite(['.s.s', 's...', '..l.'], { s: C.s1, l: C.s3 }, false)];
  ART.chest = sprite(['.dddddddddd.', 'dgggggggggdd', 'dllllllllldd', 'dddddyyddddd', 'dlllly.llld.', 'dllllllllld.', '.dddddddddd.'], { d: C.d0, l: C.d1, g: C.gold, y: C.yel });
  ART.sign = sprite(['dddddddd', 'dllllllo', 'dlkkkllo', 'dllllllo', 'oooooooo', '...dd...', '...dd...', '...dd...'], { d: C.d1, l: C.d2, k: C.d0, o: C.d0 });
  ART.idol = sprite([
    '....mmmmm....', '..mssssssmm..', '.msllssssssm.', 'msllkssskssm.', 'msssssssssssm', 'mssssskssssdm', '.mssssssssdd.',
    '..ddddddddd..', '.bbbbbbbbbbb.', '.bllllllllld.', '.bbbbbbbbbbb.'
  ], { m: C.moss, s: C.s3, l: C.s4, k: C.ink, d: C.s2, b: C.s1 });
  ART.stalag = [sprite(['..s..', '.ss..', '.sls.', 'sslss', 'sssdd'], { s: C.s1, l: C.s2, d: C.s0 }), sprite(['...s...', '..sls..', '..sls..', '.ssls..', 'ssssdd.', 'sssssdd'], { s: C.s1, l: C.s2, d: C.s0 })];
  ART.crystal = [sprite(['..c..', '.clc.', '.clc.', 'cclcc', 'ccccd', '.ddd.'], { c: '#0099db', l: C.w2, d: C.w0 }), sprite(['.c...v.', 'clc.vlv', 'clc.vlv', 'cclvvlv', 'ddddddd'], { c: C.vio, l: C.lil, v: '#5b3ab0', d: C.s0 })];
  ART.torch = [0, 1, 2].map(f => sprite([f === 0 ? '.y.' : f === 1 ? '..y' : 'y..', 'yoy', 'oro', '.r.', 'sss', '.d.', '.d.', '.d.', '.d.'], { y: C.yel, o: C.gold, r: C.org, s: C.s2, d: C.d0 }));
  ART.heart = sprite(['.rr.rr.', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], { r: C.red, w: C.pk });
  ART_BY_THEME.green = { ...ART };
  return ART;
}

// Draws one world object. (x, y) is its base point on screen.
export function drawObject(g, o, x, y, t, world) {
  const a = ART;
  const shadow = (w, h = 3, al = 0.3) => { g.globalAlpha = al; g.fillStyle = C.ink; g.beginPath(); g.ellipse(x, y - 1, w, h, 0, 0, 7); g.fill(); g.globalAlpha = 1; };
  switch (o.kind) {
    case 'tree': {
      shadow(13, 4, 0.28);
      g.drawImage(a.trunk, Math.round(x - 16), Math.round(y - 12));
      const sway = Math.round(Math.sin(t * 0.9 + o.ph) * 0.7);
      g.drawImage(a.tree[o.v], Math.round(x - 16 + sway), Math.round(y - 38));
      break;
    }
    case 'pine': shadow(10, 3, 0.28); g.drawImage(a.pine[o.v], Math.round(x - 13), Math.round(y - 41)); break;
    case 'bush': shadow(6, 2); g.drawImage(a.bush[o.v], Math.round(x - 6), Math.round(y - 8)); break;
    case 'rock': shadow(5, 2); g.drawImage(a.rock[o.v], Math.round(x - a.rock[o.v].width / 2), Math.round(y - a.rock[o.v].height + 1)); break;
    case 'stump': shadow(5, 2); g.drawImage(a.stump, Math.round(x - 5), Math.round(y - 8)); break;
    case 'log': shadow(9, 2); g.drawImage(a.log, Math.round(x - 9), Math.round(y - 7)); break;
    case 'shrooms': g.drawImage(a.shrooms[o.v], Math.round(x - 4), Math.round(y - 6)); break;
    case 'pebbles': g.drawImage(a.pebbles[o.v], Math.round(x - 3), Math.round(y - 3)); break;
    case 'chest': shadow(7, 2); g.drawImage(a.chest, Math.round(x - 7), Math.round(y - 9)); if (!o.opened && Math.floor(t * 2) % 3 === 0) px(g, C.wh, Math.round(x + 3), Math.round(y - 9)); break;
    case 'sign': shadow(4, 2); g.drawImage(a.sign, Math.round(x - 5), Math.round(y - 10)); break;
    case 'idol': shadow(8, 2); g.drawImage(a.idol, Math.round(x - 7), Math.round(y - 13)); break;
    case 'stalag': g.drawImage(a.stalag[o.v], Math.round(x - 4), Math.round(y - 7)); break;
    case 'crystal': {
      g.globalAlpha = 0.25 + Math.sin(t * 2 + x) * 0.1; g.fillStyle = o.v ? C.lil : C.w2; g.beginPath(); g.ellipse(x, y - 4, 8, 5, 0, 0, 7); g.fill(); g.globalAlpha = 1;
      g.drawImage(a.crystal[o.v], Math.round(x - 4), Math.round(y - 7)); break;
    }
    case 'torch': g.drawImage(a.torch[Math.floor(t * 8 + x) % 3], Math.round(x - 2), Math.round(y - 10)); break;
    case 'tuft': {
      const s = Math.sin(t * 2 + o.ph) > 0.4 ? 1 : 0;
      const col = [K.g3, K.g4, K.g3][o.v];
      px(g, K.g1, Math.round(x - 2), Math.round(y - 1), 5, 1);
      px(g, col, Math.round(x - 2), Math.round(y - 3), 1, 2); px(g, col, Math.round(x + s), Math.round(y - 5), 1, 4); px(g, col, Math.round(x + 2 + s), Math.round(y - 3), 1, 2);
      if (o.v === 2) px(g, C.yel, Math.round(x + s), Math.round(y - 6));
      break;
    }
    case 'reeds': {
      const s = Math.round(Math.sin(t * 1.6 + x * 0.3));
      for (const [dx, hh] of [[-2, 7], [0, 10], [2, 8]]) { px(g, K.g1, Math.round(x + dx), Math.round(y - hh + 2), 1, hh - 2); px(g, K.g2, Math.round(x + dx + (hh > 8 ? s : 0)), Math.round(y - hh), 1, 3); }
      if (o.v) { px(g, C.d0, Math.round(x + s), Math.round(y - 13), 2, 4); px(g, C.d1, Math.round(x + s), Math.round(y - 13), 1, 3); }
      break;
    }
    case 'lily': {
      const bob = Math.round(Math.sin(t * 1.2 + x) * 0.6);
      g.fillStyle = K.g1; g.beginPath(); g.ellipse(x, y + bob, 6, 3.5, 0, 0.5, 6.0); g.lineTo(x, y + bob); g.fill();
      g.fillStyle = K.g3; g.beginPath(); g.ellipse(x - 1, y - 1 + bob, 4, 2, 0, 0.6, 5.9); g.lineTo(x - 1, y - 1 + bob); g.fill();
      if (o.flower) { px(g, C.pk, Math.round(x + 1), Math.round(y - 3 + bob), 3, 2); px(g, C.wh, Math.round(x + 2), Math.round(y - 4 + bob)); }
      break;
    }
    case 'pillar': {
      const h = o.h, X = Math.round(x - 7), top = Math.round(y - h);
      shadow(8, 2.5);
      px(g, C.ink, X, top, 14, h); px(g, C.s2, X + 1, top + 1, 12, h - 2); px(g, C.s3, X + 1, top + 1, 3, h - 2); px(g, C.s1, X + 10, top + 1, 2, h - 2);
      for (let k = top + 5; k < y - 3; k += 6) px(g, C.s1, X + 1, k, 12, 1);
      px(g, C.ink, X - 1, y - 4, 16, 4); px(g, C.s1, X, y - 3, 14, 2);
      px(g, C.ink, X + 2, top - 1, 5, 2); px(g, C.s3, X + 3, top, 3, 1);
      px(g, K.moss, X + 2, top + 2, 4, 2); px(g, K.moss, X + 9, top + 6, 2, 3); px(g, K.g3, X + 3, top + 2);
      if (h > 22) { px(g, K.g1, X + 11, top + 3, 1, 9); px(g, K.g2, X + 12, top + 5, 1, 2); } // ivy
      break;
    }
    case 'wall': {
      const X = Math.round(x - 8), hgt = o.broken ? 8 : 14, top = Math.round(y - hgt);
      px(g, C.ink, X, top, 16, hgt); px(g, C.s2, X, top + 1, 16, hgt - 2);
      for (let r = 0; r < hgt - 2; r += 4) for (let c = (r / 4) % 2 ? 0 : 4; c < 16; c += 8) { px(g, C.s1, X + c, top + 1 + r, 1, 4); px(g, C.s3, X + c + 1, top + 1 + r, 6, 1); }
      px(g, C.s1, X, top + hgt - 2, 16, 1); px(g, K.moss, X + 3, top + 1, 5, 1); px(g, K.g3, X + 4, top + 1);
      if (o.broken) { px(g, C.s1, X + 10, top - 2, 4, 2); px(g, C.ink, X + 9, top - 3, 6, 1); }
      break;
    }
    case 'shrine': {
      shadow(9, 3);
      px(g, C.ink, Math.round(x - 9), Math.round(y - 6), 18, 6); px(g, C.s2, Math.round(x - 8), Math.round(y - 5), 16, 4); px(g, C.s3, Math.round(x - 8), Math.round(y - 5), 16, 1);
      px(g, C.ink, Math.round(x - 6), Math.round(y - 9), 12, 3); px(g, C.s1, Math.round(x - 5), Math.round(y - 8), 10, 2);
      const fy = Math.round(y - 22 + Math.sin(t * 2) * 2);
      g.globalAlpha = 0.3 + Math.sin(t * 3) * 0.1; g.fillStyle = C.w2; g.beginPath(); g.ellipse(x, fy + 5, 9, 9, 0, 0, 7); g.fill(); g.globalAlpha = 1;
      for (let j = 0; j < 12; j++) { const hw = j < 6 ? Math.floor(j / 1.5) : Math.floor((11 - j) / 1.5); px(g, C.ink, Math.round(x - hw - 1), fy + j, hw * 2 + 3, 1); }
      for (let j = 0; j < 12; j++) { const hw = j < 6 ? Math.floor(j / 1.5) : Math.floor((11 - j) / 1.5); px(g, j < 4 ? C.wh : C.w2, Math.round(x - hw), fy + j, hw * 2 + 1, 1); if (hw > 0) px(g, C.w1, Math.round(x + hw), fy + j); }
      break;
    }
    case 'portal': {
      // a swirling ring that leads to the next zone
      for (let i = 0; i < 24; i++) {
        const a = t * 3 + i / 24 * 6.28, rr = 12 + Math.sin(t * 4 + i) * 1.5;
        px(g, i % 3 ? '#2ce8f5' : C.lil, Math.round(x + Math.cos(a) * rr), Math.round(y - 12 + Math.sin(a) * rr * 1.2));
      }
      g.globalAlpha = 0.45 + Math.sin(t * 5) * 0.1; g.fillStyle = C.vio; g.beginPath(); g.ellipse(x, y - 12, 10, 13, 0, 0, 7); g.fill(); g.fillStyle = '#2ce8f5'; g.globalAlpha = 0.3; g.beginPath(); g.ellipse(x, y - 12, 5, 7, 0, 0, 7); g.fill(); g.globalAlpha = 1;
      px(g, C.wh, Math.round(x - 1), Math.round(y - 14), 2, 2);
      break;
    }
    case 'gate': {
      const w = o.w, X = Math.round(x - w / 2), lift = Math.round(o.lift || 0);
      g.save(); g.beginPath(); g.rect(X, Math.round(y - 30), w, 30); g.clip();
      const top = Math.round(y - 26 - lift);
      px(g, C.ink, X, top, w, 26); px(g, C.s1, X + 1, top + 1, w - 2, 24);
      for (let c = 3; c < w - 2; c += 6) { px(g, C.s2, X + c, top + 1, 3, 24); px(g, C.s3, X + c, top + 1, 1, 24); }
      px(g, C.s0, X + 1, top + 8, w - 2, 2); px(g, C.s0, X + 1, top + 18, w - 2, 2);
      // a glowing rune in the middle, brighter as the party grows stronger
      const glow = o.open ? 0 : 0.5 + Math.sin(t * 3) * 0.3;
      g.globalAlpha = glow; px(g, C.lil, Math.round(x - 3), top + 10, 6, 1); px(g, C.lil, Math.round(x - 1), top + 9, 2, 8); px(g, C.lil, Math.round(x - 3), top + 16, 6, 1); g.globalAlpha = 1;
      g.restore();
      px(g, C.ink, X - 4, Math.round(y - 32), 5, 32); px(g, C.s2, X - 3, Math.round(y - 31), 3, 30);
      px(g, C.ink, X + w - 1, Math.round(y - 32), 5, 32); px(g, C.s2, X + w, Math.round(y - 31), 3, 30);
      px(g, C.ink, X - 4, Math.round(y - 34), w + 8, 4); px(g, C.s3, X - 3, Math.round(y - 33), w + 6, 2);
      break;
    }
  }
}

// Objects that lie flat and are always drawn under everything else.
export const FLAT = new Set(['lily', 'pebbles']);
