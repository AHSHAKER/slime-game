// The on-screen panels: hearts, evolution bar, skill bar, minimap, banners.

import { C, T, mk } from './core.js';
import { TILE } from './worldgen.js';
import { SKILLS, EVOLVE_AT, stageName, BAR_SIZE, LAST_ZONE, SKILL_ORDER, FUSIONS, FUSION_ORDER, CORE_ORDER, BRANCHES } from './skills.js';
import { drawSlime, PALETTES, EVOLVED, skillIcons, SLOT_COLORS } from './creatureart.js';
import { ZONE_NAMES, ZONE_NAMES_2, ZONE_NAMES_3, ZONE_NAMES_4 } from './worldgen.js';
import { ENEMIES } from './skills.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

export class Hud {
  constructor(game) {
    this.game = game;
    this.icons = skillIcons();
    this.panels = [];
    this.bannerT = 0; this.toastT = 0;
    this.buildMini();
    this.makePanel(0);
  }

  makePanel(i) {
    const el = $('#hud' + i);
    el.hidden = false;
    el.innerHTML = `<div class="top"><canvas width="28" height="28"></canvas><div><b class="nm"></b><div class="hearts"></div><div class="evo" title="Essence"><i></i></div></div></div><div class="skills"></div><div class="tip"></div>`;
    const p = { el, face: el.querySelector('canvas').getContext('2d'), nm: el.querySelector('.nm'), hearts: el.querySelector('.hearts'), evo: el.querySelector('.evo i'), skills: el.querySelector('.skills'), tip: el.querySelector('.tip'), sig: '' };
    this.panels[i] = p;
    if (i === 1) $('#join').hidden = true;
    this.refresh();
  }

  refresh() {
    const G = this.game;
    this.game.localPlayers.forEach((pl, i) => {
      const P = this.panels[i]; if (!P) return;
      P.nm.innerHTML = `${esc(pl.name)} <small>· ${stageName(pl)}</small>${(pl.coreOn || []).map(c => `<img class="core" alt="" title="${c} core" src="${this.icons['core_' + c]}">`).join('')}`;
      const hearts = [];
      for (let k = 0; k < pl.maxHp; k += 2) hearts.push(pl.hp >= k + 2 ? 'heart' : pl.hp === k + 1 ? 'half' : 'empty');
      const hs = hearts.join();
      if (P.hs !== hs) { P.hs = hs; P.hearts.innerHTML = hearts.map(h => `<img alt="" src="${this.icons[h]}">`).join(''); }
      P.evo.style.width = (pl.stage === 1 ? pl.essence / EVOLVE_AT * 100 : 100) + '%';
      P.evo.parentElement.classList.toggle('full', pl.stage > 1);
      const keys = i === 0 ? (document.body.classList.contains('touch') ? [] : ['Q', 'E', 'R']) : ['X', 'Y', 'B'], bar = G.barOf(pl);
      const sig = bar.join() + '|' + pl.skills.length + '|' + pl.sel + '|' + bar.map(k => pl.lv[k]).join();
      if (sig !== P.sig) {
        P.sig = sig;
        let html = '';
        for (let k = 0; k < BAR_SIZE; k++) {
          const id = bar[k];
          html += id ? `<div class="slot${k === pl.sel ? ' sel' : ''}" data-k="${id}" title="${SKILLS[id].name}: ${SKILLS[id].desc}"><kbd>${keys[k] || ''}</kbd><img alt="" src="${this.icons[id]}"><i class="pips">${'<b></b>'.repeat(Math.min(5, pl.lv[id] || 1))}</i><span class="cd"></span></div>`
            : `<div class="slot empty"><img alt="" src="${this.icons.lock}"></div>`;
        }
        if (i === 0) html += `<div class="page book" title="Skill book (Tab or B): pick which skills go on your bar"><kbd>Tab</kbd>${this.icons.book ? `<img alt="" src="${this.icons.book}">` : 'Book'}${pl.skills.length > bar.length ? `<b>${pl.skills.length - bar.length}</b>` : ''}</div>`;
        P.skills.innerHTML = html;
        // phones: the same bar as big buttons by your thumb
        if (i === 0) { const tb = document.querySelector('#tBar'); if (tb) tb.innerHTML = bar.map((id, k) => `<button data-i="${k}" data-k="${id}" class="s${k}" aria-label="${SKILLS[id].name}, level ${pl.lv[id] || 1}"><img alt="" src="${this.icons[id]}"><i class="pips">${'<b></b>'.repeat(Math.min(5, pl.lv[id] || 1))}</i></button>`).join(''); }
        const cur = bar[pl.sel];
        P.tip.textContent = cur ? `${SKILLS[cur].name} (${SKILLS[cur].role || 'skill'}): ${SKILLS[cur].desc}` : '';
      }
    });
  }

  tick(dt) {
    const G = this.game;
    this.questT = (this.questT || 0) - dt;
    if (this.questT <= 0) { this.questT = 0.4; const q = $('#quest'), txt = G.objective(G.localPlayers[0]); if (q.dataset.t !== txt) { q.dataset.t = txt; q.querySelector('span').textContent = txt; } q.hidden = false; }
    G.localPlayers.forEach((pl, i) => {
      const P = this.panels[i]; if (!P) return;
      (i === 0 ? document : P.skills).querySelectorAll(i === 0 ? '#hud0 .slot[data-k]' : '.slot[data-k]').forEach(s => { const k = s.dataset.k, f = Math.min(1, (pl.cd[k] || 0) / ((pl.cdMax || {})[k] || SKILLS[k].cd)); s.style.setProperty('--cd', f.toFixed(3)); s.classList.toggle('ready', f <= 0); });
      // phone buttons: a clock-hand sweep shows the time left, and the button lights up when ready
      if (i === 0) document.querySelectorAll('#tBar [data-k]').forEach(s => { const k = s.dataset.k, f = Math.min(1, (pl.cd[k] || 0) / ((pl.cdMax || {})[k] || SKILLS[k].cd)); s.style.setProperty('--cd', f.toFixed(3)); s.classList.toggle('ready', f <= 0); });
      if (Math.floor(G.t * 12) === P.faceT) return; P.faceT = Math.floor(G.t * 12);
      P.face.clearRect(0, 0, 28, 28);
      drawSlime(P.face, pl.stage === 3 ? EVOLVED[pl.slot] : PALETTES[pl.slot], 14, 25, { t: G.t, sq: Math.sin(G.t * 3) * 0.06, glow: 0.3, stage: Math.min(pl.stage, 2), parts: pl.parts, puddle: pl.down });
    });
    this.partyT = (this.partyT || 0) - dt;
    if (this.partyT <= 0 && G.net) { this.partyT = 0.25; this.drawParty(); }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('#banner').classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('#toast').classList.remove('on'); }
    this.miniT = (this.miniT || 0) - dt;
    if (this.miniT <= 0) { this.miniT = 0.2; this.drawMini(); }
    if (G.boss && $('#boss').dataset.on === '1') {
      const near = !G.won && G.players.some(p => p.y < 13 * T && Math.abs(p.x - G.boss.x) < 18 * T);
      $('#boss').hidden = !near;
      $('#boss i').style.width = Math.max(0, G.boss.hp / G.boss.maxHp * 100) + '%';
    }
  }

  handle(ev) {
    if (ev.type === 'hud') return this.refresh();
    if (ev.type === 'join') { if (ev.p.id === 1) this.makePanel(1); return; }
    if (ev.type === 'zone') return this.banner(...([ZONE_NAMES, ZONE_NAMES_2, ZONE_NAMES_3, ZONE_NAMES_4][this.game.zone - 1] || ZONE_NAMES)[ev.zone]);
    if (ev.type === 'newZone') { this.buildMini(); $('#boss').hidden = true; $('#boss').dataset.on = ''; $('#win').hidden = true; return; }
    if (ev.type === 'toast') return this.toast(ev.text);
    if (ev.type === 'newSkill') {
      this.refresh();
      const slot = this.panels[ev.p.id]?.skills.querySelector(`[data-k="${ev.skill}"]`);
      if (slot) { slot.classList.remove('new'); void slot.offsetWidth; slot.classList.add('new'); }
      this.toast(`${ev.p.name} stole ${SKILLS[ev.skill].name}! ${SKILLS[ev.skill].desc}.`);
      return;
    }
    if (ev.type === 'evolve') { this.refresh(); return this.banner(`${ev.p.name} evolved!`, ev.perk ? `${ev.name}: ${ev.perk}` : `Now a ${ev.name.toLowerCase()}. More hearts and stronger skills`); }
    if (ev.type === 'down') { this.refresh(); if (this.game.players.length > 1) this.toast(`${ev.p.name} is down. Stand next to them to revive.`); return; }
    if (ev.type === 'boss') { const b = ENEMIES[this.game.boss ? this.game.boss.type : 'golem']; $('#boss b').textContent = b.name; $('#boss').hidden = false; $('#boss').dataset.on = '1'; return this.banner(b.name, b.tip); }
    if (ev.type === 'win' && ev.zone >= LAST_ZONE) { $('#boss').hidden = true; this.victory(); return; }
    if (ev.type === 'win') {
      $('#boss').hidden = true; $('#win').hidden = false;
      $('#winText').textContent = ['The golem\'s core made you a crystal slime, and a portal opened where it stood. Step in to reach Frostfen.', 'You beat the yeti and stole Blizzard. A portal opened in its cave: step in to reach the Ember caves.', 'You ate the ember drake and stole Inferno. A portal opened in its lair: step in to reach the Gloom marsh.', 'You ate the bog witch and stole Hex. You cleared every zone in this build!'][ev.zone - 1];
      return;
    }
  }

  // The end of the journey: who your slime became and what it did on the way.
  victory() {
    const G = this.game, p = G.localPlayers[0]; if (!p) return;
    const own = p.skills.filter(k => !FUSIONS[k]).length, fused = p.skills.filter(k => FUSIONS[k]).length, mins = Math.max(1, Math.round((p.played || 0) / 60));
    const form = stageName(p); // the same name the panel shows
    $('#vText').textContent = `${p.name} began as a puddle in the Sunny meadow. It ate its way through four lands, beat the golem, the yeti, the ember drake and the bog witch, and ends its journey as a ${form}.`;
    const rows = [['Form', form], ['Bosses beaten', '4 of 4'], ['Creatures eaten', p.eats || 0], ['Skills stolen', `${own} of ${SKILL_ORDER.length}`], ['Fusions made', `${fused} of ${FUSION_ORDER.length}`], ['Boss cores', `${(p.cores || []).length} of ${CORE_ORDER.length}`], ['Time played', mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`]];
    $('#vStats').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
    const missing = SKILL_ORDER.length - own + FUSION_ORDER.length - fused;
    $('#vNote').textContent = missing ? `${missing} skills and fusions are still out there. Keep playing to find them, or start a new slime and choose a different path.` : 'Every skill and fusion found. A perfect slime!';
    const cv = $('#vFace'), g = cv.getContext('2d'); g.clearRect(0, 0, 48, 48);
    drawSlime(g, p.stage === 3 ? EVOLVED[p.slot] : PALETTES[p.slot], 24, 40, { t: G.t, stage: p.stage, parts: p.parts || G.partsFor(p), glow: 0.9, lookX: 0.3, lookY: 0.2 });
    $('#victory').hidden = false;
  }

  // Room code and everyone in the room, for online play.
  drawParty() {
    if (!this.copyHook) { this.copyHook = true; $('#party').addEventListener('click', e => { const b = e.target.closest('[data-copy]'); if (!b) return; const c = b.dataset.copy; try { navigator.clipboard.writeText(c).then(() => this.toast(`Copied ${c}. Send it to your friends.`), () => this.toast(`Your room code is ${c}.`)); } catch { this.toast(`Your room code is ${c}.`); } }); }
    const G = this.game, net = G.net, el = $('#party');
    el.hidden = false; $('#join').hidden = true;
    const rows = G.players.map(p => {
      const pct = Math.max(0, Math.min(100, p.hp / p.maxHp * 100));
      const name = p.name.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
      return `<div class="dot"><em style="background:${SLOT_COLORS[p.slot] || '#fff'}"></em><span>${name}${p.remote ? '' : ' (you)'}${net.isHost && !p.remote ? ' · host' : ''}</span><s style="--hp:${p.down ? 0 : pct}%"></s></div>`;
    }).join('');
    const alone = G.players.length < 2, kind = net.tr && net.tr.kind, local = kind === 'tabs';
    const lk = kind === 'rtc' && net.room && net.room.links ? net.room.links() : null;
    const status = net.status === 'full' ? 'Room is full (5 slimes)' : alone ? 'Waiting for friends...' : `${G.players.length} of 5 slimes`;
    const how = local ? '<small class="warn">Only tabs of this browser can join here</small>' : kind === 'rtc' ? (lk && lk.relay ? `<small class="warn">${lk.relay} on a slower link</small>` : '<small class="ok">Online room, direct links</small>') : '<small class="ok">Online room on claude.ai</small>';
    const html = `<div class="code"><span>Room</span><b>${net.code}</b><button class="copy" data-copy="${net.code}">Copy</button></div><small>${status}</small>${how}${rows}`;
    if (html !== this.partyHtml) { this.partyHtml = html; el.innerHTML = html; }
  }

  banner(title, sub) { const b = $('#banner'); b.querySelector('b').textContent = title; b.querySelector('span').textContent = sub || ''; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); this.bannerT = 3.2; }
  toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); this.toastT = 4.5; }

  buildMini() {
    const W = this.game.world, c = mk(W.w, W.h), g = c.getContext('2d');
    const em = W.theme === 'ember', bg = W.theme === 'bog';
    const col = { [TILE.ICE]: '#bfe3fb', [TILE.DEEP]: em ? '#9e2835' : bg ? '#101618' : C.w0, [TILE.WATER]: em ? '#f77622' : bg ? '#34443a' : C.w1, [TILE.SAND]: em ? '#5a4040' : bg ? '#4a5a4a' : C.sand, [TILE.GRASS]: W.theme === 'frost' ? '#dce9f3' : em ? '#4a3a44' : bg ? '#4e6440' : C.g2, [TILE.PATH]: C.d1, [TILE.STONE]: C.s3, [TILE.CLIFF]: C.cl0, [TILE.CAVE]: C.s0, [TILE.FOREST]: W.theme === 'frost' ? '#8aa8c4' : em ? '#33262e' : bg ? '#22342e' : C.g1, [TILE.BRIDGE]: C.d2 };
    for (let y = 0; y < W.h; y++) for (let x = 0; x < W.w; x++) { g.fillStyle = col[W.get(x, y)]; g.fillRect(x, y, 1, 1); }
    for (const o of W.objects) if (o.kind === 'tree' || o.kind === 'pine') { g.fillStyle = C.g0; g.fillRect(Math.floor(o.x / T), Math.floor(o.y / T), 1, 1); }
    this.miniBase = c; this.mini = $('#mini').getContext('2d');
  }
  drawMini() {
    const G = this.game, g = this.mini, W = G.world;
    g.drawImage(this.miniBase, 0, 0);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1;
    g.strokeRect(Math.floor(G.cam.x / T) + 0.5, Math.floor(G.cam.y / T) + 0.5, 20, 11);
    const gate = G.gate;
    g.fillStyle = gate.open ? C.lil : C.s4; g.fillRect(Math.floor(gate.x / T) - 2, Math.floor(gate.y / T), 4, 1);
    if (G.boss && !G.won) { g.fillStyle = C.red; g.fillRect(Math.floor(G.boss.x / T) - 1, Math.floor(G.boss.y / T) - 1, 3, 3); }
    g.fillStyle = C.w2; g.fillRect(Math.floor(G.shrine.x / T), Math.floor(G.shrine.y / T), 1, 1);
    for (const o of W.objects) if (o.kind === 'chest' && !o.opened) { g.fillStyle = C.gold; g.fillRect(Math.floor(o.x / T), Math.floor(o.y / T), 2, 1); }
    G.players.forEach(p => { g.fillStyle = C.ink; g.fillRect(Math.floor(p.x / T) - 2, Math.floor(p.y / T) - 2, 5, 5); g.fillStyle = SLOT_COLORS[p.slot] || C.wh; g.fillRect(Math.floor(p.x / T) - 1, Math.floor(p.y / T) - 1, 3, 3); });
  }
}
