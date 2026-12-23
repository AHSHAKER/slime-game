// Checks the zone map rules: nothing that should stand on land stands in water,
// and every place can be reached on foot from the spawn.
// Run: node test/worldgen.test.mjs
import { generateWorld, TILE, isWater, isGreen, blocksWalk } from '../src/worldgen.js';
import { T } from '../src/core.js';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };

for (const [seed, zone] of [[1337, 1], [1, 1], [42, 1], [777, 1], [2026, 1], [1337, 2], [42, 2], [9, 2], [1337, 3], [42, 3], [5, 3], [1337, 4], [42, 4], [7, 4]]) {
  const w = generateWorld(seed, zone);
  const tileOf = o => w.get(Math.floor(o.x / T), Math.floor(o.y / T));
  const counts = {};
  for (const o of w.objects) {
    counts[o.kind] = (counts[o.kind] || 0) + 1;
    const tx = Math.floor(o.x / T), ty = Math.floor(o.y / T), t = tileOf(o);
    if (o.kind === 'tree' || o.kind === 'pine') {
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++)
        ok(isGreen(w.get(tx + i, ty + j)), `seed ${seed}: ${o.kind} at ${tx},${ty} touches tile ${w.get(tx + i, ty + j)}`);
    }
    if (['bush', 'rock', 'stump', 'log', 'tuft', 'shrooms', 'pillar', 'wall', 'idol', 'shrine', 'sign'].includes(o.kind))
      ok(!isWater(t), `seed ${seed}: ${o.kind} on water at ${tx},${ty}`);
    if (o.kind === 'reeds') ok(t === TILE.SAND || t === TILE.WATER, `seed ${seed}: reeds on ${t}`);
    if (o.kind === 'lily') ok(isWater(t), `seed ${seed}: lily pad on land`);
  }
  // Reachability by flood fill over walkable tiles, from the spawn.
  const seen = new Uint8Array(w.w * w.h), q = [[w.pois.spawn.x, w.pois.spawn.y]];
  seen[w.pois.spawn.y * w.w + w.pois.spawn.x] = 1;
  while (q.length) {
    const [x, y] = q.pop();
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + i, ny = y + j, t = w.get(nx, ny);
      if (t < 0 || blocksWalk(t) || seen[ny * w.w + nx]) continue;
      seen[ny * w.w + nx] = 1; q.push([nx, ny]);
    }
  }
  for (const [name, p] of Object.entries(w.pois)) if (name !== 'pond') ok(seen[p.y * w.w + p.x], `seed ${seed}: ${name} not reachable`);
  if (seed === 1337) console.log('zone', zone, 'objects', JSON.stringify(counts));
}
console.log(fails ? `${fails} failures` : 'all world checks pass');
process.exit(fails ? 1 : 0);
