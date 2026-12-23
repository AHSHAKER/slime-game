// Keyboard, gamepad and touch input, turned into one simple state per player.

const keys = new Set(), pressed = new Set();
const typing = e => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
addEventListener('keydown', e => {
  if (typing(e)) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
// A lone gamepad can be player 2 while player 1 plays on the keyboard (couch co-op on one PC).
// It only counts as free once player 1 has moved or cast with the keyboard in the game and has
// never used the pad, so a solo gamepad player who clicks a menu keeps their pad.
let kbPlayed = false, padP1 = false;
let padForP2 = false; // set when player 2 joined on the only gamepad
export const letGo = () => { keys.clear(); mouse.held = false; }; // also used when the book or pause opens
addEventListener('blur', letGo);
document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
document.addEventListener('fullscreenchange', letGo); document.addEventListener('webkitfullscreenchange', letGo);

const MAPS = [
  // Q, E and R cast bar slots 1 to 3 at once (hold to keep casting), like an action RPG; Space repeats the last one.
  // Arrow keys move too. The second local player uses a gamepad only.
  { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], attack: ['Space'], eat: ['KeyF'], next: [],
    slots: [['KeyQ', 'Digit1', 'Numpad1'], ['KeyE', 'Digit2', 'Numpad2'], ['KeyR', 'Digit3', 'Numpad3']], book: ['Tab', 'KeyB', 'KeyK', 'KeyI'] },
  { up: [], down: [], left: [], right: [], attack: [], eat: [], next: [], slots: [] }
];

export const touch = { active: false, x: 0, y: 0, attack: false, eat: false, next: false, tapped: -1 };
// Mouse on desktop: aim at the cursor, left click (hold to repeat) casts the last skill you used, right click eats.
export const mouse = { active: false, x: 0, y: 0, left: false, held: false, right: false };
export const mouseAiming = () => mouse.active && performance.now() - (mouse.last || 0) < 3000;
export function setupMouse(stage, viewW, viewH) {
  const canvas = stage.querySelector('#game');
  const place = e => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * viewW; mouse.y = (e.clientY - r.top) / r.height * viewH; };
  // aim with the mouse only after it moves over the game itself; a movement key hands aim back to the keyboard
  let lx = null, ly = null;
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return; place(e);
    if (lx !== null && Math.hypot(e.clientX - lx, e.clientY - ly) > 3) { mouse.last = performance.now(); mouse.active = true; }
    lx = e.clientX; ly = e.clientY;
  });
  // keyboard-only players: a resting mouse stops aiming 3 seconds after it last moved
  canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; place(e); mouse.active = true; mouse.last = performance.now(); if (e.button === 0) mouse.left = mouse.held = true; if (e.button === 2) mouse.right = true; e.preventDefault(); });
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) mouse.held = false; });
  addEventListener('blur', () => { mouse.held = false; });
  stage.addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
  addEventListener('touchstart', () => { mouse.active = false; }, { passive: true, capture: true });
}

const prevPad = [{}, {}];
function padState(i) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const list = [...pads].filter(Boolean);
  const p = list.length === 1 && padForP2 ? (i === 1 ? list[0] : null) : list[i];
  if (!p) return null;
  const b = n => !!(p.buttons[n] && p.buttons[n].pressed);
  let x = p.axes[0] || 0, y = p.axes[1] || 0;
  if (Math.hypot(x, y) < 0.25) { x = 0; y = 0; }
  if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
  // X, Y and B cast bar slots 1 to 3; A or a trigger eats
  const now = { eat: b(0) || b(6) || b(7), start: b(9) }, cast = [2, 3, 1].findIndex(n => b(n));
  const prev = prevPad[i], edge = k => now[k] && !prev[k];
  prevPad[i] = now;
  return { x, y, cast, eat: edge('eat'), start: edge('start'), any: cast >= 0 || now.start };
}

// Reads this frame's input for player index i (0 or 1).
export function readPlayer(i) {
  const m = MAPS[i], down = list => list.some(k => keys.has(k)), hit = list => list.some(k => pressed.has(k));
  let x = (down(m.right) ? 1 : 0) - (down(m.left) ? 1 : 0), y = (down(m.down) ? 1 : 0) - (down(m.up) ? 1 : 0);
  const st = { x, y, attack: down(m.attack), eat: hit(m.eat), next: hit(m.next), slot: -1, cast: m.slots.findIndex(list => down(list) || hit(list)) };
  const pad = padState(i);
  if (i === 0 && (x || y || st.cast >= 0 || st.attack)) kbPlayed = true;
  if (pad) {
    if (i === 0 && (pad.x || pad.y || pad.cast >= 0 || pad.eat)) padP1 = true; // any button but Start hands the pad to player 1
    if (pad.x || pad.y) { st.x = pad.x; st.y = pad.y; }
    if (st.cast < 0) st.cast = pad.cast; st.eat ||= pad.eat;
  }
  if (i === 0 && mouse.active) {
    if (mouseAiming()) st.aim = { x: mouse.x, y: mouse.y };
    st.attack ||= mouse.left || mouse.held; st.eat ||= mouse.right;
    mouse.left = mouse.right = false;
  }
  if (pad && (pad.x || pad.y || pad.any) && mouse.active) mouse.active = false;
  if (i === 0 && touch.active) {
    if (touch.x || touch.y) { st.x = touch.x; st.y = touch.y; }
    st.attack ||= touch.attack; st.eat ||= touch.eat; st.next ||= touch.next;
    if (st.cast < 0) st.cast = touch.tapped;
    touch.attack = touch.eat = touch.next = false; touch.tapped = -1;
  }
  const len = Math.hypot(st.x, st.y);
  if (len > 1) { st.x /= len; st.y /= len; }
  return st;
}

export const wasPressed = code => pressed.has(code);
export function p2JoinPressed() {
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  if (pads.length > 1) return pads[1].buttons.some(b => b.pressed);
  // a lone pad joins as player 2 only on Start; any other button makes it player 1's pad
  if (pads.length === 1 && kbPlayed && !padP1 && pads[0].buttons[9] && pads[0].buttons[9].pressed) { padForP2 = true; prevPad[1] = { eat: true, start: true }; return true; }
  return false;
}
export function endFrame() { pressed.clear(); }

// Touch controls for phones: swipe anywhere to move (an invisible floating stick) plus the buttons.
// They show only on a phone or tablet, or after a real touch on the screen, and hide again
// as soon as a mouse or keyboard is used (a Windows laptop with a touch screen gets both).
export function setupTouch(root) {
  const on = v => { root.classList.toggle('touch', v); if (!v) { touch.active = false; touch.x = touch.y = 0; } };
  on(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
  addEventListener('touchstart', () => on(true), { passive: true, capture: true });
  addEventListener('keydown', e => { if (!e.repeat) on(false); }, { capture: true });
  let mx = null, my = null;
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (mx !== null && Math.hypot(e.clientX - mx, e.clientY - my) > 6) on(false); mx = e.clientX; my = e.clientY; });
  // Swipe to move: wherever a finger lands on the game (not on a button or a menu) becomes the centre;
  // dragging away from it moves the slime that way, lifting the finger stops. Nothing is drawn.
  // The centre trails the finger when it drags far, so turning around is quick, like Archero.
  const stage = root.querySelector('#stage') || root, R = 34, DEAD = 6;
  let id = null, cx = 0, cy = 0;
  const free = t => !(t.closest && t.closest('button, input, .screen, #book, #victory, #story, .tpad, #tBook'));
  stage.addEventListener('touchstart', e => {
    if (id !== null || !root.classList.contains('touch')) return;
    const t = e.changedTouches[0]; if (!free(e.target)) return;
    id = t.identifier; cx = t.clientX; cy = t.clientY; touch.active = true; touch.x = touch.y = 0; e.preventDefault();
  }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) if (t.identifier === id) {
      let dx = t.clientX - cx, dy = t.clientY - cy, l = Math.hypot(dx, dy);
      if (l > R) { cx = t.clientX - dx / l * R; cy = t.clientY - dy / l * R; dx = t.clientX - cx; dy = t.clientY - cy; l = R; }
      const k = l < DEAD ? 0 : Math.min(1, (l - DEAD) / (R - DEAD) * 1.2);
      touch.x = l ? dx / l * k : 0; touch.y = l ? dy / l * k : 0;
      e.preventDefault();
    }
  }, { passive: false });
  const stop = () => { id = null; touch.x = touch.y = 0; };
  addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === id) stop(); });
  addEventListener('touchcancel', stop); addEventListener('blur', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  root.querySelector('#tEat').addEventListener('touchstart', e => { touch.active = true; touch.eat = true; e.preventDefault(); }, { passive: false });
  // a skill button casts its skill (with aim help); holding it keeps casting
  // One tap is exactly one cast. (Holding used to repeat, but the bar is redrawn when the picked
  // skill changes, the touched button leaves the page, its touchend never reaches us, and the
  // skill kept casting forever.) A tap only queues one cast, so nothing can get stuck.
  const bar = root.querySelector('#tBar');
  bar.addEventListener('touchstart', e => { const el = e.target.closest('[data-i]'); if (!el) return; touch.active = true; touch.tapped = +el.dataset.i; e.preventDefault(); }, { passive: false });
}
