// Every model is built from simple shapes. Forward is -Z.
import * as THREE from '../vendor/three.module.min.js';
import { DECK_Y, AIM, LAND_YAW } from './carrier.js';

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const glow = (color) => new THREE.MeshBasicMaterial({ color });

function part(group, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}
const box = (group, w, h, d, mat, x, y, z) => part(group, new THREE.BoxGeometry(w, h, d), mat, x, y, z);

/** Flat surface from a top-down outline of [x, z] points. */
function plate(points, thickness) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }).rotateX(Math.PI / 2);
}
const mirrored = (half) => [...half, ...half.map(([x, z]) => [-x, z]).reverse()];

/** Twin-engine carrier fighter with twin canted tails. */
export function createJet(body, trim) {
  const g = new THREE.Group();
  const main = lambert(body);
  const accent = lambert(trim);
  const dark = lambert('#2a2f36');
  part(g, new THREE.CylinderGeometry(0.7, 0.95, 6.4, 8).rotateX(Math.PI / 2), main, 0, 0.1, -0.4);
  part(g, new THREE.ConeGeometry(0.7, 2.8, 8).rotateX(-Math.PI / 2), lambert('#596069'), 0, 0.1, -5);
  part(g, new THREE.SphereGeometry(0.55, 10, 8), lambert('#c9a04a', { emissive: '#4a3a10' }), 0, 0.68, -2.3).scale.set(1, 0.9, 2.3);
  // leading edge extensions and wings
  part(g, plate(mirrored([[0.5, -3.2], [1.6, -0.4], [0.6, -0.4]]), 0.14), main, 0, 0.12, 0);
  part(g, plate(mirrored([[0.6, -0.8], [5.4, 0.9], [5.4, 2], [1.4, 1.9]]), 0.16), main, 0, 0.1, 0);
  part(g, plate(mirrored([[1.2, 2.5], [3.1, 3.8], [3.1, 4.6], [1.2, 4.3]]), 0.12), main, 0, 0, 0);
  for (const x of [-1, 1]) {
    part(g, new THREE.CylinderGeometry(0.55, 0.62, 4.6, 8).rotateX(Math.PI / 2), main, x * 0.75, -0.15, 1.8);
    box(g, 0.7, 0.8, 1.6, dark, x * 1.1, -0.2, -0.6);
    part(g, new THREE.CylinderGeometry(0.4, 0.5, 0.7, 10).rotateX(Math.PI / 2), dark, x * 0.75, -0.15, 4.4);
    const fin = new THREE.Group();
    const shape = new THREE.Shape([[-1.1, 0], [0.7, 2.4], [1.5, 2.4], [1.2, 0]].map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false }).rotateY(-Math.PI / 2);
    part(fin, geo, main);
    box(fin, 0.16, 0.5, 0.8, accent, -0.06, 2.15, 1.1); // tail flash
    fin.position.set(x * 1.15, 0.4, 2.7);
    fin.rotation.z = -x * 0.35;
    g.add(fin);
    box(g, 0.14, 0.16, 2.2, accent, x * 5.45, 0.05, 1.4);
    part(g, new THREE.CylinderGeometry(0.16, 0.16, 2.4, 6).rotateX(Math.PI / 2), lambert('#eef1f4'), x * 3.4, -0.35, 0.9);
  }
  // landing gear and arresting hook, shown when lowered
  const gear = new THREE.Group();
  const wheel = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10).rotateZ(Math.PI / 2);
  for (const [x, z] of [[0, -3.4], [-1.5, 1.2], [1.5, 1.2]]) {
    box(gear, 0.14, 1.5, 0.14, dark, x, -1.2, z);
    part(gear, wheel, dark, x, -1.95, z);
  }
  box(gear, 0.14, 0.14, 2.6, accent, 0, -1.2, 4.4).rotation.x = 0.45;
  g.add(gear);
  const flames = [-0.75, 0.75].map((x) =>
    part(g, new THREE.ConeGeometry(0.38, 2.2, 8).rotateX(Math.PI / 2), glow('#ff9a3c'), x, -0.15, 5.8));
  g.userData = { flames, gear };
  return g;
}

export function createBomber() {
  const g = new THREE.Group();
  const main = lambert('#6b5a4a');
  const red = lambert('#b8352b');
  part(g, new THREE.CylinderGeometry(2.2, 1.6, 24, 8).rotateX(Math.PI / 2), main);
  part(g, new THREE.SphereGeometry(2.2, 8, 8), lambert('#33424f'), 0, 0, -12);
  part(g, plate(mirrored([[1, -4], [19, 2], [19, 5], [1, 2]]), 0.5), main, 0, 0.6, 0);
  part(g, plate(mirrored([[0.8, 8], [8, 11], [8, 13], [0.8, 12]]), 0.35), main, 0, 0.4, 0);
  box(g, 0.5, 6, 4, red, 0, 4, 10.5);
  for (const x of [-10, -5, 5, 10]) part(g, new THREE.CylinderGeometry(1, 1, 5, 8).rotateX(Math.PI / 2), red, x, -0.6, 0.5);
  return g;
}

export function createDrone() {
  const g = createJet('#ff7a1a', '#222831');
  g.userData.gear.visible = false;
  return g;
}

export function createRing() {
  return new THREE.Mesh(new THREE.TorusGeometry(20, 2, 8, 28), lambert('#ffcf33', { emissive: '#7a5b00' }));
}

export function createChute() {
  const g = new THREE.Group();
  part(g, new THREE.SphereGeometry(4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), lambert('#ff7a1a', { side: THREE.DoubleSide }), 0, 4, 0);
  box(g, 1, 2, 1, lambert('#33424f'), 0, -2, 0);
  for (const x of [-3, 3]) box(g, 0.1, 6.5, 0.1, glow('#dddddd'), x / 2, 1.2, 0).rotation.z = -x * 0.22;
  return g;
}

function hull(halfW, length, height, mat) {
  const half = length / 2;
  const geo = plate(mirrored([[0, -half], [halfW, -half * 0.55], [halfW, half * 0.9], [halfW * 0.7, half]]), height);
  geo.translate(0, height, 0);
  return new THREE.Mesh(geo, mat);
}

/** Enemy warships. userData holds the hit box (half width, half length, height). */
export function createShip(kind) {
  const g = new THREE.Group();
  const grey = lambert('#57606b');
  const red = lambert('#a8332a');
  const dark = lambert('#2f353c');
  if (kind === 'boat') {
    g.add(hull(6, 38, 5, grey));
    box(g, 7, 6, 10, dark, 0, 8, 4);
    box(g, 7.2, 1.2, 10.2, red, 0, 9.5, 4);
    box(g, 2, 2, 7, dark, 0, 6, -9);
    g.userData = { w: 8, l: 21, h: 14 };
  } else if (kind === 'destroyer') {
    g.add(hull(12, 110, 9, grey));
    box(g, 15, 12, 30, grey, 0, 15, 4);
    box(g, 10, 10, 12, dark, 0, 26, -2);
    box(g, 1.2, 22, 1.2, dark, 0, 40, -2);
    for (const z of [14, 26]) box(g, 6, 11, 6, red, 0, 24, z);
    for (const z of [-34, -20, 36]) {
      box(g, 7, 4, 7, dark, 0, 11, z);
      box(g, 1, 1, 9, dark, 0, 12, z - 6);
    }
    g.userData = { w: 14, l: 58, h: 36 };
  } else {
    g.add(hull(30, 260, 14, grey));
    box(g, 58, 2, 230, dark, 0, 15, 5);
    box(g, 14, 28, 34, grey, 19, 30, 10);
    box(g, 14.5, 4, 34.5, red, 19, 38, 10);
    box(g, 1.5, 20, 1.5, dark, 19, 54, 10);
    box(g, 2, 0.4, 190, glow('#ffd43b'), -8, 16.2, 0);
    g.userData = { w: 32, l: 132, h: 44 };
  }
  return g;
}

function deckNumber() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e9edf0';
  x.font = 'bold 96px Arial';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('51', 64, 68);
  return new THREE.CanvasTexture(c);
}

/** The home carrier. Deck surface is at DECK_Y, bow toward -Z. */
export function createCarrier() {
  const g = new THREE.Group();
  const grey = lambert('#8d97a1');
  const deck = lambert('#454b52');
  const white = glow('#e9edf0');
  const yellow = glow('#ffd43b');
  const body = hull(30, 380, DECK_Y - 3, grey);
  g.add(body);
  box(g, 80, 3, 384, deck, 0, DECK_Y - 1.5, -2);
  const line = (w, d, mat, x, z, yaw = 0) => { box(g, w, 0.16, d, mat, x, DECK_Y + 0.06, z).rotation.y = yaw; };
  // angled landing area
  const along = (a, cross, w, d, mat) =>
    line(w, d, mat, AIM.x - Math.sin(LAND_YAW) * a + Math.cos(LAND_YAW) * cross, AIM.z - Math.cos(LAND_YAW) * a - Math.sin(LAND_YAW) * cross, LAND_YAW);
  along(65, -15, 1.2, 280, white);
  along(65, 15, 1.2, 280, white);
  for (let a = -60; a <= 190; a += 22) along(a, 0, 1, 11, yellow);
  for (const a of [-22, -6, 10, 26]) along(a, 0, 30, 0.7, white); // arresting wires
  // catapults
  line(0.9, 185, white, -8, -95);
  line(0.9, 185, white, -18, -95);
  box(g, 8, 3, 0.8, yellow, -8, DECK_Y + 1, 20).rotation.x = -0.6; // blast deflector
  const num = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: deckNumber(), transparent: true }));
  num.position.set(-6, DECK_Y + 0.12, -168);
  g.add(num);
  // island
  box(g, 14, 22, 56, grey, 31, DECK_Y + 11, 18);
  box(g, 15, 3, 40, lambert('#27343f'), 31, DECK_Y + 17, 14);
  box(g, 11, 8, 20, grey, 31, DECK_Y + 26, 12);
  box(g, 1.6, 26, 1.6, deck, 31, DECK_Y + 42, 14);
  box(g, 14, 1, 1.4, deck, 31, DECK_Y + 48, 14);
  part(g, new THREE.SphereGeometry(3.5, 8, 6), white, 31, DECK_Y + 33, 6);
  // deck edge lights, bright at night
  const lamp = new THREE.SphereGeometry(0.7, 5, 4);
  const lamps = glow('#7dffb0');
  for (let z = -185; z <= 185; z += 26) for (const x of [-39, 39]) part(g, lamp, lamps, x, DECK_Y + 0.5, z);
  // parked jets
  for (const [x, z, r] of [[24, -62, -0.9], [26, -86, -0.9], [27, 82, -1.3], [28, 104, -1.3]]) {
    const j = createJet('#8f9aa5', '#c9a227');
    for (const f of j.userData.flames) f.visible = false;
    j.scale.setScalar(1.15);
    j.position.set(x, DECK_Y + 2.6, z);
    j.rotation.y = r;
    g.add(j);
  }
  return g;
}
