// Plays the game without drawing: random inputs for a while, then a scripted
// boss fight. Fails on any crash, or if the boss can't be beaten and eaten.
// Run: node test/sim.test.mjs
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { T } from '../src/core.js';
import { EVOLVE_AT, FUSIONS, SKILLS, SPAWNS } from '../src/skills.js';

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
p.essence = EVOLVE_AT - 1; g.addEssence(p, 5); for (let i = 0; i < 60 * 4; i++) g.update(dt, [{}, {}]);
ok(p.stage === 2, 'should evolve to stage 2');
ok(g.gate.open, 'gate should open after evolving');
// 3b. evolution branch follows what you ate most; every skill can be used
{
  const g2 = new Game(generateWorld(1337)), q = g2.players[0];
  for (const t of ['boar', 'boar', 'bat', 'spider']) { const e = g2.makeEnemy(t, q.x + 8, q.y); e.maxHp = e.hp; e.hp = 1; e.daze = 5; g2.enemies.push(e); g2.tryEat(q); for (let i = 0; i < 60; i++) g2.update(dt, [{}]); }
  q.essence = EVOLVE_AT - 1; g2.addEssence(q, 5); for (let i = 0; i < 60 * 3; i++) g2.update(dt, [{}]);
  ok(q.branch === 'boar' && q.stage === 2, `eating mostly boars makes a horned slime (got ${q.branch})`);
  ok(q.maxHp === 14, 'the horned slime gets an extra heart');
  for (const k of ['bounce', 'spore', 'horn', 'wings', 'water', 'web', 'tail', 'crystal']) { if (!q.skills.includes(k)) q.skills.push(k); q.cd[k] = 0; g2.useSkill(q, k); for (let i = 0; i < 40; i++) g2.update(dt, [{}]); }
  ok(Number.isFinite(q.x), 'all eight skills run');
}
// 4. boss fight: both players walk in and spam skills at the golem
{ const a = g.world.pois.arena; g.boss.x = a.x * T + 8; g.boss.y = a.y * T + 4; g.boss.state = 'sleep'; g.boss.t = 0; } // the wander may have woken it; start the fight fresh
for (const q of g.players) { q.x = g.boss.x + (q.id ? 20 : -20); q.y = g.boss.y + 40; q.down = false; q.hp = q.maxHp; q.skills = ['bounce', 'spore', 'horn', 'wings', 'water']; q.bar = ['water', 'spore', 'bounce']; q.lv = { bounce: 3, spore: 3, horn: 3, wings: 2, water: 3 }; }
let woke = false, frames = 0;
while (g.boss.state !== 'final' && frames < 60 * 240) {
  frames++;
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) };
    q.sel = g.barOf(q).indexOf(frames % 120 < 60 ? 'water' : 'spore');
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
ok(p.skills.includes('crystal') && p.lv.crystal === 5, 'should steal Crystal Shards, fully grown at level 5');
ok(p.cores.includes('stone') && p.coreOn.includes('stone') && p.maxHp === g.hpMax(p), 'the golem leaves a Stone core, worn at once');
{ const m0 = p.maxHp; g.wearCore(p, 'stone', false); ok(p.maxHp === m0 - 2, 'taking the Stone core off removes its heart'); g.wearCore(p, 'stone', true); ok(p.maxHp === m0, 'wearing it again gives the heart back'); }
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
for (const q of g.players) { q.x = 40 * T + (q.id ? 20 : -20); q.y = 8 * T; q.skills = ['bounce', 'water', 'frost', 'pounce']; q.bar = ['water', 'frost', 'bounce']; q.lv = { bounce: 3, water: 3, frost: 3, pounce: 3 }; }
frames = 0;
while (g.boss.state !== 'final' && frames < 60 * 300) {
  frames++;
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) }; q.sel = g.barOf(q).indexOf(frames % 90 < 45 ? 'water' : 'frost');
    if (q.down) { q.down = false; q.hp = q.maxHp; }
    return { x: d > 50 ? Math.cos(a) : 0, y: d > 50 ? Math.sin(a) : 0, attack: frames % 8 === 0 };
  });
  g.update(dt, inp); g.events.length = 0;
}
console.log('yeti beaten after', (frames / 60).toFixed(0), 's'); ok(g.boss.state === 'final', `the yeti can be worn out (${(frames / 60).toFixed(0)} s)`);
const yb = g.boss; p.x = yb.x - 10; p.y = yb.y; p.eating = null; p.leap = p.dash = null; p.evolving = 0;
g.tryEat(p); for (let i = 0; i < 60 * 5; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.won && p.skills.includes('blizzard'), 'eating the yeti clears Frostfen and gives Blizzard');
q2: { const q = g.players[1]; q.cd.blizzard = 0; if (!q.skills.includes('blizzard')) q.skills.push('blizzard'); g.useSkill(q, 'blizzard'); for (let i = 0; i < 60 * 4; i++) g.update(dt, [{}, {}]); ok(Number.isFinite(q.x), 'Blizzard runs'); }
// 7. the second portal leads to the Ember caves
ok(!!g.portal, 'a portal opens after the yeti');
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
p.x = g.portal.x; p.y = g.portal.y + 2; p.down = false; p.eating = null;
g.update(dt, [{}, {}]);
ok(g.zone === 3 && g.world.theme === 'ember', 'the second portal goes to the Ember caves');
{ const kinds = new Set(Object.values(SPAWNS[3]).flat().map(([t]) => t)); ok(kinds.has('imp') && kinds.has('beetle') && g.enemies.some(e => kinds.has(e.type)), 'imps and beetles live in the Ember caves'); }
if (!g.enemies.some(e => e.type === 'beetle')) { const b = g.makeEnemy('beetle', p.x + 60, p.y); b.maxHp = b.hp; g.enemies.push(b); } // the mix is random
ok(g.boss && g.boss.type === 'drake', 'the drake waits in its nest');
{ // beetles shrug off half of a hit unless stunned
  const bt = g.enemies.find(e => e.type === 'beetle'), hp0 = bt.hp; g.damage(bt, 4, 0, 0, p); ok(Math.abs(hp0 - bt.hp - 2) < 0.01, 'beetle armour halves damage');
  bt.stun = 1; const hp1 = bt.hp; g.damage(bt, 4, 0, 0, p); ok(Math.abs(hp1 - bt.hp - 6) < 0.01, 'a stunned beetle loses its shell and takes the held-still bonus');
  bt.stun = 0; const hp2 = bt.hp; g.damage(bt, 4, 0, 0, p, 0, 'water'); ok(Math.abs(hp2 - bt.hp - 4) < 0.01, 'water hits a magma beetle twice as hard, through half its shell');
}
{ // lava burns a walker, not a flyer
  const q = g.players[1]; let lava = null;
  for (let y = 0; y < g.world.h && !lava; y++) for (let x = 0; x < g.world.w; x++) if (g.world.get(x, y) === 1) { lava = { x: x * T + 8, y: y * T + 8 }; break; }
  ok(!!lava, 'the Ember caves have shallow lava');
  q.skills = q.skills.filter(k => k !== 'wings'); q.x = lava.x; q.y = lava.y; q.hp = q.maxHp; q.inv = 0; q.down = false;
  const h0 = q.hp; for (let i = 0; i < 60; i++) { q.x = lava.x; q.y = lava.y; g.update(dt, [{}, {}]); } g.events.length = 0;
  ok(q.hp < h0, 'walking in lava hurts');
}
for (const k of ['fireball', 'shell', 'inferno']) { const q = g.players[0]; if (!q.skills.includes(k)) q.skills.push(k); q.cd[k] = 0; g.useSkill(q, k); for (let i = 0; i < 60; i++) g.update(dt, [{}, {}]); g.events.length = 0; }
ok(Number.isFinite(p.x) && p.parts.flame && p.parts.shell, 'Fireball, Shell Guard and Inferno run and show on the slime');
{ const q = g.players[0]; q.guard = 2; q.inv = 0; q.hp = 10; q.down = false; q.eating = null; q.evolving = 0; g.hurtPlayer(q, 2, q.x + 5, q.y); ok(q.hp === 9, 'Shell Guard halves damage'); q.guard = 0; }
for (let k = 0; k < 10; k++) g.countKill();
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.gate.open, 'beating 10 creatures opens the basalt gate');
for (const q of g.players) { q.x = 40 * T + (q.id ? 20 : -20); q.y = 8 * T; q.skills = ['bounce', 'water', 'frost', 'fireball']; q.bar = ['water', 'fireball', 'frost']; q.lv = { bounce: 3, water: 3, frost: 3, fireball: 3 }; }
frames = 0; const seen = new Set();
while (g.boss.state !== 'final' && frames < 60 * 300) {
  frames++; seen.add(g.boss.state);
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) }; q.sel = g.barOf(q).indexOf(frames % 90 < 45 ? 'water' : 'fireball');
    if (q.down) { q.down = false; q.hp = q.maxHp; }
    return { x: d > 50 ? Math.cos(a) : 0, y: d > 50 ? Math.sin(a) : 0, attack: frames % 8 === 0 };
  });
  g.update(dt, inp); g.events.length = 0;
}
ok(['breath', 'dive', 'rain', 'tired'].every(s => seen.has(s)), `the drake uses breath, dive and fire rain (${[...seen]})`);
console.log('drake beaten after', (frames / 60).toFixed(0), 's'); ok(g.boss.state === 'final', `the drake can be worn out (${(frames / 60).toFixed(0)} s)`);
const db = g.boss; p.x = db.x - 10; p.y = db.y; p.eating = null; p.leap = p.dash = null; p.evolving = 0; p.down = false;
g.tryEat(p); for (let i = 0; i < 60 * 5; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.won && p.skills.includes('inferno'), 'eating the drake clears the Ember caves and gives Inferno');
// 8. the third portal leads to the Gloom marsh and the witch
ok(!!g.portal, 'a portal opens after the drake');
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
p.x = g.portal.x; p.y = g.portal.y + 2; p.down = false; p.eating = null;
g.update(dt, [{}, {}]);
ok(g.zone === 4 && g.world.theme === 'bog', 'the third portal goes to the Gloom marsh');
ok(g.enemies.some(e => e.type === 'ghost') && g.enemies.some(e => e.type === 'treant'), 'ghosts and treants live in the Gloom marsh');
ok(g.boss && g.boss.type === 'witch', 'the witch waits in her hut');
for (const k of ['phase', 'roots', 'hex']) { const q = g.players[0]; if (!q.skills.includes(k)) q.skills.push(k); q.cd[k] = 0; q.down = false; g.useSkill(q, k); for (let i = 0; i < 60; i++) g.update(dt, [{}, {}]); g.events.length = 0; }
ok(Number.isFinite(p.x) && p.parts.sprout && p.parts.hat, 'Phase, Roots and Hex run and show on the slime');
for (let i = 0; i < 60 * 10; i++) { g.update(dt, [{}, {}]); g.events.length = 0; for (const q of g.players) { q.down = false; q.hp = q.maxHp; } }
ok(true, 'ten seconds among ghosts and treants run');
for (let k = 0; k < 10; k++) g.countKill();
for (let i = 0; i < 60 * 3; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.gate.open, 'beating 10 creatures clears the bramble gate');
g.enemies = g.enemies.filter(e => e === g.boss);
for (const q of g.players) { q.x = 40 * T + (q.id ? 20 : -20); q.y = 8 * T; q.skills = ['bounce', 'water', 'frost', 'fireball']; q.bar = ['water', 'fireball', 'frost']; q.lv = { bounce: 3, water: 3, frost: 3, fireball: 3 }; }
frames = 0; const seen4 = new Set();
while (g.boss.state !== 'final' && frames < 60 * 300) {
  frames++; seen4.add(g.boss.state);
  const inp = g.players.map(q => {
    const b = g.boss, a = Math.atan2(b.y - q.y, b.x - q.x), d = Math.hypot(b.x - q.x, b.y - q.y);
    q.face = { x: Math.cos(a), y: Math.sin(a) }; q.sel = g.barOf(q).indexOf(frames % 90 < 45 ? 'water' : 'fireball');
    if (q.down) { q.down = false; q.hp = q.maxHp; }
    return { x: d > 50 ? Math.cos(a) : 0, y: d > 50 ? Math.sin(a) : 0, attack: frames % 8 === 0 };
  });
  g.update(dt, inp); g.events.length = 0;
}
console.log('witch beaten after', (frames / 60).toFixed(0), 's');
ok(['curse', 'blink', 'pools', 'tired'].every(s => seen4.has(s)), `the witch curses, blinks and raises bog pools (${[...seen4]})`);
ok(g.boss.state === 'final', `the witch can be worn out (${(frames / 60).toFixed(0)} s)`);
const wb = g.boss; p.x = wb.x - 10; p.y = wb.y; p.eating = null; p.leap = p.dash = null; p.evolving = 0; p.down = false;
g.tryEat(p); for (let i = 0; i < 60 * 5; i++) { g.update(dt, [{}, {}]); g.events.length = 0; }
ok(g.won && p.skills.includes('hex'), 'eating the witch clears the Gloom marsh and gives Hex');
ok(!g.portal || g.zone === 4, 'no portal after the last zone');
{ // the action bar holds three skills (Q, E, R); the rest wait in the skill book
  const q = g.players[1]; q.skills = ['bounce', 'spore', 'horn']; q.lv = {}; for (const k of q.skills) q.lv[k] = 1; q.bar = null;
  ok(g.barOf(q).length === 3, 'three skills fill the bar');
  const e = g.makeEnemy('spider', q.x, q.y); e.maxHp = e.hp; g.gain(q, { type: 'lizard' });
  ok(q.skills.includes('tail') && !g.barOf(q).includes('tail'), 'a fourth skill goes into the book, not the bar');
  ok(g.equip(q, 'tail', 2) && g.barOf(q)[2] === 'tail' && g.barOf(q).length === 3, 'equipping into a slot swaps the old skill out');
  g.unequip(q, 'tail'); ok(!g.barOf(q).includes('tail') && g.barOf(q).length === 2, 'a skill can be taken off the bar');
  q.bar = ['bounce', 'spore', 'horn', 'tail', 'wings', 'water']; q.skills.push('wings', 'water'); ok(g.barOf(q).join() === 'bounce,spore,horn', 'an old six-slot bar from a save keeps its first three');
}
{ // a boss core reshapes an evolved slime toward what it ate most in that zone
  const h = new Game(generateWorld(77)); const q = h.players[0]; q.stage = 2; q.branch = 'mushroom';
  for (let i = 0; i < 5; i++) h.gain(q, { type: 'boar' });
  h.winZone(q); ok(q.branch === 'boar', `eating five boars before the golem reshapes into a Horned slime (got ${q.branch})`);
  h.chests.add(1); const h2 = new Game(generateWorld(77)); h2.chests = new Set([1]); h2.setupWorld(generateWorld(77, 1)); ok(h2.world.objects.find(o => o.kind === 'chest').opened, 'an opened chest stays open for that zone');
}
// hotkeys: a slot key casts that skill at once, and Space repeats it
{
  const g = new Game(generateWorld(31)); const p = g.players[0]; p.stage = 2; p.skills = ['bounce', 'water', 'web']; p.lv = {}; p.bar = null; p.sel = 0; g.spawnTimer = 1e9;
  g.update(1 / 60, [{ x: 0, y: 0, cast: 2 }]); ok(p.cd.web > 0 && p.sel === 2 && !(p.cd.bounce > 0), 'key 3 casts Web straight away');
  g.update(1 / 60, [{ x: 0, y: 0, cast: 1 }]); ok(p.cd.water > 0 && p.sel === 1, 'key 2 then casts Water Bullet');
  for (let i = 0; i < 60; i++) g.update(1 / 60, [{ x: 0, y: 0 }]);
  g.update(1 / 60, [{ x: 0, y: 0, attack: true }]); ok(p.cd.water > 0 && !(p.cd.web > 0.9), 'Space repeats the last skill used');
}
// elders: none before the first evolution; tougher, and eating one heals fully and teaches a whole level
{
  const g0 = new Game(generateWorld(5)); for (let i = 0; i < 60 * 60; i++) g0.update(1 / 60, [{}]); ok(g0.enemies.length > 5 && !g0.enemies.some(e => e.elite), 'no elders while you are still a newborn slime');
  const g = new Game(generateWorld(31)); const p = g.players[0]; p.stage = 2; p.skills = ['bounce', 'spore']; p.lv = { bounce: 1, spore: 2 }; p.hp = 2; g.spawnTimer = 1e9;
  const e = g.makeElite(g.makeEnemy('mushroom', p.x + 8, p.y)); e.maxHp = e.hp; ok(e.maxHp === 3 * g.makeEnemy('mushroom', 0, 0).hp, 'an elder has three times the health');
  e.hp = 1; e.daze = 5; g.enemies.push(e); g.tryEat(p); for (let i = 0; i < 90; i++) g.update(1 / 60, [{}]);
  ok(p.lv.spore === 3 && p.hp === p.maxHp, `eating an elder mushroom levels Spore Puff and heals fully (lv ${p.lv.spore}, hp ${p.hp}/${p.maxHp})`);
}
// a single tap (one frame with cast set) casts once; later frames without it cast nothing more
{
  const g = new Game(generateWorld(31)); const p = g.players[0]; p.stage = 2; p.skills = ['bounce', 'water']; p.lv = {}; p.bar = ['bounce', 'water']; g.spawnTimer = 1e9;
  let n = 0; const u = g.useSkill.bind(g); g.useSkill = (q, k) => { if (k === 'water' && !(q.cd[k] > 0)) n++; return u(q, k); };
  g.update(1 / 60, [{ cast: 1 }]); for (let i = 0; i < 180; i++) g.update(1 / 60, [{}]);
  ok(n === 1, `one tap on a skill casts it once (cast ${n} times in 3 s)`);
}
// fusions: two level 5 skills fuse into a stronger one; both parts stay
{
  for (const [f, parts] of Object.entries(FUSIONS)) {
    const g = new Game(generateWorld(31)); const p = g.players[0]; p.stage = 2; p.skills = parts.slice(); p.lv = { [parts[0]]: 5, [parts[1]]: 4 }; p.bar = null;
    ok(!g.fuse(p, f), `${f} cannot fuse while a part is below level 5`);
    p.lv[parts[1]] = 5; ok(g.fuse(p, f) && p.skills.includes(f) && parts.every(k => p.skills.includes(k)) && g.barOf(p).includes(f), `${f} fuses, goes on the bar, and keeps both parts`);
    ok(!g.fuse(p, f), `${f} cannot fuse twice`);
    g.enemies = []; const e = g.makeEnemy('boar', p.x + 30, p.y); e.hp = e.maxHp = 999; g.enemies.push(e); g.spawnTimer = 1e9;
    p.face = { x: 1, y: 0 }; p.sel = g.barOf(p).indexOf(f);
    for (let i = 0; i < 90; i++) g.update(1 / 60, [{ x: 0, y: 0, attack: i === 0 }]);
    ok(e.hp < 999, `${SKILLS[f].name} hurts an enemy in front (hp ${e.hp})`);
  }
}
console.log(fails ? `${fails} failures` : 'all play checks pass');
process.exit(fails ? 1 : 0);
