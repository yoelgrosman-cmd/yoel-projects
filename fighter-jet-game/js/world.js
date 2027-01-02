// Low-poly islands, sea, sky and clouds.
import * as THREE from '../vendor/three.module.min.js';

export const WORLD_RADIUS = 1900;

const THEMES = {
  day: { sky: '#7ec8ff', sea: '#1f8fd6', sand: '#f4dc8a', land: '#5cc23f', high: '#3f8f35', peak: '#9a8a78', sun: 2.2, amb: 1.4 },
  sunset: { sky: '#ffab73', sea: '#5568b8', sand: '#f0b67a', land: '#8a9a45', high: '#6b6a3a', peak: '#8d6a6a', sun: 2.0, amb: 1.2 },
  snow: { sky: '#bfe3f5', sea: '#3a86b8', sand: '#dcecf5', land: '#eef7ff', high: '#c4dbee', peak: '#ffffff', sun: 1.7, amb: 1.3 },
  night: { sky: '#1b2a5c', sea: '#16306b', sand: '#7a7aa0', land: '#2f6a62', high: '#27545a', peak: '#6a6a90', sun: 1.2, amb: 1.3 },
};

// [x, z, radius, height]
const ISLANDS = [
  [0, 150, 520, 55], [-750, -500, 430, 150], [700, -800, 380, 120], [950, 300, 420, 90],
  [-1000, 550, 380, 130], [150, -1350, 450, 170], [300, 1100, 400, 100], [-350, -1000, 220, 70],
  [1400, -300, 300, 110], [-1500, -150, 320, 90],
];

const RUNWAY = { x: 0, z: 150, halfW: 40, halfL: 220, h: 14 };

export function heightAt(x, z) {
  let h = -14;
  for (const [ix, iz, r, peak] of ISLANDS) {
    const d = Math.hypot(x - ix, z - iz) / r;
    if (d < 1) {
      const bumps = 1 + 0.28 * Math.sin(x * 0.021) * Math.cos(z * 0.017) + 0.14 * Math.sin((x + z) * 0.047);
      h = Math.max(h, -14 + (peak + 14) * (1 - d * d) ** 1.6 * bumps);
    }
  }
  // flatten the area around the runway
  const dx = Math.max(0, Math.abs(x - RUNWAY.x) - RUNWAY.halfW);
  const dz = Math.max(0, Math.abs(z - RUNWAY.z) - RUNWAY.halfL);
  const t = Math.min(1, Math.hypot(dx, dz) / 120);
  return RUNWAY.h + (h - RUNWAY.h) * t;
}

const rand = (a, b) => a + Math.random() * (b - a);
const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export function createWorld(scene) {
  scene.fog = new THREE.Fog('#7ec8ff', 500, 2300);
  scene.background = new THREE.Color('#7ec8ff');
  const hemi = new THREE.HemisphereLight('#ffffff', '#5a7a50', 1.4);
  const sun = new THREE.DirectionalLight('#fff4d8', 2.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(hemi, sun);

  // terrain
  const geo = new THREE.PlaneGeometry(4800, 4800, 180, 180).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3), 3));
  scene.add(new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const seaMat = lambert('#1f8fd6', { transparent: true, opacity: 0.93 });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000).rotateX(-Math.PI / 2), seaMat);
  scene.add(sea);

  // runway + tower
  const strip = new THREE.Mesh(new THREE.BoxGeometry(46, 1, 420), lambert('#555d6b'));
  strip.position.set(RUNWAY.x, RUNWAY.h + 0.2, RUNWAY.z);
  scene.add(strip);
  const dash = new THREE.BoxGeometry(3, 1.2, 18);
  const white = lambert('#ffffff');
  for (let z = -190; z <= 190; z += 40) {
    const m = new THREE.Mesh(dash, white);
    m.position.set(RUNWAY.x, RUNWAY.h + 0.3, RUNWAY.z + z);
    scene.add(m);
  }
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 42, 8), lambert('#f2f2f2'));
  tower.position.set(75, RUNWAY.h + 21, 220);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(13, 10, 12, 8), lambert('#ff6b4a'));
  cab.position.set(75, RUNWAY.h + 47, 220);
  scene.add(tower, cab);

  // trees
  const spots = [];
  while (spots.length < 700) {
    const x = rand(-1800, 1800);
    const z = rand(-1800, 1800);
    const h = heightAt(x, z);
    if (h > 8 && h < 100 && (Math.abs(x) > 120 || Math.abs(z - 150) > 260)) spots.push([x, h, z, rand(0.7, 1.5)]);
  }
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(7, 18, 6), lambert('#ffffff'), spots.length);
  const m4 = new THREE.Matrix4();
  spots.forEach(([x, h, z, s], i) => leaves.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(x, h + 8 * s, z)));
  scene.add(leaves);

  // clouds
  const puff = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = lambert('#ffffff', { transparent: true, opacity: 0.85, emissive: '#555566' });
  const clouds = new THREE.Group();
  for (let i = 0; i < 40; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const p = new THREE.Mesh(puff, cloudMat);
      p.scale.set(rand(25, 50), rand(14, 26), rand(22, 40));
      p.position.set(j * 32 - 48, rand(-6, 10), rand(-14, 14));
      c.add(p);
    }
    c.position.set(rand(-2200, 2200), rand(270, 430), rand(-2200, 2200));
    clouds.add(c);
  }
  scene.add(clouds);

  function setTheme(name) {
    const t = THEMES[name] || THEMES.day;
    scene.background.set(t.sky);
    scene.fog.color.set(t.sky);
    seaMat.color.set(t.sea);
    sun.intensity = t.sun;
    hemi.intensity = t.amb;
    leaves.material.color.set(name === 'snow' ? '#5f9a86' : name === 'night' ? '#1f5a50' : '#2f9a3a');
    const p = flat.attributes.position;
    const col = flat.attributes.color;
    const colors = [t.sand, t.land, t.high, t.peak].map((c) => new THREE.Color(c));
    for (let i = 0; i < p.count; i += 3) {
      const h = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const c = colors[h < 6 ? 0 : h < 55 ? 1 : h < 100 ? 2 : 3];
      for (let k = 0; k < 3; k++) col.setXYZ(i + k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  function update(dt) {
    for (const c of clouds.children) {
      c.position.x += dt * 4;
      if (c.position.x > 2300) c.position.x = -2300;
    }
  }

  setTheme('day');
  return { setTheme, update };
}
