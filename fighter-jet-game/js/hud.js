// Everything drawn on the 2D overlay: flight symbology, targets, landing aid, radar and cockpit.
import * as THREE from '../vendor/three.module.min.js';
import { landingFrame, GLIDE, AIM } from './carrier.js';

const canvas = document.getElementById('overlay');
const c = canvas.getContext('2d');
const GREEN = '#53ff8c';
let W = 0;
let H = 0;

export function resizeHud() {
  const dpr = Math.min(devicePixelRatio, 2);
  W = innerWidth;
  H = innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export const clearHud = () => c.clearRect(0, 0, W, H);

const v = new THREE.Vector3();
function screenOf(point, camera) {
  v.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const front = v.z < 0;
  const local = { x: v.x, y: v.y };
  v.copy(point).project(camera);
  return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, front, local };
}

function text(str, x, y, size = 13, color = GREEN, align = 'center', rtl = false) {
  c.font = `bold ${size}px "Rubik", system-ui, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.direction = rtl ? 'rtl' : 'ltr';
  c.lineWidth = 3;
  c.strokeStyle = 'rgba(0,0,0,.55)';
  c.strokeText(str, x, y);
  c.fillStyle = color;
  c.fillText(str, x, y);
}

function line(points, color = GREEN, width = 2) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.stroke();
}

function ring(x, y, r, color = GREEN, width = 2) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.stroke();
}

function boxed(str, x, y, label) {
  c.fillStyle = 'rgba(0,20,10,.4)';
  c.fillRect(x - 30, y - 11, 60, 22);
  c.strokeStyle = GREEN;
  c.lineWidth = 1.5;
  c.strokeRect(x - 30, y - 11, 60, 22);
  text(str, x, y, 15);
  text(label, x, y - 20, 10);
}

function radar(x, y, r, s) {
  c.fillStyle = 'rgba(4,28,18,.78)';
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
  ring(x, y, r, '#2f8f5a');
  ring(x, y, r / 2, '#1f5f3c', 1);
  const plot = (p, color, size, square) => {
    const dx = p.x - s.pos.x;
    const dz = p.z - s.pos.z;
    let px = ((Math.cos(s.yaw) * dx - Math.sin(s.yaw) * dz) / 2200) * r;
    let py = ((Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz) / 2200) * r;
    const d = Math.hypot(px, py);
    if (d > r - 5) { px *= (r - 5) / d; py *= (r - 5) / d; }
    c.fillStyle = color;
    if (square) c.fillRect(x + px - size, y + py - size, size * 2, size * 2);
    else { c.beginPath(); c.arc(x + px, y + py, size, 0, Math.PI * 2); c.fill(); }
  };
  plot(AIM, '#6fd3ff', 4, true);
  for (const t of s.targets) if (t.alive) plot(t.mesh.position, t.kind === 'ring' ? '#ffd43b' : '#ff5a4d', 3.5, t.kind === 'ship');
  for (const m of s.incoming) plot(m.mesh.position, '#ffffff', 2);
  line([[x, y - 7], [x + 5, y + 5], [x - 5, y + 5], [x, y - 7]], GREEN, 1.5);
}

/** Optical landing system, line-up and speed cues. */
function landingAid(s) {
  const f = landingFrame(s.pos);
  const dist = Math.max(40, -f.along);
  const err = THREE.MathUtils.clamp((Math.atan2(f.height, dist) - GLIDE) / 0.045, -1, 1);
  // under the speed box, clear of the joystick
  const x = Math.max(44, W / 2 - Math.min(W * 0.28, 190));
  const y = H * 0.34 + 94;
  c.fillStyle = 'rgba(0,0,0,.6)';
  c.fillRect(x - 40, y - 62, 80, 124);
  for (const dx of [-30, -20, 20, 30]) ring(x + dx, y, 3, '#3dff6a', 4);
  c.fillStyle = err < -0.75 ? '#ff4530' : '#ffae1a';
  c.beginPath();
  c.arc(x, y - err * 50, 8, 0, Math.PI * 2);
  c.fill();
  // line-up bar: the dot shows where the jet is relative to the centre line
  const lx = THREE.MathUtils.clamp(f.cross / dist / 0.09, -1, 1);
  line([[x - 34, y + 74], [x + 34, y + 74]], '#ffffff', 2);
  line([[x, y + 68], [x, y + 80]], '#ffffff', 2);
  ring(x + lx * 34, y + 74, 5, Math.abs(lx) < 0.25 ? '#3dff6a' : '#ffae1a', 3);
  const speed = s.speed > 55 ? ['מהר!', '#ff6a4d'] : s.speed < 40 ? ['לאט!', '#ff6a4d'] : ['מהירות טובה', '#3dff6a'];
  text(speed[0], x, y + 96, 13, speed[1], 'center', true);
  text(`${Math.round(dist * 3)} ft`, x, y - 74, 11, '#ffffff');
}

function symbology(s, camera, cockpit) {
  const fwd = new THREE.Vector3(0, 0, -1).applyEuler(s.jet.rotation);
  const aim = screenOf(s.pos.clone().addScaledVector(fwd, 220), camera);
  const ax = aim.x;
  const ay = aim.y;
  // gun cross
  line([[ax - 16, ay], [ax - 6, ay], [ax, ay + 7], [ax + 6, ay], [ax + 16, ay]]);
  if (cockpit) {
    // pitch ladder rolls with the jet
    c.save();
    c.beginPath();
    c.rect(W * 0.2, H * 0.12, W * 0.6, layout().top - H * 0.12 - 4);
    c.clip();
    c.translate(W / 2, ay);
    c.rotate(s.roll);
    const pxPerRad = H / 2 / Math.tan((camera.fov * Math.PI) / 360);
    for (let deg = -30; deg <= 30; deg += 10) {
      const dy = (s.pitch - (deg * Math.PI) / 180) * pxPerRad;
      const w = deg === 0 ? 120 : 55;
      line([[-w, dy], [-24, dy]], GREEN, 1.5);
      line([[24, dy], [w, dy]], GREEN, 1.5);
      if (deg) text(String(deg), w + 14, dy, 11);
    }
    c.restore();
  }
  const heading = Math.round(((-s.yaw * 180) / Math.PI % 360 + 360) % 360);
  const side = Math.min(W * 0.28, 190);
  boxed(String(Math.round(s.speed * 3.2)), W / 2 - side, H * 0.34, 'KTS');
  boxed(String(Math.max(0, Math.round((s.pos.y - 2) * 3))), W / 2 + side, H * 0.34, 'FT');
  text(String(heading).padStart(3, '0') + '°', W / 2, 74, 14);
}

function targets(s, camera) {
  for (const t of s.targets) {
    if (!t.alive || t.kind === 'ring') continue;
    const p = screenOf(t.mesh.position, camera);
    if (!p.front) continue;
    const dist = t.mesh.position.distanceTo(s.pos);
    const locked = s.lock === t && s.lockTime >= 0.9;
    const color = locked ? '#ff3b30' : s.lock === t ? '#ffd43b' : GREEN;
    const r = THREE.MathUtils.clamp(5000 / dist, 11, 40);
    c.strokeStyle = color;
    c.lineWidth = locked ? 3 : 1.5;
    c.strokeRect(p.x - r, p.y - r, r * 2, r * 2);
    text(`${(dist / 300).toFixed(1)}nm`, p.x, p.y + r + 10, 10, color);
    if (locked) {
      ring(p.x, p.y, r * 1.5, color, 2);
      text('נעול!', p.x, p.y - r - 12, 14, color, 'center', true);
    }
    if (t.maxHp > 10) {
      c.fillStyle = 'rgba(0,0,0,.5)';
      c.fillRect(p.x - r, p.y - r - 6, r * 2, 4);
      c.fillStyle = '#ff5a4d';
      c.fillRect(p.x - r, p.y - r - 6, (r * 2 * Math.max(0, t.hp)) / t.maxHp, 4);
    }
  }
}

function pointer(s, camera) {
  const t = s.goal;
  if (!t) return;
  const p = screenOf(t, camera);
  if (p.front && p.x > W * 0.08 && p.x < W * 0.92 && p.y > H * 0.12 && p.y < H * 0.8) return;
  const a = Math.atan2(p.local.y, p.local.x);
  c.save();
  c.translate(W / 2 + Math.cos(a) * W * 0.28, H * 0.44 - Math.sin(a) * H * 0.22);
  c.rotate(-a);
  c.fillStyle = '#ffd43b';
  c.beginPath();
  c.moveTo(22, 0);
  c.lineTo(-12, -14);
  c.lineTo(-4, 0);
  c.lineTo(-12, 14);
  c.fill();
  c.restore();
}

/** Panel height and instrument size. In portrait the panel sits above the controls. */
function layout() {
  const portrait = H > W;
  const r = Math.min(W * 0.085, H * 0.13, 62);
  const y = portrait ? H - 250 - r : H - r - 14;
  return { r, y, top: portrait ? y - r - 22 : H * 0.68 };
}

function cockpit(s) {
  const { r, y, top } = layout();
  // canopy frame
  c.strokeStyle = '#14181d';
  c.lineWidth = Math.max(16, W * 0.03);
  c.beginPath();
  c.moveTo(-10, H * 0.62);
  c.quadraticCurveTo(W * 0.08, -H * 0.06, W * 0.5, -6);
  c.quadraticCurveTo(W * 0.92, -H * 0.06, W + 10, H * 0.62);
  c.stroke();
  line([[W * 0.2, top], [W * 0.08, H * 0.06]], '#1b2026', 9);
  line([[W * 0.8, top], [W * 0.92, H * 0.06]], '#1b2026', 9);
  // HUD glass
  c.fillStyle = 'rgba(90,255,160,.05)';
  c.fillRect(W * 0.2, H * 0.12, W * 0.6, top - H * 0.12);
  // glare shield and panel
  const g = c.createLinearGradient(0, top, 0, H);
  g.addColorStop(0, '#3a414a');
  g.addColorStop(0.15, '#23282f');
  g.addColorStop(1, '#101317');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, H);
  c.lineTo(0, top + H * 0.08);
  c.quadraticCurveTo(W * 0.25, top - H * 0.04, W * 0.5, top);
  c.quadraticCurveTo(W * 0.75, top - H * 0.04, W, top + H * 0.08);
  c.lineTo(W, H);
  c.fill();
  // three instruments between the controls
  const gap = r * 2.25;
  radar(W / 2 - gap, y, r, s);
  // attitude indicator
  c.save();
  c.beginPath();
  c.arc(W / 2, y, r, 0, Math.PI * 2);
  c.clip();
  c.translate(W / 2, y);
  c.rotate(s.roll);
  const dy = s.pitch * r * 1.6;
  c.fillStyle = '#2f7fd0';
  c.fillRect(-2 * r, -3 * r + dy, 4 * r, 3 * r);
  c.fillStyle = '#7a5230';
  c.fillRect(-2 * r, dy, 4 * r, 3 * r);
  line([[-r, dy], [r, dy]], '#fff', 2);
  c.restore();
  ring(W / 2, y, r, '#8b949e', 4);
  line([[W / 2 - r * 0.55, y], [W / 2 - 8, y], [W / 2, y + 7], [W / 2 + 8, y], [W / 2 + r * 0.55, y]], '#ffd43b', 3);
  // engine / weapons / damage
  const x = W / 2 + gap;
  c.fillStyle = 'rgba(4,28,18,.9)';
  c.fillRect(x - r, y - r, r * 2, r * 2);
  c.strokeStyle = '#8b949e';
  c.lineWidth = 3;
  c.strokeRect(x - r, y - r, r * 2, r * 2);
  const row = (label, value, i, color = GREEN) => {
    const yy = y - r + (i + 0.5) * ((r * 2) / 4);
    text(label, x - r + 5, yy, r * 0.2, '#b7c2cc', 'left');
    text(value, x + r - 5, yy, r * 0.24, color, 'right');
  };
  row('THR', `${Math.round(s.throttle * 100)}%`, 0, s.throttle > 0.92 ? '#ffae1a' : GREEN);
  row('MSL', String(s.missiles), 1);
  row('FLR', String(s.flares), 2);
  row('HULL', `${Math.max(0, Math.round(s.hp))}%`, 3, s.hp < 35 ? '#ff5a4d' : GREEN);
  if (s.incoming.length && Math.floor(s.time * 6) % 2) {
    c.fillStyle = '#ff3b30';
    c.fillRect(W / 2 - 34, y - r - 18, 68, 15);
    text('MISSILE', W / 2, y - r - 10, 11, '#fff');
  }
}

export function drawHud(s, camera, cockpitView) {
  clearHud();
  if (cockpitView) cockpit(s);
  symbology(s, camera, cockpitView);
  targets(s, camera);
  pointer(s, camera);
  if (s.landingView) landingAid(s);
  if (!cockpitView) {
    const r = Math.max(38, Math.min(70, Math.min(W, H) * 0.11));
    radar(r + 12, 64 + r, r, s);
  }
  if (s.incoming.length) {
    c.strokeStyle = Math.floor(s.time * 8) % 2 ? 'rgba(255,50,40,.85)' : 'rgba(255,50,40,.25)';
    c.lineWidth = 10;
    c.strokeRect(5, 5, W - 10, H - 10);
  }
}
