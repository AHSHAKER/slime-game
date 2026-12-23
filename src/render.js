// Draws a frame: ground, water, objects and creatures sorted by depth,
// effects, cave lighting, then sharp text on the overlay canvas.

import { C, T, mk, px, BAYER, clamp } from './core.js';
import { renderGround, drawWater, drawObject, FLAT, setTheme } from './worldart.js';
import { drawSlime, PALETTES, EVOLVED, ENEMY_ART, SLOT_COLORS } from './creatureart.js';
import { VIEW_W, VIEW_H } from './game.js';
import { isBoss } from './skills.js';

export class Renderer {
  constructor(game, cv, ov) {
    this.game = game; this.cv = cv; this.g = cv.getContext('2d'); this.ov = ov; this.o = ov.getContext('2d');
    this.rebuild();
    this.light = mk(VIEW_W, VIEW_H); this.lg = this.light.getContext('2d');
    this.dark = 0;
    // soft cloud shadow
    this.cloud = mk(140, 70);
    const cg = this.cloud.getContext('2d'), grd = cg.createRadialGradient(70, 35, 4, 70, 35, 68);
    grd.addColorStop(0, 'rgba(24,20,37,1)'); grd.addColorStop(1, 'rgba(24,20,37,0)');
    cg.fillStyle = grd; cg.save(); cg.scale(1, 0.5); cg.beginPath(); cg.arc(70, 70, 68, 0, 7); cg.fill(); cg.restore();
    // vignette
    this.vig = mk(VIEW_W, VIEW_H);
    const vg = this.vig.getContext('2d'), vgr = vg.createRadialGradient(160, 90, 70, 160, 90, 200);
    vgr.addColorStop(0, 'rgba(24,20,37,0)'); vgr.addColorStop(1, 'rgba(24,20,37,0.42)');
    vg.fillStyle = vgr; vg.fillRect(0, 0, VIEW_W, VIEW_H);
    this.butterflies = [0, 1, 2, 3].map(i => ({ hx: game.world.pois.spawn.x * T + (i - 1.5) * 60, hy: game.world.pois.spawn.y * T + (i % 2 ? 40 : -50), col: [C.yel, C.wh, C.pk, C.lil][i] }));
  }

  // A new zone: new ground picture and the matching object colours.
  rebuild() {
    setTheme(this.game.world.theme || 'green');
    this.ground = renderGround(this.game.world);
    this.frost = this.game.world.theme === 'frost'; this.ember = this.game.world.theme === 'ember'; this.bog = this.game.world.theme === 'bog';
  }

  draw() {
    const G = this.game, g = this.g, t = G.t, W = G.world;
    const sh = G.shake > 0.5 ? G.shake / 3 : 0;
    const camX = Math.round(G.cam.x + (Math.random() - 0.5) * sh), camY = Math.round(G.cam.y + (Math.random() - 0.5) * sh);
    this.camX = camX; this.camY = camY;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.ground, -camX, -camY);
    const x0 = Math.floor(camX / T), y0 = Math.floor(camY / T), x1 = x0 + Math.ceil(VIEW_W / T) + 1, y1 = y0 + Math.ceil(VIEW_H / T) + 1;
    drawWater(g, W, x0, y0, x1, y1, camX, camY, t);

    const inView = (x, y, m = 48) => x > camX - m && x < camX + VIEW_W + m && y > camY - m && y < camY + VIEW_H + m + 30;
    const objs = W.objects.filter(o => inView(o.x, o.y));
    for (const o of objs) if (FLAT.has(o.kind)) drawObject(g, o, o.x - camX, o.y - camY, t, W);

    // slime trails
    for (const d of G.goo) { g.globalAlpha = Math.min(0.55, d.t * 0.4); px(g, d.c, Math.round(d.x - camX) - 1, Math.round(d.y - camY), d.s > 1 ? 3 : 2, 1); px(g, d.c, Math.round(d.x - camX), Math.round(d.y - camY) - 1, 1, 1); }
    g.globalAlpha = 1;
    this.drawGroundFx(camX, camY);

    // depth-sorted things
    const list = [];
    for (const o of objs) if (!FLAT.has(o.kind)) list.push({ y: o.y, f: () => drawObject(g, o, o.x - camX, o.y - camY, t, W) });
    for (const e of G.enemies) if (inView(e.x, e.y) && !e.eatenBy) list.push({ y: e.y, f: () => this.drawEnemy(e, camX, camY) });
    for (const p of G.players) list.push({ y: p.y, f: () => this.drawPlayer(p, camX, camY) });
    for (const s of G.shots) list.push({ y: s.y + 5, f: () => this.drawShot(s, camX, camY) });
    for (const s of G.remoteShots) list.push({ y: s.y + 5, f: () => this.drawShot(s, camX, camY) });
    if (!this.frost && !this.ember && !this.bog) for (const b of this.butterflies) {
      const bx = b.hx + Math.sin(t * 0.6 + b.hx) * 40 + Math.sin(t * 2.1) * 6, by = b.hy + Math.cos(t * 0.45 + b.hy) * 26;
      if (inView(bx, by)) list.push({ y: by + 20, f: () => { const fl = Math.sin(t * 18 + b.hx) > 0; px(g, b.col, Math.round(bx - camX) - (fl ? 2 : 1), Math.round(by - camY), fl ? 2 : 1, 2); px(g, b.col, Math.round(bx - camX) + 1, Math.round(by - camY), fl ? 2 : 1, 2); px(g, C.ink, Math.round(bx - camX), Math.round(by - camY), 1, 2); } });
    }
    list.sort((a, b) => a.y - b.y).forEach(d => d.f());

    // flying boulders on top
    for (const k of G.rocks) if (k.t > 0) {
      const q = Math.min(1, k.t / k.dur), x = k.sx + (k.tx - k.sx) * q, y = k.sy + (k.ty - k.sy) * q - (k.img ? 0 : Math.sin(q * Math.PI) * 60);
      const im = ENEMY_ART[k.img || 'rock'];
      g.drawImage(im, Math.round(x - camX - (im.width >> 1)), Math.round(y - camY - im.height));
    }
    // particles
    for (const q of G.parts) px(g, q.c, Math.round(q.x - camX), Math.round(q.y - camY));

    this.drawAmbient(camX, camY);
    this.drawLighting(camX, camY);
    g.drawImage(this.vig, 0, 0);
    if (G.flash > 0) { g.globalAlpha = Math.min(0.5, G.flash); px(g, C.wh, 0, 0, VIEW_W, VIEW_H); g.globalAlpha = 1; }
    if (this.cursor) this.drawCursor();
    this.drawOverlay(camX, camY);
  }

  // A small pixel reticle where the mouse aims, with a dotted line from your slime.
  drawCursor() {
    const g = this.g, G = this.game, x = Math.round(this.cursor.x), y = Math.round(this.cursor.y), p = G.localPlayers[0], t = G.t;
    if (p && !p.down) {
      const sx = p.x - G.cam.x, sy = p.y - 5 - G.cam.y, d = Math.hypot(x - sx, y - sy), n = Math.min(10, Math.floor(d / 9));
      g.globalAlpha = 0.35; for (let i = 2; i < n; i++) px(g, C.wh, Math.round(sx + (x - sx) * i / n), Math.round(sy + (y - sy) * i / n)); g.globalAlpha = 1;
    }
    const k = Math.floor(t * 4) % 2;
    for (const [dx, dy, w, h] of [[-5 - k, 0, 3, 1], [3 + k, 0, 3, 1], [0, -5 - k, 1, 3], [0, 3 + k, 1, 3]]) { px(g, C.ink, x + dx - 1, y + dy - 1, w + 2, h + 2); }
    for (const [dx, dy, w, h] of [[-5 - k, 0, 3, 1], [3 + k, 0, 3, 1], [0, -5 - k, 1, 3], [0, 3 + k, 1, 3]]) px(g, C.wh, x + dx, y + dy, w, h);
    px(g, C.gold, x, y, 1, 1);
  }

  drawGroundFx(camX, camY) {
    const G = this.game, g = this.g, t = G.t;
    // spore clouds: dithered puffs
    for (const c of G.clouds) {
      const a = Math.min(1, c.t / 0.5), r = Math.round(c.r * (1 - c.t / c.max * 0.15));
      const img = this.cloudSprite(r, Math.floor(t * 4) % 2, c.snow);
      g.globalAlpha = 0.45 * a; g.drawImage(img, Math.round(c.x - camX - r), Math.round(c.y - camY - r)); g.globalAlpha = 1;
    }
    // shockwaves and screech rings
    for (const r of [...G.rings, ...G.remoteRings]) {
      const k = r.r / r.max;
      g.globalAlpha = 1 - k * 0.8; g.strokeStyle = r.col; g.lineWidth = r.ground ? 3 : 1;
      g.beginPath(); g.ellipse(Math.round(r.x - camX), Math.round(r.y - camY), r.r, r.r * (r.ground ? 0.75 : 0.85), 0, 0, 7); g.stroke();
      if (r.ground) { g.strokeStyle = C.ink; g.lineWidth = 1; g.beginPath(); g.ellipse(Math.round(r.x - camX), Math.round(r.y - camY + 1), r.r + 2, r.r * 0.75 + 2, 0, 0, 7); g.stroke(); }
      g.globalAlpha = 1;
    }
    // boulder landing markers
    for (const k of G.rocks) {
      const q = clamp(k.t / k.dur, 0, 1), rr = 4 + q * 10;
      g.globalAlpha = 0.25 + q * 0.4; g.strokeStyle = C.red; g.lineWidth = 1;
      g.beginPath(); g.ellipse(Math.round(k.tx - camX), Math.round(k.ty - camY), rr, rr * 0.6, 0, 0, 7); g.stroke();
      g.fillStyle = C.ink; g.globalAlpha = 0.2 + q * 0.2; g.beginPath(); g.ellipse(Math.round(k.tx - camX), Math.round(k.ty - camY), rr * q, rr * 0.6 * q, 0, 0, 7); g.fill();
      g.globalAlpha = 1;
    }
    // essence orbs
    for (const o of G.orbs) {
      const bob = Math.round(Math.sin(t * 5 + o.x) * 1.5), X = Math.round(o.x - camX), Y = Math.round(o.y - camY + bob);
      g.globalAlpha = 0.3; px(g, C.w2, X - 2, Y - 2, 5, 5); g.globalAlpha = 1;
      g.drawImage(ENEMY_ART.orb, X - 1, Y - 1);
    }
  }

  // A dithered spore puff, made once per size and wobble frame.
  cloudSprite(r, f, snow) {
    this.clouds = this.clouds || new Map();
    const key = r * 4 + f * 2 + (snow ? 1 : 0);
    let c = this.clouds.get(key);
    if (!c) {
      c = mk(r * 2 + 1, r * 2 + 1); const cg = c.getContext('2d');
      for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
        const d = Math.hypot(xx, yy * 1.4) / r; if (d > 1) continue;
        const v = (1 - d) * 16 * 0.55 + Math.sin(xx * 0.4 + f * 1.5) * 2;
        if (v > BAYER[((xx + r) & 3) + ((yy + r) & 3) * 4] + 2) px(cg, snow ? (d < 0.5 ? C.wh : '#8ec5ec') : d < 0.5 ? C.g4 : '#8a7a3a', xx + r, yy + r);
      }
      this.clouds.set(key, c);
    }
    return c;
  }

  drawPlayer(p, camX, camY) {
    const G = this.game, g = this.g, t = G.t;
    if (p.inv > 0 && !p.down && Math.floor(t * 12) % 2 === 0) { p.top = p.y - 18; return; }
    const pal = p.stage === 3 ? EVOLVED[p.slot] : PALETTES[p.slot];
    let inside = null;
    if (p.eating && p.eating.e) { const e = p.eating.e, art = ENEMY_ART[e.type]; inside = { img: art.r[0], s: Math.max(0.15, 1 - p.eating.t / p.eating.dur) * (isBoss(e) ? 0.5 : 0.9) }; }
    const evolving = p.evolving > 0 || p.evolvingVis;
    const r = drawSlime(g, pal, p.x - camX, p.y - camY, {
      t: t + p.id * 1.7, sq: p.sq, lift: p.lift, big: (p.big || 1) * (evolving ? 1 + Math.sin(t * 20) * 0.08 : 1), glow: p.stage === 3 ? 0.9 : evolving ? 1 : 0.5,
      mouth: !!p.eating || p.eatingVis, inside, flash: p.flash > 0 || (evolving && Math.floor(t * 10) % 2 === 0),
      lookX: p.face.x, lookY: p.face.y, parts: p.parts, stage: p.stage, puddle: p.down, hurt: p.inv > 0.7
    });
    p.top = r.top + camY;
    if (p.wet && !p.down) { px(g, G.world.theme === 'ember' ? C.org : C.w2, Math.round(p.x - camX - 7), Math.round(p.y - camY - 1), 14, 1); px(g, C.wh, Math.round(p.x - camX - 4 + Math.sin(t * 6) * 2), Math.round(p.y - camY - 1), 2, 1); }
  }

  drawEnemy(e, camX, camY) {
    const G = this.game, g = this.g, t = G.t, art = ENEMY_ART[e.type];
    let img, frame = Math.floor(t * (e.type === 'bat' ? 9 : isBoss(e) ? 2.4 : 4) + e.wobble) % 2;
    if (e.daze > 0 || e.stun > 0 || (isBoss(e) && e.state !== 'walk')) frame = 0;
    const flip = e.type === 'boar' || e.type === 'lizard' ? e.face > 0 : isBoss(e) ? e.type === 'drake' && e.face < 0 : e.face < 0;
    const set = e.flash > 0 ? (flip ? art.wl : art.wr) : (flip ? art.l : art.r);
    img = set[frame];
    if (isBoss(e) && e.state === 'sleep') img = ENEMY_ART[e.type + 'Sleep'];
    const lift = e.lift || 0, sx = Math.round(e.x - camX + (e.shakeX || 0)), sy = Math.round(e.y - camY);
    const sc = isBoss(e) ? 2 : e.elite ? 1.35 : 1, iw = Math.round(img.width * sc), ih = Math.round(img.height * sc); // the boss is drawn at double size, elders a bit bigger
    g.globalAlpha = 0.3; g.fillStyle = C.ink; g.beginPath(); g.ellipse(sx, sy, iw * 0.38, 2.5 * sc, 0, 0, 7); g.fill(); g.globalAlpha = 1;
    if (e.daze > 0 && !isBoss(e)) { g.save(); g.translate(sx, sy - lift - ih / 2); g.rotate(Math.sin(t * 6) * 0.15); g.drawImage(img, -iw / 2 | 0, -ih / 2 | 0); g.restore(); }
    else {
      if (e.type === 'ghost') { const d = Math.min(...G.localPlayers.map(p => Math.hypot(p.x - e.x, p.y - e.y))); g.globalAlpha = clamp(1.25 - d / 120, 0.25, 0.9); }
      g.drawImage(img, sx - (iw >> 1), sy - ih - Math.round(lift), iw, ih); g.globalAlpha = 1;
    }
    const top = sy - ih - lift;
    e.top = top + camY;
    if (e.elite && !(e.daze > 0)) { // elder: a small gold crown and a glint
      const cy = Math.round(top - (e.hp < e.maxHp ? 8 : 3)); px(g, C.gold, sx - 3, cy, 7, 2); px(g, C.gold, sx - 3, cy - 2, 1, 2); px(g, C.gold, sx, cy - 3, 1, 3); px(g, C.gold, sx + 3, cy - 2, 1, 2);
      if (Math.floor(t * 3 + e.wobble) % 4 === 0) px(g, C.wh, sx + Math.round(Math.sin(t * 5 + e.wobble) * iw * 0.4), Math.round(top + ih * 0.4), 1, 1);
    }
    // states shown above the head
    if (e.daze > 0 || (isBoss(e) && e.state === 'final')) {
      for (let i = 0; i < 3; i++) { const a = t * 4 + i * 2.1; px(g, C.yel, Math.round(sx + Math.cos(a) * 6), Math.round(top - 2 + Math.sin(a) * 2)); }
    }
    if (e.stun > 0) { const a = t * 8; px(g, C.lil, Math.round(sx + Math.cos(a) * 5), Math.round(top - 2)); px(g, C.lil, Math.round(sx - Math.cos(a) * 5), Math.round(top - 2)); }
    if (e.poison > 0) { e.poison -= 1 / 60; if (Math.random() < 0.3) px(g, C.g4, sx + Math.round((Math.random() - 0.5) * 10), Math.round(top + 2)); }
    if (e.state === 'dash' && e.type === 'lizard') px(g, C.yel, sx - 1, Math.round(top - 4), 2, 2);
    if (e.state === 'windup' && e.type === 'boar') { px(g, C.wh, sx - 1, Math.round(top - 6), 2, 4); px(g, C.wh, sx - 1, Math.round(top - 1), 2, 1); }
    if (isBoss(e)) {
      if (e.state === 'sleep' && Math.floor(t * 1.5) % 3 !== 2) { const zz = (t * 8) % 12; px(g, C.s4, sx + 10 + Math.round(zz / 3), Math.round(top - zz), 3, 1); px(g, C.s4, sx + 12 + Math.round(zz / 3), Math.round(top - zz + 1)); px(g, C.s4, sx + 10 + Math.round(zz / 3), Math.round(top - zz + 2), 3, 1); }
      if (e.state === 'tired') { const d = (t * 20) % 8; px(g, C.w2, sx - 10, Math.round(top + 4 + d), 1, 2); px(g, C.w2, sx + 10, Math.round(top + 2 + (d + 4) % 8), 1, 2); }
      if (e.state === 'final' && Math.floor(t * 6) % 2) { g.globalAlpha = 0.5; px(g, C.w2, sx - 6, Math.round(top + 16), 12, 8); g.globalAlpha = 1; }
    } else if (e.hp < e.maxHp && e.daze <= 0) {
      const w = 10, k = clamp(e.hp / e.maxHp, 0, 1);
      px(g, C.ink, sx - w / 2 - 1, Math.round(top - 5), w + 2, 3); px(g, C.s0, sx - w / 2, Math.round(top - 4), w, 1); px(g, k > DZ ? C.g3 : C.gold, sx - w / 2, Math.round(top - 4), Math.round(w * k), 1);
    }
  }

  drawShot(s, camX, camY) {
    const g = this.g, X = Math.round(s.x - camX), Y = Math.round(s.y - camY);
    if (s.img === 'shard') { const dx = Math.cos(s.a), dy = Math.sin(s.a); px(g, C.wh, X, Y); px(g, C.lil, Math.round(X - dx * 1.5), Math.round(Y - dy * 1.5)); px(g, C.vio, Math.round(X - dx * 3), Math.round(Y - dy * 3)); return; }
    g.globalAlpha = 0.3; px(g, C.ink, X - 1, Y + 6, 3, 1); g.globalAlpha = 1;
    const im = ENEMY_ART[s.img];
    if (s.img === 'icelance') { g.save(); g.translate(X, Y); g.rotate(Math.atan2(s.vy, s.vx)); g.drawImage(im, -(im.width >> 1), -(im.height >> 1)); g.restore(); return; }
    g.drawImage(im, X - (im.width >> 1), Y - (im.height >> 1));
  }

  drawAmbient(camX, camY) {
    const G = this.game, g = this.g, t = G.t, f = G.focus(), z = G.zoneOf(f.x, f.y);
    if (z !== 'hollow') {
      // drifting cloud shadows across the land
      g.globalAlpha = 0.1;
      for (let i = 0; i < 4; i++) {
        const wx = ((t * 7 + i * 420) % (G.world.w * T + 300)) - 150, wy = (i * 263 + 120) % (G.world.h * T);
        g.drawImage(this.cloud, Math.round(wx - camX), Math.round(wy - camY));
      }
      g.globalAlpha = 1;
      // falling petals in the meadow, fireflies in the woods
      for (let i = 0; i < 14; i++) {
        const sx = ((i * 53 + t * (10 + i % 4 * 3)) % (VIEW_W + 20)) - 10, sy = ((i * 37 + t * (6 + i % 3 * 2)) % (VIEW_H + 20)) - 10;
        if (this.bog) { g.globalAlpha = 0.25; px(g, '#b8d8b0', Math.round((sx * 1.3 + i * 30) % VIEW_W), Math.round((sy + Math.sin(t * 0.4 + i) * 10 + VIEW_H) % VIEW_H), 6 + i % 4, 1); g.globalAlpha = 1; if (i < 6 && Math.sin(t * 2 + i) > 0.4) px(g, '#d8ffb0', Math.round((i * 71 + Math.sin(t * 0.7 + i) * 20) % VIEW_W), Math.round((i * 29 + Math.cos(t * 0.5 + i) * 15) % VIEW_H)); }
        else if (this.ember) { const ey = (VIEW_H + 10) - ((i * 37 + t * (14 + i % 3 * 5)) % (VIEW_H + 20)); g.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + i); px(g, i % 3 ? C.org : C.yel, Math.round(sx + Math.sin(t * 1.3 + i) * 5), Math.round(ey)); g.globalAlpha = 1; }
        else if (z === 'forest' || z === 'pond') { if (Math.sin(t * 2 + i) > 0.2) { g.globalAlpha = 0.8; px(g, i % 2 ? C.yel : C.g4, Math.round((i * 71 + Math.sin(t * 0.7 + i) * 20) % VIEW_W), Math.round((i * 29 + Math.cos(t * 0.5 + i) * 15) % VIEW_H)); g.globalAlpha = 1; } }
        else if (this.frost) { px(g, C.wh, Math.round(sx + Math.sin(t * 1.5 + i) * 6), Math.round(sy)); px(g, '#d9f0ff', Math.round((sx * 1.7 + 40) % VIEW_W), Math.round((sy * 1.3 + 25) % VIEW_H)); }
        else if (i < 7) px(g, i % 2 ? C.pk : C.wh, Math.round(sx + Math.sin(t * 2 + i) * 4), Math.round(sy));
      }
    } else {
      for (let i = 0; i < 18; i++) { const sx = (i * 67 + Math.sin(t * 0.3 + i) * 30) % VIEW_W, sy = (i * 41 - t * (3 + i % 3)) % VIEW_H; g.globalAlpha = 0.5; px(g, i % 3 ? C.s3 : C.w2, Math.round((sx + VIEW_W) % VIEW_W), Math.round((sy + VIEW_H) % VIEW_H)); g.globalAlpha = 1; }
    }
  }

  drawLighting(camX, camY) {
    const G = this.game, f = G.focus(), want = G.zoneOf(f.x, f.y) === 'hollow' || f.y < 11 * T ? 1 : 0;
    this.dark += (want - this.dark) * 0.05;
    if (this.dark < 0.02) return;
    const lg = this.lg, t = G.t;
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, VIEW_W, VIEW_H);
    lg.fillStyle = `rgba(10,6,22,${0.68 * this.dark})`; lg.fillRect(0, 0, VIEW_W, VIEW_H);
    lg.globalCompositeOperation = 'destination-out';
    const hole = (x, y, r) => { const X = x - camX, Y = y - camY; if (X < -r || Y < -r || X > VIEW_W + r || Y > VIEW_H + r) return; const gr = lg.createRadialGradient(X, Y, 2, X, Y, r); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); lg.fillStyle = gr; lg.beginPath(); lg.arc(X, Y, r, 0, 7); lg.fill(); };
    for (const p of G.players) hole(p.x, p.y - 8, p.stage === 3 ? 80 : 62);
    for (const o of G.world.objects) {
      if (o.kind === 'torch') hole(o.x, o.y - 10, 40 + Math.sin(t * 9 + o.x) * 3);
      else if (o.kind === 'crystal') hole(o.x, o.y - 4, 24);
    }
    if (G.portal) hole(G.portal.x, G.portal.y - 12, 46 + Math.sin(t * 4) * 4);
    if (G.boss && G.boss.state !== 'sleep') hole(G.boss.x, G.boss.y - 24, 34);
    for (const s of G.shots) hole(s.x, s.y, 14);
    // the outside world stays lit
    const outY = 11 * T - camY;
    if (outY < VIEW_H) { const gr = lg.createLinearGradient(0, outY - 20, 0, outY + 24); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)'); lg.fillStyle = gr; lg.fillRect(0, outY - 20, VIEW_W, VIEW_H - outY + 40); }
    this.g.drawImage(this.light, 0, 0);
    // warm torch glow
    this.g.globalCompositeOperation = 'lighter';
    for (const o of G.world.objects) if (o.kind === 'torch') { const X = o.x - camX, Y = o.y - 10 - camY, gr = this.g.createRadialGradient(X, Y, 1, X, Y, 22); gr.addColorStop(0, 'rgba(247,118,34,0.35)'); gr.addColorStop(1, 'rgba(247,118,34,0)'); this.g.fillStyle = gr; this.g.fillRect(X - 22, Y - 22, 44, 44); }
    this.g.globalCompositeOperation = 'source-over';
  }

  // Sharp text drawn at full screen resolution.
  drawOverlay(camX, camY) {
    const G = this.game, o = this.o, s = this.ov.width / VIEW_W;
    o.clearRect(0, 0, this.ov.width, this.ov.height);
    o.textAlign = 'center'; o.textBaseline = 'bottom'; o.lineJoin = 'round';
    const txt = (str, x, y, size, col, alpha = 1) => {
      o.globalAlpha = alpha; o.font = `600 ${Math.round(size * s)}px "Pixelify Sans", monospace`;
      o.lineWidth = Math.max(2, s * 1.1); o.strokeStyle = C.ink; o.strokeText(str, x * s, y * s); o.fillStyle = col; o.fillText(str, x * s, y * s); o.globalAlpha = 1;
    };
    for (const p of G.players) {
      const x = p.x - camX, y = (p.top ?? p.y - 18) - camY - 2;
      if (G.players.length > 1 || p.down) txt(p.name, x, y, 5, SLOT_COLORS[p.slot] || C.wh);
      if (p.down) {
        const help = G.players.length > 1 && G.players.some(q => !q.down);
        txt(help ? (p.revive > 0 ? 'Reviving...' : 'Down! Stand next to me') : 'Reforming...', x, y - 6, 4.5, C.wh);
        if (p.revive > 0) { o.fillStyle = C.ink; o.fillRect((x - 10) * s, (y - 4) * s, 20 * s, 2 * s); o.fillStyle = C.g3; o.fillRect((x - 10) * s, (y - 4) * s, 20 * s * Math.min(1, p.revive / 1.6), 2 * s); }
      }
    }
    // "eat" prompts over dazed enemies near a player
    for (const e of G.enemies) {
      if (!G.edible(e)) continue;
      const near = G.localPlayers.find(p => !p.down && Math.hypot(p.x - e.x, p.y - e.y) < 40);
      if (!near) continue;
      const key = near.id === 0 ? (document.body.classList.contains('touch') ? 'EAT' : 'F') : 'A';
      const bob = Math.sin(G.t * 6) * 1;
      txt(`${key}: eat`, e.x - camX, (e.top ?? e.y - 14) - camY - 5 + bob, 5, C.gold);
    }
    for (const q of G.texts) {
      const k = q.t / q.dur, y = q.y - camY - k * (q.big ? 10 : 14);
      txt(q.s, q.x - camX, y, q.big ? 6.5 : 4.5, q.col, k > 0.75 ? (1 - k) * 4 : 1);
    }
  }
}

const DZ = 0.35;
