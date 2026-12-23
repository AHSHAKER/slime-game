// Two (or three) games talking through a fake room, stepped together.
// Checks: joining, seeing each other, hits reaching the host, eating through
// the host, the host hurting a client, the chest, and the host leaving.
// Run: node test/net.test.mjs
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { Net } from '../src/net.js';
import { T } from '../src/core.js';

globalThis.setTimeout = f => f();
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

// fake room: presence goes through JSON like the real one
const hub = new Map();
let maxSize = 0;
let n = 0;
const transport = { kind: 'fake', join: async () => {
  const id = 'p' + (++n); hub.set(id, {});
  return {
    presence: p => { if (!hub.has(id)) return; const v = { ...hub.get(id), ...JSON.parse(JSON.stringify(p)) }; maxSize = Math.max(maxSize, new TextEncoder().encode(JSON.stringify(v)).length); hub.set(id, v); },
    peers: () => [...hub].map(([peer, pres]) => ({ peer, me: peer === id, pres })),
    connected: () => true, leave: () => hub.delete(id)
  };
} };

const world = () => generateWorld(1337);
const A = new Game(world()), B = new Game(world()), C = new Game(world());
const nA = new Net(A, transport, 'TEST', true, 'Hadi'), nB = new Net(B, transport, 'TEST', false, 'Friend'), nC = new Net(C, transport, 'TEST', false, 'Third');
await nA.start(); await nB.start(); await nC.start();
const games = [A, B, C];
const step = (secs, inputs = {}) => { for (let i = 0; i < secs * 60; i++) for (const g of games) if (g.net && !g.left) { g.update(1 / 60, [inputs[g === A ? 'A' : g === B ? 'B' : 'C'] || {}]); g.events.length = 0; } };

step(1);
ok(A.players.length === 3 && B.players.length === 3, 'everyone sees three slimes');
ok(B.enemies.length > 0, `the client draws the host's enemies (${B.enemies.length})`);
ok(new Set(games.map(g => g.localPlayers[0].slot)).size === 3, 'each player gets their own colour');

// B walks right; the host sees it
const bx = B.localPlayers[0].x;
step(1, { B: { x: 1, y: 0 } });
const bOnA = A.players.find(p => p.remote && p.name === 'Friend');
ok(Math.abs(bOnA.x - B.localPlayers[0].x) < 12 && B.localPlayers[0].x > bx + 20, 'the host sees the client move');

// a mushroom next to B: B hits it down to dazed, then eats it
const pB = B.localPlayers[0];
const m = A.makeEnemy('mushroom', pB.x + 12, pB.y); m.maxHp = m.hp; m.stun = 99; A.enemies.push(m);
step(0.5);
const mOnB = B.enemies.find(e => e.id === m.id);
ok(!!mOnB, 'the new mushroom shows up for the client');
B.damage(mOnB, 4.5, 0, 0, pB); step(0.5);
ok(m.hp <= m.maxHp * 0.35 && m.daze > 0, `the client's hit reached the host and dazed it (hp ${m.hp})`);
step(0.3);
B.tryEat(pB); step(2);
ok(pB.skills.includes('spore'), 'eating through the host gave the client Spore Puff');
ok(!A.enemies.includes(m), 'the eaten mushroom is gone on the host');

// two players try to eat the same dazed enemy: only one gets it
const pC = C.localPlayers[0];
for (const g of [B, C]) { const p = g.localPlayers[0]; p.x = 30 * T; p.y = 40 * T; p.eating = null; }
step(0.5);
const bat = A.makeEnemy('bat', 30 * T + 10, 40 * T); bat.maxHp = bat.hp; bat.hp = 1; bat.daze = 9; bat.stun = 99; A.enemies.push(bat);
step(0.5);
B.tryEat(pB); C.tryEat(pC); step(3);
ok(pB.skills.includes('wings') !== pC.skills.includes('wings'), 'only one of two hungry slimes gets the bat');

// host hurts B
const hpB = pB.hp; pB.inv = 0;
A.hurtPlayer(A.players.find(p => p.name === 'Friend'), 2, pB.x - 10, pB.y); step(0.5);
ok(pB.hp === hpB - 2, 'damage from the host reaches the client');

// chest opened by a client opens for everyone and gives everyone a heart
const before = games.map(g => g.localPlayers[0].maxHp);
C.localPlayers[0].x = 70.5 * T; C.localPlayers[0].y = 31 * T + 10; step(0.3);
C.tryUse(C.localPlayers[0]); step(1);
ok(games.every((g, i) => g.localPlayers[0].maxHp === before[i] + 2), 'the chest gives every player a heart');

// the host leaves: one client takes over and keeps the enemies
const count = B.enemies.length;
nA.leave(); A.left = true; A.net = null;
step(6);
const hosts = [B, C].filter(g => g.mode === 'host');
ok(hosts.length === 1, 'exactly one client becomes the host');
ok(hosts[0].enemies.length >= Math.min(count, 3), 'the new host keeps the enemies going');
ok(B.players.length === 2 && C.players.length === 2, 'the old host leaves the party list');
const other = hosts[0] === B ? C : B;
step(1);
ok(other.enemies.length > 0, 'the other client now draws the new host\'s enemies');

// the zone change follows the host
const host = hosts[0];
host.loadZone(2); step(1);
ok(other.zone === 2 && other.world.theme === 'frost', 'when the host goes to Frostfen, the client follows');
for (const z of [3, 4]) {
  host.loadZone(z); step(1);
  ok(other.zone === z && other.world.theme === ['', '', '', 'ember', 'bog'][z], `the client follows the host to zone ${z}`);
  const types = new Set(other.enemies.map(e => e.type)), want = z === 3 ? ['imp', 'beetle'] : ['ghost', 'treant'];
  ok(want.some(t => types.has(t)) && [...types].every(Boolean), `the client draws zone ${z} creatures (${[...types]})`);
  // wake the boss and let it attack a few times; the client should see its states and shots
  const hp = host.localPlayers[0], boss = host.boss; hp.x = boss.x; hp.y = 8 * T; const seen = new Set();
  for (let i = 0; i < 60 * 12; i++) { hp.hp = hp.maxHp; hp.down = false; for (const g of games) if (g.net && !g.left) { g.update(1 / 60, [{}]); g.events.length = 0; } const ob = other.enemies.find(e => e.type === boss.type); if (ob) seen.add(ob.state); }
  ok(seen.size >= 3, `the client sees the ${boss.type} change states (${[...seen]})`);
  const op = other.localPlayers[0]; for (const k of z === 3 ? ['fireball', 'shell', 'inferno'] : ['phase', 'roots', 'hex']) { op.skills.push(k); op.cd[k] = 0; op.down = false; other.useSkill(op, k); step(0.5); }
  ok(Number.isFinite(op.x), `zone ${z} skills cast online without errors`);
}
ok(maxSize <= 4096, `presence stays under the 4 KiB limit (largest ${maxSize} bytes)`);
console.log(fails ? `${fails} failures` : 'all online checks pass');
process.exit(fails ? 1 : 0);
