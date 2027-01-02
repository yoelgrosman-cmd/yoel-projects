// Touch joystick + buttons (multi-touch), with keyboard support for computers.
export const input = { x: 0, y: 0, fire: false, turbo: false, missile: false };

const $ = (id) => document.getElementById(id);
const stick = $('stick');
const knob = $('knob');
const keys = new Set();
let stickPointer = null;

function moveStick(e) {
  const r = stick.getBoundingClientRect();
  const max = r.width * 0.36;
  let dx = e.clientX - (r.left + r.width / 2);
  let dy = e.clientY - (r.top + r.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > max) { dx *= max / len; dy *= max / len; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  input.x = dx / max;
  input.y = -dy / max; // up is positive
}

function releaseStick() {
  stickPointer = null;
  knob.style.transform = '';
  input.x = input.y = 0;
}

stick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  stickPointer = e.pointerId;
  stick.setPointerCapture?.(e.pointerId);
  moveStick(e);
});
stick.addEventListener('pointermove', (e) => { if (e.pointerId === stickPointer) moveStick(e); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  stick.addEventListener(type, (e) => { if (e.pointerId === stickPointer) releaseStick(); });
}

const buttonReleases = [];
for (const [id, key] of [['fireBtn', 'fire'], ['turboBtn', 'turbo'], ['missileBtn', 'missile']]) {
  const el = $(id);
  const set = (on) => { input[key] = on; el.classList.toggle('on', on); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); set(true); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, () => set(false));
  buttonReleases.push(() => set(false));
}

export function resetInput() {
  keys.clear();
  releaseStick();
  buttonReleases.forEach((f) => f());
}

function fromKeys() {
  input.x = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
  input.y = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
  input.fire = keys.has('Space');
  input.turbo = keys.has('ShiftLeft') || keys.has('ShiftRight');
  input.missile = keys.has('KeyX');
}
const USED = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyX'];
addEventListener('keydown', (e) => { if (USED.includes(e.code)) { e.preventDefault(); keys.add(e.code); fromKeys(); } });
addEventListener('keyup', (e) => { if (keys.delete(e.code)) fromKeys(); });
addEventListener('contextmenu', (e) => e.preventDefault());
