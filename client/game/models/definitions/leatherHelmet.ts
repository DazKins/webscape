import * as THREE from "three";
import { batchParts } from "../batch";
import { place, sphere, box, sphereCap, torus } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createLeatherHelmetModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "leatherHelmet";

  const leather = 0x765035;
  const darkLeather = 0x4c3425;
  const rivet = 0xb99862;

  const crown = sphereCap(0.18, 10, 5, Math.PI / 2, leather);
  crown.scale.set(1, 0.64, 0.94);
  crown.position.y = 0.1;
  root.add(crown);

  const band = torus(0.171, 0.018, 6, 12, darkLeather);
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.11;
  root.add(band);

  const noseGuard = box(0.035, 0.079, 0.025, darkLeather);
  noseGuard.position.set(0, 0.069, 0.174);
  root.add(noseGuard);

  for (const side of [-1, 1]) {
    const earGuard = box(0.055, 0.085, 0.09, leather);
    earGuard.position.set(side * 0.158, 0.055, 0);
    root.add(earGuard);

    const sideRivet = box(0.018, 0.018, 0.012, rivet, { metalness: 0.45 });
    sideRivet.position.set(side * 0.188, 0.11, 0.025);
    root.add(sideRivet);
  }

  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    place(root, sphere(0.012, 6, 4, 0xdda958), 0.185 * Math.sin(a), 0.111, 0.185 * Math.cos(a));
  }
  for (let i = -3; i <= 3; i++) {
    const a = i * Math.PI / 8;
    place(root, box(0.036, 0.018, 0.074, darkLeather), 0, 0.1 + 0.114 * Math.cos(a), 0.17 * Math.sin(a)).rotation.x = a;
  }
  batchParts(root, "helmet");
  return createModelInstance(root);
};
