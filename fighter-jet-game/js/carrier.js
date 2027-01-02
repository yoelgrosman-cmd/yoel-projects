// Carrier geometry shared by the model, the launch and the landing logic.
import * as THREE from '../vendor/three.module.min.js';

export const DECK_Y = 22;
export const GEAR = 2.4;          // height of the jet's centre above its wheels
export const LAND_YAW = 0.15;     // the angled deck points to port
export const GLIDE = 0.085;       // glide slope, radians
export const AIM = new THREE.Vector3(12, DECK_Y, 120);
export const LAND_DIR = new THREE.Vector3(-Math.sin(LAND_YAW), 0, -Math.cos(LAND_YAW));
export const LAND_RIGHT = new THREE.Vector3(Math.cos(LAND_YAW), 0, -Math.sin(LAND_YAW));
export const CATAPULT = new THREE.Vector3(-8, DECK_Y + GEAR, 10);
export const CATCH_FROM = -75;
export const CATCH_TO = 60;

/** Position in the landing frame: along (negative before the wires), cross (+ right), height of wheels. */
export function landingFrame(pos) {
  const dx = pos.x - AIM.x;
  const dz = pos.z - AIM.z;
  return {
    along: dx * LAND_DIR.x + dz * LAND_DIR.z,
    cross: dx * LAND_RIGHT.x + dz * LAND_RIGHT.z,
    height: pos.y - DECK_Y - GEAR,
  };
}

export const onDeck = (p) => Math.abs(p.x) < 40 && p.z > -195 && p.z < 192;
export const hitsIsland = (p) => p.x > 22 && p.x < 40 && p.z > -18 && p.z < 52 && p.y < DECK_Y + 36;

/** A point on the approach path, `dist` before the wires. */
export function approachPoint(dist) {
  return AIM.clone().addScaledVector(LAND_DIR, -dist).setY(DECK_Y + GEAR + dist * GLIDE);
}
