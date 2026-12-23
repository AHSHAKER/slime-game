// Starts the game: builds the world and art, runs the loop, wires the screens.

import { generateWorld } from './worldgen.js';
import { buildArt } from './worldart.js';
import { buildEnemyArt, drawSlime, PALETTES, EVOLVED } from './creatureart.js';
import { Game, VIEW_W, VIEW_H } from './game.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { letGo, touch, readPlayer, endFrame, wasPressed, p2JoinPressed, setupTouch, setupMouse, mouse, mouseAiming } from './input.js';
import { unlockAudio, toggleMute, isMuted, playMusic, setMusicOn, musicOn } from './audio.js';
import { Net, openTransport, makeCode, onRtcNote } from './net.js';
import { ONLINE } from './online-config.js';
import { BOSS_OF_ZONE, BAR_SIZE, STAGE_HP, ENEMIES, SKILLS, BRANCHES, EVOLVE_AT, LAST_ZONE, CORES } from './skills.js';
import { ENEMY_ART, skillIcons } from './creatureart.js';
import { SkillBook } from './book.js';

const $ = s => document.querySelector(s);
const seed = Number(new URLSearchParams(location.search).get('seed')) || 1337;
const world = generateWorld(seed);
buildArt(seed); buildEnemyArt();

const game = new Game(world);
const ren = new Renderer(game, $('#game'), $('#ov'));
const hud = new Hud(game);
setupTouch(document.body);
setupMouse($('#stage'), VIEW_W, VIEW_H);

let swipeT = 0, hintShown = false, state = 'title', last = performance.now(), transport = null, saveT = 0, progressKey = 'slime-progress-solo';

// Fit the stage to the window, at a whole-number pixel scale when there is room,
// inside the phone's safe area (notches and rounded corners) when it reports one.
const safe = document.createElement('div');
safe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
document.body.appendChild(safe);
function fit() {
  const cs = getComputedStyle(safe), px = k => parseFloat(cs[k]) || 0;
  const w = innerWidth - px('paddingLeft') - px('paddingRight'), h = innerHeight - px('paddingTop') - px('paddingBottom');
  const s0 = Math.min(w / VIEW_W, h / VIEW_H), s = s0 >= 2 ? Math.floor(s0 * 2) / 2 : s0;
  const st = $('#stage'); st.style.width = VIEW_W * s + 'px'; st.style.height = VIEW_H * s + 'px';
  const dpr = Math.min(2, devicePixelRatio || 1); $('#ov').width = Math.round(VIEW_W * s * dpr); $('#ov').height = Math.round(VIEW_H * s * dpr);
}
addEventListener('resize', fit); fit();
if (window.visualViewport) visualViewport.addEventListener('resize', fit);

// Full screen: hides the browser's or the app viewer's bars where the page is allowed to.
// Phones ask for it on Play; a button on the title, the pause screen and the book toggles it.
// If the viewer refuses, the game carries on as it is and a short tip suggests Chrome.
const fsEl = document.documentElement;
const fsOk = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!(fsEl.requestFullscreen || fsEl.webkitRequestFullscreen);
const fsNow = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function fsRefused() { if (!fsDenied) setTimeout(() => hud.toast('Full screen is not allowed here. For more room, open the game in Chrome.'), 1500); fsDenied = true; for (const b of document.querySelectorAll('[data-fs]')) b.hidden = true; for (const t of document.querySelectorAll('.fsTip')) t.hidden = false; }
let fsDenied = false;
function enterFull() {
  if (!fsOk || fsDenied || fsNow()) return;
  try {
    const p = fsEl.requestFullscreen ? fsEl.requestFullscreen({ navigationUI: 'hide' }) : fsEl.webkitRequestFullscreen();
    Promise.resolve(p).then(() => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch { /* not allowed here */ } setTimeout(fit, 120); })
      .catch(() => fsRefused());
  } catch { fsRefused(); }
}
function exitFull() { try { const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch { /* already out */ } }
function fsLabel() { for (const b of document.querySelectorAll('[data-fs]')) { b.hidden = !fsOk || fsDenied; b.textContent = fsNow() ? 'Exit full screen' : 'Full screen'; } setTimeout(fit, 120); }
for (const b of document.querySelectorAll('[data-fs]')) b.addEventListener('click', e => { e.stopPropagation(); fsNow() ? exitFull() : enterFull(); });
document.addEventListener('fullscreenchange', fsLabel); document.addEventListener('webkitfullscreenchange', fsLabel);
if (!fsOk) for (const t of document.querySelectorAll('.fsTip')) t.hidden = !document.body.classList.contains('touch') && !matchMedia('(pointer: coarse)').matches;
fsLabel();
const phone = () => document.body.classList.contains('touch') || matchMedia('(pointer: coarse)').matches;

// ---------- saved name and progress ----------
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage may be off */ } }
};
const savedName = store.get('slime-name');
if (savedName) $('#nick').value = savedName;
function myName() { const n = $('#nick').value.trim().slice(0, 14) || 'Mochi'; store.set('slime-name', n); return n; }
function restore(p) {
  const s = store.get(progressKey);
  if (!s || !Array.isArray(s.skills)) return 1;
  const cleared = Math.min(LAST_ZONE, Math.max(0, s.cleared | 0));
  // a cleared zone's boss stays beaten: carry on in the next zone
  const zone = Math.min(LAST_ZONE, Math.max(1, s.zone | 0, cleared < LAST_ZONE ? cleared + 1 : cleared));
  game.cleared = cleared;
  game.chests = new Set(Array.isArray(s.chests) ? s.chests.filter(z => z >= 1 && z <= LAST_ZONE) : []);
  if (game.chests.has(game.zone)) for (const o of game.world.objects) if (o.kind === 'chest') o.opened = true;
  p.stage = Math.min(zone > 1 || cleared >= 1 ? 3 : 2, Math.max(1, s.stage | 0)); p.skills = s.skills.filter(k => typeof k === 'string'); p.lv = s.lv || {};
  for (const k of p.skills) p.lv[k] = Math.min(5, Math.max(1, p.lv[k] | 0));
  for (let z = 1; z <= LAST_ZONE; z++) { const k = ENEMIES[BOSS_OF_ZONE[z]].skill; if (p.skills.includes(k)) p.lv[k] = 5; } // boss skills now come at level 5
  p.eaten = s.eaten && typeof s.eaten === 'object' ? s.eaten : {}; p.branch = typeof s.branch === 'string' ? s.branch : null;
  if (Array.isArray(s.bar)) p.bar = s.bar.filter(k => p.skills.includes(k)).slice(0, BAR_SIZE);
  if (!p.bar || !p.bar.length) p.bar = null;
  p.xp = s.xp && typeof s.xp === 'object' ? s.xp : {};
  p.eatenHere = s.eatenHere && typeof s.eatenHere === 'object' && (s.zone | 0) === zone ? s.eatenHere : {};
  p.essence = Math.min(EVOLVE_AT, s.essence | 0); p.bonusHp = Math.min(14, s.bonusHp | 0);
  p.cores = Array.isArray(s.cores) ? s.cores.filter(c => CORES[c]) : []; p.coreOn = Array.isArray(s.coreOn) ? s.coreOn.filter(c => p.cores.includes(c)).slice(0, 2) : [];
  p.eats = s.eats | 0; p.dex = {}; if (s.dex && typeof s.dex === 'object') for (const [t, n] of Object.entries(s.dex)) if (ENEMIES[t]) p.dex[t] = Math.max(0, n | 0); p.played = Math.max(0, +s.played || 0);
  p.maxHp = game.hpMax(p); p.hp = p.maxHp;
  hud.toast(zone > 1 ? 'Welcome back! You pick up where you left off.' : 'Welcome back! Your slime kept its skills.');
  return zone;
}
let wiped = false;
function save() {
  const p = game.localPlayers[0]; if (!p || wiped) return;
  const old = store.get(progressKey) || {};
  store.set(progressKey, { stage: p.stage, skills: p.skills, lv: p.lv, essence: p.essence, bonusHp: p.bonusHp, eaten: p.eaten, branch: p.branch, bar: game.barOf(p), cores: p.cores, coreOn: p.coreOn, xp: p.xp, eatenHere: p.eatenHere || {}, chests: [...new Set([...(game.chests || []), ...(Array.isArray(old.chests) ? old.chests : [])])], cleared: Math.max(game.cleared || 0, old.cleared | 0), eats: p.eats || 0, dex: p.dex || {}, played: Math.round(p.played || 0), zone: Math.max(game.zone, store.get(progressKey)?.zone | 0) });
}

// ---------- starting ----------
function begin(bannerSub, zone = 1) {
  state = 'play'; $('#title').hidden = true;
  if (zone > 1) { game.loadZone(zone); game.events = game.events.filter(e => e.type !== 'newZone'); ren.rebuild(); hud.handle({ type: 'newZone', zone }); }
  hud.refresh();
  hud.banner(['Sunny meadow', 'Frostfen', 'Ember caves', 'Gloom marsh'][game.zone - 1], bannerSub || (zone > 1 ? 'Back where you left off' : 'Hit an enemy until it is dazed, then eat it'));
}
function startSolo() {
  unlockAudio(); if (state !== 'title') return;
  game.localPlayers[0].name = myName();
  const fresh = !(store.get(progressKey) || {}).skills; // a brand new slime gets a few lines of story first
  begin('', restore(game.localPlayers[0]));
  if (fresh) { state = 'story'; $('#story').hidden = false; }
}
function closeStory() { if (state !== 'story') return; $('#story').hidden = true; state = 'play'; }
$('#storyBtn').addEventListener('click', closeStory);
async function startOnline(isHost) {
  unlockAudio(); if (!transport || !transport.join) return;
  const given = typeof isHost === 'string' ? isHost : null; if (given) isHost = false; // a code passed in after a reload
  let code = isHost ? makeCode() : (given || $('#codeIn').value).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!isHost && code.length !== 4) { $('#tgNote').textContent = 'Type the 4-letter room code first.'; $('#codeIn').focus(); return; }
  if (state !== 'title') { // already playing: save, then come back straight into the room
    save(); try { sessionStorage.setItem('slime-go', JSON.stringify(isHost ? { host: 1 } : { code })); } catch { /* storage off */ }
    location.reload(); return;
  }
  $('#tgNote').textContent = isHost ? 'Opening a room...' : `Joining room ${code}...`;
  const p = game.localPlayers[0]; p.name = myName();
  const net = new Net(game, transport, code, isHost, p.name);
  try { await net.start(); } catch { $('#tgNote').textContent = 'Could not open the room. Try again in a moment.'; return; }
  $('#together').hidden = true;
  // your own slime comes with you into rooms and is saved back (older per-room saves are left alone)
  const zone = restore(p);
  addEventListener('pagehide', () => { save(); net.leave(); });
  begin(isHost ? `Room ${code}: friends join with this code` : `Joined room ${code}`, isHost ? zone : 1);
  if (!isHost) setTimeout(() => { if (net.isHost && game.players.length < 2) hud.toast(`Nobody else is in room ${code}. Check the code, and that your friend has this same page open on claude.ai while signed in.`); }, 6000);
}
$('#startBtn').addEventListener('click', () => { if (phone()) enterFull(); startSolo(); });
$('#howBtn').addEventListener('click', () => { $('#howto').hidden = false; });
$('#howBack').addEventListener('click', () => back($('#howto')));
// Menu (P, Esc, the HUD's menu button or the book's Menu button), and the screens it opens
function openMenu() { if (state !== 'play' && state !== 'book') return; if (state === 'book') book.hide(); letGo(); state = 'pause'; $('#pause').hidden = false; roomLine(); game.events.push({ type: 'hud' }); }
function closeMenu() { for (const id of ['#pause', '#together', '#settings', '#howto']) $(id).hidden = true; if (state === 'pause') state = 'play'; }
$('#menuBtn').addEventListener('click', e => { e.stopPropagation(); openMenu(); });
$('#menuBtn').addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); openMenu(); }, { passive: false });
// a screen opened from another hides it, and Back shows it again
for (const b of document.querySelectorAll('[data-open]')) b.addEventListener('click', () => {
  const id = '#' + b.dataset.open, from = b.closest('.screen'); if (id === '#together') showTogether(); if (id === '#settings') showSettings();
  if (from) { from.hidden = true; $(id).dataset.back = from.id; } else delete $(id).dataset.back; $(id).hidden = false;
});
function back(scr) { scr.hidden = true; const from = scr.dataset.back; delete scr.dataset.back; if (from) document.getElementById(from).hidden = false; }
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => back(b.closest('.screen')));
$('#togetherBtn').addEventListener('click', () => { showTogether(); $('#title').hidden = true; $('#together').dataset.back = 'title'; $('#together').hidden = false; });
$('#titleBtn').addEventListener('click', () => { save(); location.reload(); });
function roomLine() { const n = game.net, el = $('#menuRoom'); el.hidden = !n; if (n) el.textContent = `Room ${n.code} · ${game.players.length} slime${game.players.length === 1 ? '' : 's'} here`; }
function showTogether() {
  const n = game.net; $('#tgHosting').hidden = !n; $('#tgChoices').hidden = !!n;
  if (n) { $('#tgCode').textContent = n.code; $('#tgWho').textContent = 'Here now: ' + game.players.map(p => p.name).join(', '); $('#tgNote').textContent = ''; }
}
$('#tgCopy').addEventListener('click', () => {
  const code = game.net ? game.net.code : ''; if (!code) return;
  const done = () => { $('#tgNote').textContent = `Copied ${code}. Send it to your friends.`; };
  try { navigator.clipboard.writeText(code).then(done, () => { $('#tgNote').textContent = `Your code is ${code}.`; }); } catch { $('#tgNote').textContent = `Your code is ${code}.`; }
});
// Save codes: move a slime between the claude.ai page, the game's own page and other devices
$('#saveCopy').addEventListener('click', () => {
  if (state === 'play' || state === 'pause') save();
  const raw = localStorage.getItem('slime-progress-solo'); if (!raw) { $('#saveNote').textContent = 'There is no slime saved yet.'; return; }
  const code = 'SLIME1:' + btoa(unescape(encodeURIComponent(raw)));
  const ok = () => { $('#saveNote').textContent = 'Save code copied. Paste it in Settings on the other page.'; };
  try { navigator.clipboard.writeText(code).then(ok, () => { $('#saveIn').value = code; $('#saveIn').select(); $('#saveNote').textContent = 'Copy the code from the box.'; }); } catch { $('#saveIn').value = code; }
});
$('#saveLoad').addEventListener('click', () => {
  const v = $('#saveIn').value.trim(); let p = null;
  try { if (v.startsWith('SLIME1:')) p = JSON.parse(decodeURIComponent(escape(atob(v.slice(7))))); } catch { p = null; }
  if (!p || typeof p !== 'object' || !Array.isArray(p.skills)) { $('#saveNote').textContent = 'That is not a slime save code.'; return; }
  localStorage.setItem('slime-progress-solo', JSON.stringify(p)); $('#saveNote').textContent = 'Slime loaded. Restarting...';
  setTimeout(() => location.reload(), 700);
});
// Settings: sound, music and full screen, remembered on this device
function showSettings() { $('#optSound').checked = !isMuted(); $('#optMusic').checked = musicOn(); }
$('#optSound').addEventListener('change', e => { if (e.target.checked === isMuted()) toggleMute(); store.set('slime-sound', e.target.checked ? 1 : 0); });
$('#optMusic').addEventListener('change', e => { setMusicOn(e.target.checked); store.set('slime-music', e.target.checked ? 1 : 0); });
if (store.get('slime-sound') === 0 && !isMuted()) toggleMute();
if (store.get('slime-music') === 0) setMusicOn(false);
// the bestiary on the how-to-play screen, drawn from the game's own sprites
{
  const icons = skillIcons(), rows = Object.entries(ENEMIES).filter(([, d]) => d.skill);
  $('#bestiary').innerHTML = rows.map(([type, d]) => {
    const img = ENEMY_ART[type].r[0].toDataURL(), br = BRANCHES[type];
    return `<div class="beast"><img alt="" src="${img}"><div><b>${d.name}</b><span><img alt="" src="${icons[d.skill]}">${SKILLS[d.skill].name}</span><small>${br ? br.name + ': ' + br.perk : 'Final evolution: Crystal slime'}</small></div></div>`;
  }).join('');
}
$('#hostBtn').addEventListener('click', () => { if (phone()) enterFull(); startOnline(true); });
$('#joinBtn').addEventListener('click', () => { if (phone()) enterFull(); startOnline(false); });
$('#codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') startOnline(false); });
$('#resumeBtn').addEventListener('click', closeMenu);
$('#restartBtn').addEventListener('click', () => { // ask once, then wipe this save and reload
  const btn = $('#restartBtn');
  if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = 'Tap again to wipe the save'; return; }
  try { localStorage.removeItem(progressKey); } catch { /* storage may be off */ }
  wiped = true; location.reload();
});
$('#keepBtn').addEventListener('click', () => { $('#win').hidden = true; });
$('#vKeep').addEventListener('click', () => { $('#victory').hidden = true; });
// starting over needs a second press, so one stray click can't wipe a finished slime
$('#vNew').addEventListener('click', e => {
  const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Press again to start over'; return; }
  store.set(progressKey, null); location.reload();
});
// tap or click a skill on your bar to pick it (handy on phones); the book box opens the skill book
const book = new SkillBook(game, skillIcons());
function openBook() { if (state !== 'play') return; letGo(); state = 'book'; book.show(); }
function closeBook() { if (state !== 'book') return; book.hide(); state = 'play'; game.events.push({ type: 'hud' }); }
book.onClose = () => { state = 'play'; game.events.push({ type: 'hud' }); };
book.onPause = () => { state = 'book'; openMenu(); };
$('#hud').addEventListener('pointerdown', e => {
  const p = game.localPlayers[0], el = e.target.closest('#hud0 .slot[data-k], #hud0 .page');
  if (!p || !el) return;
  if (el.classList.contains('book')) openBook();
  else p.sel = Math.max(0, game.barOf(p).indexOf(el.dataset.k));
  game.events.push({ type: 'hud' }); e.preventDefault();
});
$('#tBook').addEventListener('touchstart', e => { openBook(); e.preventDefault(); }, { passive: false });
{ const bi = skillIcons().book; if (bi) $('#tBook').style.setProperty('--book-icon', `url(${bi})`); }
addEventListener('keydown', e => { if (e.code === 'Tab' && state !== 'title') e.preventDefault(); });

// Online play: say plainly whether it works for this viewer, and why not when it doesn't.
const ONLINE_WHY = {
  room: 'Play with up to 4 friends. Your own slime comes with you and is saved.',
  rtc: 'Play with up to 4 friends, no account needed. Your own slime comes with you and is saved.',
  denied: 'Online play is not available for you on this page. It works for people signed in to Claude who the page\'s owner added in Share. If you are signed out or opened a public link, sign in and ask the owner to add you. Solo play works.',
  tabs: 'This copy of the game is not running on claude.ai, so rooms only link tabs of this browser (for testing).',
  none: 'Online play is not available in this browser.'
};
$('#netNote').textContent = 'Checking online play...';
const slowNet = setTimeout(() => { if (!transport) $('#netNote').textContent = 'Still checking online play...'; }, 6000);
onRtcNote(text => { window.__rtcNote = text; hud.toast(text); });
openTransport(20000).then(t => {
  clearTimeout(slowNet); transport = t || { kind: 'none' };
  const kind = transport.kind, ok = !!transport.join;
  if (kind === 'rtc') { $('#tgStep2').textContent = 'Friends open this same game page. No account is needed.'; for (const el of document.querySelectorAll('.claude-row')) el.hidden = true; }
  $('#netNote').textContent = kind === 'room' || kind === 'rtc' ? 'Online play is on: press Play together.' : kind === 'denied' ? 'Online play is not available for you here. Play together says why.' : kind === 'tabs' ? 'Online rooms only link tabs of this browser here.' : '';
  $('#tgWhy').textContent = ONLINE_WHY[kind] || ONLINE_WHY.none;
  if (kind === 'denied' && ONLINE.pageUrl) { // point to the game's own page, where nobody needs an account
    const a = document.createElement('a'); a.href = ONLINE.pageUrl; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'the game\'s own page';
    $('#tgWhy').append(' Or play together on ', a, ', where no account is needed (move your slime with a save code from Settings).');
  }
  $('#hostBtn').disabled = !ok; $('#joinBtn').disabled = !ok; $('#codeIn').disabled = !ok;
  $('#tgChoices').classList.toggle('off', !ok);
  // came back from a game to host or join
  let go = null; try { go = JSON.parse(sessionStorage.getItem('slime-go')); sessionStorage.removeItem('slime-go'); } catch { /* none */ }
  if (go && ok && state === 'title') { if (go.host) startOnline(true); else if (go.code) startOnline(String(go.code)); }
});

function loop(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  requestAnimationFrame(loop);
  const typing = document.activeElement && document.activeElement.tagName === 'INPUT';
  if (state === 'title') {
    if (!typing && (wasPressed('Enter') || wasPressed('Space') || wasPressed('NumpadEnter'))) startSolo();
    game.t += dt; game.updateFx(dt); game.updateCamera(dt);
    game.cam.x += Math.sin(game.t * 0.15) * 0.15;
    // two slimes bounce on either side of the title: a newborn and what it can become
    for (const [id, pal, stage, ph] of [['#titleSlime', PALETTES[0], 1, 0], ['#titleSlime2', EVOLVED[0], 3, 1.7]]) {
      const cv = $(id); if (!cv) continue; const g = cv.getContext('2d'); g.clearRect(0, 0, 40, 34);
      const hop = Math.max(0, Math.sin(game.t * 3 + ph)); drawSlime(g, pal, 20, 30 - hop * 5, { t: game.t, sq: (1 - hop) * 0.12 - 0.04, glow: stage === 3 ? 0.8 : 0.3, stage, lookX: id === '#titleSlime' ? 0.5 : -0.5 });
    }
  } else if (state === 'story') {
    if (['Enter', 'Space', 'Escape', 'NumpadEnter'].some(wasPressed)) closeStory();
  } else if (state === 'book' && !game.net) { // solo: the world waits while you read your book
    if (['Escape', 'KeyK', 'Tab', 'KeyI', 'KeyB'].some(wasPressed)) closeBook();
    hud.tick(0);
  } else if (state === 'play' || ((state === 'pause' || state === 'book') && game.net)) {
    if (state === 'book' && ['Escape', 'KeyK', 'Tab', 'KeyI', 'KeyB'].some(wasPressed)) closeBook();
    else if (state === 'play' && ['KeyK', 'Tab', 'KeyI', 'KeyB'].some(wasPressed)) openBook();
    else if (state === 'play' && (wasPressed('Escape') || wasPressed('KeyP'))) openMenu();
    else if (state === 'pause' && (wasPressed('Escape') || wasPressed('KeyP'))) closeMenu();
    if (wasPressed('KeyM')) { const m = toggleMute(); store.set('slime-sound', m ? 0 : 1); hud.toast(m ? 'Sound off (M)' : 'Sound on (M)'); }
    if (wasPressed('KeyN')) { setMusicOn(!musicOn()); store.set('slime-music', musicOn() ? 1 : 0); hud.toast(musicOn() ? 'Music on (N)' : 'Music off (N)'); }
    if (!game.net && game.players.length < 2 && p2JoinPressed()) { game.addPlayer(1); hud.toast('Pip joins on the gamepad! X, Y and B cast, A eats.'); }
    // online games keep running while paused, so the others aren't frozen; your slime just stands still
    const inputs = state === 'play' ? game.localPlayers.map((_, i) => readPlayer(i)) : [{}];
    // a short hit pause freezes the action for a moment, everything else keeps drawing
    if (game.hitstop > 0) { game.hitstop -= dt; if (game.net) game.net.tick(dt); }
    else game.update(dt, inputs);
    const near = game.boss && game.boss.state !== 'sleep' && game.boss.state !== 'final' && !game.won && game.localPlayers.some(p => p.y < 13 * 16);
    playMusic(near ? 'boss' : ['meadow', 'frost', 'ember', 'frost'][game.zone - 1] || 'meadow');
    while (game.events.length) { const ev = game.events.shift(); if (ev.type === 'newZone') { ren.rebuild(); hud.banner(['Sunny meadow', 'Frostfen', 'Ember caves', 'Gloom marsh'][ev.zone - 1], ['', 'Beat 12 creatures to crack the ice gate', 'Beat 10 creatures to open the basalt gate. Lava burns!', 'Beat 10 creatures to clear the bramble gate. The bog slows you'][ev.zone - 1]); } hud.handle(ev); }
    hud.tick(dt);
    // phones: once, tell new players how to move, since there is no stick on screen
    if (document.body.classList.contains('touch') && !store.get('slime-swipe-hint')) {
      if (Math.hypot(touch.x, touch.y) > 0.5) store.set('slime-swipe-hint', 1); // seen once they have really swiped
      else if (!(hud.bannerT > 0) && (swipeT += dt) > 0.8 && !hintShown) { hintShown = true; hud.toast('Swipe anywhere to move. Tap a skill to cast it.'); } // after the zone banner
    }
    saveT -= dt; if (saveT <= 0) { saveT = 5; save(); }
  } else if (state === 'pause') {
    if (wasPressed('Escape') || wasPressed('KeyP')) closeMenu();
  }
  const aiming = state === 'play' && mouseAiming();
  ren.cursor = aiming ? mouse : null; document.body.classList.toggle('mouse', aiming);
  ren.draw();
  endFrame();
}
requestAnimationFrame(loop);

// for tests and screenshots
window.__game = game;
window.__start = startSolo; window.__closeStory = closeStory;
window.__online = startOnline;
window.__ren = ren; window.__hud = hud;
