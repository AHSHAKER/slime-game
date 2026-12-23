// Starts the game: builds the world and art, runs the loop, wires the screens.

import { generateWorld } from './worldgen.js';
import { buildArt } from './worldart.js';
import { buildEnemyArt } from './creatureart.js';
import { Game, VIEW_W, VIEW_H } from './game.js';
import { Renderer } from './render.js';
import { Hud } from './hud.js';
import { readPlayer, endFrame, wasPressed, p2JoinPressed, setupTouch } from './input.js';
import { unlockAudio, toggleMute } from './audio.js';

const $ = s => document.querySelector(s);
const seed = Number(new URLSearchParams(location.search).get('seed')) || 1337;
const world = generateWorld(seed);
buildArt(seed); buildEnemyArt();

const game = new Game(world);
const ren = new Renderer(game, $('#game'), $('#ov'));
const hud = new Hud(game);
setupTouch(document.body);

let state = 'title', last = performance.now();

// Fit the stage to the window, at a whole-number pixel scale when there is room.
function fit() {
  const s0 = Math.min(innerWidth / VIEW_W, innerHeight / VIEW_H), s = s0 >= 2 ? Math.floor(s0 * 2) / 2 : s0;
  const st = $('#stage'); st.style.width = VIEW_W * s + 'px'; st.style.height = VIEW_H * s + 'px';
  const dpr = Math.min(2, devicePixelRatio || 1); $('#ov').width = Math.round(VIEW_W * s * dpr); $('#ov').height = Math.round(VIEW_H * s * dpr);
}
addEventListener('resize', fit); fit();

function start() {
  unlockAudio();
  if (state !== 'title') return;
  state = 'play'; $('#title').hidden = true;
  hud.banner('Sunny meadow', 'Hit an enemy until it is dazed, then eat it');
}
$('#startBtn').addEventListener('click', start);
$('#resumeBtn').addEventListener('click', () => { state = 'play'; $('#pause').hidden = true; });
$('#keepBtn').addEventListener('click', () => { $('#win').hidden = true; });
$('#title').addEventListener('touchend', e => { if (e.target.id !== 'startBtn') start(); });

function loop(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now;
  requestAnimationFrame(loop);
  if (state === 'title') {
    if (wasPressed('Enter') || wasPressed('Space') || wasPressed('NumpadEnter')) start();
    game.t += dt; game.updateFx(dt); game.updateCamera(dt);
    game.cam.x += Math.sin(game.t * 0.15) * 0.15;
  } else if (state === 'play') {
    if (wasPressed('Escape') || wasPressed('KeyP')) { state = 'pause'; $('#pause').hidden = false; }
    if (wasPressed('KeyM')) { const m = toggleMute(); hud.toast(m ? 'Sound off (M)' : 'Sound on (M)'); }
    if (game.players.length < 2 && p2JoinPressed()) { game.addPlayer(1); hud.toast('Pip joins! Arrows move, Enter attacks, Right Shift eats, / swaps skill.'); }
    const inputs = game.players.map((_, i) => readPlayer(i));
    game.update(dt, inputs);
    while (game.events.length) hud.handle(game.events.shift());
    hud.tick(dt);
  } else if (state === 'pause') {
    if (wasPressed('Escape') || wasPressed('KeyP')) { state = 'play'; $('#pause').hidden = true; }
  }
  ren.draw();
  endFrame();
}
requestAnimationFrame(loop);

// for tests and screenshots
window.__game = game;
window.__start = start;
