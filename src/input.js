// Keyboard, gamepad and touch input, turned into one simple state per player.

const keys = new Set(), pressed = new Set();
const typing = e => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
addEventListener('keydown', e => {
  if (typing(e)) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const MAPS = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], attack: ['Space', 'KeyJ'], eat: ['KeyE'], next: ['KeyQ', 'KeyL'],
    slots: ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'], book: ['KeyK', 'Tab', 'KeyI'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], attack: ['Enter', 'NumpadEnter'], eat: ['ShiftRight', 'Numpad0', 'Period'],
    next: ['Slash', 'NumpadDecimal'], slots: [] }
];

export const touch = { active: false, x: 0, y: 0, attack: false, eat: false, next: false };
// Mouse on desktop: aim at the cursor, left click uses the picked skill, right click eats, the wheel swaps skills.
export const mouse = { active: false, x: 0, y: 0, left: false, right: false, wheel: 0 };
export function setupMouse(stage, viewW, viewH) {
  const canvas = stage.querySelector('#game');
  const place = e => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * viewW; mouse.y = (e.clientY - r.top) / r.height * viewH; };
  // aim with the mouse only after it moves over the game itself; a movement key hands aim back to the keyboard
  let lx = null, ly = null;
  canvas.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return; place(e);
    if (lx !== null && Math.hypot(e.clientX - lx, e.clientY - ly) > 3) { mouse.aiming = true; if (!mouse.active) { mouse.active = true; document.body.classList.add('mouse'); } }
    lx = e.clientX; ly = e.clientY;
  });
  addEventListener('keydown', e => { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) mouse.aiming = false; });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; place(e); mouse.active = true; document.body.classList.add('mouse'); mouse.aiming = true; if (e.button === 0) mouse.left = true; if (e.button === 2) mouse.right = true; e.preventDefault(); });
  stage.addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
  canvas.addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  addEventListener('touchstart', () => { mouse.active = false; document.body.classList.remove('mouse'); }, { passive: true, capture: true });
}

const prevPad = [{}, {}];
function padState(i) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = [...pads].filter(Boolean)[i];
  if (!p) return null;
  const b = n => !!(p.buttons[n] && p.buttons[n].pressed);
  let x = p.axes[0] || 0, y = p.axes[1] || 0;
  if (Math.hypot(x, y) < 0.25) { x = 0; y = 0; }
  if (b(14)) x = -1; if (b(15)) x = 1; if (b(12)) y = -1; if (b(13)) y = 1;
  const now = { attack: b(0), eat: b(2) || b(1), next: b(5) || b(4), start: b(9) };
  const prev = prevPad[i], edge = k => now[k] && !prev[k];
  prevPad[i] = now;
  return { x, y, attack: edge('attack'), eat: edge('eat'), next: edge('next'), start: edge('start'), any: now.attack || now.start };
}

// Reads this frame's input for player index i (0 or 1).
export function readPlayer(i) {
  const m = MAPS[i], down = list => list.some(k => keys.has(k)), hit = list => list.some(k => pressed.has(k));
  let x = (down(m.right) ? 1 : 0) - (down(m.left) ? 1 : 0), y = (down(m.down) ? 1 : 0) - (down(m.up) ? 1 : 0);
  const st = { x, y, attack: hit(m.attack), eat: hit(m.eat), next: hit(m.next), slot: m.slots.findIndex(k => pressed.has(k)) };
  const pad = padState(i);
  if (pad) {
    if (pad.x || pad.y) { st.x = pad.x; st.y = pad.y; }
    st.attack ||= pad.attack; st.eat ||= pad.eat; st.next ||= pad.next;
  }
  if (i === 0 && mouse.active) {
    if (mouse.aiming) st.aim = { x: mouse.x, y: mouse.y };
    st.attack ||= mouse.left; st.eat ||= mouse.right;
    if (mouse.wheel > 0) st.next = true; else if (mouse.wheel < 0) st.prev = true;
    mouse.left = mouse.right = false; mouse.wheel = 0;
  }
  if (pad && (pad.x || pad.y || pad.any) && mouse.active) { mouse.active = false; document.body.classList.remove('mouse'); }
  if (i === 0 && touch.active) {
    if (touch.x || touch.y) { st.x = touch.x; st.y = touch.y; }
    st.attack ||= touch.attack; st.eat ||= touch.eat; st.next ||= touch.next;
    touch.attack = touch.eat = touch.next = false;
  }
  const len = Math.hypot(st.x, st.y);
  if (len > 1) { st.x /= len; st.y /= len; }
  return st;
}

export const wasPressed = code => pressed.has(code);
export function p2JoinPressed() {
  if (MAPS[1].attack.some(k => pressed.has(k))) return true;
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  return pads.length > 1 && pads[1].buttons.some(b => b.pressed);
}
export function endFrame() { pressed.clear(); }

// On-screen joystick and buttons for phones.
// They show only on a phone or tablet, or after a real touch on the screen, and hide again
// as soon as a mouse or keyboard is used (a Windows laptop with a touch screen gets both).
export function setupTouch(root) {
  const on = v => { root.classList.toggle('touch', v); if (!v) { touch.active = false; touch.x = touch.y = 0; } };
  on(matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches);
  addEventListener('touchstart', () => on(true), { passive: true, capture: true });
  addEventListener('keydown', e => { if (!e.repeat) on(false); }, { capture: true });
  let mx = null, my = null;
  addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; if (mx !== null && Math.hypot(e.clientX - mx, e.clientY - my) > 6) on(false); mx = e.clientX; my = e.clientY; });
  const stick = root.querySelector('#stick'), knob = stick.querySelector('i');
  let id = null, cx = 0, cy = 0;
  stick.addEventListener('touchstart', e => { const t = e.changedTouches[0]; id = t.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; touch.active = true; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', e => {
    for (const t of e.changedTouches) if (t.identifier === id) {
      const r = stick.getBoundingClientRect().width / 2, dx = t.clientX - cx, dy = t.clientY - cy, l = Math.hypot(dx, dy), k = Math.min(1, l / r);
      touch.x = l ? dx / l * k : 0; touch.y = l ? dy / l * k : 0;
      knob.style.transform = `translate(${touch.x * 40}%, ${touch.y * 40}%)`;
    }
  }, { passive: true });
  addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; touch.x = touch.y = 0; knob.style.transform = ''; } });
  for (const [sel, key] of [['#tAttack', 'attack'], ['#tEat', 'eat'], ['#tNext', 'next']]) {
    root.querySelector(sel).addEventListener('touchstart', e => { touch.active = true; touch[key] = true; e.preventDefault(); }, { passive: false });
  }
}
