// Online co-op. Everyone in a room code shares one small "presence" object
// each: where their slime is, plus a short log of things they did. One page
// is the host: it runs the enemies and the boss and puts a snapshot of them
// in its presence. If the host leaves, the next page takes over from the
// last snapshot, so the game keeps going.
//
// Transport: the claude.ai `room` capability when the page runs there; on its
// own page, direct player-to-player links (rtc.js) when online-config.js names a
// signalling service; otherwise a BroadcastChannel between tabs of one browser (for testing).

import { ENEMIES, isBoss, BOSS_OF_ZONE, LAST_ZONE } from './skills.js';
import { C } from './core.js';
import { sfx } from './audio.js';
import { realtimeSignal, joinMesh } from './rtc.js';
import { ONLINE } from './online-config.js';

const TYPES = ['mushroom', 'boar', 'bat', 'frog', 'pebble', 'golem', 'spider', 'lizard', 'wolf', 'wisp', 'yeti', 'imp', 'beetle', 'drake', 'ghost', 'treant', 'witch'];
const BRANCH_IDS = [null, 'mushroom', 'boar', 'bat', 'frog', 'spider', 'lizard', 'wolf', 'wisp', 'imp', 'beetle', 'ghost', 'treant'];
const STATES = ['idle', 'dazed', 'windup', 'charge', 'sleep', 'wake', 'walk', 'slam', 'tired', 'throw', 'summon', 'final', 'dash', 'lunge', 'charge', 'breath', 'dive', 'rain', 'curse', 'blink', 'pools'];
export const MAX_PLAYERS = 5;
const SEND_EVERY = 1 / 20, LOG_KEEP = 28, PRESENCE_MAX = 3900;

// ---------- transports ----------
let rtcNote = null; // set by the game to show a short note about slow links
export function onRtcNote(f) { rtcNote = f; }
export async function openTransport(timeoutMs = 12000) {
  // On claude.ai the page has window.claude; there, no room means this viewer may not use online play
  // (signed out, or opened only through the public link). Tabs of one browser are only for testing elsewhere.
  const onClaude = !!(window.claude && window.claude.use);
  try {
    if (onClaude) {
      const room = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(() => r(null), timeoutMs))]);
      if (room) return { kind: 'room', join: name => joinRoom(room, name) };
      return { kind: 'denied' };
    }
  } catch { if (onClaude) return { kind: 'denied' }; }
  // its own page: players connect directly, a Supabase Realtime channel only introduces them.
  // ?signal=ws://localhost:... is accepted for local tests only.
  let url = ONLINE.signalUrl;
  try { const q = new URLSearchParams(location.search).get('signal'); if (q && /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(q)) url = q; } catch { /* no params */ }
  if (url && 'RTCPeerConnection' in window && 'WebSocket' in window) {
    return { kind: 'rtc', join: name => joinMesh(realtimeSignal(url, name), { iceServers: ONLINE.iceServers, onNote: text => rtcNote && rtcNote(text) }) };
  }
  if ('BroadcastChannel' in window) return { kind: 'tabs', join: name => joinTabs(name) };
  return null;
}

async function joinRoom(room, name) {
  // a named room per code; if this viewer can't open one, share the main room (presence carries the code)
  let r;
  try { r = await room.join(name); } catch { r = room; }
  let dead = false;
  r.onConnection(() => {}, () => { dead = true; });
  return {
    presence: p => r.presence(p).catch(() => {}),
    peers: () => r.peers().map(p => ({ peer: p.peer, me: p.isMe && p.sameTab, pres: p.presence || {} })),
    connected: () => !dead && r.connected(),
    leave: () => { if (r !== room) r.leave().catch(() => {}); else r.presence({ v: null, p: null, s: null, ev: null }).catch(() => {}); }
  };
}

function joinTabs(name) {
  const id = 't' + Math.random().toString(36).slice(2, 10), ch = new BroadcastChannel('slime-' + name);
  let mine = {}, dirty = false, lastSend = 0;
  const others = new Map();
  ch.onmessage = e => {
    const m = e.data; if (!m || m.id === id) return;
    if (m.bye) { others.delete(m.id); return; }
    others.set(m.id, { pres: m.pres, at: Date.now() });
    if (m.hello) send();
  };
  const send = () => { ch.postMessage({ id, pres: mine }); dirty = false; lastSend = Date.now(); };
  const timer = setInterval(() => {
    const now = Date.now();
    if (dirty && now - lastSend > 40 || now - lastSend > 1000) send();
    for (const [k, v] of others) if (now - v.at > 4000) others.delete(k);
  }, 20);
  ch.postMessage({ id, pres: {}, hello: true });
  addEventListener('pagehide', () => ch.postMessage({ id, bye: true }));
  return Promise.resolve({
    presence: p => { Object.assign(mine, p); dirty = true; },
    peers: () => [{ peer: id, me: true, pres: mine }, ...[...others].map(([peer, v]) => ({ peer, me: false, pres: v.pres }))],
    connected: () => true,
    leave: () => { clearInterval(timer); ch.postMessage({ id, bye: true }); ch.close(); }
  });
}

export function makeCode() {
  const A = 'ACDEFHJKLMNPQRTUVWXY3479'; // no look-alikes: S/5, Z/2, B/8, G/6, O/0, I/1 (old codes still join)
  return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
}

// ---------- the co-op session ----------
export class Net {
  constructor(game, transport, code, isHost, name) {
    this.g = game; this.tr = transport; this.code = code; this.name = name;
    this.isHost = isHost; this.seq = 0; this.out = []; this.lastSeq = new Map();
    this.sendT = 0; this.hostGone = 0; this.gone = new Map(); this.knownPeers = new Set();
    this.room = null; this.me = null; this.status = 'connecting'; this.prevBoss = null; this.prevGate = 0; this.snapIds = new Set();
  }
  async start() {
    this.room = await this.tr.join('slime-' + this.code.toLowerCase());
    this.age = 0; // seconds since this page joined
    this.g.mode = this.isHost ? 'host' : 'client';
    if (!this.isHost) { this.g.enemies = []; this.g.orbs = []; this.g.boss = null; }
    this.g.net = this;
    this.status = 'online';
  }
  send(kind, ...args) { this.out.push([++this.seq, kind, ...args]); if (this.out.length > LOG_KEEP) this.out.shift(); }

  slotFor(peers) {
    const taken = new Set(peers.filter(p => !p.me && p.pres.v === 1).map(p => p.pres.c));
    for (let i = 0; i < MAX_PLAYERS; i++) if (!taken.has(i)) return i;
    return -1;
  }

  tick(dt) {
    if (!this.room) return;
    const g = this.g, peers = this.room.peers(), mine = peers.find(p => p.me);
    this.me = mine ? mine.peer : this.me;
    const others = peers.filter(p => !p.me && p.pres && p.pres.v === 1 && p.pres.cd === this.code);

    // the colour slot: keep ours unless someone earlier has it
    const local = g.localPlayers[0];
    if (local && this.mySlot === undefined) { this.mySlot = this.slotFor(peers); if (this.mySlot < 0) { this.status = 'full'; this.mySlot = 0; } local.slot = this.mySlot; local.x = g.shrine.x + (this.mySlot - 2) * 14; local.y = g.shrine.y + 18; }

    // other players come, move and go
    const seen = new Set();
    for (const o of others) {
      seen.add(o.peer); this.gone.delete(o.peer);
      let p = g.players.find(q => q.peer === o.peer);
      if (!p) { p = g.addRemote(o.peer, String(o.pres.n || 'Slime').slice(0, 14), o.pres.c | 0); if (this.knownPeers.has(o.peer)) p.fresh = true; else g.events.push({ type: 'toast', text: `${p.name} joined the room.` }); this.knownPeers.add(o.peer); }
      this.readPlayer(p, o.pres);
    }
    for (const p of g.players.filter(q => q.remote && !seen.has(q.peer))) {
      const t = (this.gone.get(p.peer) || 0) + dt; this.gone.set(p.peer, t);
      if (t > 3) { g.removeRemote(p.peer); this.gone.delete(p.peer); g.events.push({ type: 'toast', text: `${p.name} left the room.` }); }
    }

    // who is host? Keep the one who says so; if it vanishes, the lowest peer label takes over
    const hosts = others.filter(o => o.pres.h === 1);
    if (this.isHost && hosts.some(h => h.peer < this.me)) this.demote();
    if (!this.isHost) {
      this.age = (this.age || 0) + dt;
      if (hosts.length) this.hostGone = 0; else this.hostGone += dt;
      // a page that just joined waits a little longer: the host may still be connecting to it
      if (this.hostGone > 3.5 && this.age > 9 && others.every(o => this.me < o.peer)) this.promote();
    }

    // read everyone's event logs
    for (const o of others) {
      const log = Array.isArray(o.pres.ev) ? o.pres.ev : [], last = this.lastSeq.get(o.peer) || 0;
      let top = last;
      for (const ev of log) {
        if (!Array.isArray(ev) || typeof ev[0] !== 'number' || ev[0] <= last) continue;
        top = Math.max(top, ev[0]);
        if (last === 0 && !this.lastSeq.has(o.peer)) continue; // first look at a peer: skip its old history
        this.handle(o, ev);
      }
      this.lastSeq.set(o.peer, top);
    }

    if (!this.isHost) { const h = hosts[0]; if (h && h.pres.s) this.applySnapshot(h.pres.s); }

    this.sendT -= dt;
    if (this.sendT <= 0) { this.sendT = SEND_EVERY; this.publish(); }
  }

  readPlayer(p, pr) {
    const a = Array.isArray(pr.p) ? pr.p : [];
    const num = (v, d = 0) => Number.isFinite(v) ? v : d;
    p.tx = num(a[0], p.tx); p.ty = num(a[1], p.ty); p.lift = num(a[2]); p.sq = num(a[3]) / 100;
    p.face = { x: num(a[4]) / 100, y: num(a[5], 100) / 100 }; p.stage = Math.min(3, Math.max(1, num(a[6], 1)));
    p.hp = num(a[7], 8); p.maxHp = num(a[8], 8); p.down = a[9] === 1; p.flash = a[10] === 1 ? 0.05 : 0;
    const b = num(a[11]); p.branch = BRANCH_IDS[num(a[14])] || null;
    p.parts = { horns: !!(b & 1), wings: !!(b & 2), cap: !!(b & 4), fin: !!(b & 8), crystals: !!(b & 16), tail: !!(b & 32), eyes: !!(b & 64), ears: !!(b & 128), frost: !!(b & 256), flame: !!(b & 512), shell: !!(b & 1024), guard: !!(b & 2048), sprout: !!(b & 4096), hat: !!(b & 8192), branch: p.branch };
    p.eatingVis = a[12] === 1; p.evolvingVis = a[13] === 1; p.slot = pr.c | 0;
    p.name = String(pr.n || p.name).slice(0, 14);
  }

  handle(o, ev) {
    const g = this.g, kind = ev[1], from = g.players.find(p => p.peer === o.peer), me = g.localPlayers[0];
    if (kind === 'cast' && from) { g.cosmeticCast(from, ev[2], ev[3], ev[4], ev[5] / 100, ev[6] / 100, ev[7] | 0); return; }
    if (this.isHost) {
      if (kind === 'hit') { const e = g.enemies.find(x => x.id === ev[2]); if (e) g.damage(e, Math.min(60, +ev[3] || 0), +ev[4] || 0, +ev[5] || 0, from, +ev[6] || 0, typeof ev[7] === 'string' ? ev[7].slice(0, 12) : ''); }
      else if (kind === 'eat' && from) g.remoteEat(from, ev[2]);
      else if (kind === 'chest') { g.openChest(); this.send('chest'); }
      else if (kind === 'portal' && g.portal) g.enterPortal(from);
      return;
    }
    // from the host
    if (o.pres.h !== 1 || !me) return;
    if (kind === 'hurt' && ev[2] === this.me) g.hurtPlayer(me, Math.min(6, +ev[3] || 1), +ev[4] || me.x, +ev[5] || me.y, ev[6] === 1);
    else if (kind === 'grant' && ev[2] === this.me && me.eating && me.eating.e.id === ev[3]) me.eating.granted = true;
    else if (kind === 'deny' && ev[2] === this.me && me.eating && me.eating.e.id === ev[3]) me.eating.denied = true;
    else if (kind === 'ess' && ev[2] === this.me) { sfx.orb(); g.addEssence(me, Math.min(30, +ev[3] || 0)); }
    else if (kind === 'chest') g.openChest();
    else if (kind === 'win') g.winZone(me);
  }

  publish() {
    const g = this.g, p = g.localPlayers[0];
    if (!p) return;
    const parts = g.partsFor(p), bits = (parts.horns ? 1 : 0) | (parts.wings ? 2 : 0) | (parts.cap ? 4 : 0) | (parts.fin ? 8 : 0) | (parts.crystals ? 16 : 0) | (parts.tail ? 32 : 0) | (parts.eyes ? 64 : 0) | (parts.ears ? 128 : 0) | (parts.frost ? 256 : 0) | (parts.flame ? 512 : 0) | (parts.shell ? 1024 : 0) | (parts.guard ? 2048 : 0) | (parts.sprout ? 4096 : 0) | (parts.hat ? 8192 : 0);
    const pres = {
      v: 1, cd: this.code, h: this.isHost ? 1 : 0, n: this.name, c: this.mySlot | 0,
      p: [Math.round(p.x), Math.round(p.y), Math.round(p.lift), Math.round(p.sq * 100), Math.round(p.face.x * 100), Math.round(p.face.y * 100), p.stage, p.hp, p.maxHp,
        p.down ? 1 : 0, p.inv > 0 && Math.floor(g.t * 12) % 2 ? 1 : 0, bits, p.eating ? 1 : 0, p.evolving > 0 ? 1 : 0, Math.max(0, BRANCH_IDS.indexOf(p.branch))],
      ev: this.out
    };
    if (this.isHost) {
      pres.s = this.snapshot();
      let size = JSON.stringify(pres).length;
      while (size > PRESENCE_MAX && pres.s.e.length > 4) { pres.s.e.length = Math.floor(pres.s.e.length * 0.75); size = JSON.stringify(pres).length; }
    } else pres.s = null;
    this.room.presence(pres);
  }

  // What clients need to draw the shared world. Only enemies near someone.
  snapshot() {
    const g = this.g, R = v => Math.round(v);
    const near = (x, y, r) => g.players.some(p => Math.hypot(p.x - x, p.y - y) < r);
    const list = g.enemies.filter(e => !e.dead && (isBoss(e) || near(e.x, e.y, 240)));
    list.sort((a, b) => (isBoss(a) ? -1 : isBoss(b) ? 1 : 0));
    const e = list.slice(0, 36).map(x => [x.id, TYPES.indexOf(x.type), R(x.x), R(x.y), x.face > 0 ? 1 : 0, Math.max(1, R(x.hp / x.maxHp * 100)),
      (x.daze > 0 ? 1 : 0) | (x.stun > 0 ? 2 : 0) | (x.flash > 0 ? 4 : 0) | (x.poison > 0 ? 8 : 0) | (x.elite ? 16 : 0), R(x.lift || 0), Math.max(0, STATES.indexOf(x.state)), R(x.shakeX || 0)]);
    return {
      e, gt: [g.gate.open ? 1 : 0, R(g.gate.lift || 0)],
      o: g.orbs.filter(o => near(o.x, o.y, 220)).slice(0, 14).map(o => [R(o.x), R(o.y)]),
      k: g.rocks.slice(0, 10).map(k => [R(k.sx), R(k.sy), R(k.tx), R(k.ty), R(k.t * 100), R(k.dur * 100), k.img === 'icicle' ? 1 : k.img === 'fireball' ? 2 : 0]),
      r: g.rings.filter(r => r.from === 'e').slice(0, 4).map(r => [R(r.x), R(r.y), R(r.r), R(r.max), R(r.speed)]),
      q: g.shots.filter(s => s.from === 'e').slice(0, 14).map(s => [R(s.x), R(s.y), R(s.vx), R(s.vy), s.img === 'web' ? 1 : s.img === 'frostbolt' ? 2 : s.img === 'fireball' ? 3 : s.img === 'curse' ? 4 : 0]),
      ch: g.world.objects.find(o => o.kind === 'chest').opened ? 1 : 0, w: g.won ? 1 : 0, z: g.zone
    };
  }

  applySnapshot(s) {
    const g = this.g;
    if (!s || !Array.isArray(s.e)) return;
    if (Number.isInteger(s.z) && s.z !== g.zone && s.z >= 1 && s.z <= LAST_ZONE) { g.loadZone(s.z); this.snapIds = new Set(); this.prevBoss = null; this.prevGate = 0; return; }
    const ids = new Set();
    for (const a of s.e) {
      if (!Array.isArray(a)) continue;
      const [id, ti, x, y, face, pct, fl, lift, si, shx] = a, type = TYPES[ti];
      if (!type) continue;
      ids.add(id);
      let e = g.enemies.find(q => q.id === id);
      if (!e) { e = g.makeEnemy(type, x, y); e.id = id; if (fl & 16) g.makeElite(e); e.maxHp = e.hp; g.enemies.push(e); }
      if (e.eatenBy) continue;
      e.tx = x; e.ty = y; e.face = face ? 1 : -1;
      
      e.hp = e.maxHp * pct / 100; e.daze = fl & 1 ? 1 : 0; e.stun = fl & 2 ? 1 : 0; e.poison = fl & 8 ? 0.3 : 0;
      if (fl & 4) e.flash = Math.max(e.flash, 0.05);
      e.lift = lift; e.state = STATES[si] || 'idle'; e.shakeX = shx || 0;
      if (isBoss(e)) { g.boss = e; this.bossEvents(e); }
    }
    // gone from the host's list: killed, eaten, or just far away
    for (const e of g.enemies) if (!ids.has(e.id) && !e.eatenBy) {
      const close = g.localPlayers.some(p => Math.hypot(p.x - e.x, p.y - e.y) < 200);
      if (close && this.snapIds.has(e.id)) g.burst(e.x, e.y - 5, 12, [C.wh, C.s3, C.gold], 1.4);
      e.gone = true;
    }
    g.enemies = g.enemies.filter(e => !e.gone);
    this.snapIds = ids;
    // the rest of the shared world
    if (Array.isArray(s.gt)) {
      if (s.gt[1] > 0 && !this.prevGate && !g.gate.open) { sfx.gate(); g.events.push({ type: 'toast', text: 'Far to the north, the stone gate rumbles open.' }); }
      this.prevGate = s.gt[1]; g.gate.open = s.gt[0] === 1; g.gate.lift = s.gt[1];
      if (g.gate.lift > 0 && g.gate.lift < 26) g.shake = Math.max(g.shake, 1);
    }
    g.orbs = (s.o || []).map(([x, y]) => ({ x, y, vx: 0, vy: 0, v: 3, t: 1 }));
    g.rocks = (s.k || []).map(([sx, sy, tx, ty, t, dur, ic]) => ({ sx, sy, tx, ty, t: t / 100, dur: dur / 100, img: [null, 'icicle', 'fireball'][ic] || null }));
    g.remoteRings = (s.r || []).map(([x, y, r, max]) => ({ x, y, r, max, col: C.d2, ground: true }));
    g.remoteShots = (s.q || []).map(([x, y, vx, vy, w]) => ({ x, y, vx, vy, img: ['spit', 'web', 'frostbolt', 'fireball', 'curse'][w] || 'spit' }));
    if (s.ch === 1) g.openChest();
  }

  // Sounds and banners when the boss changes what it's doing.
  bossEvents(e) {
    const g = this.g, prev = this.prevBoss;
    if (prev !== e.state) {
      if (e.state === 'wake') { sfx.roar(); g.shake = 6; g.events.push({ type: 'boss', on: true }); }
      if (e.state === 'tired') { sfx.slam(); g.shake = 9; }
      if (e.state === 'final') g.events.push({ type: 'toast', text: e.type === 'yeti' ? 'The yeti is worn out. Get close and eat it!' : 'The golem is broken. Get close and eat its core!' });
      if (prev === null && e.state !== 'sleep') g.events.push({ type: 'boss', on: true });
      this.prevBoss = e.state;
    }
  }

  // The host left: carry on as host from the last snapshot.
  promote() {
    const g = this.g;
    this.isHost = true; g.mode = 'host'; this.hostGone = 0;
    g.nextId = Math.max(g.nextId, ...g.enemies.map(e => e.id)) + 1000;
    for (const e of g.enemies) { e.x = e.tx ?? e.x; e.y = e.ty ?? e.y; e.hx = e.x; e.hy = e.y; e.zone = g.zoneOf(e.x, e.y); e.t = 0; if (e.state === 'dazed') e.daze = 3; }
    if (!g.boss && !g.won) { g.boss = g.makeEnemy(BOSS_OF_ZONE[g.zone], g.world.pois.arena.x * 16 + 8, g.world.pois.arena.y * 16 + 4); g.boss.state = 'sleep'; g.enemies.push(g.boss); }
    g.boss.maxHp = g.boss.maxHp || g.boss.hp;
    g.rocks = []; g.remoteRings = []; g.remoteShots = [];
    for (const e of g.enemies) if (!e.maxHp) e.maxHp = e.hp;
    g.populate(false);
    g.events.push({ type: 'toast', text: 'The host left. You are hosting the room now.' });
  }
  demote() {
    this.isHost = false; this.g.mode = 'client';
    this.g.events.push({ type: 'toast', text: 'Another page is hosting this room.' });
  }
  leave() { if (this.room) this.room.leave(); }
}
