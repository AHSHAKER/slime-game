// Skill benchmark: one bot uses a single skill against a pack of each zone's creatures.
// Prints how much enemy health it removes per second and how much damage it takes.
// Run: node test/skillbench.mjs   (not a pass/fail test; used to balance skills)
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { SKILL_ORDER, SPAWNS, isBoss } from '../src/skills.js';

globalThis.setTimeout = f => f();
const RANGED = new Set(['water', 'web', 'frost', 'fireball', 'hex', 'wings', 'crystal']);
const skills = process.argv[2] ? process.argv[2].split(',') : SKILL_ORDER.filter(k => !['blizzard', 'inferno', 'crystal'].includes(k));
const rows = [];
for (const combo of skills) {
  const list = combo.split('+'), k = list[list.length - 1];
  let dealt = 0, taken = 0, cleared = 0, time = 0;
  for (const zone of [1, 2, 3, 4]) for (const seed of [11, 22]) {
    const g = new Game(generateWorld(seed, 1)); if (zone > 1) g.loadZone(zone);
    const p = g.players[0]; p.stage = 2; p.maxHp = p.hp = 999; p.skills = list.slice(); p.lv = Object.fromEntries(list.map(x => [x, 2])); p.bar = null; p.sel = 0;
    // clear the map, then spawn a pack of this zone's creatures near the player
    g.enemies = g.enemies.filter(e => isBoss(e));
    const types = [...new Set(Object.values(SPAWNS[zone]).flat().map(([t]) => t))];
    p.x = g.shrine.x; p.y = g.shrine.y + 40;
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28, e = g.makeEnemy(types[i % types.length], p.x + Math.cos(a) * 70, p.y + Math.sin(a) * 50); if (g.solid(e.x, e.y)) { e.x = p.x + (i - 3) * 12; e.y = p.y - 60; } e.maxHp = e.hp; e.hx = e.x; e.hy = e.y; g.enemies.push(e); }
    const pack = g.enemies.filter(e => !isBoss(e)), hp0 = pack.reduce((a, e) => a + e.hp, 0);
    g.spawnTimer = 1e9;
    let f = 0;
    for (; f < 60 * 30; f++) {
      const live = g.enemies.filter(e => g.alive(e) && !isBoss(e));
      if (!live.length) break;
      let t = live[0], bd = 1e9; for (const e of live) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; t = e; } }
      const a = Math.atan2(t.y - p.y, t.x - p.x), want = list.some(x => RANGED.has(x)) ? 55 : 8;
      p.sel = Math.max(0, list.findIndex(x => !(p.cd[x] > 0)));
      p.face = { x: Math.cos(a), y: Math.sin(a) };
      const mv = bd > want + 8 ? 1 : bd < want - 8 ? -1 : 0;
      const hpBefore = p.hp;
      // bots eat dazed creatures right away so they count as cleared
      for (const e of live) if (e.daze > 0) { e.dead = true; }
      g.update(1 / 60, [{ x: Math.cos(a) * mv, y: Math.sin(a) * mv, attack: true }]); g.events.length = 0;
      p.face = { x: Math.cos(a), y: Math.sin(a) };
      if (p.hp < hpBefore) taken += hpBefore - p.hp; p.hp = p.maxHp; p.down = false;
    }
    const left = pack.filter(e => !e.dead).reduce((a, e) => a + Math.max(0, e.hp), 0);
    dealt += hp0 - left; cleared += pack.filter(e => e.dead).length; time += f / 60;
  }
  rows.push([combo, (time / 8).toFixed(1), cleared, taken]);
}
console.log('skill     clear s  cleared/64  damage taken');
for (const [k, d, c, t] of rows.sort((a, b) => a[1] - b[1])) console.log(k.padEnd(16), d.padStart(5), String(c).padStart(8), String(t).padStart(10));
