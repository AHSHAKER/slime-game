// Builds the zone map as plain data: tiles, objects and points of interest.
// No drawing here, so tests can run it in Node and check the placement rules.

import { rng, noise2, T } from './core.js';

export const TILE = { DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, PATH: 4, STONE: 5, CLIFF: 6, CAVE: 7, FOREST: 8, BRIDGE: 9, ICE: 10 };
const { DEEP, WATER, SAND, GRASS, PATH, STONE, CLIFF, CAVE, FOREST, BRIDGE, ICE } = TILE;

// Where things go in each zone. Zone 1 is the green valley, zone 2 the snowy Frostfen.
const LAYOUTS = {
  1: { theme: 'green', spawn: { x: 40, y: 35 }, pond: { x: 17, y: 34 }, pondR: 7.5, stream: true, frozen: false, ruins: [55, 23, 74, 38], wallSide: 'left',
    field: { x: 62, y: 50 }, grove: { x: 12, y: 52 },
    paths: [[{ x: 41, y: 24 }, { x: 40, y: 11.5 }], [{ x: 31, y: 35 }, { x: 26.5, y: 34 }], [{ x: 50, y: 33 }, { x: 56, y: 30 }], [{ x: 39, y: 46 }, { x: 28, y: 52 }, { x: 10, y: 54 }], [{ x: 50, y: 46 }, { x: 62, y: 50 }]] },
  2: { theme: 'frost', spawn: { x: 40, y: 47 }, pond: { x: 56, y: 31 }, pondR: 9.5, stream: false, frozen: true, ruins: [6, 19, 25, 33], wallSide: 'right',
    field: { x: 66, y: 51 }, grove: { x: 13, y: 50 },
    paths: [[{ x: 41, y: 30 }, { x: 40, y: 11.5 }], [{ x: 47, y: 41 }, { x: 52, y: 40 }], [{ x: 30, y: 40 }, { x: 24, y: 27 }], [{ x: 52, y: 53 }, { x: 66, y: 51 }], [{ x: 30, y: 53 }, { x: 13, y: 50 }]] },
  3: { theme: 'ember', spawn: { x: 40, y: 41 }, pond: { x: 21, y: 30 }, pondR: 9, stream: false, frozen: false, ruins: [52, 22, 71, 36], wallSide: 'left',
    field: { x: 64, y: 50 }, grove: { x: 14, y: 52 },
    paths: [[{ x: 40, y: 24 }, { x: 40, y: 11.5 }], [{ x: 33, y: 36 }, { x: 31, y: 31 }], [{ x: 48, y: 34 }, { x: 53, y: 29 }], [{ x: 52, y: 46 }, { x: 64, y: 50 }], [{ x: 28, y: 48 }, { x: 14, y: 52 }]] },
  4: { theme: 'bog', spawn: { x: 40, y: 44 }, pond: { x: 58, y: 33 }, pondR: 10, stream: false, frozen: false, ruins: [6, 21, 25, 35], wallSide: 'right',
    field: { x: 64, y: 52 }, grove: { x: 14, y: 51 },
    paths: [[{ x: 41, y: 30 }, { x: 40, y: 11.5 }], [{ x: 47, y: 39 }, { x: 52, y: 37 }], [{ x: 30, y: 38 }, { x: 24, y: 28 }], [{ x: 52, y: 52 }, { x: 64, y: 52 }], [{ x: 30, y: 51 }, { x: 14, y: 51 }]] }
};

export const MAP_W = 80, MAP_H = 60;

export const isWater = t => t === WATER || t === DEEP;
export const isIce = t => t === ICE;
export const isGreen = t => t === GRASS || t === FOREST;

// Tiles a slime can never cross. Deep water needs wings.
export const blocksWalk = t => t === CLIFF || t === DEEP || t < 0;

export function generateWorld(seed = 1337, zone = 1) {
  const L = LAYOUTS[zone] || LAYOUTS[1];
  seed = seed + (zone - 1) * 7919;
  const W = MAP_W, H = MAP_H;
  const R = rng(seed), n = noise2(seed), n2 = noise2(seed + 11), n3 = noise2(seed + 23);
  const tiles = new Uint8Array(W * H).fill(GRASS);
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const get = (x, y) => inb(x, y) ? tiles[y * W + x] : -1;
  const set = (x, y, v) => { if (inb(x, y)) tiles[y * W + x] = v; };

  const [rx0, ry0, rx1, ry1] = L.ruins;
  const pois = {
    spawn: L.spawn, pond: L.pond, ruins: { x: Math.floor((rx0 + rx1) / 2), y: Math.floor((ry0 + ry1) / 2) },
    gate: { x: 40, y: 10 }, arena: { x: 40, y: 5 }, field: L.field, grove: L.grove
  };

  // 1. Cliffs along the north edge, with the boss hollow carved inside.
  const cliffBottom = [];
  for (let x = 0; x < W; x++) {
    let b = 9 + Math.round((n(x * 0.16, 3.3) - 0.5) * 5);
    if (x >= 35 && x <= 45) b = 11;
    cliffBottom[x] = b;
    for (let y = 0; y < b; y++) set(x, y, CLIFF);
  }
  for (let y = 1; y < 10; y++) for (let x = 26; x < 55; x++) {
    const dx = (x + 0.5 - 40) / 12.5, dy = (y + 0.5 - 5.2) / 3.9;
    if (dx * dx + dy * dy + (n(x * 0.4, y * 0.4) - 0.5) * 0.35 < 1) set(x, y, CAVE);
  }
  for (let y = 6; y < 11; y++) for (let x = 38; x <= 41; x++) set(x, y, CAVE);

  // 2. The pond, deep in the middle, and a stream running south from it.
  for (let y = pois.pond.y - 14; y < pois.pond.y + 14; y++) for (let x = pois.pond.x - 16; x < pois.pond.x + 17; x++) {
    if (get(x, y) !== GRASS) continue;
    const d = Math.hypot(x + 0.5 - pois.pond.x, (y + 0.5 - pois.pond.y) * 1.25);
    const r = L.pondR + (n(x * 0.21, y * 0.21) - 0.5) * 6;
    // a frozen lake is solid ice in the middle, with a ring of open water at the edge
    if (d < r) set(x, y, L.frozen ? (d < r * 0.78 ? ICE : WATER) : d < r * 0.5 ? DEEP : WATER);
  }
  if (L.stream) for (let y = 38; y < H; y++) {
    const cx = Math.round(19 + Math.sin(y * 0.23) * 2.6 + (n(3.7, y * 0.2) - 0.5) * 2);
    for (let x = cx; x < cx + 2; x++) if (get(x, y) !== DEEP) set(x, y, WATER);
  }

  // 3. Ruins: worn stone floor in the east.
  for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) {
    const edge = Math.min(x - rx0, rx1 - 1 - x, y - ry0, ry1 - 1 - y);
    if (edge > 2 || n2(x * 0.35, y * 0.35) > 0.25 + (2 - edge) * 0.12) set(x, y, STONE);
  }

  // 4. Dirt paths linking the places, with bridges where they cross water.
  const carve = pts => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.y - a.y);
      for (let s = 0; s <= L; s += 0.4) {
        const k = s / L, x0 = a.x + (b.x - a.x) * k, y0 = a.y + (b.y - a.y) * k;
        const wob = (n3(x0 * 0.3, y0 * 0.3) - 0.5) * 2.2;
        const px0 = x0 + (-(b.y - a.y) / L) * wob, py0 = y0 + ((b.x - a.x) / L) * wob;
        for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) {
          const tx = Math.floor(px0 - 0.5) + ox, ty = Math.floor(py0 - 0.5) + oy, t = get(tx, ty);
          if (t === GRASS || t === FOREST || t === SAND) set(tx, ty, PATH);
          else if (t === WATER) set(tx, ty, BRIDGE);
        }
      }
    }
  };
  const S = pois.spawn;
  for (const path of L.paths) carve([S, ...path]);

  // 5. Sand around every bit of water, with a few wider beaches.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (get(x, y) !== GRASS) continue;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (isWater(get(x + i, y + j))) set(x, y, SAND);
  }
  const snapshot = tiles.slice();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (get(x, y) !== GRASS) continue;
    let nearSand = false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (inb(x + i, y + j) && snapshot[(y + j) * W + x + i] === SAND) nearSand = true;
    if (nearSand && n(x * 0.5, y * 0.5) > 0.58) set(x, y, SAND);
  }

  // 6. Darker forest floor near the edges and in the deep woods.
  const forestAt = (x, y) => {
    const edge = Math.min(x, W - 1 - x, H - 1 - y);
    return edge < 3 + n2(x * 0.2, y * 0.2) * 4 || n2(x * 0.07 + 5, y * 0.07) > 0.6;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (get(x, y) === GRASS && forestAt(x, y)) set(x, y, FOREST);

  // 7. Objects. Every kind has a rule for the tiles it may stand on.
  const objects = [];
  const near = (x, y, r, kinds) => objects.some(o => (!kinds || kinds.includes(o.kind)) && Math.hypot(o.x - x, o.y - y) < r);
  const clearOf = (tx, ty) => [[S, 6], [pois.field, 5], [pois.gate, 4]].every(([p, r]) => Math.hypot(tx - p.x, ty - p.y) > r);
  const add = (kind, x, y, extra = {}) => { const o = { kind, x, y, ...extra }; objects.push(o); return o; };

  // Trees: their tile and all eight neighbours must be grass or forest floor,
  // so no tree ever touches water, sand, a path or the ruins.
  const treeTileOk = (tx, ty) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!isGreen(get(tx + i, ty + j))) return false;
    return true;
  };
  const tryTree = (x, y, minGap) => {
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (!treeTileOk(tx, ty) || !clearOf(tx, ty) || near(x, y, minGap, ['tree', 'pine'])) return false;
    const pine = get(tx, ty) === FOREST && R() < 0.45;
    add(pine ? 'pine' : 'tree', x, y, { r: 5, v: R.int(3), ph: R() * 6.28 });
    return true;
  };
  for (let i = 0; i < 9000; i++) {
    const x = R.range(8, W * T - 8), y = R.range(8, H * T - 8), tx = Math.floor(x / T), ty = Math.floor(y / T);
    const t = get(tx, ty);
    const dense = t === FOREST ? 0.85 : 0.035;
    if (R() < dense) tryTree(x, y, t === FOREST ? 19 : 30);
  }

  const groundOk = (tx, ty, allowed) => allowed.includes(get(tx, ty));
  const scatter = (kind, count, allowed, extraRule, gap, extra) => {
    for (let i = 0, made = 0; i < count * 30 && made < count; i++) {
      const x = R.range(16, W * T - 16), y = R.range(16, H * T - 16), tx = Math.floor(x / T), ty = Math.floor(y / T);
      if (!groundOk(tx, ty, allowed) || !clearOf(tx, ty) || near(x, y, gap)) continue;
      if (extraRule && !extraRule(tx, ty)) continue;
      add(kind, x, y, typeof extra === 'function' ? extra() : extra); made++;
    }
  };
  const noWaterAround = (tx, ty) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (isWater(get(tx + i, ty + j))) return false;
    return true;
  };
  const waterNext = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => isWater(get(tx + i, ty + j)));
  const sandNext = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => get(tx + i, ty + j) === SAND);
  const allWaterAround = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].every(([i, j]) => isWater(get(tx + i, ty + j)));

  scatter('bush', 110, [GRASS, FOREST], noWaterAround, 14, () => ({ r: 5, v: R.int(2) }));
  scatter('rock', 45, [GRASS, FOREST, SAND], noWaterAround, 16, () => ({ r: 5, v: R.int(2) }));
  scatter('stump', 18, [FOREST], noWaterAround, 20, { r: 4 });
  scatter('log', 10, [FOREST, GRASS], (tx, ty) => noWaterAround(tx, ty) && isGreen(get(tx + 1, ty)), 30, { r: 6 });
  scatter('shrooms', 55, [FOREST], null, 12, () => ({ v: R.int(3) }));
  scatter('reeds', 70, [SAND, WATER], (tx, ty) => get(tx, ty) === SAND ? waterNext(tx, ty) : sandNext(tx, ty), 9, () => ({ v: R.int(2) }));
  scatter('lily', 26, [WATER, DEEP], allWaterAround, 14, () => ({ v: R.int(3), flower: R() < 0.35 }));
  scatter('pebbles', 40, [SAND, PATH], null, 18, () => ({ v: R.int(2) }));
  scatter('tuft', 230, [GRASS], noWaterAround, 10, () => ({ v: R.int(3), ph: R() * 6.28 }));

  // Ruins: pillars, broken walls and the old slime idol.
  const ruin = (kind, tx, ty, extra) => { if (get(tx, ty) === STONE) add(kind, tx * T + 8, ty * T + 14, extra); };
  for (const dx of [3, 7, 11, 15]) for (const dy of [3, 11]) ruin('pillar', rx0 + dx, ry0 + dy, { r: 6, h: 14 + R.int(18) });
  const cy = pois.ruins.y;
  for (let tx = rx0 + 2; tx < rx1 - 2; tx++) if (R() < 0.6) ruin('wall', tx, ry0 + 1, { r: 7, broken: R() < 0.35 });
  const wx = L.wallSide === 'left' ? rx0 + 1 : rx1 - 2;
  for (let ty = ry0 + 3; ty < ry1 - 3; ty++) if (R() < 0.55 && Math.abs(ty - cy) > 1) ruin('wall', wx, ty, { r: 7, broken: R() < 0.35, side: 1 });
  ruin('idol', pois.ruins.x, cy, { r: 8 });
  add('chest', (L.wallSide === 'left' ? rx1 - 3.5 : rx0 + 3.5) * T, (cy + 1) * T, { r: 6 });

  // Spawn meadow: the rebirth crystal and a signpost.
  add('shrine', S.x * T + 8, S.y * T + 4, { r: 7 });
  add('sign', (S.x + 2.5) * T, (S.y - 2) * T, { r: 3 });

  // The hollow: the stone gate, torches, crystals and stalagmites.
  add('gate', pois.gate.x * T, (pois.gate.y + 0.6) * T, { r: 0, w: 4 * T, open: false });
  add('torch', (pois.gate.x - 2.6) * T, (pois.gate.y + 0.9) * T, { r: 3 });
  add('torch', (pois.gate.x + 2.6) * T, (pois.gate.y + 0.9) * T, { r: 3 });
  for (let i = 0; i < 26; i++) {
    const x = R.range(27 * T, 54 * T), y = R.range(1.5 * T, 9.5 * T), tx = Math.floor(x / T), ty = Math.floor(y / T);
    if (get(tx, ty) !== CAVE || Math.hypot(tx - 40, (ty - 5) * 2) < 9 || near(x, y, 16) || (tx >= 37 && tx <= 42 && ty > 7)) continue;
    add(R() < 0.5 ? 'crystal' : 'stalag', x, y, { r: 4, v: R.int(2) });
  }

  return {
    w: W, h: H, tiles, objects, pois, seed, zone, theme: L.theme,
    get, set,
    treeTileOk,
    zoneAt(tx, ty) {
      const t = get(tx, ty);
      if (t === CAVE || (t === CLIFF && ty < 10 && tx > 25 && tx < 55)) return 'hollow';
      if (Math.hypot(tx - pois.pond.x, ty - pois.pond.y) < 13 || (L.stream && tx < 26 && ty > 38 && Math.abs(tx - 20) < 5)) return 'pond';
      if (tx > rx0 - 3 && tx < rx1 + 2 && ty > ry0 - 2 && ty < ry1 + 2) return 'ruins';
      if (Math.hypot(tx - pois.field.x, ty - pois.field.y) < 12) return 'field';
      if (t === FOREST) return 'forest';
      return 'meadow';
    }
  };
}

export const ZONE_NAMES_2 = {
  meadow: ['Snowfield', 'Snow wolves hunt in packs'],
  pond: ['Frozen lake', 'Slippery ice. Frost wisps drift above it'],
  ruins: ['Ice temple', 'Old halls, frozen solid'],
  field: ['Wolf den', 'Stay together'],
  forest: ['Pinewood', 'Frost wisps glow between the trees'],
  hollow: ["Yeti's cave", 'Something huge is snoring']
};
export const ZONE_NAMES_3 = {
  meadow: ['Ash plains', 'Fire imps throw flames from afar'],
  pond: ['Lava lake', 'Shallow lava burns. Deep lava needs wings'],
  ruins: ['Obsidian halls', 'Magma beetles guard the black halls'],
  field: ['Beetle nest', 'Their shells are hard. Hit from behind a friend'],
  forest: ['Charred woods', 'Nothing green grows here anymore'],
  hollow: ["Drake's lair", 'Heat pours out of the cave']
};
export const ZONE_NAMES_4 = {
  meadow: ['Gloom marsh', 'Ghosts drift through the fog'],
  pond: ['Black bog', 'Bog water drags you down. Deep bog needs wings'],
  ruins: ['Sunken chapel', 'Treants have taken root in the stones'],
  field: ['Treant grove', 'Their roots grab at your feet'],
  forest: ['Dead woods', 'Something whispers between the trunks'],
  hollow: ["Witch's hut", 'A green light flickers inside']
};
export const ZONE_NAMES = {
  meadow: ['Sunny meadow', 'Mushrooms and boars roam here'],
  pond: ['Whispering pond', 'Frogs spit water. Deep water needs wings'],
  ruins: ['Mossy ruins', 'Bats nest between the pillars'],
  field: ['Boar field', 'Watch out for charges'],
  forest: ['Deepwood', 'Spore mushrooms hide in the shade'],
  hollow: ["Golem's hollow", 'The stone guardian sleeps here']
};
