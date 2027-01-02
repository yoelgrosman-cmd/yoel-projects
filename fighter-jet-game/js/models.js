// Every model is built from simple shapes. Forward is -Z.
import * as THREE from '../vendor/three.module.min.js';

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const glow = (color) => new THREE.MeshBasicMaterial({ color });

function part(group, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  group.add(m);
  return m;
}

/** Flat wing from a top-down outline of [x, z] points. */
function wing(points, thickness) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false }).rotateX(Math.PI / 2);
}

export function createJet(body, trim) {
  const g = new THREE.Group();
  const main = lambert(body);
  const accent = lambert(trim);
  part(g, new THREE.CylinderGeometry(0.75, 0.85, 6, 10).rotateX(Math.PI / 2), main);
  part(g, new THREE.ConeGeometry(0.75, 2.6, 10).rotateX(-Math.PI / 2), accent, 0, 0, -4.3);
  part(g, new THREE.SphereGeometry(0.6, 10, 8), lambert('#8fe3ff', { emissive: '#1b5a70' }), 0, 0.6, -1.5).scale.set(1, 0.85, 2);
  part(g, wing([[-5, 1.8], [-5, 0.9], [-0.6, -1.4], [0.6, -1.4], [5, 0.9], [5, 1.8]], 0.18), main, 0, 0, 0.2);
  part(g, wing([[-2.4, 1], [-2.4, 0.4], [-0.5, -0.8], [0.5, -0.8], [2.4, 0.4], [2.4, 1]], 0.14), accent, 0, 0.1, 2.5);
  for (const x of [-0.7, 0.7]) {
    const fin = part(g, new THREE.BoxGeometry(0.14, 1.9, 1.4), accent, x, 1.2, 2.4);
    fin.rotation.set(-0.35, 0, -x * 0.35);
  }
  for (const x of [-5, 5]) part(g, new THREE.CylinderGeometry(0.18, 0.18, 2, 6).rotateX(Math.PI / 2), accent, x, -0.1, 1.5);
  const flame = part(g, new THREE.ConeGeometry(0.55, 2.4, 8).rotateX(Math.PI / 2), glow('#ffb02e'), 0, 0, 4.1);
  g.userData.flame = flame;
  return g;
}

export function createRing() {
  const m = new THREE.Mesh(new THREE.TorusGeometry(20, 2.4, 8, 28), lambert('#ffd43b', { emissive: '#7a5b00' }));
  return m;
}

const BALLOON_COLORS = ['#ff4d6d', '#ffd43b', '#4dd46a', '#4aa8ff', '#c06bff', '#ff8a2a'];
export function createBalloon() {
  const g = new THREE.Group();
  const color = BALLOON_COLORS[(Math.random() * BALLOON_COLORS.length) | 0];
  part(g, new THREE.SphereGeometry(8, 12, 10), lambert(color, { emissive: color, emissiveIntensity: 0.25 })).scale.y = 1.2;
  part(g, new THREE.ConeGeometry(1.8, 2.5, 8), lambert(color), 0, -10.2, 0);
  part(g, new THREE.CylinderGeometry(0.15, 0.15, 10, 4), glow('#ffffff'), 0, -16, 0);
  g.userData.color = color;
  return g;
}

export function createStar() {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? 4.5 : 10;
    pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 2.5, bevelEnabled: false }).center();
  return new THREE.Mesh(geo, lambert('#ffd43b', { emissive: '#b88600' }));
}

/** A grumpy flying robot: round body, big eyes, propeller. */
export function createRobot() {
  const g = new THREE.Group();
  part(g, new THREE.IcosahedronGeometry(6, 1), lambert('#9b7bff'));
  for (const x of [-2.4, 2.4]) {
    part(g, new THREE.SphereGeometry(1.8, 8, 8), glow('#ffffff'), x, 1.2, 5);
    part(g, new THREE.SphereGeometry(0.8, 8, 8), glow('#222233'), x, 1, 6.6);
    part(g, new THREE.BoxGeometry(3.4, 0.6, 0.6), glow('#222233'), x, 3.4, 5.6).rotation.z = Math.sign(x) * 0.4;
  }
  part(g, new THREE.CylinderGeometry(0.5, 0.5, 3, 6), lambert('#ccccdd'), 0, 7, 0);
  g.userData.prop = part(g, new THREE.BoxGeometry(16, 0.4, 1.6), lambert('#ffd43b'), 0, 8.6, 0);
  for (const x of [-8, 8]) part(g, new THREE.SphereGeometry(1.8, 8, 8), lambert('#ff8a2a'), x, -1, 0);
  return g;
}

export function createBlimp() {
  const g = new THREE.Group();
  part(g, new THREE.SphereGeometry(22, 16, 12), lambert('#8a5cf0')).scale.set(1, 0.95, 2.2);
  part(g, new THREE.TorusGeometry(22.2, 1.6, 6, 30), lambert('#ffd43b'), 0, 0, 0).scale.y = 0.95;
  part(g, new THREE.BoxGeometry(12, 9, 24), lambert('#5a6478'), 0, -24, 0);
  for (const x of [-9, 9]) {
    part(g, new THREE.SphereGeometry(6, 10, 10), glow('#ffffff'), x, 5, 44);
    part(g, new THREE.SphereGeometry(2.8, 8, 8), glow('#222233'), x, 4, 49.5);
    part(g, new THREE.BoxGeometry(13, 2, 2), glow('#222233'), x, 13, 45).rotation.z = Math.sign(x) * 0.35;
    part(g, new THREE.BoxGeometry(2, 20, 16), lambert('#ff8a2a'), x * 2.4, 0, -40).rotation.z = -Math.sign(x) * 0.8;
  }
  return g;
}
