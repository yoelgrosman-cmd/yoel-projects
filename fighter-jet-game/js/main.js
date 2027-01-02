// Boot, menus, saved progress and the main loop.
import * as THREE from '../vendor/three.module.min.js';
import * as audio from './audio.js';
import { resetInput } from './input.js';
import { createWorld } from './world.js';
import { createGame, LEVELS } from './game.js';
import { createJet } from './models.js';
import { MISSIONS, EXTRA } from './missions.js';
import { resizeHud, clearHud } from './hud.js';
import { CATAPULT } from './carrier.js';

const $ = (id) => document.getElementById(id);

const PAINTS = [
  { name: 'אפור צי', body: '#8f9aa5', trim: '#c9a227' },
  { name: 'כחול לילה', body: '#22406b', trim: '#ffd43b' },
  { name: 'שחור צל', body: '#2b2f36', trim: '#e23b2e' },
  { name: 'לבן ניסוי', body: '#eef1f4', trim: '#e2572e' },
  { name: 'אדום אש', body: '#c8352d', trim: '#ffffff' },
  { name: 'הסוואת מדבר', body: '#c2a26c', trim: '#6b4f2c' },
  { name: 'ירוק ג׳ונגל', body: '#55703c', trim: '#1f2a18' },
  { name: 'ורוד ברק', body: '#ff6fc8', trim: '#5b3fd6' },
];

// ---------- saved progress ----------
const KEY = 'cloud-pilots-v1';
const fresh = () => ({ stars: {}, colors: { body: PAINTS[0].body, trim: PAINTS[0].trim }, level: 'pilot', cockpit: false, sound: true, music: true, autofire: true, invert: false, best: {} });
let save = fresh();
try { Object.assign(save, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* storage unavailable */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* ignore */ } };
const totalStars = () => MISSIONS.reduce((sum, m) => sum + (save.stars[m.id] || 0), 0);

// ---------- 3D ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 1, 6000);
const world = createWorld(scene);
const game = createGame(scene, camera, world, save, finish);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  resizeHud();
}
addEventListener('resize', resize);
resize();

// the jet on the catapult behind the menus
let showJet = null;
let showTime = 0;
function paintShowJet() {
  if (showJet) scene.remove(showJet);
  showJet = createJet(save.colors.body, save.colors.trim);
  showJet.position.copy(CATAPULT);
  for (const f of showJet.userData.flames) f.visible = false;
  scene.add(showJet);
}

// ---------- screens ----------
let mode = 'menu'; // menu | play | pause | result
let chosen = null;
let current = 'home';
let hangarReturn = 'home';

function show(id) {
  if (id === 'hangar' && current !== 'hangar') hangarReturn = current;
  current = id;
  for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== id;
  if (id === 'missions') drawMissions();
  if (id === 'hangar') drawHangar();
  if (id === 'home') $('totalStars').textContent = `⭐ ${totalStars()} מתוך ${MISSIONS.length * 3}`;
}

function drawMissions() {
  $('missionList').replaceChildren(...MISSIONS.map((m, i) => {
    const b = document.createElement('button');
    const open = i === 0 || save.stars[MISSIONS[i - 1].id] > 0;
    const n = save.stars[m.id] || 0;
    b.className = 'card';
    b.disabled = !open;
    b.innerHTML = `<span class="ico">${open ? m.icon : '🔒'}</span><span>${i + 1}. ${m.name}</span><span class="stars">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;
    b.onclick = () => openBrief(m);
    return b;
  }));
}

function setColors(body, trim) {
  save.colors = { body, trim };
  persist();
  paintShowJet();
  drawHangar();
}

function drawHangar() {
  const { body, trim } = save.colors;
  $('bodyColor').value = body;
  $('trimColor').value = trim;
  $('colorList').replaceChildren(...PAINTS.map((p) => {
    const b = document.createElement('button');
    b.className = 'card';
    b.setAttribute('aria-pressed', String(p.body === body && p.trim === trim));
    b.innerHTML = `<span class="swatch" style="background:linear-gradient(135deg,${p.body} 65%,${p.trim} 65%)"></span><span>${p.name}</span>`;
    b.onclick = () => setColors(p.body, p.trim);
    return b;
  }));
}
$('bodyColor').oninput = (e) => setColors(e.target.value, save.colors.trim);
$('trimColor').oninput = (e) => setColors(save.colors.body, e.target.value);
$('hangarDone').onclick = () => show(hangarReturn);

function openBrief(m) {
  chosen = m;
  $('briefIcon').textContent = m.icon;
  $('briefTitle').textContent = m.name;
  $('briefText').textContent = `${m.text} (רמה: ${LEVELS[save.level].name})`;
  show('brief');
}

function startFlight(mission, fromPhase = 0) {
  chosen = mission;
  mode = 'play';
  resetInput();
  show(null);
  $('hud').hidden = false;
  showJet.visible = false;
  game.start(mission, save.colors, fromPhase);
  document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
}

function leaveFlight() {
  resetInput();
  audio.setEngine(0);
  clearHud();
}

function toMenu() {
  mode = 'menu';
  leaveFlight();
  $('hud').hidden = true;
  paintShowJet();
  world.setTheme('day');
  show('home');
}

function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  resetInput();
  audio.setEngine(0);
  show('pause');
}

function finish({ mission, won, stars, time, kills, phase }) {
  mode = 'result';
  leaveFlight();
  $('hud').hidden = true;
  const index = MISSIONS.indexOf(mission);
  if (won && index >= 0) save.stars[mission.id] = Math.max(save.stars[mission.id] || 0, stars);
  if (mission.endless) save.best[mission.id] = Math.max(save.best[mission.id] || 0, kills);
  persist();
  const last = index === MISSIONS.length - 1;
  $('resTitle').textContent = mission.endless ? `פגעתם ב־${kills} מטרות!` : !won ? 'המשימה נכשלה' : last ? '🏆 אלופי הצי!' : 'המשימה הושלמה! 🎖️';
  $('resStars').textContent = won ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🪂';
  $('resStars').style.color = '#ffd43b';
  $('resText').textContent = mission.endless ? `השיא שלכם: ${save.best[mission.id]}`
    : !won ? 'טייסי צי אמיתיים מתאמנים שוב ושוב. נסו שוב, או בחרו רמה קלה יותר.'
      : `זמן: ${time} שניות.${stars < 3 ? ' כדי לקבל 3 כוכבים: מהר יותר, ועם פחות פגיעות (או נחיתה מושלמת).' : ' ביצוע מושלם!'}`;
  $('nextBtn').hidden = !won || index < 0 || last;
  $('nextBtn').onclick = () => openBrief(MISSIONS[index + 1]);
  // stage 1 is the launch itself, so there is something to skip only from stage 2 on
  $('continueBtn').hidden = won || mission.endless || phase < 2;
  $('continueBtn').onclick = () => startFlight(mission, phase);
  audio.play(won ? 'win' : 'lose');
  show('result');
}

// ---------- buttons ----------
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { mode = 'menu'; show(b.dataset.go); };
for (const b of document.querySelectorAll('[data-mode]')) b.onclick = () => openBrief(EXTRA[b.dataset.mode]);
$('startBtn').onclick = () => startFlight(chosen);
$('pauseBtn').onclick = pause;
$('viewBtn').onclick = () => { save.cockpit = !save.cockpit; persist(); };
$('resumeBtn').onclick = () => { mode = 'play'; show(null); };
$('restartBtn').onclick = () => startFlight(chosen);
$('againBtn').onclick = () => startFlight(chosen);
$('quitBtn').onclick = () => {
  // leaving an endless mode still records the score
  if (chosen.endless) finish({ mission: chosen, won: false, stars: 0, time: 0, kills: game.state.kills });
  else toMenu();
};
$('menuBtn').onclick = toMenu;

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
  for (const b of document.querySelectorAll('[data-level]')) b.setAttribute('aria-pressed', String(save.level === b.dataset.level));
}
for (const b of document.querySelectorAll('[data-opt]')) {
  b.onclick = () => { save[b.dataset.opt] = !save[b.dataset.opt]; persist(); syncToggles(); };
}
for (const b of document.querySelectorAll('[data-level]')) {
  b.onclick = () => { save.level = b.dataset.level; persist(); syncToggles(); };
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
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') pause();
  if (e.code === 'KeyV' && mode === 'play') $('viewBtn').click();
});

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  if (mode === 'play') {
    world.update(dt);
    game.update(dt);
  } else if (mode === 'menu') {
    world.update(dt);
    showTime += dt;
    const a = 0.8 + showTime * 0.15;
    const portrait = camera.aspect < 1;
    const r = portrait ? 30 : 22;
    camera.position.set(CATAPULT.x + Math.sin(a) * r, CATAPULT.y + 6, CATAPULT.z + Math.cos(a) * r);
    camera.lookAt(CATAPULT.x, CATAPULT.y + (current === 'hangar' ? 0 : 2), CATAPULT.z);
    camera.fov = 58;
    camera.updateProjectionMatrix();
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

syncToggles();
paintShowJet();
show('home');
requestAnimationFrame(frame);

window.cloudPilots = { game, save, MISSIONS, EXTRA };
