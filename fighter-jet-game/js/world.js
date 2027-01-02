// Open sea, islands, sky, clouds and the home carrier.
import * as THREE from '../vendor/three.module.min.js';
import { createCarrier } from './models.js';

export const WORLD_RADIUS = 2700;

const THEMES = {
  day: { sky: '#8fc4ee', sea: '#1c5f8c', sand: '#d9c48c', land: '#4f8a3c', high: '#3a6b33', peak: '#8a8078', sun: 2.2, amb: 1.4, fog: 2800 },
  sunset: { sky: '#f0a878', sea: '#3d4f7d', sand: '#d3a070', land: '#6f7a3c', high: '#555a34', peak: '#7d5f60', sun: 2.0, amb: 1.2, fog: 2500 },
  overcast: { sky: '#9aa7b2', sea: '#36556a', sand: '#b3a888', land: '#4d6a48', high: '#3d5540', peak: '#777a7d', sun: 1.1, amb: 1.6, fog: 1900 },
  snow: { sky: '#c3dcec', sea: '#2f5e7e', sand: '#cfdde6', land: '#eef5fb', high: '#c2d6e6', peak: '#ffffff', sun: 1.7, amb: 1.3, fog: 2300 },
  night: { sky: '#0d1731', sea: '#0b1a38', sand: '#4a4a66', land: '#1e3a3a', high: '#1a3035', peak: '#3c3c58', sun: 0.8, amb: 1.0, fog: 2000 },
};

// [x, z, radius, height] - all kept well away from the carrier at the origin
const ISLANDS = [
  [-1300, -700, 520, 190], [1250, -1100, 430, 160], [1600, 500, 500, 120], [-1700, 700, 450, 150],
  [200, -2100, 550, 220], [-300, -1500, 240, 90], [450, 1900, 420, 100], [-900, -2000, 380, 170],
];

export function heightAt(x, z) {
  let h = -14;
  for (const [ix, iz, r, peak] of ISLANDS) {
    const d = Math.hypot(x - ix, z - iz) / r;
    if (d < 1) {
      const bumps = 1 + 0.28 * Math.sin(x * 0.021) * Math.cos(z * 0.017) + 0.14 * Math.sin((x + z) * 0.047);
      h = Math.max(h, -14 + (peak + 14) * (1 - d * d) ** 1.6 * bumps);
    }
  }
  return h;
}

const rand = (a, b) => a + Math.random() * (b - a);
const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export function createWorld(scene) {
  scene.fog = new THREE.Fog('#8fc4ee', 600, 2800);
  scene.background = new THREE.Color('#8fc4ee');
  const hemi = new THREE.HemisphereLight('#ffffff', '#506070', 1.4);
  const sun = new THREE.DirectionalLight('#fff4d8', 2.2);
  sun.position.set(0.5, 1, 0.3);
  scene.add(hemi, sun);

  const geo = new THREE.PlaneGeometry(6000, 6000, 190, 190).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 3), 3));
  scene.add(new THREE.Mesh(flat, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  const seaMat = lambert('#1c5f8c');
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), seaMat));

  // wave streaks give a sense of speed and height over open water
  const waveMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16 });
  const waves = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 1.4).rotateX(-Math.PI / 2), waveMat, 1600);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 1600; i++) {
    const r = Math.sqrt(Math.random()) * 2200;
    const a = rand(0, Math.PI * 2);
    waves.setMatrixAt(i, m4.makeScale(rand(0.5, 1.8), 1, 1).setPosition(Math.cos(a) * r, 0.4, Math.sin(a) * r));
  }
  scene.add(waves);

  scene.add(createCarrier());
  // wake behind the carrier
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(46, 520).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22 }));
  wake.position.set(0, 0.5, 450);
  scene.add(wake);

  const spots = [];
  while (spots.length < 800) {
    const x = rand(-2400, 2400);
    const z = rand(-2500, 2400);
    const h = heightAt(x, z);
    if (h > 8 && h < 120) spots.push([x, h, z, rand(0.7, 1.5)]);
  }
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(7, 18, 6), lambert('#ffffff'), spots.length);
  spots.forEach(([x, h, z, s], i) => trees.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(x, h + 8 * s, z)));
  scene.add(trees);

  const puff = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = lambert('#ffffff', { transparent: true, opacity: 0.8, emissive: '#555560' });
  const clouds = new THREE.Group();
  for (let i = 0; i < 55; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const p = new THREE.Mesh(puff, cloudMat);
      p.scale.set(rand(30, 60), rand(14, 26), rand(22, 44));
      p.position.set(j * 36 - 54, rand(-6, 10), rand(-16, 16));
      c.add(p);
    }
    c.position.set(rand(-2800, 2800), rand(360, 520), rand(-2800, 2800));
    clouds.add(c);
  }
  scene.add(clouds);

  function setTheme(name) {
    const t = THEMES[name] || THEMES.day;
    scene.background.set(t.sky);
    scene.fog.color.set(t.sky);
    scene.fog.far = t.fog;
    seaMat.color.set(t.sea);
    sun.intensity = t.sun;
    hemi.intensity = t.amb;
    cloudMat.emissive.set(name === 'night' ? '#10141f' : '#555560');
    trees.material.color.set(name === 'snow' ? '#4d7f70' : name === 'night' ? '#173f38' : '#2c7234');
    const p = flat.attributes.position;
    const col = flat.attributes.color;
    const colors = [t.sand, t.land, t.high, t.peak].map((c) => new THREE.Color(c));
    for (let i = 0; i < p.count; i += 3) {
      const h = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      const c = colors[h < 6 ? 0 : h < 60 ? 1 : h < 120 ? 2 : 3];
      for (let k = 0; k < 3; k++) col.setXYZ(i + k, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  function update(dt) {
    for (const c of clouds.children) {
      c.position.x += dt * 5;
      if (c.position.x > 2900) c.position.x = -2900;
    }
  }

  setTheme('day');
  return { setTheme, update };
}
