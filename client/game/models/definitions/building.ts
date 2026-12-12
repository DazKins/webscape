import * as THREE from "three";
import { batchParts } from "../batch";
import { place, box, taperedBox } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createBuildingModel: ModelFactory = (options = {}) => {
  const width = Math.max(0.8, options.width ?? 2);
  const depth = Math.max(0.8, options.height ?? 2);
  const root = new THREE.Group();
  root.name = "building";

  const body = box(width * 0.9, 1.2, depth * 0.9, 0xd2bf98);
  body.position.y = 0.6;
  root.add(body);

  // Overlapping terracotta courses follow the rectangular hip roof.
  place(root, box(width, 0.088, depth, 0x432e28), 0, 1.216, 0);
  for (let row = 0; row < 6; row++) {
    const span = 1 - row * 0.13;
    const course = taperedBox(width * (span - 0.151), depth * (span - 0.151),
      width * span, depth * span, 0.14, row % 2 ? 0xb85735 : 0xc5683d);
    place(root, course, 0, 1.31 + row * 0.108, 0);
  }
  place(root, box(width * 0.23, 0.068, depth * 0.23, 0x8a3926), 0, 1.936, 0);
  const chimneyX = width * 0.247, chimneyZ = -depth * 0.195;
  place(root, box(0.22, 0.78, 0.24, 0x91503c), chimneyX, 1.727, chimneyZ);
  for (const y of [1.8, 1.951, 2.098]) place(root, box(0.244, 0.025, 0.262, 0xce8f69), chimneyX, y, chimneyZ);
  place(root, box(0.292, 0.085, 0.31, 0x675652), chimneyX, 2.141, chimneyZ);
  place(root, box(0.18, 0.012, 0.188, 0x322e2e), chimneyX, 2.184, chimneyZ);

  const foundation = box(width * 0.94, 0.14, depth * 0.94, 0x77746b);
  foundation.position.y = 0.07;
  root.add(foundation);
  for (const y of [0.2, 1.16]) {
    const beam = box(width * 0.93, 0.08, depth * 0.93, 0x614532);
    beam.position.y = y;
    root.add(beam);
  }
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const post = box(0.075, 1.08, 0.075, 0x614532);
      post.position.set(x * width * 0.44, 0.64, z * depth * 0.44);
      root.add(post);
    }
    const windowFrame = box(0.035, 0.46, depth * 0.32, 0x614532);
    windowFrame.position.set(x * width * 0.456, 0.76, 0);
    root.add(windowFrame);
    const glass = box(0.04, 0.35, depth * 0.25, 0xfab15d, { roughness: 0.35, emissive: 0x6b330d });
    glass.position.copy(windowFrame.position);
    root.add(glass);
    const mullion = box(0.045, 0.37, 0.035, 0x614532);
    mullion.position.copy(windowFrame.position);
    root.add(mullion);
    const sill = box(0.09, 0.045, depth * 0.36, 0x8d7050);
    sill.position.set(x * width * 0.456, 0.52, 0);
    root.add(sill);
    place(root, box(0.063, 0.034, depth * 0.26, 0x583922), x * width * 0.456, 0.766, 0);
    for (const side of [-1, 1]) {
      place(root, box(0.058, 0.446, depth * 0.1, 0x3c7672), x * width * 0.456, 0.76, depth * 0.219 * side);
      for (const y of [0.63, 0.9]) place(root, box(0.068, 0.032, depth * 0.102, 0x25474c), x * width * 0.456, y, depth * 0.219 * side);
    }
    if (width > 1.35) {
      place(root, box(0.066, 0.98, 0.07, 0x60402d), x * width * 0.19, 0.722, depth * 0.449);
      place(root, box(0.075, Math.hypot(0.911, width * 0.25), 0.061, 0x60402d), x * width * 0.315, 0.696, depth * 0.451).rotation.z = -x * Math.atan2(width * 0.25, 0.911);
    }
  }

  const doorway = box(Math.min(0.34, width * 0.3), 0.68, 0.035, 0x57402e);
  doorway.position.set(0, 0.34, depth * 0.455);
  root.add(doorway);
  const doorFrame = box(Math.min(0.44, width * 0.4), 0.075, 0.07, 0x614532);
  doorFrame.position.set(0, 0.71, depth * 0.457);
  root.add(doorFrame);
  const latch = box(0.03, 0.055, 0.018, 0xc4a05b, { metalness: 0.5 });
  latch.position.set(0.09, 0.36, depth * 0.455 + 0.024);
  root.add(latch);

  const doorWidth = Math.min(0.34, width * 0.3);
  for (let i = -2; i <= 2; i++) {
    place(root, box(doorWidth * 0.188, 0.62, 0.027, i % 2 ? 0x985531 : 0xaf6a33), i * doorWidth * 0.194, 0.35, depth * 0.455 + 0.021);
  }
  latch.position.set(doorWidth * 0.31, 0.36, depth * 0.455 + 0.042);
  place(root, box(doorWidth * 1.47, 0.079, 0.178, 0x978374), 0, 0.039, depth * 0.449);
  batchParts(root, `house:${width}:${depth}`);
  return createModelInstance(root);
};
