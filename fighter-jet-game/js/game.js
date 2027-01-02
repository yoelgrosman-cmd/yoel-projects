// One flight: the player, enemies, weapons, carrier operations and mission flow.
import * as THREE from '../vendor/three.module.min.js';
import { input, take, setThrottle } from './input.js';
import * as audio from './audio.js';
import { heightAt, WORLD_RADIUS } from './world.js';
import * as models from './models.js';
import * as C from './carrier.js';
import { drawHud } from './hud.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp } = THREE.MathUtils;
const damp = THREE.MathUtils.damp;
const rand = (a, b) => a + Math.random() * (b - a);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const dirOf = (yaw, pitch) => V(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

export const LEVELS = {
  cadet: { name: 'צוער', damage: 0.5, turn: 0.55, speed: 62, missileEvery: 18, assist: 5, sink: 17, missiles: 10, dodge: 0 },
  pilot: { name: 'טייס', damage: 1, turn: 0.8, speed: 76, missileEvery: 11, assist: 2.5, sink: 12, missiles: 6, dodge: 0.4 },
  ace: { name: 'אס', damage: 1.5, turn: 1.05, speed: 88, missileEvery: 8, assist: 1, sink: 9, missiles: 4, dodge: 0.65 },
};

export function createGame(scene, camera, world, settings, onEnd) {
  const root = new THREE.Group();
  scene.add(root);

  const geos = {
    shot: new THREE.BoxGeometry(0.35, 0.35, 7),
    missile: new THREE.CylinderGeometry(0.35, 0.35, 4, 6).rotateX(Math.PI / 2),
    puff: new THREE.IcosahedronGeometry(1, 0),
    bit: new THREE.TetrahedronGeometry(1.4),
  };
  const mats = new Map();
  const mat = (color, opacity = 1) => {
    const key = color + opacity;
    if (!mats.has(key)) mats.set(key, new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity }));
    return mats.get(key);
  };

  let s = null;

  // ---------- helpers ----------
  function toast(msg, secs = 1.8, priority = false) {
    if (!priority && s.toastHold > 0) return;
    $('toast').textContent = msg;
    $('toast').classList.add('show');
    s.toastLeft = secs;
    s.toastHold = priority ? secs : 0;
  }

  function add(mesh, pos) {
    if (pos) mesh.position.copy(pos);
    root.add(mesh);
    return mesh;
  }

  function particle(geo, color, pos, vel, life, size, { opacity = 1, grow = 0, gravity = 0 } = {}) {
    if (s.bits.length > 350) return;
    const mesh = add(new THREE.Mesh(geo, mat(color, opacity)), pos);
    mesh.scale.setScalar(size);
    s.bits.push({ mesh, vel, life, grow, gravity });
  }

  function burst(at, color, count = 12, size = 1) {
    for (let i = 0; i < count; i++) {
      const vel = V(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(15, 45) * Math.sqrt(size));
      particle(geos.bit, color, at, vel, rand(0.5, 1.1), size * rand(0.6, 1.4), { gravity: 30 });
    }
  }
  const smoke = (at, size = 1.5, color = '#3c3f44') =>
    particle(geos.puff, color, at, V(rand(-2, 2), rand(1, 4), rand(-2, 2)), 1.4, size, { opacity: 0.55, grow: 2.5 });
  function explode(at, size = 1) {
    audio.play('boom');
    for (const c of ['#ffd43b', '#ff7a1a', '#3c3f44']) burst(at, c, 10, size * 1.3);
    for (let i = 0; i < 6; i++) smoke(at.clone().add(V(rand(-6, 6), rand(-4, 6), rand(-6, 6))), 3 * size);
  }

  // ---------- spawning ----------
  function addTarget(kind, mesh, hp, extra) {
    const t = { kind, mesh, hp, maxHp: hp, alive: true, ...extra };
    s.targets.push(t);
    return t;
  }

  function spawnAir(kind, index, passive) {
    const a = s.yaw + rand(-0.5, 0.5) + (index % 2 ? 0.35 : -0.35);
    let pos;
    if (kind === 'bomber') pos = V((index - 1) * 220 + rand(-60, 60), 150 + index * 25, -2000 - index * 120);
    else {
      pos = s.pos.clone().addScaledVector(dirOf(a, 0), passive ? 420 + index * 140 : 750 + index * 130);
      pos.y = clamp(s.pos.y + rand(-20, 70), 90, 330);
    }
    const mesh = add(kind === 'bomber' ? models.createBomber() : passive ? models.createDrone() : models.createJet('#5a4038', '#d1302a'), pos);
    if (kind === 'fighter' && !passive) mesh.userData.gear.visible = false;
    mesh.scale.setScalar(kind === 'bomber' ? 1.1 : 1.5);
    addTarget(kind, mesh, kind === 'bomber' ? 22 : passive ? 4 : s.level === LEVELS.cadet ? 14 : 28, {
      passive, yaw: kind === 'bomber' ? Math.PI : a + Math.PI, pitch: 0, mode: 'attack', modeTime: 0,
      gunCool: rand(1, 3), burst: 0, missileCool: rand(0.5, 1) * s.level.missileEvery,
    });
  }

  function spawnShip([kind, x, z, heading]) {
    const mesh = add(models.createShip(kind), V(x, 0, z));
    mesh.rotation.y = heading;
    const hp = { boat: 14, destroyer: 45, flagship: 110 }[kind];
    addTarget('ship', mesh, hp, { ship: kind, flakCool: rand(1, 3), missileCool: s.level.missileEvery * rand(0.8, 1.6), ...mesh.userData });
  }

  function startPhase() {
    const phase = s.mission.phases[s.phase];
    for (const t of s.targets) if (!t.mesh.userData.sink) root.remove(t.mesh); // sinking ships stay
    s.targets = [];
    s.lock = null;
    s.missiles = s.level.missiles;
    s.flares = 12;
    if (phase.type === 'rings') {
      phase.spots.forEach(([x, y, z], i) => {
        const pos = V(x, Math.max(y, heightAt(x, z) + 28), z);
        const mesh = add(models.createRing(), pos);
        const other = phase.spots[i + 1] || phase.spots[i - 1];
        mesh.rotation.y = Math.atan2(other[0] - x, other[2] - z);
        addTarget('ring', mesh, 1);
      });
      toast('עברו דרך הטבעות', 2.5);
    } else if (phase.type === 'air') {
      for (let i = 0; i < phase.bombers; i++) spawnAir('bomber', i);
      for (let i = 0; i < phase.fighters; i++) spawnAir('fighter', i, phase.passive);
      toast(phase.bombers ? 'מפציצים בדרך לנושאת!' : phase.passive ? 'מזל"טי אימון מלפנים' : 'מטוסי אויב! ⚔️', 2.5, true);
    } else if (phase.type === 'ships') {
      phase.list.forEach(spawnShip);
      toast('ספינות אויב באופק! 🚢', 2.5, true);
    } else if (phase.type === 'land') {
      toast('חוזרים לנושאת. הורידו גלגלים ⚓', 3.5, true);
    } else if (phase.type === 'free') {
      toast('תהנו מהטיסה! ⚓ כדי לנחות', 3);
    }
    updateObjective();
  }

  function nextPhase() {
    if (s.mission.endless) {
      s.wave++;
      s.hp = Math.min(100, s.hp + 25);
      const phase = s.mission.phases[s.phase];
      if (phase.type === 'air') for (let i = 0; i < Math.min(2 + s.wave, 6); i++) spawnAir('fighter', i);
      else [['boat', -350 + rand(-80, 80), -900, 0.4], ['destroyer', rand(-300, 300), -1300, rand(-1, 1)], ['boat', 360, -1000, -0.4]]
        .slice(0, Math.min(1 + s.wave, 3)).forEach(spawnShip);
      s.missiles = s.level.missiles;
      s.flares = 12;
      toast(`גל ${s.wave + 1}! 🔁`, 2, true);
      return;
    }
    s.phase++;
    s.hp = Math.min(100, s.hp + 30); // quick repairs between stages
    if (s.phase >= s.mission.phases.length) finish(true, 'המשימה הושלמה! 🎖️');
    else startPhase();
  }

  function finish(won, msg) {
    if (s.ending) return;
    s.won = won;
    s.ending = 2.4;
    toast(msg, 3, true);
  }

  // ---------- start ----------
  function start(mission, colors, fromPhase = 0) {
    root.clear();
    world.setTheme(mission.theme);
    const jet = add(models.createJet(colors.body, colors.trim));
    const first = mission.phases[0];
    const level = LEVELS[settings.level] || LEVELS.pilot;
    s = {
      mission, jet, level, targets: [], shots: [], bits: [], incoming: [], flak: [], chutes: [],
      phase: 0, wave: 0, kills: 0, time: 0,
      pos: C.CATAPULT.clone(), yaw: 0, pitch: 0, roll: 0, speed: 0, throttle: 0.7, vy: 0,
      hp: 100, carrierHp: 100, missiles: level.missiles, flares: 12, decoy: 0, safe: 0,
      fireCool: 0, missileCool: 0, reload: 0, lock: null, lockTime: 0, goal: null,
      state: 'catapult', cat: 0, gear: true, landingView: false,
      toastLeft: 0, toastHold: 0, call: 0, beep: 0, ending: 0, won: false,
    };
    setThrottle(0.75);
    $('toast').classList.remove('show');
    if (fromPhase > 0) {
      // continue a failed mission from the stage it reached, already airborne
      s.phase = fromPhase;
      Object.assign(s, { state: 'fly', gear: false, speed: 92 });
      s.pos.set(0, 160, 450);
      if (mission.phases[fromPhase].type === 'land') toApproach();
      startPhase();
    } else {
      if (first.type === 'land') toApproach();
      startPhase();
      if (first.type === 'launch') toast('לחצו "שיגור"! 🛫', 60, true);
    }
    update(0);
  }

  function toApproach() {
    s.state = 'fly';
    s.pos.copy(C.approachPoint(850));
    s.yaw = C.LAND_YAW;
    s.pitch = -C.GLIDE;
    s.roll = 0;
    s.speed = 47;
    s.gear = true;
    s.safe = 2;
    setThrottle(0.33);
  }

  // ---------- damage ----------
  function hurt(amount, msg) {
    if (s.safe > 0 || s.ending) return;
    s.hp -= amount * s.level.damage;
    s.safe = 0.35;
    audio.play('ouch');
    navigator.vibrate?.(90);
    burst(s.pos, '#ff7a1a', 6, 0.5);
    if (msg) toast(msg, 1);
    if (s.hp <= 0) {
      explode(s.pos, 1.5);
      s.jet.visible = false;
      s.state = 'down';
      s.chutes.push(add(models.createChute(), s.pos));
      finish(false, 'נטשתם בשלום. 🪂');
    }
  }

  function crash(msg) {
    if (s.ending || s.state === 'down') return;
    const training = s.mission.phases[s.phase]?.type === 'land';
    if (s.level === LEVELS.ace) {
      s.safe = 0;
      s.hp = 0;
      hurt(1);
      return;
    }
    audio.play('boom');
    burst(s.pos, '#ffffff', 18, 1.4);
    s.safe = 0;
    if (s.level !== LEVELS.cadet) hurt(training ? 25 : 30);
    if (s.ending) return;
    if (landingZone()) toApproach();
    else { s.pos.y = Math.max(0, heightAt(s.pos.x, s.pos.z)) + 60; s.pitch = 0.35; s.safe = 2; }
    toast(msg, 2, true);
  }

  const landingZone = () => s.gear && s.pos.distanceTo(C.AIM) < 1300;

  // ---------- targets ----------
  function hit(t, amount, at) {
    if (!t.alive) return;
    t.hp -= amount;
    if (t.hp > 0) {
      audio.play('hit');
      burst(at || t.mesh.position, '#ffd43b', 3, 0.6);
      return;
    }
    t.alive = false;
    s.kills++;
    const p = t.mesh.position;
    if (t.kind === 'ring') {
      audio.play('ring');
      burst(p, '#ffd43b', 16);
      root.remove(t.mesh);
    } else if (t.kind === 'ship') {
      for (let i = 0; i < 4; i++) explode(p.clone().add(V(rand(-t.w, t.w), rand(4, 16), rand(-t.l, t.l) * 0.6)), t.ship === 'boat' ? 1 : 2.5);
      s.chutes.push(t.mesh); // sinks slowly
      t.mesh.userData.sink = true;
      toast(t.ship === 'boat' ? 'סירה טבעה! 💥' : 'ספינה טבעה! 💥', 1.6);
    } else {
      explode(p, t.kind === 'bomber' ? 2 : 1);
      if (!t.passive) {
        const chute = add(models.createChute(), p);
        chute.scale.setScalar(1.4);
        s.chutes.push(chute);
      }
      root.remove(t.mesh);
      toast(t.passive ? 'פגיעה! 🎯' : 'הפלה! 💥', 1.4);
    }
    updateObjective();
  }

  function updateObjective() {
    const phase = s.mission.phases[s.phase];
    if (!phase) return;
    const left = s.targets.filter((t) => t.alive).length;
    let msg = {
      launch: 'שיגור מהנושאת', rings: `⭕ טבעות: נשארו ${left}`, air: `⚔️ מטוסים: נשארו ${left}`,
      ships: `🚢 ספינות: נשארו ${left}`, land: '⚓ נחתו על הנושאת', free: 'טיסה חופשית',
    }[phase.type];
    if (phase.bombers) msg += ` · נושאת ${Math.max(0, s.carrierHp)}%`;
    if (s.mission.endless) msg = `גל ${s.wave + 1} · הפלתם ${s.kills}`;
    $('objText').textContent = msg;
  }

  // ---------- player ----------
  function flyPlayer(dt) {
    if (s.state === 'catapult') {
      s.gear = true;
      if (take('launch') && !s.cat) {
        s.cat = 0.001;
        s.toastHold = 0;
        toast('שיגור!!! 🔥', 1.4, true);
        audio.play('launch');
        setThrottle(1);
      }
      if (s.cat) {
        s.cat += dt;
        s.speed = Math.min(92, s.cat * 46);
        s.pos.z -= s.speed * dt;
        if (s.pos.z < -188) {
          s.state = 'fly';
          s.pitch = 0.2;
          s.gear = false;
          s.safe = 1.5;
          s.cat = 0;
          setThrottle(0.7);
          // a second launch after a mid-mission landing must not skip a phase
          if (s.mission.phases[s.phase].type === 'launch') nextPhase();
        }
      }
    } else if (s.state === 'trapped') {
      s.speed = Math.max(0, s.speed - 55 * dt);
      s.pos.addScaledVector(C.LAND_DIR, s.speed * dt);
    } else if (s.state === 'fly') {
      if (take('gear')) {
        s.gear = !s.gear;
        audio.play('gear');
        toast(s.gear ? 'גלגלים ווו למטה ⚓' : 'גלגלים למעלה', 1.2);
        if (s.gear && landingZone()) setThrottle(0.35);
      }
      const y = input.y * (settings.invert ? -1 : 1);
      let x = input.x;
      const want = s.gear ? 36 + Math.min(input.throttle, 1) * 34 : 38 + input.throttle ** 1.5 * 92 + (input.throttle > 0.92 ? 30 : 0);
      s.speed = damp(s.speed, want, 1.1, dt);
      // sharpest turns come at medium speed, like a real fighter
      const agility = s.gear ? 0.6 : 1.45 - clamp((s.speed - 60) / 140, 0, 0.55);
      let pitch = y * (s.gear ? 0.28 : 0.85);
      if (s.gear && landingZone()) {
        const f = C.landingFrame(s.pos);
        if (f.along < 30 && s.level !== LEVELS.ace) {
          pitch -= C.GLIDE; // trimmed for the glide slope
          if (s.level === LEVELS.cadet && f.along < -40) {
            if (Math.abs(y) < 0.2) pitch = -C.GLIDE - clamp((Math.atan2(f.height, -f.along) - C.GLIDE) * 2.5, -0.1, 0.1);
            if (Math.abs(x) < 0.2) x = clamp((angleDiff(s.yaw, C.LAND_YAW) - Math.atan(f.cross / 220)) * 1.4, -0.5, 0.5);
          }
        }
      }
      s.yaw -= x * agility * dt;
      s.roll = damp(s.roll, -x * 1.15, 5, dt);
      s.pitch = damp(s.pitch, pitch, 3, dt);
      if (Math.hypot(s.pos.x, s.pos.z) > WORLD_RADIUS) {
        s.yaw += clamp(angleDiff(Math.atan2(s.pos.x, s.pos.z), s.yaw), -1.4 * dt, 1.4 * dt);
        toast('חוזרים לאזור הצי ↩️', 1);
      }
      const move = dirOf(s.yaw, s.pitch).multiplyScalar(s.speed * dt);
      const sag = s.speed < 40 ? (40 - s.speed) * 1.6 * dt : 0; // close to the stall the jet sinks
      s.vy = dt ? (move.y - sag) / dt : 0;
      s.pos.add(move);
      s.pos.y = Math.min(s.pos.y - sag, 560);
      checkSurfaces();
    }

    s.jet.rotation.set(s.pitch + (s.gear && s.state === 'fly' ? 0.08 : 0), s.yaw, s.roll, 'YXZ');
    s.jet.position.copy(s.pos);
    const { flames, gear } = s.jet.userData;
    gear.visible = s.gear;
    for (const f of flames) {
      f.visible = input.throttle > 0.15 && s.state !== 'trapped';
      f.scale.z = (input.throttle > 0.92 ? 2 : 0.5 + input.throttle * 0.5) * rand(0.85, 1.15);
    }
  }

  function checkSurfaces() {
    const p = s.pos;
    if (C.hitsIsland(p)) return crash('פגעתם במגדל הנושאת!');
    if (C.onDeck(p) && p.y <= C.DECK_Y + C.GEAR) {
      if (p.y < C.DECK_Y - 3) return crash('פגעתם בדופן הנושאת! גבוה יותר');
      return touchdown();
    }
    if (p.y < Math.max(0, heightAt(p.x, p.z)) + 4) crash(heightAt(p.x, p.z) > 0 ? 'פגעתם בקרקע! משכו למעלה' : 'נגעתם במים! משכו למעלה');
    for (const t of s.targets) {
      if (t.alive && t.kind === 'ship' && inShip(t, p, 2)) return crash('פגעתם בספינה!');
    }
  }

  function touchdown() {
    const f = C.landingFrame(s.pos);
    const sink = -s.vy;
    if (!s.gear) return crash('שכחתם להוריד גלגלים!');
    if (sink > s.level.sink || Math.abs(s.roll) > 0.35) return crash('נחיתה קשה מדי! עדינות');
    const inWires = f.along > C.CATCH_FROM && f.along < C.CATCH_TO && Math.abs(f.cross) < 18;
    s.pos.y = C.DECK_Y + C.GEAR;
    if (inWires && s.speed < 60) {
      s.state = 'trapped';
      s.pitch = s.roll = 0;
      s.yaw = C.LAND_YAW;
      audio.play('trap');
      navigator.vibrate?.(150);
      const wire = clamp(Math.floor((f.along + 40) / 25) + 1, 1, 4);
      const grade = Math.abs(f.along) < 25 && Math.abs(f.cross) < 8 ? 'נחיתה מושלמת' : 'נחיתה טובה';
      s.perfect = grade === 'נחיתה מושלמת';
      if (s.mission.phases[s.phase]?.type === 'land') finish(true, `${grade}! כבל ${wire} ⚓`);
      else { toast(`${grade}! כבל ${wire} ⚓`, 2.5, true); s.relaunch = 3.5; }
    } else {
      s.pitch = 0.22;
      s.pos.y += 1;
      setThrottle(1);
      audio.play('boing');
      toast('בולטר! פספסתם את הכבלים, נסו שוב 🔁', 2.5, true);
    }
  }

  /** Landing signal officer calls and automatic switching of the landing display. */
  function carrierOps(dt) {
    if (s.relaunch && (s.relaunch -= dt) <= 0) {
      s.relaunch = 0;
      s.state = 'catapult';
      s.cat = 0;
      s.missiles = s.level.missiles;
      s.flares = 12;
      s.pos.copy(C.CATAPULT);
      s.yaw = 0;
      setThrottle(0.75);
      toast('לחצו "שיגור" להמראה נוספת', 4, true);
    }
    const f = C.landingFrame(s.pos);
    s.landingView = s.state === 'fly' && s.gear && f.along < 20 && f.along > -1400 && Math.abs(angleDiff(s.yaw, C.LAND_YAW)) < 1;
    s.call -= dt;
    if (!s.landingView || f.along < -700 || f.along > -60 || s.call > 0) return;
    const err = Math.atan2(f.height, -f.along) - C.GLIDE;
    const msg = s.speed < 40 ? 'לאט מדי, תנו כוח!' : err < -0.022 ? 'נמוך! משכו וכוח!' : err > 0.03 ? 'גבוה, הורידו אף'
      : f.cross > -f.along * 0.04 ? 'קצת שמאלה' : f.cross < f.along * 0.04 ? 'קצת ימינה' : s.speed > 56 ? 'מהר מדי, פחות כוח' : 'מצוין, המשיכו כך';
    s.call = 2.2;
    toast(`🎧 ${msg}`, 1.4);
  }

  // ---------- weapons ----------
  function updateLock(dt, fwd) {
    let best = null;
    let score = Infinity;
    for (const t of s.targets) {
      if (!t.alive || t.kind === 'ring') continue;
      const to = t.mesh.position.clone().sub(s.pos);
      const dist = to.length();
      // ships sit far below: height counts less, so no steep dive is needed to lock
      if (t.kind === 'ship') to.y = fwd.y * dist + (to.y - fwd.y * dist) * 0.3;
      const angle = to.angleTo(fwd);
      const range = t.kind === 'ship' ? 900 : 750;
      if (dist < range && angle < (t === s.lock ? 0.42 : 0.28) && dist * (1 + angle * 3) < score) {
        best = t;
        score = dist * (1 + angle * 3) * (t === s.lock ? 0.6 : 1);
      }
    }
    if (best !== s.lock) { s.lock = best; s.lockTime = 0; }
    else if (best) {
      const before = s.lockTime;
      s.lockTime += dt;
      if (before < 0.9 && s.lockTime >= 0.9) audio.play('lock');
    }
  }

  function shoot(dir, missile, target) {
    const mesh = add(new THREE.Mesh(missile ? geos.missile : geos.shot, mat(missile ? '#f4f6f8' : '#ffe27a')));
    mesh.position.copy(s.pos).addScaledVector(dir, 7);
    mesh.lookAt(mesh.position.clone().add(dir));
    s.shots.push({ mesh, dir: dir.clone(), missile, target, speed: missile ? 120 : 520, life: missile ? 6 : 1 });
    audio.play(missile ? 'missile' : 'shoot');
  }

  function weapons(dt, fwd) {
    updateLock(dt, fwd);
    s.fireCool -= dt;
    s.missileCool -= dt;
    const wantMissile = take('missile');
    // the weapons crew "reloads" slowly so nobody is left without missiles for good
    if (s.missiles < s.level.missiles && (s.reload += dt) > 12) { s.reload = 0; s.missiles++; }
    if (take('flare') && s.flares > 0 && s.state === 'fly') {
      s.flares--;
      s.decoy = 1.6;
      audio.play('flare');
      for (let i = 0; i < 10; i++) {
        particle(geos.puff, '#fff2a8', s.pos, dirOf(s.yaw + Math.PI + rand(-0.8, 0.8), rand(-0.7, 0.2)).multiplyScalar(rand(20, 45)), 1.3, 1.1, { gravity: 18 });
      }
    }
    if (s.state !== 'fly' || s.gear || s.ending) return;
    const locked = s.lock && s.lockTime >= 0.9;
    const auto = settings.autofire && s.level === LEVELS.cadet && s.lock && s.pos.distanceTo(s.lock.mesh.position) < 380;
    if ((input.fire || auto) && s.fireCool <= 0) {
      s.fireCool = 0.09;
      const dir = fwd.clone();
      dir.x += rand(-0.008, 0.008);
      dir.y += rand(-0.008, 0.008);
      shoot(dir.normalize(), false, s.lock);
    }
    if (wantMissile && s.missileCool <= 0) {
      if (s.missiles > 0) {
        s.missiles--;
        s.missileCool = 1.1;
        let target = locked ? s.lock : null;
        // a skilled enemy pilot can drop flares and break the lock
        if (target?.kind === 'fighter' && !target.passive && Math.random() < s.level.dodge) {
          target.mode = 'evade';
          target.modeTime = 2.5;
          target.side = Math.random() < 0.5 ? -1 : 1;
          for (let i = 0; i < 8; i++) particle(geos.puff, '#fff2a8', target.mesh.position, V(rand(-30, 30), rand(-30, 5), rand(-30, 30)), 1.2, 1.4);
          target = null;
          toast('האויב שחרר נורים! שגרו שוב', 1.4);
        }
        shoot(fwd, true, target);
        if (!locked) toast('בלי נעילה! החזיקו את המטרה בכוונת', 1.4);
      } else toast('נגמרו הטילים. תותח!', 1.2);
    }
  }

  function inShip(t, p, pad) {
    const dx = p.x - t.mesh.position.x;
    const dz = p.z - t.mesh.position.z;
    const a = t.mesh.rotation.y;
    const lx = dx * Math.cos(a) - dz * Math.sin(a);
    const lz = dx * Math.sin(a) + dz * Math.cos(a);
    return Math.abs(lx) < t.w + pad && Math.abs(lz) < t.l + pad && p.y < t.h + pad;
  }

  function updateShots(dt) {
    for (const shot of s.shots) {
      shot.life -= dt;
      const t = shot.target;
      if (t?.alive) {
        const aim = t.mesh.position.clone();
        if (t.kind === 'ship') aim.y = 10;
        const want = aim.sub(shot.mesh.position).normalize();
        shot.dir.lerp(want, Math.min(1, (shot.missile ? 3.2 : s.level.assist) * dt)).normalize();
      }
      if (shot.missile) {
        shot.speed = Math.min(300, shot.speed + 220 * dt);
        if (Math.random() < 0.7) smoke(shot.mesh.position, 0.8, '#dfe4e8');
      }
      const from = shot.mesh.position.clone();
      shot.mesh.position.addScaledVector(shot.dir, shot.speed * dt);
      shot.mesh.lookAt(shot.mesh.position.clone().add(shot.dir));
      const path = new THREE.Line3(from, shot.mesh.position);
      const near = V();
      for (const target of s.targets) {
        if (!target.alive || target.kind === 'ring') continue;
        let struck;
        if (target.kind === 'ship') struck = inShip(target, shot.mesh.position, 2) || inShip(target, path.getCenter(near), 2);
        else {
          path.closestPointToPoint(target.mesh.position, true, near);
          struck = near.distanceTo(target.mesh.position) < (target.kind === 'bomber' ? 17 : shot.missile ? 14 : 8);
        }
        if (struck) {
          hit(target, shot.missile ? 14 : target.kind === 'ship' ? 0.8 : 1, shot.mesh.position);
          if (shot.missile) explode(shot.mesh.position, 0.6);
          shot.life = 0;
          break;
        }
      }
      if (shot.mesh.position.y < 0) shot.life = 0;
    }
    s.shots = s.shots.filter((x) => x.life > 0 || void root.remove(x.mesh));
  }

  // ---------- enemies ----------
  function enemyMissile(from) {
    if (s.incoming.length >= 2) return;
    const mesh = add(new THREE.Mesh(geos.missile, mat('#ff3b30')), from);
    mesh.scale.setScalar(1.4);
    const dir = s.pos.clone().sub(from).normalize();
    s.incoming.push({ mesh, dir, speed: 105, life: 9, decoyed: false });
    toast('⚠️ טיל! נורים ופנייה חדה!', 1.8, true);
  }

  function enemyGun(from, dir, spread) {
    const d = dir.clone();
    d.x += rand(-spread, spread);
    d.y += rand(-spread, spread);
    d.z += rand(-spread, spread);
    const mesh = add(new THREE.Mesh(geos.shot, mat('#ff6a3d')), from);
    mesh.lookAt(from.clone().add(d));
    s.incoming.push({ mesh, dir: d.normalize(), speed: 330, life: 1.1, bullet: true });
  }

  function flyEnemy(t, dt) {
    const p = t.mesh.position;
    const to = s.pos.clone().sub(p);
    const dist = to.length();
    const fwd = dirOf(t.yaw, t.pitch);
    let speed;
    let turn;
    let goalYaw;
    let goalY;
    if (t.kind === 'bomber') {
      speed = 24;
      turn = 0.3;
      goalYaw = Math.atan2(p.x, p.z); // heads for the carrier
      goalY = p.z < -500 ? 150 : 90;
      if (Math.hypot(p.x, p.z) < 110) {
        t.alive = false;
        root.remove(t.mesh);
        s.carrierHp -= 40;
        explode(V(rand(-20, 20), C.DECK_Y + 5, rand(-80, 80)), 3);
        toast('הנושאת נפגעה! 🔥', 2.5, true);
        updateObjective();
        if (s.carrierHp <= 0) finish(false, 'הנושאת נפגעה קשה מדי');
        return;
      }
      t.gunCool -= dt;
      if (dist < 240 && t.gunCool <= 0) { // tail gunner
        t.gunCool = 0.5;
        enemyGun(p, to.normalize(), 0.05);
      }
    } else if (t.passive) {
      speed = 34;
      turn = 0.22;
      goalYaw = t.yaw + 1;
      goalY = p.y;
    } else {
      speed = s.level.speed * (dist > 600 ? 1.35 : 1);
      turn = s.level.turn;
      const chasing = fwd.angleTo(to) < 1.2;
      const playerBehind = dirOf(s.yaw, s.pitch).angleTo(to.clone().negate()) < 0.5 && dist < 320;
      t.modeTime -= dt;
      if (t.mode === 'attack' && dist < 90) { t.mode = 'extend'; t.modeTime = rand(2, 3.5); t.side = Math.random() < 0.5 ? -1 : 1; }
      else if (t.mode === 'attack' && playerBehind && t.modeTime < -4) { t.mode = 'evade'; t.modeTime = rand(2, 3); t.side = Math.random() < 0.5 ? -1 : 1; }
      else if (t.mode !== 'attack' && t.modeTime <= 0) t.mode = 'attack';
      const toYaw = Math.atan2(-to.x, -to.z);
      goalYaw = t.mode === 'attack' ? toYaw : t.mode === 'extend' ? toYaw + Math.PI + t.side * 0.6 : t.yaw + t.side * 1.5;
      goalY = t.mode === 'evade' ? p.y + t.side * 60 : s.pos.y;
      if (t.mode === 'evade') turn *= 1.25;
      t.gunCool -= dt;
      t.missileCool -= dt;
      if (chasing && s.state === 'fly' && !s.ending) {
        const angle = fwd.angleTo(to);
        if (dist < 300 && angle < 0.22 && t.gunCool <= 0) {
          t.burst++;
          t.gunCool = t.burst % 5 ? 0.12 : rand(1.4, 2.6);
          const lead = s.pos.clone().addScaledVector(dirOf(s.yaw, s.pitch), (s.speed * dist) / 330);
          enemyGun(p, lead.sub(p).normalize(), s.level === LEVELS.ace ? 0.018 : 0.035);
        }
        if (dist > 220 && dist < 750 && angle < 0.4 && t.missileCool <= 0) {
          t.missileCool = s.level.missileEvery * rand(0.9, 1.5);
          enemyMissile(p);
        }
      }
    }
    const floor = Math.max(0, heightAt(p.x, p.z)) + 45;
    goalY = clamp(goalY, floor, 420);
    const dyaw = angleDiff(goalYaw, t.yaw);
    const step = clamp(dyaw, -turn * dt, turn * dt);
    t.yaw += step;
    t.pitch = damp(t.pitch, clamp((goalY - p.y) / 120, -0.45, 0.45), 2, dt);
    p.addScaledVector(dirOf(t.yaw, t.pitch), speed * dt);
    if (p.y < floor - 20) p.y = floor - 20;
    t.mesh.rotation.set(t.pitch, t.yaw, dt ? clamp((step / dt) * 1.1, -1.1, 1.1) : 0, 'YXZ');
    if (t.hp < t.maxHp * 0.5 && Math.random() < 0.3) smoke(p, 1.6);
    if (dist < (t.kind === 'bomber' ? 16 : 9) && s.safe <= 0) {
      hurt(25, 'התנגשות!');
      hit(t, 30);
    }
  }

  function shipDefense(t, dt) {
    const p = t.mesh.position;
    const dist = p.distanceTo(s.pos);
    if (t.hp < t.maxHp * 0.6 && Math.random() < 0.15) smoke(p.clone().add(V(rand(-6, 6), t.h * 0.5, rand(-20, 20))), 4);
    if (s.state !== 'fly' || s.ending) return;
    const gun = p.clone().setY(t.h * 0.7);
    t.flakCool -= dt;
    if (t.flakCool <= 0 && dist < 650) {
      t.flakCool = (t.ship === 'boat' ? 2.2 : 1) / (0.5 + s.level.damage * 0.5);
      const time = dist / 260;
      const at = s.pos.clone().addScaledVector(dirOf(s.yaw, s.pitch), s.speed * time);
      const err = s.level === LEVELS.ace ? 16 : 30;
      at.add(V(rand(-err, err), rand(-err, err) * 0.6, rand(-err, err)));
      s.flak.push({ at, time });
      particle(geos.puff, '#ffd43b', gun, V(), 0.12, 3);
    }
    t.missileCool -= dt;
    if (t.ship !== 'boat' && t.missileCool <= 0 && dist > 300 && dist < 800) {
      t.missileCool = s.level.missileEvery * rand(1, 1.8);
      enemyMissile(gun);
    }
  }

  function updateEnemies(dt) {
    for (const t of s.targets) {
      if (!t.alive) continue;
      if (t.kind === 'ring') {
        if (t === s.targets.find((x) => x.alive) && t.mesh.position.distanceTo(s.pos) < 23) hit(t, 1);
      } else if (t.kind === 'ship') shipDefense(t, dt);
      else if (s.state !== 'catapult') flyEnemy(t, dt);
    }
    for (const f of s.flak) {
      f.time -= dt;
      if (f.time > 0) continue;
      smoke(f.at, 5, '#26282c');
      burst(f.at, '#ff7a1a', 5, 1);
      audio.play('flak');
      if (f.at.distanceTo(s.pos) < 16) hurt(9, 'אש נ"מ!');
    }
    s.flak = s.flak.filter((f) => f.time > 0);

    for (const m of s.incoming) {
      m.life -= dt;
      const pos = m.mesh.position;
      if (!m.bullet) {
        if (s.decoy > 0 && !m.decoyed && (s.level === LEVELS.cadet || pos.distanceTo(s.pos) < 420)) {
          m.decoyed = true;
          m.life = Math.min(m.life, 1.2);
          toast('הטיל הוטעה! 👍', 1.2, true);
        }
        if (!m.decoyed) {
          // limited turn rate, so a hard turn can beat the missile
          const want = s.pos.clone().sub(pos).normalize();
          const angle = m.dir.angleTo(want);
          if (angle > 1.6) m.decoyed = true;
          else if (angle > 0.001) m.dir.lerp(want, Math.min(1, ((s.level === LEVELS.ace ? 1 : 0.75) * dt) / angle)).normalize();
        }
        m.speed = Math.min(170, m.speed + 40 * dt);
        if (Math.random() < 0.7) smoke(pos, 0.8, '#c9ced4');
        m.mesh.lookAt(pos.clone().add(m.dir));
      }
      pos.addScaledVector(m.dir, m.speed * dt);
      if (s.state === 'fly' && pos.distanceTo(s.pos) < (m.bullet ? 6 : 10)) {
        m.life = 0;
        if (m.bullet) hurt(5);
        else { s.safe = 0; explode(s.pos, 0.6); hurt(28, 'נפגעתם מטיל!'); }
      }
      if (pos.y < 0) m.life = 0;
    }
    s.incoming = s.incoming.filter((m) => (m.life > 0 && !s.ending) || void root.remove(m.mesh));
    if (s.incoming.some((m) => !m.bullet && !m.decoyed) && (s.beep -= dt) <= 0) {
      s.beep = 0.3;
      audio.play('warn');
    }
  }

  function updateEffects(dt) {
    for (const b of s.bits) {
      b.life -= dt;
      b.vel.y -= b.gravity * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.scale.addScalar(b.grow * dt);
    }
    s.bits = s.bits.filter((x) => x.life > 0 || void root.remove(x.mesh));
    for (const c of s.chutes) {
      if (c.userData.sink) {
        c.position.y -= 3.5 * dt;
        c.rotation.z = Math.min(0.5, c.rotation.z + 0.08 * dt);
        if (c.position.y > -30 && Math.random() < 0.25) smoke(c.position.clone().setY(8), 5);
      } else if (c.position.y > 2) c.position.y -= 11 * dt;
    }
  }

  // ---------- camera ----------
  function updateCamera(dt) {
    const cockpit = settings.cockpit && s.state !== 'down';
    const portrait = camera.aspect < 1;
    const burner = input.throttle > 0.92 && s.state === 'fly' && !s.gear;
    s.jet.visible = !cockpit && s.state !== 'down';
    if (cockpit) {
      camera.position.copy(s.pos).add(V(0, 1.5, -1.5).applyEuler(s.jet.rotation));
      camera.rotation.set(s.pitch - (portrait ? 0.08 : 0.05), s.yaw, s.roll, 'YXZ');
    } else {
      const heading = dirOf(s.yaw, s.pitch);
      const want = s.pos.clone().addScaledVector(heading, -(portrait ? 34 : 24));
      want.y += s.gear ? 8 : 6.5;
      if (s.state === 'trapped') want.y += 5;
      if (dt && camera.position.distanceTo(want) < 60) camera.position.lerp(want, 1 - Math.exp(-10 * dt));
      else camera.position.copy(want);
      camera.up.set(0, 1, 0);
      camera.lookAt(s.pos.clone().addScaledVector(heading, 40).add(V(0, 2, 0)));
      camera.rotateZ(s.roll * 0.25);
    }
    camera.fov = damp(camera.fov, (portrait ? 78 : 64) + (burner ? 10 : 0), 4, dt || 1);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  function chooseGoal() {
    const phase = s.mission.phases[s.phase];
    if (!phase || s.state !== 'fly') return null;
    if (phase.type === 'land') return s.landingView ? null : C.approachPoint(s.gear ? 500 : 900);
    const alive = s.targets.filter((t) => t.alive);
    if (phase.type === 'rings') return alive[0]?.mesh.position;
    let best = null;
    for (const t of alive) if (!best || t.mesh.position.distanceToSquared(s.pos) < best.distanceToSquared(s.pos)) best = t.mesh.position;
    return best;
  }

  function updateButtons() {
    $('launchBtn').hidden = !(s.state === 'catapult' && !s.cat);
    $('missileBtn').querySelector('b').textContent = s.missiles;
    $('flareBtn').querySelector('b').textContent = s.flares;
    $('gearBtn').classList.toggle('lit', s.gear);
    const hp = Math.max(0, Math.round(s.hp));
    $('hpFill').style.width = `${hp}%`;
    $('hpFill').style.background = hp > 60 ? '#3fd06a' : hp > 30 ? '#ffb02e' : '#ff4d3d';
  }

  function update(dt) {
    s.time += dt;
    s.safe = Math.max(0, s.safe - dt);
    s.decoy = Math.max(0, s.decoy - dt);
    s.throttle = input.throttle;
    if (s.toastHold > 0) s.toastHold -= dt;
    if (s.toastLeft > 0 && (s.toastLeft -= dt) <= 0) $('toast').classList.remove('show');

    flyPlayer(dt);
    carrierOps(dt);
    weapons(dt, dirOf(s.yaw, s.pitch));
    updateEnemies(dt);
    updateShots(dt);
    updateEffects(dt);

    // advance when every target of this phase is gone
    const type = s.mission.phases[s.phase]?.type;
    if (['rings', 'air', 'ships'].includes(type) && !s.ending && !s.targets.some((t) => t.alive)) nextPhase();

    s.goal = chooseGoal();
    updateCamera(dt);
    updateButtons();
    drawHud(s, camera, settings.cockpit && s.state !== 'down');
    audio.setEngine(s.state === 'down' ? 0 : 0.3 + input.throttle * 1.2);

    if (s.ending && dt) {
      s.ending -= dt;
      if (s.ending <= 0) {
        s.ending = 0;
        const fast = !s.mission.par || s.time <= s.mission.par;
        const clean = s.mission.phases.length === 1 ? s.perfect : s.hp >= 70;
        onEnd({ mission: s.mission, won: s.won, stars: s.won ? 1 + (fast ? 1 : 0) + (clean ? 1 : 0) : 0, time: Math.round(s.time), kills: s.kills, phase: s.phase });
      }
    }
  }

  return { start, update, get state() { return s; } };
}
