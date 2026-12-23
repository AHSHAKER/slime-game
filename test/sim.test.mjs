// Plays the game without drawing: random inputs for a while, then a scripted
// boss fight. Fails on any crash, or if the boss can't be beaten and eaten.
// Run: node test/sim.test.mjs
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { T } from '../src/core.js';

globalThis.setTimeout = (f) => f(); // win message fires at once
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const g = new Game(generateWorld(1337));
g.addPlayer(1);
let rnd = 7; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
const dt = 1 / 60;
// 1. wander and fight for 3 minutes of game time
for (let i = 0; i < 60 * 180; i++) {
  const inp = [0, 1].map(() => ({ x: Math.sin(i / 90 + r()) , y: Math.cos(i / 130), attack: r() < 0.05, eat: r() < 0.05, next: r() < 0.01, slot: -1 }));
  g.update(dt, inp);
  g.events.length = 0;
  for (const p of g.players) ok(Number.isFinite(p.x) && Number.isFinite(p.y), 'player position broke');
}
console.log('after wander:', g.players.map(p => `${p.name} stage ${p.stage} skills ${p.skills.join('/')} ess ${p.essence}`).join(' | '), 'enemies', g.enemies.length);
// 2. eating gives the skill
const p = g.players[0];
p.down = false; p.hp = p.maxHp;
const e = g.makeEnemy('bat', p.x + 8, p.y); e.maxHp = e.hp; e.hp = 1; e.daze = 5; g.enemies.push(e);
g.tryEat(p); for (let i = 0; i < 60; i++) g.update(dt, [{}, {}]);
ok(p.skills.includes('wings'), 'eating a bat should give Bat Wings');
// 3. evolving opens the gate
p.essence = 239; g.addEssence(p, 5); for (let i = 0; i < 60 * 4; i++) g.update(dt, [{}, {}]);
ok(p.stage === 2, 'should evolve to stage 2');
ok(g.gate.open, 'gate should open after evolving');
// 3b. evolution branch follows what you ate most; every skill can be used
{
  const g2 = new Game(generateWorld(1337)), q = g2.players[0];
  for (const t of ['boar', 'boar', 'bat', 'spider']) { const e = g2.makeEnemy(t, q.x + 8, q.y); e.maxHp = e.hp; e.hp = 1; e.daze = 5; g2.enemies.push(e); g2.tryEat(q); for (let i = 0; i < 60; i++) g2.update(dt, [{}]); }
  q.essence = 239; g2.addEssence(q, 5); for (let i = 0; i < 60 * 3; i++) g2.update(dt, [{}]);
  ok(q.branch === 'boar' && q.stage === 2, `eating mostly boars makes a horned slime (got ${q.branch})`);
  ok(q.maxHp === 14, 'the horned slime gets an extra heart');
  for (const k of ['bounce', 'spore', 'horn', 'wings', 'water', 'web', 'tail', 'crystal']) { if (!q.skills.includes(k)) q.skills.push(k); q.cd[k] = 0; g2.useSkill(q, k); for (let i = 0; i < 40; i++) g2.update(dt, [{}]); }
  ok(Number.isFinite(q.x), 'all eight skills run');
}
// 4. boss fight: both players walk in and spam skills at the golem
for (const q of g.players) { q.x = 40 * T + (q.id ? 20 : -20); q.y = 8 * T; q.down = false; q.hp = q.maxHp; q.skills = ['bounce', 'spore', 'horn', 'wings', 'water']; q.lv = { bounce: 3, spore: 3, horn: 3, wings: 2, water: 3 }; }
let woke = false, frames = 0;
while (g.boss.state !== 'final' && frames < 60 * 240) {
  frames++;
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) };
    q.sel = q.skills.indexOf(frames % 120 < 60 ? 'water' : 'spore');
    if (q.down) { q.down = false; q.hp = q.maxHp; } // keep the bots alive; we are testing the boss, not the bots
    return { x: d > 50 ? Math.cos(a) : 0, y: d > 50 ? Math.sin(a) : 0, attack: frames % 8 === 0 };
  });
  g.update(dt, inp); g.events.length = 0;
  if (g.boss.state !== 'sleep') woke = true;
}
ok(woke, 'golem should wake');
ok(g.boss.state === 'final', `golem should be beaten (hp ${g.boss.hp.toFixed(0)}/${g.boss.maxHp})`);
console.log('boss beaten after', (frames / 60).toFixed(0), 's');
// 5. eat the golem
const b = g.boss; p.x = b.x - 10; p.y = b.y; p.eating = null; p.leap = p.dash = null; p.evolving = 0;
g.tryEat(p); for (let i = 0; i < 60 * 5; i++) g.update(dt, [{}, {}]);
ok(g.won, 'eating the golem should clear the zone');
ok(g.players.every(q => q.stage === 3), 'both players should become crystal slimes');
ok(p.skills.includes('crystal'), 'should steal Crystal Shards');
// 6. the portal leads to Frostfen, and the yeti can be beaten and eaten
ok(!!g.portal, 'a portal opens after the golem');
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
p.x = g.portal.x; p.y = g.portal.y + 2; p.down = false; p.eating = null;
g.update(dt, [{}, {}]);
ok(g.zone === 2 && g.world.theme === 'frost', 'stepping in the portal goes to Frostfen');
ok(g.enemies.some(e => e.type === 'wolf') && g.enemies.some(e => e.type === 'wisp'), 'wolves and wisps live in Frostfen');
ok(g.boss && g.boss.type === 'yeti', 'the yeti waits in its cave');
for (let k = 0; k < 12; k++) g.countKill();
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.gate.open, 'beating 12 creatures opens the ice gate');
for (const q of g.players) { q.x = 40 * T + (q.id ? 20 : -20); q.y = 8 * T; q.skills = ['bounce', 'water', 'frost', 'pounce']; q.lv = { bounce: 3, water: 3, frost: 3, pounce: 3 }; }
frames = 0;
while (g.boss.state !== 'final' && frames < 60 * 300) {
  frames++;
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) }; q.sel = q.skills.indexOf(frames % 90 < 45 ? 'water' : 'frost');
    if (q.down) { q.down = false; q.hp = q.maxHp; }
    return { x: d > 50 ? Math.cos(a) : 0, y: d > 50 ? Math.sin(a) : 0, attack: frames % 8 === 0 };
  });
  g.update(dt, inp); g.events.length = 0;
}
ok(g.boss.state === 'final', `the yeti can be worn out (${(frames / 60).toFixed(0)} s)`);
const yb = g.boss; p.x = yb.x - 10; p.y = yb.y; p.eating = null; p.leap = p.dash = null; p.evolving = 0;
g.tryEat(p); for (let i = 0; i < 60 * 5; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.won && p.skills.includes('blizzard'), 'eating the yeti clears Frostfen and gives Blizzard');
q2: { const q = g.players[1]; q.cd.blizzard = 0; if (!q.skills.includes('blizzard')) q.skills.push('blizzard'); g.useSkill(q, 'blizzard'); for (let i = 0; i < 60 * 4; i++) g.update(dt, [{}, {}]); ok(Number.isFinite(q.x), 'Blizzard runs'); }
console.log(fails ? `${fails} failures` : 'all play checks pass');
process.exit(fails ? 1 : 0);
