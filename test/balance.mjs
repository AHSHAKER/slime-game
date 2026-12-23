// A simple bot plays solo with no cheats and reports how long things take.
// Not a pass/fail test: it is for tuning numbers. Run: node test/balance.mjs
import { generateWorld } from '../src/worldgen.js';
import { Game } from '../src/game.js';
import { isBoss } from '../src/skills.js';

globalThis.setTimeout = f => f();
const g = new Game(generateWorld(Number(process.argv[2]) || 1337));
const p = g.players[0], dt = 1 / 60;
let downs = 0, wasDown = false, evolveAt = null, eats = 0, lastSkills = 1, frames = 0;
const minutes = Number(process.argv[3]) || 8;
while (frames < 60 * 60 * minutes) {
  frames++;
  let best = null, bd = 1e9;
  for (const e of g.enemies) { if (isBoss(e) || !g.alive(e)) continue; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; best = e; } }
  const inp = { x: 0, y: 0 };
  if (best) {
    const a = Math.atan2(best.y - p.y, best.x - p.x);
    p.face = { x: Math.cos(a), y: Math.sin(a) };
    if (g.edible(best) && bd < 28) inp.eat = true;
    else if (bd > 22) { inp.x = Math.cos(a); inp.y = Math.sin(a); }
    if (bd < 34 && frames % 20 === 0) { p.sel = frames % 60 < 20 ? 0 : (p.sel + 1) % p.skills.length; inp.attack = true; }
  }
  g.update(dt, [inp]); g.events.length = 0;
  if (p.down && !wasDown) downs++; wasDown = p.down;
  if (p.skills.length !== lastSkills) { lastSkills = p.skills.length; }
  if (p.stage >= 2 && evolveAt === null) evolveAt = frames / 60;
}
console.log(JSON.stringify({ minutes, downs, evolvedAfterSeconds: evolveAt && Math.round(evolveAt), stage: p.stage, branch: p.branch, skills: p.skills, levels: p.lv, eaten: p.eaten, essence: p.essence }));
