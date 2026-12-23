// Two bots mash random buttons in every zone for a while, with every skill.
// Catches crashes, NaN positions and runaway enemy counts.
// Run: node test/soak.test.mjs
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { SKILL_ORDER, CORE_ORDER } from '../src/skills.js';

globalThis.setTimeout = f => f();
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const g = new Game(generateWorld(4242)); g.addPlayer(1);
let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (const zone of [1, 2, 3, 4]) {
  if (zone > 1) g.loadZone(zone);
  for (const p of g.players) { p.stage = 3; p.skills = SKILL_ORDER.slice(); p.lv = {}; for (const k of p.skills) p.lv[k] = 3; p.bar = null; p.cores = CORE_ORDER.slice(); p.coreOn = []; g.wearCore(p, CORE_ORDER[zone - 1], true); }
  let maxEnemies = 0;
  for (let i = 0; i < 60 * 45; i++) {
    const inputs = g.players.map(p => {
      if (p.down && R() < 0.02) { p.down = false; p.hp = p.maxHp; }
      if (i % 30 === 0) { p.bar = null; const bar = g.barOf(p); const k = SKILL_ORDER[Math.floor(R() * SKILL_ORDER.length)]; g.equip(p, k, Math.floor(R() * bar.length)); }
      return { x: R() * 2 - 1, y: R() * 2 - 1, attack: R() < 0.2, eat: R() < 0.05, next: R() < 0.03, slot: R() < 0.05 ? Math.floor(R() * 6) : -1 };
    });
    try { g.update(1 / 60, inputs); } catch (e) { ok(false, `zone ${zone} frame ${i}: ${e.stack}`); break; }
    g.events.length = 0; maxEnemies = Math.max(maxEnemies, g.enemies.length);
    if (g.players.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.hp))) { ok(false, `zone ${zone}: a player has a bad number at frame ${i}`); break; }
    if (g.enemies.some(e => !Number.isFinite(e.x) || !Number.isFinite(e.hp))) { ok(false, `zone ${zone}: an enemy has a bad number at frame ${i}`); break; }
  }
  ok(maxEnemies < 80, `zone ${zone}: enemy count stays sane (max ${maxEnemies})`);
  console.log(`zone ${zone}: ok, max enemies ${maxEnemies}, hp ${g.players.map(p => p.hp + '/' + p.maxHp).join(' ')}`);
}
console.log(fails ? `${fails} failures` : 'soak passes');
process.exit(fails ? 1 : 0);
