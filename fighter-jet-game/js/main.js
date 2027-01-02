// Boot, menus, saved progress and the main loop.
import * as THREE from '../vendor/three.module.min.js';
import * as audio from './audio.js';
import { resetInput } from './input.js';
import { createWorld } from './world.js';
import { createGame } from './game.js';
import { createJet } from './models.js';

const $ = (id) => document.getElementById(id);

const PAINTS = [
  { name: 'כחול שמיים', body: '#3d8bff', trim: '#ffd43b', need: 0 },
  { name: 'אדום אש', body: '#ff4d4d', trim: '#ffffff', need: 2 },
  { name: 'ירוק תנין', body: '#3fc45a', trim: '#ff8a2a', need: 5 },
  { name: 'ורוד ברק', body: '#ff6fc8', trim: '#6a4cff', need: 8 },
  { name: 'זהב אלופים', body: '#ffc21a', trim: '#7a3fff', need: 12 },
];

// ---------- saved progress ----------
const KEY = 'cloud-pilots-v1';
const fresh = () => ({ stars: {}, paint: 0, sound: true, music: true, autofire: true, invert: false });
let save = fresh();
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* storage unavailable */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } };
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);

// ---------- 3D ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 1, 5000);
const world = createWorld(scene);
const game = createGame(scene, camera, world, save, finish);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// a jet circling the island behind the menus
const showJet = createJet('#3d8bff', '#ffd43b');
scene.add(showJet);
let showTime = 0;

// ---------- screens ----------
let mode = 'menu'; // menu | brief | play | pause | result
let chosen = null;

function show(id) {
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== id;
  if (id === 'missions') drawMissions();
  if (id === 'hangar') drawHangar();
  if (id === 'home') $('totalStars').textContent = `⭐ ${totalStars()} כוכבים`;
}

function drawMissions() {
  $('missionList').replaceChildren(...game.missions.map((m, i) => {
    const b = document.createElement('button');
    const open = i === 0 || save.stars[game.missions[i - 1].id] > 0;
    const n = save.stars[m.id] || 0;
    b.className = 'card';
    b.disabled = !open;
    b.innerHTML = `<span class="ico">${open ? m.icon : '🔒'}</span><span>${i + 1}. ${m.name}</span><span class="stars">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;
    b.onclick = () => openBrief(m);
    return b;
  }));
}

function drawHangar() {
  const have = totalStars();
  $('colorList').replaceChildren(...PAINTS.map((p, i) => {
    const b = document.createElement('button');
    const open = have >= p.need;
    b.className = 'card';
    b.disabled = !open;
    b.setAttribute('aria-pressed', String(save.paint === i));
    b.innerHTML = `<span class="swatch" style="background:linear-gradient(135deg,${p.body} 65%,${p.trim} 65%)"></span><span>${p.name}</span><span>${open ? (save.paint === i ? '✔ נבחר' : 'בחרו') : `🔒 ${p.need} ⭐`}</span>`;
    b.onclick = () => { save.paint = i; persist(); paintShowJet(); drawHangar(); };
    return b;
  }));
}

function paintShowJet() {
  const p = PAINTS[save.paint] || PAINTS[0];
  const next = createJet(p.body, p.trim);
  showJet.clear();
  showJet.add(...next.children);
}

function openBrief(m) {
  chosen = m;
  mode = 'brief';
  $('briefIcon').textContent = m.icon;
  $('briefTitle').textContent = m.name;
  $('briefText').textContent = m.text;
  show('brief');
}

function startFlight(mission) {
  chosen = mission;
  mode = 'play';
  resetInput();
  show(null);
  $('hud').hidden = false;
  showJet.visible = false;
  game.start(mission, PAINTS[save.paint] || PAINTS[0]);
  document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

function toMenu(screenId = 'home') {
  mode = 'menu';
  $('hud').hidden = true;
  showJet.visible = true;
  audio.setEngine(0);
  world.setTheme('day');
  camera.fov = 62;
  camera.updateProjectionMatrix();
  show(screenId);
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  resetInput();
  audio.setEngine(0);
  show('pause');
}

function finish({ mission, won, stars, time }) {
  mode = 'result';
  resetInput();
  audio.setEngine(0);
  $('hud').hidden = true;
  const index = game.missions.indexOf(mission);
  if (won) {
    save.stars[mission.id] = Math.max(save.stars[mission.id] || 0, stars);
    persist();
  }
  const last = index === game.missions.length - 1;
  $('resTitle').textContent = !won ? 'כמעט! 💪' : last ? '🏆 אלופי השמיים!' : 'ניצחתם! 🎉';
  $('resStars').textContent = won ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🛩️';
  $('resStars').style.color = '#ffd43b';
  $('resText').textContent = !won
    ? 'הטייסים הכי טובים מנסים שוב. תצליחו!'
    : `זמן: ${time} שניות.${stars < 3 ? ' טוסו מהר יותר ושמרו על הלבבות כדי לקבל 3 כוכבים.' : ' מושלם!'}`;
  $('nextBtn').hidden = !won || last;
  $('nextBtn').onclick = () => openBrief(game.missions[index + 1]);
  audio.play(won ? 'win' : 'lose');
  show('result');
}

// ---------- buttons ----------
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { mode = 'menu'; show(b.dataset.go); };
$('startBtn').onclick = () => startFlight(chosen);
$('freeBtn').onclick = () => startFlight(game.free);
$('pauseBtn').onclick = pause;
$('resumeBtn').onclick = () => { mode = 'play'; show(null); };
$('restartBtn').onclick = () => startFlight(chosen);
$('againBtn').onclick = () => startFlight(chosen);
$('quitBtn').onclick = () => toMenu();
$('menuBtn').onclick = () => toMenu();

let resetArmed = 0;
$('resetBtn').onclick = (e) => {
  // two taps, so a child does not erase everything by accident
  if (Date.now() - resetArmed > 4000) {
    resetArmed = Date.now();
    e.target.textContent = 'בטוחים? לחצו שוב';
    return;
  }
  resetArmed = 0;
  Object.assign(save, fresh());
  persist();
  syncToggles();
  paintShowJet();
  e.target.textContent = '✔ נמחק';
};

function syncToggles() {
  audio.opts.sound = save.sound;
  audio.opts.music = save.music;
  for (const b of document.querySelectorAll('[data-opt]')) b.setAttribute('aria-pressed', String(save[b.dataset.opt]));
}
for (const b of document.querySelectorAll('[data-opt]')) {
  b.onclick = () => { save[b.dataset.opt] = !save[b.dataset.opt]; persist(); syncToggles(); };
}

let musicOn = false;
// iOS only lets audio start when a finger is lifted, so listen to both.
for (const type of ['pointerdown', 'pointerup', 'click']) {
  addEventListener(type, () => {
    audio.unlock();
    if (!musicOn) { musicOn = true; audio.startMusic(); }
  }, true);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('keydown', (e) => { if (e.code === 'Escape') pause(); });

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (mode === 'play') {
    world.update(dt);
    game.update(dt);
    if (mode === 'play') audio.setEngine(game.state.speed / 62);
  } else if (mode === 'menu' || mode === 'brief') {
    world.update(dt);
    showTime += dt;
    const a = showTime * 0.25;
    showJet.position.set(Math.cos(a) * 260, 110, Math.sin(a) * 260);
    showJet.rotation.set(0, Math.PI - a, 0.4, 'YXZ');
    const portrait = camera.aspect < 1;
    camera.position.set(Math.cos(a - 0.12) * 285, 118, Math.sin(a - 0.12) * 285);
    camera.lookAt(showJet.position.x, showJet.position.y + (portrait ? 7 : 3), showJet.position.z);
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

syncToggles();
paintShowJet();
show('home');
requestAnimationFrame(frame);

window.cloudPilots = { game, save };
