// One flight: player, targets, shots, effects and the in-game HUD.
import * as THREE from '../vendor/three.module.min.js';
import { input } from './input.js';
import * as audio from './audio.js';
import { heightAt, WORLD_RADIUS } from './world.js';
import * as models from './models.js';
import { MISSIONS, FREE_FLIGHT } from './missions.js';

const $ = (id) => document.getElementById(id);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;

const SPEED = 62;
const TURBO = 125;
const MAX_HEARTS = 5;
const BOSS_HP = 110;
const RADIUS = { rings: 24, balloons: 11, stars: 18, robots: 11, boss: 38 };

export function createGame(scene, camera, world, settings, onEnd) {
  const root = new THREE.Group();
  scene.add(root);

  const shotGeo = new THREE.SphereGeometry(0.9, 6, 6);
  const shotMat = new THREE.MeshBasicMaterial({ color: '#fff27a' });
  const missileGeo = new THREE.ConeGeometry(1.2, 5, 8).rotateX(-Math.PI / 2);
  const missileMat = new THREE.MeshBasicMaterial({ color: '#ff5d3b' });
  const bubbleGeo = new THREE.SphereGeometry(3.2, 10, 8);
  const bubbleMat = new THREE.MeshBasicMaterial({ color: '#ff5df0', transparent: true, opacity: 0.8 });
  const bitGeo = new THREE.TetrahedronGeometry(1.6);
  const bitMats = new Map();

  const radar = $('radar').getContext('2d');
  let s = null; // state of the current flight

  function start(mission, colors) {
    root.clear();
    world.setTheme(mission.theme);
    const jet = models.createJet(colors.body, colors.trim);
    root.add(jet);
    const targets = mission.spots.map(([x, y, z], i) => {
      y = Math.max(y, heightAt(x, z) + 30);
      let mesh;
      if (mission.type === 'rings') mesh = models.createRing();
      else if (mission.type === 'balloons') mesh = models.createBalloon();
      else if (mission.type === 'stars') mesh = models.createStar();
      else if (mission.type === 'robots') mesh = models.createRobot();
      else mesh = models.createBlimp();
      mesh.position.set(x, y, z);
      if (mission.type === 'rings') {
        const next = mission.spots[i + 1] || mission.spots[i - 1];
        const from = mission.spots[i + 1] ? 1 : -1;
        mesh.rotation.y = Math.atan2((next[0] - x) * from, (next[2] - z) * from);
      }
      root.add(mesh);
      return { mesh, base: V(x, y, z), phase: i * 1.7, cool: 2 + i * 0.4, hp: mission.type === 'boss' ? BOSS_HP : mission.type === 'robots' ? 3 : 1, alive: true };
    });
    s = {
      mission, jet, targets,
      pos: V(0, 90, 450), yaw: 0, pitch: 0, roll: 0, speed: SPEED,
      hearts: MAX_HEARTS, safe: 0, time: 0, done: 0, shots: [], bubbles: [], bits: [],
      fireCool: 0, missileCool: 0, toastLeft: 0, ending: 0, won: false, freeTimer: 0,
    };
    camera.position.set(0, 100, 485);
    $('hearts').hidden = !['robots', 'boss'].includes(mission.type);
    $('bossBar').hidden = mission.type !== 'boss';
    $('fireBtn').hidden = $('crosshair').hidden = !mission.weapons;
    $('missileBtn').hidden = !mission.weapons;
    updateObjective();
    updateHearts();
    toast(mission.type === 'free' ? 'תהנו מהטיסה! 🌤️' : 'קדימה, טייסים! 🛫');
    update(0);
  }

  function toast(text, secs = 1.6) {
    $('toast').textContent = text;
    $('toast').classList.add('show');
    s.toastLeft = secs;
  }

  function updateObjective() {
    const m = s.mission;
    let text = 'טיסה חופשית';
    if (m.type === 'boss') text = 'עצרו את הספינה הענקית!';
    else if (m.type !== 'free') text = `${m.icon} ${m.label}: ${s.done} מתוך ${s.targets.length}`;
    else if (s.done) text = `🎈 פוצצתם ${s.done}`;
    $('objText').textContent = text;
    if (m.type === 'boss') $('bossBar').firstElementChild.style.width = `${Math.max(0, s.targets[0].hp / BOSS_HP) * 100}%`;
  }

  function updateHearts() {
    $('hearts').textContent = '❤️'.repeat(s.hearts) + '🤍'.repeat(MAX_HEARTS - s.hearts);
  }

  function burst(at, color, count = 14, size = 1) {
    if (!bitMats.has(color)) bitMats.set(color, new THREE.MeshBasicMaterial({ color }));
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(bitGeo, bitMats.get(color));
      mesh.position.copy(at);
      mesh.scale.setScalar(size * (0.6 + Math.random()));
      root.add(mesh);
      const vel = V(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(20 + Math.random() * 40 * size);
      s.bits.push({ mesh, vel, life: 0.6 + Math.random() * 0.5 });
    }
  }

  function damage(target, amount) {
    if (!target.alive) return;
    target.hp -= amount;
    const type = s.mission.type;
    if (target.hp > 0) {
      audio.play('hit');
      burst(target.mesh.position, '#ffffff', 4, 0.7);
      updateObjective();
      return;
    }
    target.alive = false;
    root.remove(target.mesh);
    s.done++;
    if (type === 'balloons' || type === 'free') {
      audio.play('pop');
      burst(target.mesh.position, target.mesh.userData.color, 18);
    } else if (type === 'rings' || type === 'stars') {
      audio.play('ring');
      burst(target.mesh.position, '#ffd43b', 16);
    } else {
      audio.play('boom');
      const big = type === 'boss';
      for (const c of ['#ffd43b', '#ff8a2a', '#c9b8ff']) burst(target.mesh.position, c, big ? 40 : 10, big ? 3 : 1.2);
    }
    updateObjective();
    if (type !== 'free' && s.done === s.targets.length) {
      s.ending = 1.8;
      s.won = true;
      toast('כל הכבוד! 🎉', 3);
    } else {
      toast(['יופי!', 'מעולה!', 'וואו!', 'אלופים!'][(Math.random() * 4) | 0], 0.9);
    }
  }

  function hurt() {
    if (s.safe > 0 || s.ending) return;
    s.hearts--;
    s.safe = 1.8;
    audio.play('ouch');
    updateHearts();
    navigator.vibrate?.(80);
    if (s.hearts <= 0) {
      s.ending = 1.2;
      toast('אופס! ננסה שוב', 3);
    }
  }

  const forward = () => V(0, 0, -1).applyEuler(s.jet.rotation);
  const solid = () => ['balloons', 'robots', 'boss', 'free'].includes(s.mission.type);

  /** Nearest shootable target inside a cone in front of the jet. */
  function lockTarget(dir, maxAngle, maxDist) {
    let best = null;
    let bestScore = Infinity;
    for (const t of s.targets) {
      if (!t.alive) continue;
      const to = t.mesh.position.clone().sub(s.pos);
      const dist = to.length();
      const angle = to.angleTo(dir);
      if (dist < maxDist && angle < maxAngle && dist * (1 + angle * 3) < bestScore) {
        best = t;
        bestScore = dist * (1 + angle * 3);
      }
    }
    return best;
  }

  function fire(dir, missile, target) {
    const mesh = new THREE.Mesh(missile ? missileGeo : shotGeo, missile ? missileMat : shotMat);
    mesh.position.copy(s.pos).addScaledVector(dir, 6);
    root.add(mesh);
    s.shots.push({ mesh, dir: dir.clone(), missile, target, speed: missile ? 210 : 420, life: missile ? 4 : 1.4 });
    audio.play(missile ? 'missile' : 'shoot');
  }

  function flyPlayer(dt) {
    const x = s.ending && !s.won ? 0 : input.x;
    let y = input.y * (settings.invert ? -1 : 1);
    s.speed = damp(s.speed, input.turbo ? TURBO : SPEED, 2, dt);
    s.yaw -= x * 1.25 * dt;
    s.roll = damp(s.roll, -x * 0.95, 5, dt);
    // stick released: the jet levels itself out
    s.pitch = damp(s.pitch, y * 0.7, 3.5, dt);

    // gentle "turn around" at the edge of the world
    if (Math.hypot(s.pos.x, s.pos.z) > WORLD_RADIUS) {
      const home = Math.atan2(s.pos.x, s.pos.z);
      const diff = Math.atan2(Math.sin(home - s.yaw), Math.cos(home - s.yaw));
      s.yaw += clamp(diff, -1.6 * dt, 1.6 * dt);
      if (!s.toastLeft) toast('חוזרים אל האיים ↩️', 1.2);
    }

    s.jet.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ');
    s.pos.addScaledVector(forward(), s.speed * dt);

    const floor = Math.max(0, heightAt(s.pos.x, s.pos.z)) + 9;
    if (s.pos.y < floor) {
      s.pos.y = floor;
      if (s.pitch < -0.05) {
        s.pitch = 0.5;
        audio.play('boing');
        burst(s.pos.clone().setY(floor - 6), '#ffffff', 8, 0.8);
        toast('הופה! ⤴️', 0.8);
      }
    }
    if (s.pos.y > 520) s.pos.y = 520;

    s.jet.position.copy(s.pos);
    s.jet.visible = !(s.safe > 0 && Math.floor(s.safe * 10) % 2);
    const flame = s.jet.userData.flame;
    flame.scale.z = (input.turbo ? 1.9 : 1) * (0.85 + Math.random() * 0.3);
  }

  function updateTargets(dt) {
    const type = s.mission.type;
    for (const t of s.targets) {
      if (!t.alive) continue;
      const p = t.mesh.position;
      const a = s.time * 0.5 + t.phase;
      if (type === 'stars') t.mesh.rotation.y += dt * 2.5;
      if (type === 'balloons' || type === 'free') p.y = t.base.y + Math.sin(s.time + t.phase) * 4;
      if (type === 'robots') {
        p.set(t.base.x + Math.sin(a) * 60, t.base.y + Math.sin(a * 1.7) * 18, t.base.z + Math.cos(a) * 60);
        t.mesh.lookAt(s.pos);
        t.mesh.userData.prop.rotation.y += dt * 18;
      }
      if (type === 'boss') {
        p.set(t.base.x + Math.sin(a * 0.4) * 180, t.base.y + Math.sin(a) * 20, t.base.z + Math.cos(a * 0.4) * 120);
        t.mesh.lookAt(s.pos.x, p.y, s.pos.z);
      }

      const dist = p.distanceTo(s.pos);
      if (type === 'rings' || type === 'stars' || type === 'balloons' || type === 'free') {
        // flying into a balloon pops it too
        if (dist < RADIUS[type === 'free' ? 'balloons' : type]) damage(t, t.hp);
      } else {
        if (dist < RADIUS[type]) {
          if (type !== 'boss') hurt(); // the giant ship only pushes you away
          s.pos.addScaledVector(s.pos.clone().sub(p).normalize(), RADIUS[type] - dist);
        }
        t.cool -= dt;
        if (t.cool <= 0 && dist < 480 && !s.ending) {
          t.cool = (type === 'boss' ? 3 : 3.8) + Math.random() * 1.5;
          const mesh = new THREE.Mesh(bubbleGeo, bubbleMat);
          mesh.position.copy(p);
          root.add(mesh);
          s.bubbles.push({ mesh, vel: s.pos.clone().sub(p).normalize().multiplyScalar(75), life: 7 });
        }
      }
    }
  }

  function updateShots(dt) {
    for (const shot of s.shots) {
      shot.life -= dt;
      const t = shot.target;
      if (t?.alive) {
        const want = t.mesh.position.clone().sub(shot.mesh.position).normalize();
        shot.dir.lerp(want, Math.min(1, (shot.missile ? 6 : 4) * dt)).normalize();
      }
      // sweep the path so fast shots cannot skip through a target
      const from = shot.mesh.position.clone();
      shot.mesh.position.addScaledVector(shot.dir, shot.speed * dt);
      if (shot.missile) shot.mesh.lookAt(from.clone().sub(shot.dir));
      if (!solid()) continue;
      const path = new THREE.Line3(from, shot.mesh.position);
      const nearest = V();
      for (const target of s.targets) {
        if (!target.alive) continue;
        path.closestPointToPoint(target.mesh.position, true, nearest);
        if (nearest.distanceTo(target.mesh.position) < RADIUS[s.mission.type === 'free' ? 'balloons' : s.mission.type] + 2) {
          damage(target, shot.missile ? (s.mission.type === 'boss' ? 6 : 10) : 1);
          shot.life = 0;
          break;
        }
      }
    }
    s.shots = s.shots.filter((x) => x.life > 0 || void root.remove(x.mesh));

    for (const b of s.bubbles) {
      b.life -= dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      if (b.mesh.position.distanceTo(s.pos) < 7) {
        b.life = 0;
        hurt();
      }
    }
    s.bubbles = s.bubbles.filter((x) => x.life > 0 || void root.remove(x.mesh));

    for (const b of s.bits) {
      b.life -= dt;
      b.vel.y -= 30 * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.rotation.x += dt * 8;
    }
    s.bits = s.bits.filter((x) => x.life > 0 || void root.remove(x.mesh));
  }

  function freeSpawns(dt) {
    s.freeTimer -= dt;
    s.targets = s.targets.filter((t) => {
      const keep = t.alive && t.mesh.position.distanceTo(s.pos) < 900;
      if (!keep) root.remove(t.mesh);
      return keep;
    });
    if (s.freeTimer > 0 || s.targets.length >= 8) return;
    s.freeTimer = 0.8;
    const ahead = s.pos.clone().addScaledVector(forward(), 280 + Math.random() * 250);
    ahead.x += (Math.random() - 0.5) * 260;
    ahead.z += (Math.random() - 0.5) * 260;
    ahead.y = Math.max(heightAt(ahead.x, ahead.z) + 35, s.pos.y + (Math.random() - 0.5) * 60);
    const mesh = models.createBalloon();
    mesh.position.copy(ahead);
    root.add(mesh);
    s.targets.push({ mesh, base: ahead, phase: Math.random() * 6, hp: 1, alive: true });
  }

  function updateCamera(dt) {
    const portrait = camera.aspect < 1;
    const back = portrait ? 34 : 25;
    const heading = V(-Math.sin(s.yaw) * Math.cos(s.pitch), Math.sin(s.pitch), -Math.cos(s.yaw) * Math.cos(s.pitch));
    const want = s.pos.clone().addScaledVector(heading, -back);
    want.y += 7;
    if (dt) camera.position.lerp(want, 1 - Math.exp(-9 * dt));
    else camera.position.copy(want);
    camera.lookAt(s.pos.clone().addScaledVector(heading, 40).add(V(0, 2, 0)));
    camera.fov = damp(camera.fov, (portrait ? 75 : 62) + (input.turbo ? 12 : 0), 4, dt || 1);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const goal = () => {
    const alive = s.targets.filter((t) => t.alive);
    if (s.mission.type === 'rings') return alive[0];
    return alive.sort((a, b) => a.mesh.position.distanceToSquared(s.pos) - b.mesh.position.distanceToSquared(s.pos))[0];
  };

  function updateHud(locked) {
    $('spd').textContent = Math.round(s.speed * 12);
    $('alt').textContent = Math.round(s.pos.y * 4);
    const w = innerWidth;
    const h = innerHeight;

    const aim = s.pos.clone().addScaledVector(forward(), 120).project(camera);
    const cross = $('crosshair');
    cross.style.left = `${((aim.x + 1) / 2) * w}px`;
    cross.style.top = `${((1 - aim.y) / 2) * h}px`;
    cross.classList.toggle('lock', !!locked);

    // arrow to the next target when it is off screen
    const t = goal();
    const arrow = $('arrow');
    let show = false;
    if (t && s.mission.type !== 'free') {
      const local = t.mesh.position.clone().applyMatrix4(camera.matrixWorldInverse);
      const ndc = t.mesh.position.clone().project(camera);
      if (local.z > 0 || Math.abs(ndc.x) > 0.85 || Math.abs(ndc.y) > 0.8) {
        show = true;
        const ang = Math.atan2(local.y, local.x);
        arrow.style.left = `${w / 2 + Math.cos(ang) * w * 0.33}px`;
        arrow.style.top = `${h * 0.45 - Math.sin(ang) * h * 0.24}px`;
        arrow.style.transform = `rotate(${-ang}rad)`;
      }
    }
    arrow.hidden = !show;

    radar.clearRect(0, 0, 200, 200);
    radar.fillStyle = 'rgba(11,42,85,.65)';
    radar.beginPath();
    radar.arc(100, 100, 98, 0, 7);
    radar.fill();
    const next = s.mission.type === 'rings' ? t : null;
    for (const target of s.targets) {
      if (!target.alive) continue;
      const dx = target.mesh.position.x - s.pos.x;
      const dz = target.mesh.position.z - s.pos.z;
      let rx = (Math.cos(s.yaw) * dx - Math.sin(s.yaw) * dz) / 9;
      let ry = (Math.sin(s.yaw) * dx + Math.cos(s.yaw) * dz) / 9;
      const d = Math.hypot(rx, ry);
      if (d > 88) { rx *= 88 / d; ry *= 88 / d; }
      radar.fillStyle = target === next ? '#fff' : '#ffd43b';
      radar.beginPath();
      radar.arc(100 + rx, 100 + ry, target === next ? 11 : 8, 0, 7);
      radar.fill();
    }
    radar.fillStyle = '#7dff8a';
    radar.beginPath();
    radar.moveTo(100, 84);
    radar.lineTo(111, 112);
    radar.lineTo(89, 112);
    radar.fill();
  }

  function update(dt) {
    s.time += dt;
    s.safe = Math.max(0, s.safe - dt);
    if (s.toastLeft) {
      s.toastLeft = Math.max(0, s.toastLeft - dt);
      if (!s.toastLeft) $('toast').classList.remove('show');
    }
    flyPlayer(dt);
    updateTargets(dt);

    const dir = forward();
    const locked = s.mission.weapons && solid() ? lockTarget(dir, 0.24, 450) : null;
    s.fireCool -= dt;
    s.missileCool = Math.max(0, s.missileCool - dt);
    if (s.mission.weapons && !s.ending) {
      if ((input.fire || (settings.autofire && locked)) && s.fireCool <= 0) {
        s.fireCool = 0.14;
        fire(dir, false, locked);
      }
      if (input.missile && !s.missileCool) {
        s.missileCool = 2.5;
        fire(dir, true, lockTarget(dir, 1.1, 800));
      }
    }
    $('missileBtn').querySelector('i').style.height = `${(s.missileCool / 2.5) * 100}%`;

    updateShots(dt);
    if (s.mission.type === 'free') freeSpawns(dt);
    updateCamera(dt);
    updateHud(locked);

    if (s.ending && dt) {
      s.ending -= dt;
      if (s.ending <= 0) {
        s.ending = 0;
        const stars = !s.won ? 0 : 1 + (s.time <= s.mission.par ? 1 : 0) + (s.hearts >= 4 ? 1 : 0);
        onEnd({ mission: s.mission, won: s.won, stars, time: Math.round(s.time) });
      }
    }
  }

  return { start, update, missions: MISSIONS, free: FREE_FLIGHT, get state() { return s; } };
}
