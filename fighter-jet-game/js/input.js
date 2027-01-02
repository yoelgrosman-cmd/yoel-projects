// Touch joystick, throttle lever and buttons (multi-touch), with keyboard support.
export const input = { x: 0, y: 0, throttle: 0.7, fire: false };
const pressed = new Set(); // one-shot presses, consumed by the game

export const take = (name) => pressed.delete(name);

const $ = (id) => document.getElementById(id);
const stick = $('stick');
const knob = $('knob');
const lever = $('throttle');
const keys = new Set();

function drag(el, onMove, onEnd) {
  let pointer = null;
  const end = (e) => { if (e.pointerId === pointer) { pointer = null; onEnd?.(); } };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pointer = e.pointerId;
    el.setPointerCapture?.(e.pointerId);
    onMove(e);
  });
  el.addEventListener('pointermove', (e) => { if (e.pointerId === pointer) onMove(e); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, end);
}

function centerStick() {
  knob.style.transform = '';
  input.x = input.y = 0;
}
drag(stick, (e) => {
  const r = stick.getBoundingClientRect();
  const max = r.width * 0.36;
  let dx = e.clientX - (r.left + r.width / 2);
  let dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  input.x = dx / max;
  input.y = -dy / max; // up is positive
}, centerStick);

export function setThrottle(v) {
  input.throttle = Math.max(0, Math.min(1, v));
  lever.style.setProperty('--t', input.throttle);
  lever.classList.toggle('burner', input.throttle > 0.92);
}
drag(lever, (e) => {
  const r = lever.getBoundingClientRect();
  setThrottle(1 - (e.clientY - r.top - 14) / (r.height - 28));
});

const releases = [];
for (const [id, name] of [['fireBtn', 'fire'], ['missileBtn', 'missile'], ['flareBtn', 'flare'], ['gearBtn', 'gear'], ['launchBtn', 'launch']]) {
  const el = $(id);
  const set = (on) => {
    el.classList.toggle('on', on);
    if (name === 'fire') input.fire = on;
    else if (on) pressed.add(name);
  };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); set(true); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, () => set(false));
  releases.push(() => set(false));
}

export function resetInput() {
  keys.clear();
  pressed.clear();
  centerStick();
  releases.forEach((f) => f());
}

const ONCE = { KeyX: 'missile', KeyF: 'flare', KeyG: 'gear', Enter: 'launch' };
const HELD = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
function fromKeys() {
  input.x = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  input.y = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  input.fire = keys.has('Space');
}
addEventListener('keydown', (e) => {
  if (ONCE[e.code] && !e.repeat) pressed.add(ONCE[e.code]);
  if (e.code === 'KeyW') setThrottle(input.throttle + 0.08);
  if (e.code === 'KeyS') setThrottle(input.throttle - 0.08);
  if (HELD.includes(e.code)) { e.preventDefault(); keys.add(e.code); fromKeys(); }
});
addEventListener('keyup', (e) => { if (keys.delete(e.code)) fromKeys(); });
addEventListener('contextmenu', (e) => e.preventDefault());
setThrottle(0.7);
