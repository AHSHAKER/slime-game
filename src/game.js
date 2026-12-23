// Game state and rules: players, enemies, the boss, skills, eating and evolving.
// Drawing lives in render.js; this file only changes state.

import { T, rng, clamp, dist, C } from './core.js';
import { TILE, blocksWalk, ZONE_NAMES, generateWorld } from './worldgen.js';
import { FUSIONS, MAX_LV, SKILLS, SKILL_ORDER, ENEMIES, SPAWNS, STAGE_HP, EVOLVE_AT, DAZE_AT, BRANCHES, stageName, isBoss, BOSS_OF_ZONE, LAST_ZONE, BAR_SIZE, CORES, CORE_OF, CORE_SLOTS, HELD_BONUS, POISON_BONUS, WEAK_TO } from './skills.js';
import { ENEMY_ART, PALETTES } from './creatureart.js';
import { sfx } from './audio.js';

export const VIEW_W = 320, VIEW_H = 180;
const NAMES = ['Mochi', 'Pip'];

export class Game {
  constructor(world) {
    this.world = world;
    this.R = rng(world.seed + 3);
    this.t = 0;
    this.players = [];
    this.enemies = [];
    this.shots = [];      // projectiles
    this.clouds = [];     // spore clouds
    this.rings = [];      // shockwaves and screeches
    this.rocks = [];      // thrown boulders
    this.orbs = [];       // essence orbs
    this.parts = [];      // particles
    this.texts = [];      // floating text (drawn on the sharp overlay)
    this.events = [];     // messages for the HUD: {type, ...}
    this.shake = 0;
    this.hitstop = 0;   // a tiny pause on big hits, so they feel heavy
    this.flash = 0;     // white screen flash
    this.goo = [];      // slime trail drops
    this.kick = { x: 0, y: 0 }; // camera nudge toward an attack
    this.cam = { x: 0, y: 0 };
    this.won = false;
    this.mode = 'local';  // 'local' (solo or same keyboard), 'host' or 'client' for online play
    this.net = null;
    this.nextId = 0;
    this.remoteShots = []; this.remoteRings = []; // enemy attacks a client only draws
    this.baseSeed = world.seed;
    this.setupWorld(world);
    this.addPlayer(0);
    this.startZone();
  }

  // Everything that belongs to one zone's map.
  setupWorld(world) {
    this.world = world; this.zone = world.zone || 1;
    this.gate = world.objects.find(o => o.kind === 'gate');
    this.shrine = world.objects.find(o => o.kind === 'shrine');
    this.zoneMap = new Uint8Array(world.w * world.h);
    this.zoneKeys = Object.keys(ZONE_NAMES);
    for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) this.zoneMap[y * world.w + x] = this.zoneKeys.indexOf(world.zoneAt(x, y));
    // Grid of solid objects for fast collision checks.
    this.objGrid = new Map();
    for (const o of world.objects) if (o.r > 0) {
      const k = Math.floor(o.x / T) + ',' + Math.floor(o.y / T);
      if (!this.objGrid.has(k)) this.objGrid.set(k, []);
      this.objGrid.get(k).push(o);
    }
    this.zoneKills = 0; this.portal = null;
    this.chests = this.chests || new Set(); // zones whose chest is already opened (saved)
    if (this.chests.has(this.zone)) for (const o of world.objects) if (o.kind === 'chest') o.opened = true;
  }
  startZone() {
    this.enemies = []; this.shots = []; this.clouds = []; this.rings = []; this.rocks = []; this.orbs = [];
    this.spawnTimer = 0; this.won = false;
    if (this.mode !== 'client') {
      this.populate(true);
      this.boss = this.makeEnemy(BOSS_OF_ZONE[this.zone], this.world.pois.arena.x * T + 8, this.world.pois.arena.y * T + 4);
      this.boss.state = 'sleep'; this.boss.maxHp = this.boss.hp;
      this.enemies.push(this.boss);
    } else this.boss = null;
    this.lastZone = [];
    this.snapCamera();
  }
  // Move everyone to another zone (the host or a local game decides; clients follow).
  loadZone(n) {
    if (n === this.zone) return;
    this.setupWorld(generateWorld(this.baseSeed, n));
    for (const p of this.localPlayers) { p.eatenHere = {}; p.x = this.shrine.x + ((p.slot || 0) - 2) * 14; p.y = this.shrine.y + 18; p.leap = p.dash = p.eating = null; p.down = false; p.hp = p.maxHp; }
    this.startZone();
    if (this.mode === 'host') this.net.send('zone', n);
    this.events.push({ type: 'newZone', zone: n });
  }
  enterPortal(p) {
    if (this.portalCd > 0) return; this.portalCd = 2;
    if (this.mode === 'client') this.net.send('portal');
    else if (this.zone < LAST_ZONE) this.loadZone(this.zone + 1);
  }

  // ---------- players ----------
  addPlayer(i) {
    const s = this.shrine, p0 = this.players[0];
    const p = {
      id: i, slot: i, local: true, name: NAMES[i], x: p0 ? p0.x + 14 : s.x + (i ? 14 : -14), y: p0 ? p0.y : s.y + 18, r: 6,
      vx: 0, vy: 0, face: { x: 0, y: 1 }, stage: 1, essence: 0, hp: STAGE_HP[1], maxHp: STAGE_HP[1], bonusHp: 0, cores: [], coreOn: [],
      skills: ['bounce'], lv: { bounce: 1 }, eaten: {}, branch: null, slow: 0, sel: 0, cd: {}, inv: 0, hop: 0, lift: 0, sq: 0,
      leap: null, dash: null, eating: null, evolving: 0, down: false, downT: 0, revive: 0, flash: 0,
      healT: 0, moving: false, parts: {}, wet: false
    };
    this.players.push(p);
    this.events.push({ type: 'join', p });
    return p;
  }

  // A player on another device, drawn from what their page shares.
  addRemote(peer, name, slot) {
    const p = { id: 100 + this.players.length, slot, remote: true, peer, name, x: this.shrine.x, y: this.shrine.y + 18, tx: 0, ty: 0, r: 6,
      face: { x: 0, y: 1 }, stage: 1, hp: 8, maxHp: 8, lift: 0, sq: 0, down: false, inv: 0, flash: 0, parts: {}, skills: [], lv: {}, cd: {}, essence: 0, fresh: true };
    this.players.push(p);
    return p;
  }
  removeRemote(peer) { this.players = this.players.filter(p => p.peer !== peer); }
  get localPlayers() { return this.players.filter(p => !p.remote); }

  partsFor(p) {
    const has = k => p.skills.includes(k);
    return { horns: has('horn'), wings: has('wings'), cap: has('spore') && p.stage < 3, fin: has('water') && p.stage < 3, tail: has('tail'), eyes: has('web') && p.stage < 3, ears: has('pounce'), frost: has('frost'), flame: has('fireball'), shell: has('shell'), guard: p.guard > 0, sprout: has('roots'), hat: has('hex'), crystals: p.stage === 3, branch: p.branch };
  }
  // The action bar: the few skills you picked in the skill book (all of them until it fills up).
  barOf(p) {
    if (!Array.isArray(p.bar)) p.bar = p.skills.slice(0, BAR_SIZE);
    if (p.bar.length > BAR_SIZE || p.bar.some(k => !p.skills.includes(k))) p.bar = p.bar.filter(k => p.skills.includes(k)).slice(0, BAR_SIZE);
    return p.bar;
  }
  equip(p, k, at) { // put a skill on the bar, at a slot or the first free one
    const bar = this.barOf(p);
    if (!p.skills.includes(k)) return false;
    const was = bar.indexOf(k);
    if (at === undefined) { if (was >= 0) return true; if (bar.length >= BAR_SIZE) return false; bar.push(k); }
    else { at = Math.min(at, bar.length); if (was >= 0) { if (at >= bar.length) at = bar.length - 1; [bar[was], bar[at]] = [bar[at], bar[was]]; } else if (at < bar.length) bar[at] = k; else if (bar.length < BAR_SIZE) bar.push(k); else return false; }
    p.sel = Math.min(p.sel, bar.length - 1); this.events.push({ type: 'hud' }); return true;
  }
  canFuse(p, f) { const parts = FUSIONS[f]; return !!parts && !p.skills.includes(f) && parts.every(k => p.skills.includes(k) && (p.lv[k] || 1) >= MAX_LV); }
  fuse(p, f) { // the two parts stay; the fusion is a new skill at full level
    if (!this.canFuse(p, f)) return false;
    p.skills.push(f); p.lv[f] = MAX_LV; this.equip(p, f);
    this.text(p.x, p.y - 24, SKILLS[f].name + '!', C.gold, 2, true); this.burst(p.x, p.y - 6, 18, [C.gold, C.wh, C.lil], 1.6); sfx.evolve();
    this.events.push({ type: 'hud' }); return true;
  }
  unequip(p, k) { const bar = this.barOf(p); if (bar.length <= 1) return; p.bar = bar.filter(x => x !== k); p.sel = Math.min(p.sel, p.bar.length - 1); this.events.push({ type: 'hud' }); }
  // Boss cores: worn ones give lasting bonuses.
  wears(p, c) { return !!(p.coreOn && p.coreOn.includes(c)); }
  hpMax(p) { return STAGE_HP[p.stage] + (p.bonusHp || 0) + (this.wears(p, 'stone') ? 2 : 0); }
  wearCore(p, c, on) {
    p.cores = p.cores || []; p.coreOn = p.coreOn || [];
    if (on) { if (!p.cores.includes(c) || p.coreOn.includes(c) || p.coreOn.length >= CORE_SLOTS) return false; p.coreOn.push(c); }
    else p.coreOn = p.coreOn.filter(x => x !== c);
    const before = p.maxHp; p.maxHp = this.hpMax(p); if (p.maxHp > before) p.hp += p.maxHp - before; p.hp = Math.min(p.hp, p.maxHp);
    this.events.push({ type: 'hud' }); return true;
  }
  flies(p) { return p.skills.includes('wings') && !p.down; }
  mul(p, skill) {
    const branch = p.branch && BRANCHES[p.branch] && BRANCHES[p.branch].skill === skill ? 1.4 : 1;
    return (1 + 0.35 * (p.stage - 1)) * (1 + 0.25 * ((p.lv[skill] || 1) - 1)) * branch * (this.wears(p, 'ember') ? 1.25 : 1);
  }
  is(p, branch) { return p.branch === branch && p.stage >= 2; }

  // ---------- world queries ----------
  tileAt(x, y) { return this.world.get(Math.floor(x / T), Math.floor(y / T)); }
  zoneOf(x, y) { const tx = Math.floor(x / T), ty = Math.floor(y / T); return this.zoneKeys[this.zoneMap[ty * this.world.w + tx]] || 'meadow'; }
  solid(x, y, canFly) {
    const t = this.tileAt(x, y);
    if (t < 0 || t === TILE.CLIFF) return true;
    if (t === TILE.DEEP && !canFly) return true;
    const g = this.gate;
    if (g && !g.open && Math.abs(x - g.x) < g.w / 2 + 2 && y > g.y - 12 && y < g.y + 2) return true;
    return false;
  }
  // Moves a circle-ish body and returns true if it bumped into something.
  move(e, dx, dy, canFly, ghost) {
    let bumped = false;
    const r = e.r * 0.8;
    const free = (x, y) => ghost ? !(this.tileAt(x, y) < 0) : !(this.solid(x - r, y, canFly) || this.solid(x + r, y, canFly) || this.solid(x, y - r * 0.6, canFly) || this.solid(x, y + r * 0.4, canFly));
    if (free(e.x + dx, e.y)) e.x += dx; else bumped = true;
    if (free(e.x, e.y + dy)) e.y += dy; else bumped = true;
    if (!ghost) {
      const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const list = this.objGrid.get((tx + i) + ',' + (ty + j));
        if (!list) continue;
        for (const o of list) {
          const ox = o.x, oy = o.y - 2, d = Math.hypot(e.x - ox, e.y - oy), min = o.r + e.r * 0.6;
          if (d < min && d > 0.001) { e.x = ox + (e.x - ox) / d * min; e.y = oy + (e.y - oy) / d * min; bumped = true; }
        }
      }
    }
    e.x = clamp(e.x, 6, this.world.w * T - 6); e.y = clamp(e.y, 8, this.world.h * T - 4);
    return bumped;
  }

  // ---------- enemies ----------
  makeEnemy(type, x, y) {
    const d = ENEMIES[type];
    return { id: ++this.nextId, type, x, y, hx: x, hy: y, r: d.r, hp: d.hp, maxHp: 0, vx: 0, vy: 0,
      face: 1, state: 'idle', t: this.R() * 3, stun: 0, daze: 0, flash: 0, kx: 0, ky: 0, poison: 0, hitBy: new Set(), lift: 0, zone: this.zoneOf(x, y), wobble: this.R() * 6 };
  }
  // A rare elder version of a creature: bigger, tougher, hits harder, and worth much more when eaten.
  makeElite(e) { e.elite = true; e.hp *= 3; e.r += 2; return e; }
  canStand(type, x, y) {
    const t = this.tileAt(x, y);
    if (t < 0 || t === TILE.CLIFF || t === TILE.CAVE) return false;
    if (type === 'bat') return true;
    if (type === 'frog') return t === TILE.WATER || t === TILE.SAND || t === TILE.DEEP;
    if (t === TILE.WATER || t === TILE.DEEP || t === TILE.BRIDGE) return false;
    return !this.solid(x, y, false);
  }
  populate(initial) {
    const counts = {};
    for (const e of this.enemies) if (!isBoss(e) && e.type !== 'pebble') counts[e.zone + e.type] = (counts[e.zone + e.type] || 0) + 1;
    const W = this.world.w, H = this.world.h;
    for (const [zone, list] of Object.entries(SPAWNS[this.zone] || {})) for (const [type, cap] of list) {
      let have = counts[zone + type] || 0;
      for (let tries = 0; have < cap && tries < 60; tries++) {
        const tx = this.R.int(W), ty = this.R.int(H);
        if (this.zoneKeys[this.zoneMap[ty * W + tx]] !== zone) continue;
        const x = tx * T + 8, y = ty * T + 10;
        if (!this.canStand(type, x, y)) continue;
        const far = this.players.every(p => Math.hypot(p.x - x, p.y - y) > (initial ? 110 : 170));
        const off = initial || x < this.cam.x - 24 || x > this.cam.x + VIEW_W + 24 || y < this.cam.y - 24 || y > this.cam.y + VIEW_H + 24;
        if (!far || !off) continue;
        const e = this.makeEnemy(type, x, y); if (this.R() < 0.07 && this.players.some(q => q.stage >= 2)) this.makeElite(e); /* no elders before your first evolution */ e.maxHp = e.hp; this.enemies.push(e); have++;
        if (!initial) break; // trickle back one at a time
      }
    }
    if (this.boss && !this.boss.maxHp) this.boss.maxHp = this.boss.hp;
  }

  // ---------- main update ----------
  update(dt, inputs) {
    this.t += dt;
    if (!this.won || this.zone < LAST_ZONE) for (const q of this.localPlayers) q.played = (q.played || 0) + dt;
    this.shake = Math.max(0, this.shake - dt * 30);
    this.portalCd = Math.max(0, (this.portalCd || 0) - dt);
    this.flash = Math.max(0, this.flash - dt * 3);
    this.kick.x *= Math.pow(0.001, dt); this.kick.y *= Math.pow(0.001, dt);
    // slime trails: a drop every so often while a slime moves on the ground
    for (const p of this.players) {
      if (p.down || p.lift > 6 && !p.leap) continue;
      const mv = Math.hypot(p.x - (p.lx ?? p.x), p.y - (p.ly ?? p.y)); p.lx = p.x; p.ly = p.y;
      p.gooT = (p.gooT || 0) + mv;
      if (p.gooT > 9) { p.gooT = 0; this.goo.push({ x: p.x + (this.R() - 0.5) * 4, y: p.y - 1, t: 1.4, c: PALETTES[p.slot || 0].d, s: p.stage }); }
    }
    for (const d of this.goo) d.t -= dt;
    this.goo = this.goo.filter(d => d.t > 0);
    if (this.goo.length > 120) this.goo.splice(0, this.goo.length - 120);
    if (this.boss && this.boss.maxHp === 0) this.boss.maxHp = this.boss.hp;
    let li = 0;
    for (const p of this.players) {
      if (p.remote) { this.updateRemote(p, dt); continue; }
      this.updatePlayer(p, inputs[li++] || {}, dt);
    }
    if (this.mode === 'client') {
      for (const e of this.enemies) { // enemies come from the host; just glide toward where it says they are
        e.flash = Math.max(0, e.flash - dt);
        if (e.tx !== undefined && !e.eatenBy) { const k = Math.min(1, dt * 12); e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; }
        e.t += dt;
      }
      for (const k of this.rocks) k.t += dt;
    } else {
      for (const e of this.enemies) this.updateEnemy(e, dt);
      this.enemies = this.enemies.filter(e => !e.dead);
    }
    this.updateShots(dt);
    this.updateFx(dt);
    if (this.mode !== 'client') {
      this.updateGate(dt);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) { this.spawnTimer = 2.5; this.populate(false); }
    }
    if (this.net) this.net.tick(dt);
    this.updateCamera(dt);
    // zone banners
    this.players.forEach((p, i) => {
      const z = this.zoneOf(p.x, p.y);
      if (p.remote) return;
      if (z !== this.lastZone[i]) { this.lastZone[i] = z; if (i === 0) this.events.push({ type: 'zone', zone: z }); }
    });
  }

  updateRemote(p, dt) {
    const k = Math.min(1, dt * 14);
    if (p.fresh) { p.x = p.tx; p.y = p.ty; p.fresh = false; }
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k;
    p.inv = Math.max(0, p.inv - dt); p.hostInv = Math.max(0, (p.hostInv || 0) - dt);
    if (p.spin > 0) { p.spin -= dt; p.sq = Math.sin(p.spin * 60) * 0.22; }
  }

  updatePlayer(p, inp, dt) {
    p.cd = Object.fromEntries(Object.entries(p.cd).map(([k, v]) => [k, Math.max(0, v - dt)]));
    p.inv = Math.max(0, p.inv - dt); p.flash = Math.max(0, p.flash - dt);
    p.parts = this.partsFor(p);

    if (p.down) { this.updateDown(p, dt); return; }
    if (p.evolving > 0) { p.evolving -= dt; p.sq = Math.sin(this.t * 30) * 0.15; if (this.R() < 0.6) this.burst(p.x, p.y - 8, 1, [C.wh, C.yel, C.w2], 1.4); if (p.evolving <= 0) this.finishEvolve(p); return; }

    // skill selection
    const bar = this.barOf(p);
    if (inp.next) { p.sel = (p.sel + 1) % bar.length; this.events.push({ type: 'hud' }); }
    if (inp.prev) { p.sel = (p.sel + bar.length - 1) % bar.length; this.events.push({ type: 'hud' }); }
    p.mouseAim = inp.aim ? { x: this.cam.x + inp.aim.x, y: this.cam.y + inp.aim.y } : null;
    if (inp.slot >= 0 && inp.slot < bar.length) { p.sel = inp.slot; this.events.push({ type: 'hud' }); }

    // eating
    if (p.eating) { this.updateEating(p, dt); return; }
    if (inp.eat) this.tryEat(p);

    const fly = this.flies(p), tile = this.tileAt(p.x, p.y);
    p.wet = !fly && tile === TILE.WATER;
    if (p.wet && this.world.theme === 'ember') { // shallow lava burns; fly over it
      if (this.R() < 0.4) this.parts.push({ x: p.x + (this.R() - 0.5) * 10, y: p.y - 2, vx: 0, vy: -24, l: 0.5, c: this.R() < 0.5 ? C.org : C.yel, g: 0 });
      p.lavaT = (p.lavaT || 0) + dt;
      if (p.lavaT > 0.7) { p.lavaT = 0; this.hurtPlayer(p, 1, p.x, p.y + 4); }
    } else p.lavaT = 0;
    if (this.wears(p, 'bog') && p.hp < p.maxHp) { p.regenT = (p.regenT || 0) + dt; if (p.regenT >= 8) { p.regenT = 0; p.hp = Math.min(p.maxHp, p.hp + 1); this.burst(p.x, p.y - 8, 4, ['#63c74d', '#d8ffb0'], 0.7); this.events.push({ type: 'hud' }); } }
    if (p.guard > 0) { // Shell Guard spikes hurt what touches you
      p.guard -= dt; p.guardT = (p.guardT || 0) - dt;
      if (p.guardT <= 0) { p.guardT = 0.4; for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r + 8) this.damage(e, 2.5 * this.mul(p, 'shell'), (e.x - p.x) * 4, (e.y - p.y) * 4, p, 0, 'shell'); }
    }
    let speed = 64 + (p.stage - 1) * 6;
    if (this.is(p, 'bat')) speed *= 1.15;
    if (p.wet) speed *= this.world.theme === 'bog' ? 0.45 : 0.62;
    p.slow = Math.max(0, (p.slow || 0) - dt);
    if (p.slow > 0) { speed *= 0.5; if (this.R() < 0.15) this.parts.push({ x: p.x + (this.R() - 0.5) * 12, y: p.y - 4, vx: 0, vy: 8, l: 0.4, c: '#e8e8f0', g: 0 }); }

    if (p.dash) {
      const d = p.dash; d.t += dt;
      const bumped = this.move(p, d.dx * (d.speed || 250) * dt, d.dy * (d.speed || 250) * dt, fly);
      if (this.R() < 0.8) this.parts.push({ x: p.x - d.dx * 6 + (this.R() - 0.5) * 6, y: p.y - 2, vx: -d.dx * 20, vy: -10, l: 0.4, c: C.d2, g: 20 });
      for (const e of this.enemies) if (!d.hit.has(e) && this.alive(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r + 4) {
        const src = d.src || 'horn'; d.hit.add(e); this.damage(e, (d.dmg || 7) * this.mul(p, src), d.dx * (d.knock || 140), d.dy * (d.knock || 140), p, d.stun || 0, src);
      }
      p.sq = -0.2;
      if (d.src === 'rhino') p.inv = Math.max(p.inv, 0.15);
      if (d.t > (d.dur || 0.32) || bumped) { p.dash = null; if (bumped) { this.shake = 4; sfx.land(); } }
      return;
    }
    if (p.leap) {
      const L = p.leap; L.t += dt;
      const k = Math.min(1, L.t / L.dur);
      this.move(p, L.dx * (L.speed || 85) * dt, L.dy * (L.speed || 85) * dt, fly);
      p.lift = Math.sin(k * Math.PI) * 13 + (fly ? 6 : 0); p.sq = k < 0.15 ? 0.2 : -0.15;
      if (k >= 1) {
        p.leap = null; p.sq = 0.3;
        sfx.land(); this.shake = Math.max(this.shake, 2);
        this.burst(p.x, p.y, 8, [C.d2, C.sand, C.wh], 1.2, 0.3);
        this.rings.push({ x: p.x, y: p.y, r: 4, max: 20, speed: 120, col: C.wh, dmg: 0, hit: new Set(), from: 'p' });
        if (L.bite) { // Pounce: a big bite where you land
          for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + 14) { const a = Math.atan2(e.y - p.y, e.x - p.x); this.damage(e, 5 * this.mul(p, 'pounce'), Math.cos(a) * 80, Math.sin(a) * 80, p, 0.6, 'pounce'); }
          this.burst(p.x, p.y - 6, 10, [C.wh, C.red, C.s4], 1.3);
        } else for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - p.x, e.y - p.y) < e.r + 16 + p.stage * 2) {
          const a = Math.atan2(e.y - p.y, e.x - p.x);
          this.damage(e, 1.7 * this.mul(p, 'bounce'), Math.cos(a) * 110, Math.sin(a) * 110, p, 0, 'bounce');
        }
      }
      return;
    }

    // walking
    const mv = Math.hypot(inp.x || 0, inp.y || 0) > 0.1;
    p.moving = mv;
    if (mv) { p.face = { x: inp.x, y: inp.y }; const l = Math.hypot(p.face.x, p.face.y); p.face.x /= l; p.face.y /= l; }
    if (p.mouseAim) { const dx = p.mouseAim.x - p.x, dy = p.mouseAim.y - (p.y - 5), l = Math.hypot(dx, dy); if (l > 3) p.face = { x: dx / l, y: dy / l }; } // the mouse aims
    const grip = !fly && tile === TILE.ICE ? 1.6 : 12; // ice is slippery
    if (grip < 2) speed *= 1.25;
    p.vx += ((inp.x || 0) * speed - p.vx) * Math.min(1, dt * grip);
    p.vy += ((inp.y || 0) * speed - p.vy) * Math.min(1, dt * grip);
    if (grip < 2 && Math.hypot(p.vx, p.vy) > 30 && this.R() < 0.3) this.parts.push({ x: p.x + (this.R() - 0.5) * 8, y: p.y, vx: -p.vx * 0.2, vy: -6, l: 0.4, c: C.wh, g: 0 });
    // the portal to the next zone
    if (this.portal && Math.hypot(p.x - this.portal.x, p.y - this.portal.y) < 14) this.enterPortal(p);
    this.move(p, p.vx * dt, p.vy * dt, fly);
    if (mv) {
      const before = p.hop; p.hop += dt * 7.5;
      if (Math.floor(before / Math.PI) !== Math.floor(p.hop / Math.PI)) { if (p.wet) { this.splash(p.x, p.y); } else if (!fly) this.burst(p.x, p.y, 2, [C.d2, C.g3], 0.5, 0.25); }
    } else p.hop = 0;
    const hop = Math.abs(Math.sin(p.hop));
    p.lift = fly ? 7 + Math.sin(this.t * 3 + p.id) * 2 : hop * 4;
    p.sq = fly ? Math.sin(this.t * 3) * 0.04 : mv ? (hop < 0.2 ? 0.18 : -0.08) : Math.sin(this.t * 3 + p.id) * 0.05;

    if (p.spin > 0) { p.spin -= dt; p.sq = Math.sin(p.spin * 60) * 0.22; }
    // attack with the selected skill
    // each bar slot casts its own skill at once; Space or a click repeats the last one
    const bar1 = this.barOf(p);
    if (inp.cast >= 0 && inp.cast < bar1.length) { if (p.sel !== inp.cast && !(p.cd[bar1[inp.cast]] > 0)) { p.sel = inp.cast; this.events.push({ type: 'hud' }); } this.useSkill(p, bar1[inp.cast]); }
    else if (inp.attack) this.useSkill(p, bar1[p.sel]);

    // touching orbs, shrine healing
    if (Math.hypot(p.x - this.shrine.x, p.y - this.shrine.y) < 34 && p.hp < p.maxHp) {
      p.healT += dt;
      if (p.healT > 1.2) { p.healT = 0; p.hp = Math.min(p.maxHp, p.hp + 1); sfx.heal(); this.burst(p.x, p.y - 10, 4, [C.w2, C.wh], 0.8); this.events.push({ type: 'hud' }); }
    }
  }

  // Gentle aim help: aimed skills turn toward the nearest enemy roughly in front of you.
  aim(p, range) {
    let best = null, bd = range;
    for (const e of this.enemies) {
      if (!this.alive(e)) continue;
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d > bd || d < 1) continue;
      if ((dx * p.face.x + dy * p.face.y) / d < 0.6) continue; // within about 53 degrees of where you face
      bd = d; best = { x: dx / d, y: dy / d };
    }
    return best || p.face;
  }
  useSkill(p, k) {
    if (!k || p.cd[k] > 0) return;
    p.cd[k] = SKILLS[k].cd * (this.wears(p, 'frost') ? 0.8 : 1); (p.cdMax = p.cdMax || {})[k] = p.cd[k]; // the full time, for the cooldown sweep
    const AIM = { water: 170, web: 140, frost: 100, fireball: 140, horn: 90, phase: 90, roots: 100, hex: 160, icelance: 200, burnnet: 140, rhino: 110, shadow: 100 };
    if (AIM[k] && !p.remote && !p.mouseAim) p.face = this.aim(p, AIM[k]); // the cursor wins over aim help
    const m = this.mul(p, k), f = p.face;
    this.kick.x += f.x * 3; this.kick.y += f.y * 3;
    if (k === 'bounce') { p.leap = { t: 0, dur: 0.36, dx: f.x, dy: f.y }; sfx.hop(); }
    else if (k === 'horn') { p.dash = { t: 0, dx: f.x, dy: f.y, hit: new Set() }; sfx.charge(); }
    else if (k === 'rhino') { p.dash = { t: 0, dx: f.x, dy: f.y, hit: new Set(), dur: 0.5, speed: 280, dmg: 9, knock: 220, stun: 0.6, src: 'rhino' }; p.inv = Math.max(p.inv, 0.6); sfx.charge(); this.burst(p.x, p.y - 6, 10, ['#5a4a66', C.sand, C.org], 1.2); }
    else if (k === 'icelance') { this.shots.push({ x: p.x + f.x * 8, y: p.y - 5, vx: f.x * 260, vy: f.y * 260, l: 0.85, dmg: 6 * m, from: 'p', owner: p, img: 'icelance', hit: new Set(), pierce: true, stun: 1.2, src: 'icelance' }); sfx.shards(); }
    else if (k === 'burnnet') { this.shots.push({ x: p.x + f.x * 8, y: p.y - 5, vx: f.x * 165, vy: f.y * 165, l: 0.75, dmg: 6 * m, from: 'p', owner: p, img: 'burnnet', hit: new Set(), boom: 30, burn: 3, boomStun: 2.2, src: 'burnnet' }); sfx.shoot(); }
    else if (k === 'thorns') {
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, d = i % 2 ? 38 : 22; this.rings.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.8, r: 2, max: 14, speed: 60, col: i % 2 ? '#63c74d' : '#733e39', dmg: 3 * m, stun: 1.6, hit: new Set(), from: 'p', owner: p, delay: (i % 2) * 0.12, ground: true, src: 'thorns' }); }
      this.clouds.push({ x: p.x, y: p.y - 2, r: 44, t: 3, max: 3, dps: 3.5 * m, owner: p, tick: 0, src: 'thorns' });
      sfx.land(); sfx.spore(); this.shake = 3;
    }
    else if (k === 'shadow') {
      const hit = new Set();
      this.burst(p.x, p.y - 6, 12, ['#7b4fd0', C.ink, C.lil], 1.2);
      const strike = (x, y) => { for (const e of this.enemies) if (this.alive(e) && !hit.has(e) && Math.hypot(e.x - x, e.y - y) < e.r + 10) { hit.add(e); this.damage(e, 6 * m, f.x * 60, f.y * 60, p, 0.8, 'shadow'); } };
      strike(p.x + f.x * 6, p.y + f.y * 6);
      for (let d = 0; d < 72; d += 4) {
        if (this.move(p, f.x * 4, f.y * 4, this.flies(p))) { strike(p.x + f.x * 10, p.y + f.y * 10); break; }
        if (d % 8 === 0) this.parts.push({ x: p.x, y: p.y - 6, vx: 0, vy: -6, l: 0.5, c: d % 16 ? '#7b4fd0' : C.lil, g: 0 });
        strike(p.x, p.y);
      }
      for (let i = 0; i < 5; i++) { const a = Math.atan2(f.y, f.x) + (i - 2) * 0.6; this.shots.push({ x: p.x, y: p.y - 8, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, l: 1.8, dmg: 4 * m, from: 'p', owner: p, img: 'hex', hit: new Set(), home: true, src: 'shadow' }); }
      p.inv = Math.max(p.inv, 0.7); sfx.screech();
    }
    else if (k === 'spore') { const big = this.is(p, 'mushroom') ? 1.4 : 1; this.clouds.push({ x: p.x, y: p.y - 2, r: (28 + p.stage * 3) * big, t: 2.8 * big, max: 2.8 * big, dps: 5.5 * m, owner: p, tick: 0, src: 'spore' }); sfx.spore(); this.burst(p.x, p.y - 6, 14, ['#9a7b4f', '#c9b48a', C.g4], 1.6); }
    else if (k === 'water') { this.shots.push({ x: p.x + f.x * 8, y: p.y - 5 + f.y * 4, vx: f.x * 200, vy: f.y * 200, l: 0.8, dmg: 3 * m, from: 'p', owner: p, img: 'water', hit: new Set(), pierce: this.is(p, 'frog'), src: 'water' }); sfx.shoot(); }
    else if (k === 'web') {
      const spread = this.is(p, 'spider') ? [-0.25, 0, 0.25] : [0], a0 = Math.atan2(f.y, f.x);
      for (const da of spread) this.shots.push({ x: p.x + f.x * 8, y: p.y - 5, vx: Math.cos(a0 + da) * 170, vy: Math.sin(a0 + da) * 170, l: 0.7, dmg: 4.5 * m, from: 'p', owner: p, img: 'web', hit: new Set(), stun: this.is(p, 'spider') ? 3 : 2, src: 'web' });
      sfx.shoot();
    }
    else if (k === 'pounce') {
      const far = this.is(p, 'wolf') ? 120 : 90;
      let tgt = null, bd = far;
      for (const e of this.enemies) if (this.alive(e)) { const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < bd) { bd = d; tgt = e; } }
      const dx = tgt ? tgt.x - p.x : f.x * 50, dy = tgt ? tgt.y - p.y : f.y * 50, d = Math.max(1, Math.hypot(dx, dy));
      p.leap = { t: 0, dur: 0.28, dx: dx / d, dy: dy / d, speed: d / 0.28, bite: true }; sfx.charge();
    }
    else if (k === 'frost') {
      const n = this.is(p, 'wisp') ? 10 : 5, a0 = Math.atan2(f.y, f.x);
      const cast = { boss: 0, cap: 3 }; // a big boss can only catch three shards of one breath
      for (let i = 0; i < n; i++) { const a = a0 + (i / (n - 1) - 0.5) * 0.9; this.shots.push({ cast, x: p.x + f.x * 6, y: p.y - 5, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, l: 0.45, dmg: 2 * m, from: 'p', owner: p, img: 'shardIce', hit: new Set(), stun: 0.8, src: 'frost' }); }
      sfx.shards();
    }
    else if (k === 'fireball') {
      const imp = this.is(p, 'imp');
      this.shots.push({ x: p.x + f.x * 8, y: p.y - 5, vx: f.x * 160, vy: f.y * 160, l: 0.7, dmg: 4 * m, from: 'p', owner: p, img: 'fireball', hit: new Set(), boom: imp ? 28 : 20, burn: imp ? 3.5 : 2, src: 'fireball' });
      sfx.shoot();
    }
    else if (k === 'shell') {
      p.guard = this.is(p, 'beetle') ? 4.5 : 3; p.guardT = 0; sfx.land(); this.shake = 2;
      this.burst(p.x, p.y - 6, 12, ['#5a4a66', C.org, C.d2], 1.2);
    }
    else if (k === 'phase') {
      let far = this.is(p, 'ghost') ? 100 : 56; const hit = new Set();
      // blink all the way through the enemy you aim at, even a big one, so the blink never stops short of it
      for (const e of this.enemies) if (this.alive(e)) { const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy); if (d < 110 && d > 0 && (dx * f.x + dy * f.y) / d > 0.8) far = Math.max(far, Math.min(130, d + e.r + 14)); }
      this.burst(p.x, p.y - 6, 10, ['#c0f0e0', C.wh, C.lil], 1.2);
      // hit what is next to you first, so a blink with your back to a wall still lands
      const strike = (x, y) => { for (const e of this.enemies) if (this.alive(e) && !hit.has(e) && Math.hypot(e.x - x, e.y - y) < e.r + 10) { hit.add(e); this.damage(e, 7 * m, f.x * 60, f.y * 60, p, 0.8, 'phase'); } };
      strike(p.x + f.x * 6, p.y + f.y * 6);
      for (let d = 0; d < far; d += 4) {
        if (this.move(p, f.x * 4, f.y * 4, this.flies(p))) { strike(p.x + f.x * 10, p.y + f.y * 10); break; }
        if (d % 8 === 0) this.parts.push({ x: p.x, y: p.y - 6, vx: 0, vy: -6, l: 0.5, c: d % 16 ? '#c0f0e0' : C.lil, g: 0 });
        strike(p.x, p.y);
      }
      p.inv = Math.max(p.inv, this.is(p, 'ghost') ? 0.9 : 0.6); sfx.screech();
    }
    else if (k === 'roots') {
      const n = this.is(p, 'treant') ? 8 : 5;
      for (let i = 0; i < n; i++) this.rings.push({ x: p.x + f.x * (14 + i * 13), y: p.y + f.y * (14 + i * 13), r: 2, max: 13, speed: 60, col: i % 2 ? '#63c74d' : '#733e39', dmg: 3.5 * m, stun: 1.6, hit: new Set(), from: 'p', owner: p, delay: i * 0.07, ground: true, src: 'roots' });
      sfx.land(); this.shake = 2;
    }
    else if (k === 'hex') {
      for (let i = 0; i < 3; i++) { const a = Math.atan2(f.y, f.x) + (i - 1) * 0.7; this.shots.push({ x: p.x, y: p.y - 8, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, l: 1.8, dmg: 4 * m, from: 'p', owner: p, img: 'hex', hit: new Set(), home: true, src: 'hex' }); }
      sfx.shards();
    }
    else if (k === 'inferno') {
      for (let i = 0; i < 3; i++) this.rings.push({ x: p.x, y: p.y - 3, r: 4, max: 50 + p.stage * 4, speed: 150, col: i % 2 ? C.yel : C.org, dmg: 10 * m, hit: new Set(), from: 'p', owner: p, delay: i * 0.35, burn: 3, src: 'inferno' });
      sfx.slam(); this.shake = 4; this.flash = 0.2;
      this.burst(p.x, p.y - 6, 26, [C.org, C.yel, C.red], 2);
    }
    else if (k === 'blizzard') {
      this.clouds.push({ x: p.x, y: p.y - 2, r: 46 + p.stage * 3, t: 4, max: 4, dps: 9 * m, owner: p, tick: 0, snow: true, follow: p, stun: 0.3, src: 'blizzard' });
      sfx.spore(); this.shake = 2;
    }
    else if (k === 'tail') {
      const r = 22 + p.stage * 2 + (this.is(p, 'lizard') ? 10 : 0);
      p.spin = 0.35; p.inv = Math.max(p.inv, 0.45); sfx.charge(); // the spin dodges for a moment
      this.rings.push({ x: p.x, y: p.y - 3, r: 6, max: r, speed: 200, col: '#d9a441', dmg: 0, hit: new Set(), from: 'x' });
      for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - p.x, e.y - p.y) < r + e.r) { const a = Math.atan2(e.y - p.y, e.x - p.x); this.damage(e, 4.5 * m, Math.cos(a) * 190, Math.sin(a) * 190, p, 0.9, 'tail'); if (!isBoss(e)) e.state = e.state === 'charge' || e.state === 'dash' || e.state === 'lunge' ? 'idle' : e.state; else if (e.state === 'charge') { e.state = 'tired'; e.t = -0.4; } }
      this.burst(p.x, p.y - 3, 12, ['#d9a441', C.d2, C.wh], 1.4);
    }
    else if (k === 'wings') {
      const bat = this.is(p, 'bat');
      this.rings.push({ x: p.x, y: p.y - 6, r: 4, max: bat ? 72 : 56, speed: 160, col: C.mag, dmg: 3 * m, expose: 4, stun: bat ? 2.4 : 1.6, hit: new Set(), from: 'p', owner: p, src: 'wings' }); sfx.screech();
    }
    else if (k === 'crystal') {
      const cast = { boss: 0 }; // one burst can only hit a boss four times
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.shots.push({ x: p.x, y: p.y - 6, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, l: 0.6, dmg: 4 * m, from: 'p', owner: p, img: 'shard', pierce: true, hit: new Set(), a, src: 'crystal', cast }); }
      sfx.shards(); this.shake = 3;
    }
    if (this.net && k !== 'bounce' && k !== 'horn' && k !== 'rhino' && k !== 'pounce') this.net.send('cast', k, Math.round(p.x), Math.round(p.y), Math.round(f.x * 100), Math.round(f.y * 100), p.stage);
    this.events.push({ type: 'hud' });
  }
  // Another player's skill, shown here as harmless effects (their own page does the damage).
  cosmeticCast(p, k, x, y, fx, fy, stage) {
    if (k === 'spore') this.clouds.push({ x, y: y - 2, r: 28 + stage * 3, t: 2.8, max: 2.8, dps: 0, owner: p, tick: 0, cosmetic: true });
    else if (k === 'water') this.shots.push({ x: x + fx * 8, y: y - 5 + fy * 4, vx: fx * 200, vy: fy * 200, l: 0.8, dmg: 0, from: 'x', img: 'water', hit: new Set() });
    else if (k === 'wings') this.rings.push({ x, y: y - 6, r: 4, max: 56, speed: 160, col: C.mag, dmg: 0, hit: new Set(), from: 'x' });
    else if (k === 'crystal') for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; this.shots.push({ x, y: y - 6, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, l: 0.6, dmg: 0, from: 'x', img: 'shard', pierce: true, hit: new Set(), a }); }
    else if (k === 'web') this.shots.push({ x: x + fx * 8, y: y - 5, vx: fx * 170, vy: fy * 170, l: 0.7, dmg: 0, from: 'x', img: 'web', hit: new Set() });
    else if (k === 'tail') { this.rings.push({ x, y: y - 3, r: 6, max: 26 + stage * 2, speed: 200, col: '#d9a441', dmg: 0, hit: new Set(), from: 'x' }); p.spin = 0.35; }
    else if (k === 'frost') { const a0 = Math.atan2(fy, fx); for (let i = 0; i < 5; i++) { const a = a0 + (i / 4 - 0.5) * 0.9; this.shots.push({ x: x + fx * 6, y: y - 5, vx: Math.cos(a) * 180, vy: Math.sin(a) * 180, l: 0.45, dmg: 0, from: 'x', img: 'shardIce', hit: new Set() }); } }
    else if (k === 'fireball') this.shots.push({ x: x + fx * 8, y: y - 5, vx: fx * 160, vy: fy * 160, l: 0.7, dmg: 0, from: 'x', img: 'fireball', hit: new Set() });
    else if (k === 'inferno') for (let i = 0; i < 3; i++) this.rings.push({ x, y: y - 3, r: 4, max: 50 + stage * 4, speed: 150, col: i % 2 ? C.yel : C.org, dmg: 0, hit: new Set(), from: 'x', delay: i * 0.35 });
    else if (k === 'shell') this.burst(x, y - 6, 12, ['#5a4a66', C.org], 1.2);
    else if (k === 'phase') this.burst(x, y - 6, 12, ['#c0f0e0', C.wh, C.lil], 1.4);
    else if (k === 'roots') for (let i = 0; i < 5; i++) this.rings.push({ x: x + fx * (14 + i * 13), y: y + fy * (14 + i * 13), r: 2, max: 13, speed: 60, col: i % 2 ? '#63c74d' : '#733e39', dmg: 0, hit: new Set(), from: 'x', delay: i * 0.07, ground: true });
    else if (k === 'hex') for (let i = 0; i < 3; i++) { const a = Math.atan2(fy, fx) + (i - 1) * 0.7; this.shots.push({ x, y: y - 8, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, l: 1.2, dmg: 0, from: 'x', img: 'hex', hit: new Set() }); }
    else if (k === 'icelance') this.shots.push({ x: x + fx * 8, y: y - 5, vx: fx * 260, vy: fy * 260, l: 0.85, dmg: 0, from: 'x', img: 'icelance', pierce: true, hit: new Set() });
    else if (k === 'burnnet') this.shots.push({ x: x + fx * 8, y: y - 5, vx: fx * 165, vy: fy * 165, l: 0.75, dmg: 0, from: 'x', img: 'burnnet', hit: new Set() });
    else if (k === 'thorns') { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, d = i % 2 ? 38 : 22; this.rings.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.8, r: 2, max: 14, speed: 60, col: i % 2 ? '#63c74d' : '#733e39', dmg: 0, hit: new Set(), from: 'x', delay: (i % 2) * 0.12, ground: true }); } this.clouds.push({ x, y: y - 2, r: 44, t: 3, max: 3, dps: 0, owner: p, tick: 0, cosmetic: true }); }
    else if (k === 'shadow') { this.burst(x, y - 6, 12, ['#7b4fd0', C.ink, C.lil], 1.4); const a0 = Math.atan2(fy, fx); for (let i = 0; i < 5; i++) { const a = a0 + (i - 2) * 0.6; this.shots.push({ x: x + fx * 60, y: y - 8 + fy * 60, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, l: 1.2, dmg: 0, from: 'x', img: 'hex', hit: new Set() }); } }
    else if (k === 'blizzard') this.clouds.push({ x, y: y - 2, r: 44 + stage * 3, t: 3.2, max: 3.2, dps: 0, owner: p, tick: 0, snow: true, follow: p, cosmetic: true });
    const near = this.localPlayers.some(q => Math.hypot(q.x - x, q.y - y) < 200);
    if (near) ({ spore: sfx.spore, water: sfx.shoot, wings: sfx.screech, crystal: sfx.shards }[k] || (() => {}))();
  }

  // ---------- eating ----------
  edible(e) { return this.alive(e) && !e.eatenBy && (e.daze > 0 || e.hp <= e.maxHp * DAZE_AT) && (!isBoss(e) || e.state === 'final'); }
  tryEat(p) {
    let best = null, bd = 1e9;
    for (const e of this.enemies) {
      if (!this.edible(e)) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y) - e.r;
      if (d < p.r + 14 + p.stage * 2 && d < bd) { bd = d; best = e; }
    }
    // the chest and sign also answer to the eat/use button
    if (!best) { this.tryUse(p); return; }
    best.eatenBy = p;
    p.eating = { e: best, t: 0, dur: isBoss(best) ? 1.8 : 0.8, sx: best.x, sy: best.y };
    if (this.mode === 'client') { p.eating.ask = true; this.net.send('eat', best.id); }
    sfx.chomp();
  }
  tryUse(p) {
    for (const o of this.world.objects) {
      if (Math.hypot(o.x - p.x, o.y - p.y) > 22) continue;
      if (o.kind === 'chest' && !o.opened) {
        if (this.mode === 'client') { this.net.send('chest'); return; }
        if (this.net) this.net.send('chest');
        this.openChest(o);
        return;
      }
      if (o.kind === 'sign') { this.events.push({ type: 'toast', text: ['North: the hollow. Evolve once to open its gate. East: ruins. West: the pond.', 'North: the yeti cave. Beat 12 creatures to crack the ice gate.', 'North: the drake\'s nest. Beat 10 creatures to open the basalt gate. Mind the lava.', 'North: the witch\'s hut. Beat 10 creatures to clear the bramble gate. The bog slows you.'][this.zone - 1] }); return; }
      if (o.kind === 'idol') { this.events.push({ type: 'toast', text: 'An old slime idol. Someone carved: "Eat what you fight. Become what you eat."' }); return; }
    }
  }
  openChest(o) {
    o = o || this.world.objects.find(x => x.kind === 'chest');
    if (!o || o.opened) return;
    o.opened = true; sfx.chest(); this.chests.add(this.zone);
    for (const q of this.localPlayers) { q.bonusHp += 2; q.maxHp = this.hpMax(q); q.hp = q.maxHp; }
    this.text(o.x, o.y - 14, 'Heart crystal! +1 heart for everyone', C.pk, 2.4, true);
    this.burst(o.x, o.y - 8, 24, [C.pk, C.wh, C.gold], 2);
    this.events.push({ type: 'hud' });
  }
  updateEating(p, dt) {
    const E = p.eating, e = E.e;
    E.t += dt;
    const k = Math.min(1, E.t / E.dur);
    e.x = E.sx + (p.x - E.sx) * Math.min(1, k * 2.2); e.y = E.sy + (p.y - 4 - E.sy) * Math.min(1, k * 2.2);
    p.sq = Math.sin(E.t * 26) * 0.14; p.big = 1.1 + Math.sin(k * Math.PI) * 0.25;
    if (this.R() < 0.5) this.parts.push({ x: p.x + (this.R() - 0.5) * 16, y: p.y - 6, vx: 0, vy: -20 - this.R() * 20, l: 0.6, c: PALETTES[p.slot].glow, g: 0 });
    if (k >= 1) {
      if (E.ask && !E.granted) { // still waiting for the host to say it's ours
        if (E.t > E.dur + 1.5 || E.denied) { p.eating = null; p.big = 1; e.eatenBy = null; this.text(p.x, p.y - 20, 'It got away!', C.s4, 1.2); }
        return;
      }
      p.eating = null; p.big = 1;
      e.dead = true;
      if (this.mode === 'client') this.enemies = this.enemies.filter(x => x !== e);
      this.gain(p, e);
    }
  }
  countKill() {
    this.zoneKills++;
    const need = this.gateNeed();
    if (this.zone > 1 && !this.gate.open && [4, 8].includes(this.zoneKills)) this.events.push({ type: 'toast', text: `The ${['', '', 'ice', 'basalt', 'bramble'][this.zone]} gate cracks (${this.zoneKills} of ${need} creatures beaten).` });
  }
  gateNeed() { return this.zone === 2 ? 12 : 10; }
  // What to do next, in one short line for the quest tracker.
  objective(p) {
    const LANDS = ['the Sunny meadow', 'Frostfen', 'the Ember caves', 'the Gloom marsh'], b = this.boss, name = b ? ENEMIES[b.type].name.toLowerCase() : 'boss'; // lower case mid-sentence, like the toasts
    const gateName = ['the hollow', 'the ice gate', 'the basalt gate', 'the bramble gate'][this.zone - 1];
    if (this.won) return this.zone < LAST_ZONE ? `Step into the portal to reach ${LANDS[this.zone]}` : 'Every land is cleared. Hunt elders and find the skills you are missing';
    if (!this.gate.open) {
      if (this.zone === 1) return p && p.stage === 1 ? `Eat creatures to evolve (${Math.floor(100 * p.essence / EVOLVE_AT)}%) and open the hollow` : 'Evolve to open the hollow in the north';
      if (this.mode === 'client') return `Beat creatures to open ${gateName}`;
      const left = Math.max(0, this.gateNeed() - this.zoneKills);
      return `Beat ${left} more creature${left === 1 ? '' : 's'} to open ${gateName}`;
    }
    if (b && b.state === 'final') return `The ${name} is beaten. Get close and eat it!`;
    if (b && b.state !== 'sleep') return `Beat the ${name}`;
    return `The way north is open. Find the ${name}`;
  }
  remoteEat(p, eid) {
    const e = this.enemies.find(x => x.id === eid);
    if (!e || !this.edible(e) || Math.hypot(e.x - p.x, e.y - p.y) > 70) { this.net.send('deny', p.peer, eid); return; }
    e.eatenBy = p; e.dead = true; this.countKill();
    this.net.send('grant', p.peer, eid);
    if (isBoss(e)) this.winZone(p);
  }
  gain(p, e) {
    const d = ENEMIES[e.type]; p.eats = (p.eats || 0) + 1; p.dex = p.dex || {}; p.dex[e.type] = (p.dex[e.type] || 0) + 1;
    p.hp = Math.min(p.maxHp, p.hp + 1);
    if (this.mode !== 'client') this.countKill();
    if (BRANCHES[e.type]) { p.eaten = p.eaten || {}; p.eaten[e.type] = (p.eaten[e.type] || 0) + 1; p.lastEaten = e.type; p.eatenHere = p.eatenHere || {}; p.eatenHere[e.type] = (p.eatenHere[e.type] || 0) + 1; }
    if (d.skill) {
      if (!p.skills.includes(d.skill)) {
        p.skills.push(d.skill); p.skills.sort((a, b) => SKILL_ORDER.indexOf(a) - SKILL_ORDER.indexOf(b));
        p.lv[d.skill] = 1;
        if (this.equip(p, d.skill)) p.sel = this.barOf(p).indexOf(d.skill);
        else this.events.push({ type: 'toast', text: `${SKILLS[d.skill].name} went into your skill book. Your bar is full.` });
        this.text(p.x, p.y - 24, 'Skill stolen: ' + SKILLS[d.skill].name, C.gold, 2.6, true);
        this.events.push({ type: 'newSkill', p, skill: d.skill });
        sfx.steal();
      } else if (e.elite && p.lv[d.skill] < 5) { // an elder creature teaches a whole level at once
        p.xp = p.xp || {}; p.xp[d.skill] = 0; p.lv[d.skill]++;
        this.text(p.x, p.y - 24, 'Elder! ' + SKILLS[d.skill].name + ' level ' + p.lv[d.skill], C.gold, 2.4, true);
        sfx.levelUp();
      } else if (p.lv[d.skill] < 5 && (p.xp = p.xp || {}, p.xp[d.skill] = (p.xp[d.skill] || 0) + 1) >= p.lv[d.skill]) {
        p.xp[d.skill] = 0; p.lv[d.skill]++;
        this.text(p.x, p.y - 24, SKILLS[d.skill].name + ' level ' + p.lv[d.skill], C.gold, 2, true);
        sfx.levelUp();
      } else sfx.orb();
    }
    this.burst(p.x, p.y - 8, 22, [C.gold, C.wh, PALETTES[p.slot].glow], 1.6);
    this.hitstop = 0.08; this.text(p.x + 10, p.y - 12, 'Gulp!', C.wh, 0.8);
    this.addEssence(p, d.essence * (e.elite ? 3 : 1));
    if (e.elite) { p.hp = p.maxHp; this.text(p.x, p.y - 34, 'Fully healed', C.g4, 1.6); }
    if (isBoss(e) && this.mode !== 'client') this.winZone(p);
    this.events.push({ type: 'hud' });
  }
  addEssence(p, n) {
    if (n <= 0) return;
    p.essence = Math.min(EVOLVE_AT, p.essence + n);
    if (p.stage === 1 && p.essence >= EVOLVE_AT) this.startEvolve(p, 2);
    this.events.push({ type: 'hud' });
  }
  startEvolve(p, stage) {
    p.evolving = 1.4; p.nextStage = stage; sfx.evolve(); this.shake = 3;
  }
  finishEvolve(p) {
    p.stage = p.nextStage;
    if (p.stage === 2 && !p.branch) {
      const counts = Object.entries(p.eaten || {});
      if (counts.length) { counts.sort((a, b) => b[1] - a[1] || (a[0] === p.lastEaten ? -1 : b[0] === p.lastEaten ? 1 : 0)); p.branch = counts[0][0]; }
      if (['boar', 'lizard', 'beetle', 'treant'].includes(p.branch)) p.bonusHp += 2;
    }
    p.maxHp = this.hpMax(p); p.hp = p.maxHp; p.flash = 0.4;
    if (p.stage === 3) p.essence = EVOLVE_AT;
    this.burst(p.x, p.y - 10, 40, [C.wh, C.yel, C.w2, C.lil], 2.4);
    this.flash = 0.6; this.hitstop = 0.12;
    this.rings.push({ x: p.x, y: p.y - 6, r: 4, max: 70, speed: 140, col: C.yel, dmg: 0, hit: new Set(), from: 'p' });
    this.events.push({ type: 'evolve', p, name: stageName(p), perk: p.stage === 2 && p.branch ? BRANCHES[p.branch].perk : null });
  }
  winZone(p) {
    if (this.won) return;
    this.won = true; this.cleared = Math.max(this.cleared || 0, this.zone);
    if (this.mode === 'host') this.net.send('win');
    const prize = ENEMIES[BOSS_OF_ZONE[this.zone]].skill, core = CORE_OF[BOSS_OF_ZONE[this.zone]];
    for (const q of this.localPlayers) {
      q.cores = q.cores || []; q.coreOn = q.coreOn || [];
      // a boss core lets an evolved slime reshape toward what it ate most in this zone
      if (q.stage >= 2) { const top = Object.entries(q.eatenHere || {}).filter(([t, n]) => BRANCHES[t] && n >= 4).sort((a, b) => b[1] - a[1])[0];
        if (top && top[0] !== q.branch) { const tough = b => ['boar', 'lizard', 'beetle', 'treant'].includes(b); q.bonusHp += (tough(top[0]) ? 2 : 0) - (tough(q.branch) ? 2 : 0); q.branch = top[0]; this.events.push({ type: 'toast', text: `${q.name} reshapes into a ${BRANCHES[q.branch].name}: ${BRANCHES[q.branch].perk}.` }); } }
      q.eatenHere = {};
      if (core && !q.cores.includes(core)) { q.cores.push(core); this.wearCore(q, core, true); this.text(q.x, q.y - 34, 'Got the ' + CORES[core].name + '!', '#b59cf5', 2.6, true); }
      if (!q.skills.includes(prize)) { q.skills.push(prize); q.skills.sort((a, b) => SKILL_ORDER.indexOf(a) - SKILL_ORDER.indexOf(b)); q.lv[prize] = MAX_LV; this.equip(q, prize); } // a boss's skill comes fully grown: there is only one of each boss
      else q.lv[prize] = MAX_LV;
      if (q.stage < 3) this.startEvolve(q, 3);
      else { q.bonusHp += 2; q.maxHp = this.hpMax(q); q.hp = q.maxHp; }
    }
    if (this.zone < LAST_ZONE) { // a portal opens where the boss stood
      const a = this.world.pois.arena;
      this.portal = { kind: 'portal', x: a.x * T + 8, y: a.y * T + 10, r: 0 };
      this.world.objects.push(this.portal);
    }
    const zone = this.zone;
    setTimeout(() => { sfx.win(); this.events.push({ type: 'win', zone }); }, 1600);
  }

  // ---------- combat ----------
  alive(e) { return !e.dead && !e.eatenBy && !(isBoss(e) && e.state === 'sleep'); }
  damage(e, n, kx, ky, by, stun, src) {
    if (!this.alive(e)) return;
    this.hitstop = Math.max(this.hitstop, isBoss(e) ? 0.03 : 0.045);
    if (this.mode === 'client') {
      n = Math.round(n * 10) / 10;
      this.net.send('hit', e.id, n, Math.round(kx), Math.round(ky), stun || 0, src || '');
      e.flash = 0.12; sfx.hit(); this.burst(e.x, e.y - 5, 5, [C.wh, C.gold], 1);
      this.text(e.x, e.y - (isBoss(e) ? 40 : 14), String(Math.max(1, Math.round(n))), C.wh, 0.8);
      return;
    }
    if (isBoss(e)) {
      if (e.state === 'tired') n *= 2;
      kx *= 0.05; ky *= 0.05;
    }
    n = Math.round(n * 10) / 10;
    // elements, combos and shells: the right skill for the right creature
    let bonus = 1;
    if (src && WEAK_TO[e.type] && WEAK_TO[e.type].includes(src)) bonus *= isBoss(e) ? 1.5 : 2;
    if (!isBoss(e) && e.stun > 0) bonus *= HELD_BONUS;
    if (e.poison > 0) bonus *= POISON_BONUS;
    if (e.exposed > 0) bonus *= 1.3; // dazed by a screech, bosses too
    // marks and burns also land when the hit came from another player's page
    if (src === 'wings') e.exposed = 4;
    if ((src === 'fireball' || src === 'inferno' || src === 'burnnet') && !(e.burn > 0)) { e.burn = src === 'inferno' ? 3 : 2; e.burner = by; }
    n *= bonus;
    const armor = ENEMIES[e.type].armor;
    if (armor && !(e.stun > 0 || e.daze > 0) && src !== 'horn') n *= 1 - armor; // hard shells: stun them or gore them
    n = Math.round(n * 10) / 10;
    if (stun && !isBoss(e)) e.stun = Math.max(e.stun, stun);
    e.hp -= n; e.flash = 0.12; e.kx += kx; e.ky += ky;
    this.text(e.x, e.y - (isBoss(e) ? 40 : 14), String(Math.max(1, Math.round(n))) + (bonus >= 2 ? '!' : ''), bonus > 1 ? C.gold : C.wh, bonus > 1 ? 1 : 0.8, bonus >= 2);
    sfx.hit();
    this.burst(e.x, e.y - 5, 5, [C.wh, C.gold], 1);
    if (isBoss(e)) {
      if (e.hp <= e.maxHp * 0.12 && e.state !== 'final') {
        e.hp = Math.max(1, e.hp); e.state = 'final'; e.t = 0; this.shake = 8; sfx.slam();
        e.lift = 0;
        this.events.push({ type: 'toast', text: { yeti: 'The yeti is worn out. Get close and eat it!', drake: 'The drake crashes down. Get close and eat it!', witch: 'The witch drops her staff. Get close and eat her!', golem: 'The golem is broken. Get close and eat its core!' }[e.type] });
      }
      if (e.state === 'final') e.hp = Math.max(1, e.hp);
      return;
    }
    if (e.hp <= 0) {
      if (e.daze > 0 || e.hp < -2) this.kill(e, by);
      else { e.hp = 0.5; this.dazeIt(e); }
    } else if (e.hp <= e.maxHp * DAZE_AT && e.daze <= 0) this.dazeIt(e);
  }
  dazeIt(e) { e.daze = 5; e.state = 'dazed'; }
  kill(e, by) {
    e.dead = true; this.countKill();
    this.burst(e.x, e.y - 5, 14, [C.wh, C.s3, C.gold], 1.6);
    const n = Math.max(1, Math.round(ENEMIES[e.type].essence / 4));
    for (let i = 0; i < Math.min(4, n); i++) this.orbs.push({ x: e.x, y: e.y - 4, vx: (this.R() - 0.5) * 60, vy: (this.R() - 0.5) * 60, v: n / Math.min(4, n), t: 0 });
  }
  hurtPlayer(p, n, fromX, fromY, slow) {
    if (p.remote) {
      if (this.mode !== 'host' || p.down || p.inv > 0 || p.hostInv > 0) return;
      p.hostInv = 1.1; this.net.send('hurt', p.peer, n, Math.round(fromX), Math.round(fromY), slow ? 1 : 0); return;
    }
    if (p.inv > 0 || p.down || p.evolving > 0 || p.eating) return;
    if (slow) p.slow = 1.6;
    if (p.guard > 0) { p.shellCarry = (p.shellCarry || 0) + n / 2; n = Math.floor(p.shellCarry); p.shellCarry -= n; this.burst(p.x, p.y - 6, 6, ['#5a4a66', C.org], 1); }
    p.hp -= n; p.inv = 1.1; p.flash = 0.15; this.hitstop = Math.max(this.hitstop, 0.06); this.flash = Math.max(this.flash, 0.15);
    const a = Math.atan2(p.y - fromY, p.x - fromX);
    this.move(p, Math.cos(a) * 10, Math.sin(a) * 10, this.flies(p));
    this.shake = Math.max(this.shake, 3); sfx.hurt();
    this.burst(p.x, p.y - 6, 8, [C.red, C.wh], 1.2);
    if (p.hp <= 0) { p.hp = 0; p.down = true; p.downT = 0; p.leap = p.dash = null; sfx.down(); this.events.push({ type: 'down', p }); }
    this.events.push({ type: 'hud' });
  }
  updateDown(p, dt) {
    p.downT += dt;
    p.lift = 0; p.sq = 0;
    const helper = this.players.find(q => q !== p && !q.down && Math.hypot(q.x - p.x, q.y - p.y) < 26);
    if (helper) { p.revive += dt; if (this.R() < 0.4) this.burst(p.x, p.y - 4, 1, [C.wh, C.w2], 0.6); }
    else p.revive = Math.max(0, p.revive - dt);
    if (p.revive > 1.6) { p.down = false; p.revive = 0; p.hp = Math.ceil(p.maxHp / 2); p.inv = 2; sfx.heal(); this.text(p.x, p.y - 18, 'Revived!', C.g4, 1.5, true); this.events.push({ type: 'hud' }); }
    if (this.players.every(q => q.down) && p.downT > 2.4) {
      for (const q of this.localPlayers) {
        q.down = false; q.hp = q.maxHp; q.inv = 2; q.x = this.shrine.x + (q.id ? 14 : -14); q.y = this.shrine.y + 18;
        if (q.stage === 1) q.essence = Math.floor(q.essence * 0.75);
      }
      this.events.push({ type: 'toast', text: 'Your slimes reform at the rebirth crystal.' }); this.events.push({ type: 'hud' });
      this.snapCamera();
    }
  }

  nearestPlayer(e, range = 1e9) {
    let best = null, bd = range;
    for (const p of this.players) { if (p.down) continue; const d = Math.hypot(p.x - e.x, p.y - e.y); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  updateEnemy(e, dt) {
    if (!e.maxHp) e.maxHp = e.hp;
    if (e.eatenBy) { e.flash = 0; return; }
    e.t += dt; e.flash = Math.max(0, e.flash - dt);
    if (e.poison > 0) e.poison = Math.max(0, e.poison - dt);
    if (e.exposed > 0) e.exposed = Math.max(0, e.exposed - dt);
    // knockback
    if (Math.abs(e.kx) + Math.abs(e.ky) > 1) {
      const fly = ENEMIES[e.type].flies, swim = ENEMIES[e.type].swims;
      this.move(e, e.kx * dt, e.ky * dt, fly || swim, fly);
      e.kx *= Math.pow(0.002, dt); e.ky *= Math.pow(0.002, dt);
    }
    if (e.type === 'golem') { this.updateGolem(e, dt); return; }
    if (e.burn > 0) { e.burn -= dt; e.burnT = (e.burnT || 0) - dt; if (this.R() < 0.4) this.parts.push({ x: e.x + (this.R() - 0.5) * e.r, y: e.y - 6, vx: 0, vy: -20, l: 0.4, c: this.R() < 0.5 ? C.org : C.yel, g: 0 }); if (e.burnT <= 0) { e.burnT = 0.5; this.damage(e, 1, 0, 0, e.burner, 0, 'burn'); } }
    if (e.type === 'yeti') { this.updateYeti(e, dt); return; }
    if (e.type === 'drake') { this.updateDrake(e, dt); return; }
    if (e.type === 'witch') { this.updateWitch(e, dt); return; }
    if (e.stun > 0) { e.stun -= dt; return; }
    if (e.daze > 0) {
      e.daze -= dt;
      if (e.daze <= 0) { e.hp = Math.max(e.hp, e.maxHp * 0.5); e.state = 'idle'; }
      return;
    }
    const D = ENEMIES[e.type], target = this.nearestPlayer(e, e.type === 'boar' ? 110 : 90);
    const fly = !!D.flies, swim = !!D.swims;
    let mx = 0, my = 0;

    if (e.type === 'mushroom') {
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a); my = Math.sin(a); }
      else { mx = Math.cos(e.t * 0.5 + e.wobble) * 0.4; my = Math.sin(e.t * 0.37 + e.wobble) * 0.4; }
      e.lift = Math.abs(Math.sin(e.t * 5)) * 2;
    } else if (e.type === 'boar') {
      if (e.state === 'windup') {
        e.lift = 0; e.shakeX = Math.sin(e.t * 60);
        if (e.t > 0.6) { e.state = 'charge'; e.t = 0; sfx.charge(); }
      } else if (e.state === 'charge') {
        const bumped = this.move(e, e.cdx * 150 * dt, e.cdy * 150 * dt, false);
        if (this.R() < 0.6) this.parts.push({ x: e.x, y: e.y, vx: -e.cdx * 20, vy: -12, l: 0.4, c: C.d2, g: 20 });
        if (bumped) { e.state = 'idle'; e.stun = 1.4; this.shake = 2; this.text(e.x, e.y - 14, 'Bonk!', C.yel, 0.9); }
        else if (e.t > 0.8) { e.state = 'idle'; e.t = 0; }
        this.contact(e, 2);
        return;
      } else if (target && Math.hypot(target.x - e.x, target.y - e.y) < 85 && e.t > 2) {
        e.state = 'windup'; e.t = 0; const a = Math.atan2(target.y - e.y, target.x - e.x); e.cdx = Math.cos(a); e.cdy = Math.sin(a); e.face = e.cdx > 0 ? 1 : -1;
        return;
      } else if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a) * 0.6; my = Math.sin(a) * 0.6; }
      else { const a = Math.sin(e.t * 0.3 + e.wobble) * 3; mx = Math.cos(a) * 0.3; my = Math.sin(a) * 0.3; }
    } else if (e.type === 'bat') {
      e.lift = 12 + Math.sin(e.t * 3) * 3;
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x) + Math.sin(e.t * 2.5) * 0.9; mx = Math.cos(a); my = Math.sin(a); if (Math.hypot(target.x - e.x, target.y - e.y) < 30) e.lift = 4; }
      else { mx = Math.cos(e.t * 0.9 + e.wobble); my = Math.sin(e.t * 1.3 + e.wobble); const dx = e.hx - e.x, dy = e.hy - e.y; if (Math.hypot(dx, dy) > 60) { mx = dx; my = dy; const l = Math.hypot(mx, my); mx /= l; my /= l; } }
    } else if (e.type === 'frog') {
      e.lift = e.hopT > 0 ? Math.sin((0.4 - e.hopT) / 0.4 * Math.PI) * 6 : 0;
      if (e.hopT > 0) { e.hopT -= dt; mx = e.hdx; my = e.hdy; }
      else if (e.t > 1.4 + (e.wobble % 1)) {
        e.t = 0;
        if (target && Math.hypot(target.x - e.x, target.y - e.y) < 110) {
          const a = Math.atan2(target.y - 4 - e.y, target.x - e.x);
          this.shots.push({ x: e.x, y: e.y - 5, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, l: 1.4, dmg: 1, from: 'e', img: 'spit', hit: new Set() });
          e.face = Math.cos(a) > 0 ? 1 : -1; sfx.shoot();
        } else { const a = this.R() * 6.28; e.hdx = Math.cos(a) * 1.6; e.hdy = Math.sin(a) * 1.6; e.hopT = 0.4; }
      }
    } else if (e.type === 'spider') {
      e.lift = 0;
      if (target) {
        const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const want = d > 70 ? 1 : d < 45 ? -1 : 0, side = Math.sin(e.t * 1.3 + e.wobble) > 0 ? 1 : -1;
        mx = Math.cos(a) * want + Math.cos(a + Math.PI / 2) * side * 0.7; my = Math.sin(a) * want + Math.sin(a + Math.PI / 2) * side * 0.7;
        e.shootT = (e.shootT ?? 1) - dt;
        if (e.shootT <= 0 && d < 110) { e.shootT = 2.2; this.shots.push({ x: e.x, y: e.y - 4, vx: Math.cos(a) * 100, vy: Math.sin(a) * 100, l: 1.4, dmg: 1, from: 'e', img: 'web', hit: new Set(), slow: true }); sfx.shoot(); }
      } else { mx = Math.cos(e.t * 0.7 + e.wobble) * 0.5; my = Math.sin(e.t * 0.9 + e.wobble) * 0.5; }
    } else if (e.type === 'lizard') {
      if (e.state === 'dash') {
        const bumped = this.move(e, e.cdx * 135 * dt, e.cdy * 135 * dt, false);
        if (this.R() < 0.5) this.parts.push({ x: e.x, y: e.y, vx: -e.cdx * 20, vy: -10, l: 0.3, c: C.sand, g: 20 });
        if (bumped || e.t > 0.45) { e.state = 'idle'; e.t = 0; }
        this.contact(e, 2); return;
      }
      if (target && Math.hypot(target.x - e.x, target.y - e.y) < 90 && e.t > 1.3) { const a = Math.atan2(target.y - e.y, target.x - e.x); e.cdx = Math.cos(a); e.cdy = Math.sin(a); e.face = e.cdx > 0 ? 1 : -1; e.state = 'dash'; e.t = 0; return; }
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a) * 0.4; my = Math.sin(a) * 0.4; }
      else if (Math.sin(e.t * 0.4 + e.wobble) > 0.3) { mx = Math.cos(e.wobble + e.t * 0.2); my = Math.sin(e.wobble + e.t * 0.2); }
    } else if (e.type === 'wolf') {
      // circles you, then lunges
      if (e.state === 'lunge') {
        const bumped = this.move(e, e.cdx * 175 * dt, e.cdy * 175 * dt, false);
        if (this.R() < 0.6) this.parts.push({ x: e.x, y: e.y, vx: -e.cdx * 20, vy: -8, l: 0.3, c: C.wh, g: 20 });
        if (bumped || e.t > 0.38) { e.state = 'idle'; e.t = 0; if (bumped) e.stun = 0.8; }
        this.contact(e, 2); return;
      }
      if (target) {
        const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        if (d < 70 && e.t > 1.6) { e.cdx = Math.cos(a); e.cdy = Math.sin(a); e.face = e.cdx > 0 ? 1 : -1; e.state = 'lunge'; e.t = 0; sfx.charge(); return; }
        const want = d > 55 ? 1 : -0.4, side = e.wobble > 3 ? 1 : -1;
        mx = Math.cos(a) * want + Math.cos(a + Math.PI / 2) * side * 0.8; my = Math.sin(a) * want + Math.sin(a + Math.PI / 2) * side * 0.8;
      } else { mx = Math.cos(e.t * 0.4 + e.wobble) * 0.4; my = Math.sin(e.t * 0.3 + e.wobble) * 0.4; }
    } else if (e.type === 'wisp') {
      e.lift = 10 + Math.sin(e.t * 2 + e.wobble) * 3;
      if (target) {
        const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const want = d > 85 ? 1 : d < 60 ? -1 : 0; mx = Math.cos(a) * want + Math.sin(e.t + e.wobble) * 0.5; my = Math.sin(a) * want + Math.cos(e.t * 0.8) * 0.5;
        e.shootT = (e.shootT ?? 1.5) - dt;
        if (e.shootT <= 0 && d < 120) { e.shootT = 2.4; this.shots.push({ x: e.x, y: e.y - 10, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, l: 1.6, dmg: 1, from: 'e', img: 'frostbolt', hit: new Set(), slow: true }); sfx.shoot(); }
      } else { mx = Math.cos(e.t * 0.6 + e.wobble) * 0.6; my = Math.sin(e.t * 0.8 + e.wobble) * 0.6; const dx = e.hx - e.x, dy = e.hy - e.y; if (Math.hypot(dx, dy) > 70) { const l = Math.hypot(dx, dy); mx = dx / l; my = dy / l; } }
    } else if (e.type === 'imp') {
      e.lift = 9 + Math.sin(e.t * 4 + e.wobble) * 3;
      if (target) {
        const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const want = d > 75 ? 1 : d < 50 ? -1 : 0; mx = Math.cos(a) * want + Math.cos(e.t * 2 + e.wobble) * 0.6; my = Math.sin(a) * want + Math.sin(e.t * 1.7) * 0.6;
        e.shootT = (e.shootT ?? 1.2) - dt;
        if (e.shootT <= 0 && d < 110) { e.shootT = 2.3; this.shots.push({ x: e.x, y: e.y - 10, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, l: 1.5, dmg: 1, from: 'e', img: 'fireball', hit: new Set() }); sfx.shoot(); }
      } else { mx = Math.cos(e.t * 0.8 + e.wobble) * 0.6; my = Math.sin(e.t * 1.1 + e.wobble) * 0.6; const dx = e.hx - e.x, dy = e.hy - e.y; if (Math.hypot(dx, dy) > 60) { const l = Math.hypot(dx, dy); mx = dx / l; my = dy / l; } }
    } else if (e.type === 'beetle') {
      e.lift = 0;
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a); my = Math.sin(a); }
      else { mx = Math.cos(e.t * 0.3 + e.wobble) * 0.4; my = Math.sin(e.t * 0.25 + e.wobble) * 0.4; }
      if (this.R() < 0.02) this.parts.push({ x: e.x, y: e.y - 4, vx: 0, vy: -14, l: 0.6, c: C.org, g: 0 });
    } else if (e.type === 'ghost') {
      // drifts at you, and now and then blinks to your other side
      e.lift = 8 + Math.sin(e.t * 2.5 + e.wobble) * 3;
      if (target) {
        const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a) * 0.8 + Math.sin(e.t * 3) * 0.3; my = Math.sin(a) * 0.8;
        e.blinkT = (e.blinkT ?? 2 + e.wobble % 2) - dt;
        if (e.blinkT <= 0 && Math.hypot(target.x - e.x, target.y - e.y) < 90) {
          e.blinkT = 3.5; const nx = target.x + (target.x - e.x) * 0.6, ny = target.y + (target.y - e.y) * 0.6;
          if (!this.solid(nx, ny, true)) { this.burst(e.x, e.y - 8, 8, ['#c0f0e0', C.wh], 1); e.x = nx; e.y = ny; this.burst(e.x, e.y - 8, 8, ['#c0f0e0', C.wh], 1); }
        }
      } else { mx = Math.cos(e.t * 0.5 + e.wobble) * 0.5; my = Math.sin(e.t * 0.7 + e.wobble) * 0.5; const dx = e.hx - e.x, dy = e.hy - e.y; if (Math.hypot(dx, dy) > 70) { const l = Math.hypot(dx, dy); mx = dx / l; my = dy / l; } }
      for (const p of this.players) if (!p.down && Math.hypot(p.x - e.x, p.y - e.y) < p.r + e.r) { this.hurtPlayer(p, D.dmg, e.x, e.y, true); }
    } else if (e.type === 'treant') {
      e.lift = 0;
      if (target) {
        const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        mx = Math.cos(a) * 0.7; my = Math.sin(a) * 0.7;
        e.shootT = (e.shootT ?? 1.5) - dt;
        if (e.shootT <= 0 && d < 85) { // roots burst up in a line toward you
          e.shootT = 3.2; e.face = dx > 0 ? 1 : -1;
          for (let i = 0; i < 5; i++) this.rings.push({ x: e.x + Math.cos(a) * (12 + i * 14), y: e.y + Math.sin(a) * (12 + i * 14), r: 2, max: 12, speed: 50, col: i % 2 ? '#63c74d' : '#733e39', dmg: 1, hit: new Set(), from: 'e', delay: 0.4 + i * 0.1, ground: true, slow: true });
          e.stun = 0.5; sfx.land();
        }
      } else { mx = Math.cos(e.t * 0.2 + e.wobble) * 0.3; my = Math.sin(e.t * 0.2 + e.wobble) * 0.3; }
    } else if (e.type === 'pebble') {
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); mx = Math.cos(a); my = Math.sin(a); }
      e.lift = Math.abs(Math.sin(e.t * 9)) * 2;
    }
    if (mx || my) {
      e.face = mx > 0.05 ? 1 : mx < -0.05 ? -1 : e.face;
      // stay near home, and frogs stay near water
      const nx = e.x + mx * D.speed * dt, ny = e.y + my * D.speed * dt;
      if (e.type === 'frog' && !this.canStand('frog', nx, ny)) { e.hopT = 0; }
      else this.move(e, mx * D.speed * dt, my * D.speed * dt, fly || swim, fly);
    }
    this.contact(e, D.dmg);
  }
  contact(e, dmg) {
    if (e.elite) dmg = Math.ceil(dmg * 1.5);
    for (const p of this.players) if (!p.down && Math.hypot(p.x - e.x, p.y - e.y) < p.r + e.r - 1 && (e.lift || 0) < 10) {
      if (p.leap && p.lift > 6) continue; // jumping over things is safe
      this.hurtPlayer(p, dmg, e.x, e.y);
    }
  }

  // ---------- the stone golem ----------
  updateGolem(e, dt) {
    const arenaY = 9.6 * T;
    if (e.state === 'sleep') {
      if (this.players.some(p => !p.down && p.y < arenaY && Math.abs(p.x - e.x) < 15 * T)) {
        e.state = 'wake'; e.t = 0; sfx.roar(); this.shake = 6; this.events.push({ type: 'boss', on: true });
        const n = this.players.filter(p => !p.down).length;
        e.maxHp = e.hp = ENEMIES[e.type].hp * (1 + 0.5 * (n - 1));
      }
      return;
    }
    if (e.state === 'final') { e.shakeX = Math.sin(this.t * 30) * 0.5; return; }
    if (this.players.every(p => p.down || p.y > arenaY + 3 * T)) { // everyone left: heal up and nap
      if (e.state !== 'wake') { e.state = 'walk'; e.hp = Math.min(e.maxHp, e.hp + dt * 4); }
    }
    const target = this.nearestPlayer(e);
    e.shakeX = 0;
    if (e.state === 'wake') { e.shakeX = Math.sin(e.t * 40) * 1; if (e.t > 1.3) { e.state = 'walk'; e.t = 0; e.attacks = 0; } return; }
    if (e.state === 'walk') {
      if (target) {
        const a = Math.atan2(target.y - e.y, target.x - e.x);
        this.move(e, Math.cos(a) * 24 * dt, Math.sin(a) * 24 * dt, false);
        e.face = Math.cos(a) > 0 ? 1 : -1;
        if (Math.floor(e.t * 2.4) !== Math.floor((e.t - dt) * 2.4)) { this.shake = Math.max(this.shake, 1); }
      }
      e.y = Math.min(e.y, 8.8 * T);
      this.contact(e, 2);
      if (e.t > 2.2 && target) {
        e.t = 0; e.attacks = (e.attacks || 0) + 1;
        const d = Math.hypot(target.x - e.x, target.y - e.y);
        if (e.hp < e.maxHp * 0.55 && e.attacks % 3 === 0) e.state = 'summon';
        else e.state = d < 75 ? 'windup' : 'throw';
      }
      return;
    }
    if (e.state === 'windup') { e.shakeX = Math.sin(e.t * 50) * 1.2; e.lift = Math.min(6, e.t * 8); if (e.t > 0.85) { e.state = 'slam'; e.t = 0; } return; }
    if (e.state === 'slam') {
      e.lift = 0; sfx.slam(); this.shake = 9; this.flash = 0.35;
      this.rings.push({ x: e.x, y: e.y, r: 8, max: 95, speed: 105, col: C.d2, dmg: 3, hit: new Set(), from: 'e', ground: true });
      this.burst(e.x, e.y, 30, [C.d1, C.d2, C.s2], 2.2, 0.5);
      e.state = 'tired'; e.t = 0; return;
    }
    if (e.state === 'tired') { if (e.t > 1.8) { e.state = 'walk'; e.t = 0; } return; }
    if (e.state === 'throw') {
      e.shakeX = Math.sin(e.t * 30) * 0.6;
      if (e.t > 0.5) {
        for (let i = 0; i < 3 + this.players.length; i++) {
          const p = target || e, ox = i === 0 ? 0 : (this.R() - 0.5) * 70, oy = i === 0 ? 0 : (this.R() - 0.5) * 40;
          this.rocks.push({ sx: e.x, sy: e.y - 40, tx: p.x + ox, ty: Math.min(p.y + oy, 9 * T), t: -i * 0.18, dur: 1.0 });
        }
        sfx.charge(); e.state = 'walk'; e.t = -0.6;
      }
      return;
    }
    if (e.state === 'summon') {
      e.shakeX = Math.sin(e.t * 40);
      if (e.t > 0.8) {
        for (let i = 0; i < 2 + this.players.length; i++) {
          const a = this.R() * 6.28, x = e.x + Math.cos(a) * 26, y = e.y + Math.sin(a) * 14;
          if (this.solid(x, y)) continue;
          const pb = this.makeEnemy('pebble', x, y); pb.maxHp = pb.hp; this.enemies.push(pb);
          this.burst(x, y, 8, [C.s2, C.s3], 1.2);
        }
        e.state = 'walk'; e.t = 0;
      }
    }
  }

  // ---------- the yeti ----------
  updateYeti(e, dt) {
    const arenaY = 9.6 * T;
    if (e.state === 'sleep') {
      if (this.players.some(p => !p.down && p.y < arenaY && Math.abs(p.x - e.x) < 15 * T)) {
        e.state = 'wake'; e.t = 0; sfx.roar(); this.shake = 7; this.events.push({ type: 'boss', on: true });
        const n = this.players.filter(p => !p.down).length;
        e.maxHp = e.hp = ENEMIES.yeti.hp * (1 + 0.5 * (n - 1));
      }
      return;
    }
    if (e.state === 'final') { e.shakeX = Math.sin(this.t * 30) * 0.5; return; }
    const target = this.nearestPlayer(e);
    e.shakeX = 0;
    if (e.state === 'wake') { e.shakeX = Math.sin(e.t * 40); if (e.t > 1.3) { e.state = 'walk'; e.t = 0; e.attacks = 0; } return; }
    if (e.state === 'walk') {
      if (target) { const a = Math.atan2(target.y - e.y, target.x - e.x); this.move(e, Math.cos(a) * 28 * dt, Math.sin(a) * 28 * dt, false); e.face = Math.cos(a) > 0 ? 1 : -1; }
      e.y = Math.min(e.y, 8.8 * T);
      this.contact(e, 3);
      if (e.t > 1.9 && target) {
        e.t = 0; e.attacks = (e.attacks || 0) + 1;
        const d = Math.hypot(target.x - e.x, target.y - e.y);
        if (e.hp < e.maxHp * 0.55 && e.attacks % 3 === 0) e.state = 'summon';
        else e.state = e.attacks % 2 ? 'windup' : d < 70 ? 'throw' : 'charge';
        if (e.state === 'charge') { const a = Math.atan2(target.y - e.y, target.x - e.x); e.cdx = Math.cos(a); e.cdy = Math.sin(a); }
      }
      return;
    }
    if (e.state === 'charge') { // stamps, then runs at you; a wall stops it dizzy
      if (e.t < 0.7) { e.shakeX = Math.sin(e.t * 50) * 1.2; return; }
      const bumped = this.move(e, e.cdx * 190 * dt, e.cdy * 190 * dt, false);
      this.contact(e, 3);
      if (this.R() < 0.7) this.parts.push({ x: e.x + (this.R() - 0.5) * 20, y: e.y, vx: -e.cdx * 30, vy: -15, l: 0.4, c: C.wh, g: 40 });
      if (bumped || e.y > 9 * T) { e.state = 'tired'; e.t = -0.8; this.shake = 8; sfx.slam(); this.burst(e.x, e.y - 20, 20, [C.wh, C.s4], 2); }
      else if (e.t > 1.6) { e.state = 'walk'; e.t = 0; }
      return;
    }
    if (e.state === 'windup') { e.shakeX = Math.sin(e.t * 50) * 1.2; e.lift = Math.min(8, e.t * 10); if (e.t > 0.8) { e.state = 'slam'; e.t = 0; } return; }
    if (e.state === 'slam') { // icicles fall from the cave roof
      e.lift = 0; sfx.slam(); this.shake = 9; this.flash = 0.35;
      this.rings.push({ x: e.x, y: e.y, r: 8, max: 70, speed: 100, col: '#bfe6ff', dmg: 2, hit: new Set(), from: 'e', ground: true });
      for (const p of this.players) if (!p.down) for (let i = 0; i < 3; i++) this.rocks.push({ sx: p.x + (this.R() - 0.5) * 60, sy: p.y - 160, tx: p.x + (this.R() - 0.5) * 60, ty: Math.min(p.y + (this.R() - 0.5) * 40, 9 * T), t: -i * 0.25, dur: 0.9, img: 'icicle' });
      e.state = 'tired'; e.t = 0; return;
    }
    if (e.state === 'tired') { if (e.t > 1.8) { e.state = 'walk'; e.t = 0; } return; }
    if (e.state === 'throw') { // frost breath
      e.shakeX = Math.sin(e.t * 30) * 0.6;
      if (e.t > 0.5 && target) {
        const a0 = Math.atan2(target.y - e.y, target.x - e.x);
        for (let i = 0; i < 7; i++) { const a = a0 + (i / 6 - 0.5) * 1.0; this.shots.push({ x: e.x, y: e.y - 24, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, l: 1.3, dmg: 1, from: 'e', img: 'frostbolt', hit: new Set(), slow: true }); }
        sfx.screech(); e.state = 'walk'; e.t = -0.4;
      }
      return;
    }
    if (e.state === 'summon') {
      e.shakeX = Math.sin(e.t * 40);
      if (e.t > 0.8) {
        for (let i = 0; i < 1 + this.players.length; i++) { const a = this.R() * 6.28, w = this.makeEnemy('wisp', e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 16); w.maxHp = w.hp; w.hx = w.x; w.hy = w.y; this.enemies.push(w); this.burst(w.x, w.y, 8, ['#bfe6ff', C.wh], 1.2); }
        e.state = 'walk'; e.t = 0;
      }
    }
  }

  // ---------- the ember drake ----------
  updateDrake(e, dt) {
    const arenaY = 9.6 * T;
    if (e.state === 'sleep') {
      if (this.players.some(p => !p.down && p.y < arenaY && Math.abs(p.x - e.x) < 15 * T)) {
        e.state = 'wake'; e.t = 0; sfx.roar(); this.shake = 7; this.events.push({ type: 'boss', on: true });
        const n = this.players.filter(p => !p.down).length;
        e.maxHp = e.hp = ENEMIES.drake.hp * (1 + 0.5 * (n - 1));
      }
      return;
    }
    if (e.state === 'final') { e.lift = 0; e.shakeX = Math.sin(this.t * 30) * 0.5; return; }
    const target = this.nearestPlayer(e);
    e.shakeX = 0;
    if (this.R() < 0.3) this.parts.push({ x: e.x + (this.R() - 0.5) * 30, y: e.y - 20 - e.lift, vx: 0, vy: -18, l: 0.6, c: this.R() < 0.5 ? C.org : C.yel, g: 0 });
    if (e.state === 'wake') { e.shakeX = Math.sin(e.t * 40); e.lift = Math.min(10, e.t * 10); if (e.t > 1.3) { e.state = 'walk'; e.t = 0; e.attacks = 0; } return; }
    if (e.state === 'walk') { // hovers after you
      e.lift = 10 + Math.sin(e.t * 3) * 3;
      if (target) { const a = Math.atan2(target.y - 20 - e.y, target.x - e.x); this.move(e, Math.cos(a) * 30 * dt, Math.sin(a) * 30 * dt, true, true); e.face = Math.cos(a) > 0 ? 1 : -1; }
      e.y = Math.min(e.y, 8.8 * T);
      if (e.t > 1.8 && target) {
        e.t = 0; e.attacks = (e.attacks || 0) + 1;
        if (e.hp < e.maxHp * 0.55 && e.attacks % 4 === 0) e.state = 'summon';
        else e.state = ['breath', 'dive', 'rain'][e.attacks % 3];
        if (e.state === 'dive') { e.dx = target.x; e.dy = Math.min(target.y, 9 * T); this.rocks.push({ sx: e.dx, sy: e.dy - 160, tx: e.dx, ty: e.dy, t: 0, dur: 1.15, img: 'fireball' }); }
      }
      return;
    }
    if (e.state === 'breath') { // a cone of fire
      e.shakeX = Math.sin(e.t * 30) * 0.6;
      if (e.t > 0.6 && target) {
        e.face = target.x > e.x ? 1 : -1; const a0 = Math.atan2(target.y - e.y + 22, target.x - e.x - e.face * 26);
        for (let i = 0; i < 7; i++) { const a = a0 + (i / 6 - 0.5) * 0.9; this.shots.push({ x: e.x + e.face * 26, y: e.y - 22, vx: Math.cos(a) * 115, vy: Math.sin(a) * 115, l: 1.3, dmg: 1, from: 'e', img: 'fireball', hit: new Set() }); }
        sfx.screech(); e.state = 'walk'; e.t = -0.3;
      }
      return;
    }
    if (e.state === 'dive') { // flies up, then crashes down where you stood
      if (e.t < 0.9) { e.lift = 10 + e.t * 60; return; }
      e.x += (e.dx - e.x) * Math.min(1, dt * 10); e.y += (e.dy - e.y) * Math.min(1, dt * 10);
      e.lift = Math.max(0, e.lift - dt * 260);
      if (e.lift <= 0) {
        sfx.slam(); this.shake = 9; this.flash = 0.35;
        this.rings.push({ x: e.x, y: e.y, r: 8, max: 80, speed: 110, col: C.org, dmg: 3, hit: new Set(), from: 'e', ground: true });
        this.burst(e.x, e.y, 26, [C.org, C.yel, C.d2], 2.2, 0.5);
        this.contact(e, 3);
        e.state = 'tired'; e.t = -0.4;
      }
      return;
    }
    if (e.state === 'tired') { e.lift = 0; e.shakeX = Math.sin(e.t * 8) * 0.3; if (e.t > 2) { e.state = 'walk'; e.t = 0; } return; }
    if (e.state === 'rain') { // fireballs fall from the cave roof
      e.shakeX = Math.sin(e.t * 40) * 0.8;
      if (e.t > 0.7) {
        for (const p of this.players) if (!p.down) for (let i = 0; i < 3; i++) this.rocks.push({ sx: p.x + (this.R() - 0.5) * 50, sy: p.y - 160, tx: p.x + (this.R() - 0.5) * 60, ty: Math.min(p.y + (this.R() - 0.5) * 40, 9 * T), t: -i * 0.25, dur: 0.9, img: 'fireball' });
        sfx.roar(); e.state = 'walk'; e.t = -0.5;
      }
      return;
    }
    if (e.state === 'summon') {
      e.shakeX = Math.sin(e.t * 40);
      if (e.t > 0.8) {
        for (let i = 0; i < 1 + this.players.length; i++) { const a = this.R() * 6.28, w = this.makeEnemy('imp', e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 16); w.maxHp = w.hp; w.hx = w.x; w.hy = w.y; this.enemies.push(w); this.burst(w.x, w.y, 8, [C.org, C.yel], 1.2); }
        e.state = 'walk'; e.t = 0;
      }
    }
  }

  // ---------- the bog witch ----------
  updateWitch(e, dt) {
    const arenaY = 9.6 * T;
    if (e.state === 'sleep') {
      if (this.players.some(p => !p.down && p.y < arenaY && Math.abs(p.x - e.x) < 15 * T)) {
        e.state = 'wake'; e.t = 0; sfx.roar(); this.shake = 6; this.events.push({ type: 'boss', on: true });
        const n = this.players.filter(p => !p.down).length;
        e.maxHp = e.hp = ENEMIES.witch.hp * (1 + 0.5 * (n - 1));
      }
      return;
    }
    if (e.state === 'final') { e.lift = 0; e.shakeX = Math.sin(this.t * 30) * 0.5; return; }
    const target = this.nearestPlayer(e);
    e.shakeX = 0;
    if (this.R() < 0.2) this.parts.push({ x: e.x + 18, y: e.y - 48 - e.lift, vx: 0, vy: -10, l: 0.6, c: this.R() < 0.5 ? '#63c74d' : '#d8ffb0', g: 0 });
    if (e.state === 'wake') { e.shakeX = Math.sin(e.t * 40); e.lift = Math.min(8, e.t * 8); if (e.t > 1.3) { e.state = 'walk'; e.t = 0; e.attacks = 0; } return; }
    if (e.state === 'walk') { // floats at a distance from you
      e.lift = 8 + Math.sin(e.t * 2.5) * 3;
      if (target) { const dx = target.x - e.x, dy = target.y - e.y, d = Math.hypot(dx, dy), want = d > 80 ? 1 : d < 55 ? -1 : 0.3, a = Math.atan2(dy, dx) + (want < 1 ? 0.9 : 0); this.move(e, Math.cos(a) * 32 * want * dt, Math.sin(a) * 32 * want * dt, true, true); e.face = dx > 0 ? 1 : -1; }
      e.y = Math.min(e.y, 8.8 * T);
      if (e.t > 1.7 && target) {
        e.t = 0; e.attacks = (e.attacks || 0) + 1;
        if (e.hp < e.maxHp * 0.55 && e.attacks % 4 === 0) e.state = 'summon';
        else e.state = ['curse', 'blink', 'pools'][e.attacks % 3];
      }
      return;
    }
    if (e.state === 'curse') { // slow orbs that follow you
      e.shakeX = Math.sin(e.t * 30) * 0.5;
      if (e.t > 0.6 && target) {
        const n = 3 + Math.min(3, this.players.length - 1);
        for (let i = 0; i < n; i++) { const a = Math.atan2(target.y - e.y, target.x - e.x) + (i / Math.max(1, n - 1) - 0.5) * 1.6; this.shots.push({ x: e.x + 18, y: e.y - 40, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, l: 3.2, dmg: 1, from: 'e', img: 'curse', hit: new Set(), slow: true, home: true }); }
        sfx.screech(); e.state = 'walk'; e.t = -0.3;
      }
      return;
    }
    if (e.state === 'blink') { // vanishes and reappears, then rests a moment
      if (e.t > 0.5) {
        this.burst(e.x, e.y - 30, 20, ['#63c74d', '#d8ffb0', C.lil], 1.6);
        for (let k = 0; k < 10; k++) { const nx = e.hx + (this.R() - 0.5) * 220, ny = 4.5 * T + this.R() * 4 * T; if (!this.solid(nx, ny, true)) { e.x = nx; e.y = ny; break; } }
        this.burst(e.x, e.y - 30, 20, ['#63c74d', '#d8ffb0', C.lil], 1.6); sfx.shards();
        this.rings.push({ x: e.x, y: e.y, r: 6, max: 60, speed: 110, col: '#63c74d', dmg: 2, hit: new Set(), from: 'e', ground: true });
        e.state = 'tired'; e.t = 0;
      }
      return;
    }
    if (e.state === 'tired') { e.lift = Math.max(0, e.lift - dt * 30); e.shakeX = Math.sin(e.t * 8) * 0.3; if (e.t > 1.8) { e.state = 'walk'; e.t = 0; } return; }
    if (e.state === 'pools') { // bog bubbles up under everyone
      e.shakeX = Math.sin(e.t * 40) * 0.8;
      if (e.t > 0.5) {
        for (const p of this.players) if (!p.down) for (let i = 0; i < 2; i++) this.rings.push({ x: p.x + (this.R() - 0.5) * 30, y: p.y + (this.R() - 0.5) * 16, r: 2, max: 22, speed: 40, col: '#5a6e46', dmg: 2, hit: new Set(), from: 'e', delay: 0.7 + i * 0.3, ground: true, slow: true });
        sfx.spore(); e.state = 'walk'; e.t = -0.4;
      }
      return;
    }
    if (e.state === 'summon') {
      e.shakeX = Math.sin(e.t * 40);
      if (e.t > 0.8) {
        for (let i = 0; i < 1 + this.players.length; i++) { const a = this.R() * 6.28, w = this.makeEnemy('ghost', e.x + Math.cos(a) * 30, e.y + Math.sin(a) * 16); w.maxHp = w.hp; w.hx = w.x; w.hy = w.y; this.enemies.push(w); this.burst(w.x, w.y, 8, ['#c0f0e0', C.wh], 1.2); }
        e.state = 'walk'; e.t = 0;
      }
    }
  }

  // ---------- projectiles, clouds, rings ----------
  updateShots(dt) {
    for (const s of this.shots) {
      if (s.home) { // curses and hexes chase their target
        let best = null, bd = 150;
        if (s.from === 'p') { for (const e of this.enemies) if (this.alive(e) && !s.hit.has(e)) { const d = Math.hypot(e.x - s.x, e.y - 5 - s.y); if (d < bd) { bd = d; best = { x: e.x, y: e.y - 5 }; } } }
        else { const q = this.nearestPlayer(s, 150); if (q) best = { x: q.x, y: q.y - 5 }; }
        if (best) { const sp = Math.hypot(s.vx, s.vy), a = Math.atan2(best.y - s.y, best.x - s.x); s.vx += (Math.cos(a) * sp - s.vx) * Math.min(1, dt * (s.from === 'p' ? 6 : 1.6)); s.vy += (Math.sin(a) * sp - s.vy) * Math.min(1, dt * (s.from === 'p' ? 6 : 1.6)); }
      }
      s.l -= dt; s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.boom && s.l <= 0) { this.explode(s); continue; }
      if (s.img === 'fireball' && this.R() < 0.5) this.parts.push({ x: s.x, y: s.y, vx: -s.vx * 0.1, vy: -8, l: 0.3, c: this.R() < 0.5 ? C.org : C.yel, g: 0 });
      if (this.solid(s.x, s.y + 4, true) && s.img !== 'shard') { if (s.boom) { this.explode(s); s.l = 0; continue; } s.l = 0; this.burst(s.x, s.y, 5, s.img === 'water' || s.img === 'spit' ? [C.w2, C.wh] : [C.lil], 1); continue; }
      if (s.from === 'p') {
        for (const e of this.enemies) if (this.alive(e) && !s.hit.has(e) && Math.hypot(e.x - s.x, e.y - 5 - s.y) < e.r + 4) {
          if (s.cast && isBoss(e)) { if (s.cast.boss >= (s.cast.cap || 4)) { s.l = 0; break; } s.cast.boss++; }
          s.hit.add(e); this.damage(e, s.dmg, s.vx * 0.4, s.vy * 0.4, s.owner, s.stun, s.src);
          if (s.boom) { s.l = 0; this.explode(s); break; }
          if (!s.pierce) { s.l = 0; this.splash(s.x, s.y + 4, true); break; }
        }
      } else if (s.from === 'e') {
        for (const p of this.players) if (!p.down && Math.hypot(p.x - s.x, p.y - 5 - s.y) < p.r + 3) { this.hurtPlayer(p, s.dmg, s.x - s.vx, s.y - s.vy, s.slow); s.l = 0; if (s.img === 'web') this.burst(s.x, s.y, 6, ['#e8e8f0', C.wh], 0.8); else this.splash(s.x, s.y + 4, true); break; }
      }
    }
    this.shots = this.shots.filter(s => s.l > 0);

    for (const c of this.clouds) {
      c.t -= dt; c.tick -= dt;
      if (c.follow) { c.x = c.follow.x; c.y = c.follow.y - 2; }
      if (c.snow) { for (let i = 0; i < 3; i++) this.parts.push({ x: c.x + (this.R() - 0.5) * c.r * 2, y: c.y - c.r * 0.6 + (this.R() - 0.5) * c.r, vx: 30 + this.R() * 20, vy: 25, l: 0.5, c: this.R() < 0.5 ? C.wh : '#bfe6ff', g: 0 }); }
      if (!c.snow && this.R() < 0.5) this.parts.push({ x: c.x + (this.R() - 0.5) * c.r * 1.6, y: c.y + (this.R() - 0.5) * c.r, vx: 0, vy: -6, l: 0.8, c: this.R() < 0.5 ? '#9a7b4f' : C.g4, g: 0 });
      if (c.tick <= 0 && !c.cosmetic) {
        c.tick = 0.4;
        for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - c.x, (e.y - c.y) * 1.4) < c.r) { this.damage(e, c.dps * 0.4, 0, 0, c.owner, c.stun, c.src); if (!c.snow) e.poison = 2; }
      }
    }
    this.clouds = this.clouds.filter(c => c.t > 0);

    for (const r of this.rings) {
      if (r.delay > 0) { r.delay -= dt; continue; }
      r.r += r.speed * dt;
      if (r.from === 'p' && (r.dmg || r.stun)) {
        for (const e of this.enemies) if (this.alive(e) && !r.hit.has(e) && Math.abs(Math.hypot(e.x - r.x, e.y - r.y) - r.r) < 8) {
          r.hit.add(e); if (r.dmg) this.damage(e, r.dmg, 0, 0, r.owner, r.stun, r.src); if (r.expose && this.mode !== 'client') e.exposed = r.expose; if (r.stun && !isBoss(e) && this.mode !== 'client') e.stun = Math.max(e.stun, r.stun); if (r.burn && this.mode !== 'client') { e.burn = r.burn; e.burner = r.owner; }
        }
      } else if (r.from === 'e') {
        for (const p of this.players) if (!r.hit.has(p) && !p.down && Math.abs(Math.hypot(p.x - r.x, (p.y - r.y) * 1.3) - r.r) < 7) {
          r.hit.add(p);
          if (p.lift < 6) this.hurtPlayer(p, r.dmg, r.x, r.y, r.slow); // jump or fly over the shockwave
        }
      }
    }
    this.rings = this.rings.filter(r => r.r < r.max);

    if (this.mode !== 'client') for (const k of this.rocks) {
      k.t += dt;
      if (k.t >= k.dur && !k.done) {
        k.done = true; sfx.land(); this.shake = Math.max(this.shake, 3);
        this.burst(k.tx, k.ty, 12, [C.s2, C.s3, C.d2], 1.6, 0.4);
        if (k.img === 'fireball') this.burst(k.tx, k.ty - 4, 10, [C.org, C.yel, C.red], 1.4);
        for (const p of this.players) if (!p.down && Math.hypot(p.x - k.tx, p.y - k.ty) < 15) this.hurtPlayer(p, 2, k.tx, k.ty);
      }
    }
    if (this.mode !== 'client') this.rocks = this.rocks.filter(k => !k.done);

    if (this.mode !== 'client') for (const o of this.orbs) {
      o.t += dt; o.x += o.vx * dt; o.y += o.vy * dt; o.vx *= Math.pow(0.05, dt); o.vy *= Math.pow(0.05, dt);
      if (o.t < 0.3) continue;
      const p = this.nearestPlayer(o, 46);
      if (p) {
        const a = Math.atan2(p.y - 5 - o.y, p.x - o.x); o.vx += Math.cos(a) * 500 * dt; o.vy += Math.sin(a) * 500 * dt;
        if (Math.hypot(p.x - o.x, p.y - 5 - o.y) < 8) { o.gone = true; if (p.remote) this.net.send('ess', p.peer, o.v); else { sfx.orb(); this.addEssence(p, o.v); } }
      }
      if (o.t > 14) o.gone = true;
    }
    this.orbs = this.orbs.filter(o => !o.gone);
  }

  explode(s) {
    if (s.done) return; s.done = true;
    sfx.land(); this.shake = Math.max(this.shake, 2);
    this.burst(s.x, s.y, 16, [C.org, C.yel, C.red, C.wh], 1.6);
    this.rings.push({ x: s.x, y: s.y + 4, r: 3, max: s.boom, speed: 160, col: C.org, dmg: 0, hit: new Set(), from: 'x' });
    for (const e of this.enemies) if (this.alive(e) && !s.hit.has(e) && Math.hypot(e.x - s.x, e.y - 5 - s.y) < s.boom + e.r) { this.damage(e, s.dmg * 0.6, (e.x - s.x) * 3, (e.y - s.y) * 3, s.owner, s.boomStun || 0, s.src); }
    if (this.mode !== 'client') for (const e of this.enemies) if (this.alive(e) && Math.hypot(e.x - s.x, e.y - 5 - s.y) < s.boom + e.r) { e.burn = s.burn; e.burner = s.owner; }
  }

  updateGate(dt) {
    const g = this.gate;
    // zone 1: evolve once. Frostfen: defeat 12 of its creatures.
    if (!g.open && (this.zone === 1 ? this.players.some(p => p.stage >= 2) : this.zoneKills >= this.gateNeed())) {
      g.opening = true;
    }
    if (g.opening && !g.open) {
      if (!g.lift) { sfx.gate(); this.events.push({ type: 'toast', text: 'Far to the north, the stone gate rumbles open.' }); }
      g.lift = (g.lift || 0) + dt * 14; this.shake = Math.max(this.shake, 1);
      if (Math.random() < 0.3) this.burst(g.x + (Math.random() - 0.5) * g.w, g.y, 1, [C.s3, C.d2], 0.8);
      if (g.lift >= 26) { g.lift = 26; g.open = true; }
    }
  }

  // ---------- particles and floating text ----------
  burst(x, y, n, cols, spd = 1, grav = 0) {
    for (let i = 0; i < n; i++) { const a = this.R() * 6.28, v = (20 + this.R() * 40) * spd; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 10 * spd, l: 0.3 + this.R() * 0.5, c: cols[i % cols.length], g: grav ? 160 : 0 }); }
  }
  splash(x, y, quiet) { if (!quiet) sfx.splash(); for (let i = 0; i < 6; i++) this.parts.push({ x: x + (this.R() - 0.5) * 8, y, vx: (this.R() - 0.5) * 40, vy: -30 - this.R() * 30, l: 0.45, c: i % 2 ? C.wh : C.w2, g: 160 }); }
  text(x, y, s, col, dur = 1, big = false) { this.texts.push({ x, y, s, col, t: 0, dur, big }); }
  updateFx(dt) {
    for (const q of this.parts) { q.l -= dt; q.vy += (q.g || 0) * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(0.1, dt); if (!q.g) q.vy *= Math.pow(0.1, dt); }
    this.parts = this.parts.filter(q => q.l > 0);
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    for (const s of this.texts) s.t += dt;
    this.texts = this.texts.filter(s => s.t < s.dur);
  }

  // ---------- camera ----------
  focus() {
    const mine = this.localPlayers, ps = mine.filter(p => !p.down);
    const list = ps.length ? ps : mine;
    return { x: list.reduce((a, p) => a + p.x, 0) / list.length, y: list.reduce((a, p) => a + p.y, 0) / list.length };
  }
  snapCamera() { const f = this.focus(); this.cam.x = f.x - VIEW_W / 2; this.cam.y = f.y - VIEW_H / 2; this.clampCam(); }
  clampCam() { this.cam.x = clamp(this.cam.x, 0, this.world.w * T - VIEW_W); this.cam.y = clamp(this.cam.y, 0, this.world.h * T - VIEW_H); }
  updateCamera(dt) {
    const f = this.focus();
    this.cam.x += (f.x + this.kick.x - VIEW_W / 2 - this.cam.x) * Math.min(1, dt * 5);
    this.cam.y += (f.y + this.kick.y - VIEW_H / 2 - this.cam.y) * Math.min(1, dt * 5);
    this.clampCam();
    // two players on one screen: keep both inside the view
    const loc = this.localPlayers;
    if (loc.length > 1) for (const p of loc) {
      p.x = clamp(p.x, this.cam.x + 8, this.cam.x + VIEW_W - 8);
      p.y = clamp(p.y, this.cam.y + 14, this.cam.y + VIEW_H - 4);
    }
  }

  spriteFor(e) { return ENEMY_ART[e.type]; }
}
