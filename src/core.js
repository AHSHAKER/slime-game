// Shared basics: palette, random numbers, noise, pixel helpers and text sprites.

export const C = {
  ink: '#181425', g0: '#193c3e', g1: '#265c42', g2: '#3e8948', g3: '#63c74d', g4: '#9cc94a',
  d0: '#733e39', d1: '#b86f50', d2: '#e4a672', sand: '#ead4aa', sand2: '#d9b98a',
  w0: '#124e89', w1: '#0099db', w2: '#2ce8f5', wd: '#0b3466',
  s0: '#262b44', s1: '#3a4466', s2: '#5a6988', s3: '#8b9bb4', s4: '#c0cbdc',
  red: '#e43b44', red0: '#9e2835', gold: '#feae34', org: '#f77622', pk: '#f6757a',
  pur: '#68386c', mag: '#b55088', vio: '#7b4fd0', lil: '#b59cf5', wh: '#ffffff', cl0: '#3e2731',
  yel: '#fee761', moss: '#4f7a3a'
};

export const T = 16; // tile size in pixels

export function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

export function px(g, col, x, y, w = 1, h = 1) {
  g.fillStyle = col;
  g.fillRect(x, y, w, h);
}

// Small seeded random generator (mulberry32).
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.int = n => Math.floor(f() * n);
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.range = (a1, b1) => a1 + f() * (b1 - a1);
  return f;
}

// Smooth 2D value noise, deterministic per seed. Returns 0..1.
export function noise2(seed) {
  const hash = (x, y) => {
    let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const sm = t => t * t * (3 - 2 * t);
  const one = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  return (x, y, oct = 3) => {
    let v = 0, amp = 1, f = 1, tot = 0;
    for (let i = 0; i < oct; i++) { v += one(x * f, y * f) * amp; tot += amp; amp *= 0.5; f *= 2; }
    return v / tot;
  };
}

// Build a sprite from text rows. Each letter maps to a colour; '.' is empty.
// Adds a dark ink outline around the shape, like the rest of the art.
export function sprite(rows, pal, outline = true) {
  const w = Math.max(...rows.map(r => r.length)) + 2, h = rows.length + 2, c = mk(w, h), g = c.getContext('2d');
  const at = (i, j) => rows[j - 1] && rows[j - 1][i - 1] && rows[j - 1][i - 1] !== '.';
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (at(i, j)) px(g, pal[rows[j - 1][i - 1]], i, j);
    else if (outline && (at(i - 1, j) || at(i + 1, j) || at(i, j - 1) || at(i, j + 1))) px(g, C.ink, i, j);
  }
  return c;
}

// A copy of a sprite painted one flat colour, used for the white hit flash.
export function silhouette(img, col) {
  const c = mk(img.width, img.height), g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in';
  px(g, col, 0, 0, img.width, img.height);
  return c;
}

export function flipX(img) {
  const c = mk(img.width, img.height), g = c.getContext('2d');
  g.translate(img.width, 0); g.scale(-1, 1); g.drawImage(img, 0, 0);
  return c;
}

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
