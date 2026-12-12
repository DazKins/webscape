import * as THREE from "three";
import { batchParts } from "../batch";
import { box, place, cylinder, taperedBox } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createWoodcuttingAxeModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "woodcuttingAxe";

  const handle = cylinder(0.027, 0.034, 0.58, 8, 0x7b4b2a, {
    roughness: 0.94,
  });
  handle.position.y = 0.29;
  root.add(handle);

  const grip = cylinder(0.036, 0.039, 0.16, 8, 0x4a2d1d, {
    roughness: 0.9,
  });
  grip.position.y = 0.08;
  root.add(grip);

  const axeHead = new THREE.Group();
  axeHead.name = "axeHead";
  axeHead.position.y = 0.54;
  root.add(axeHead);

  const eye = box(0.13, 0.12, 0.1, 0x59636b, {
    roughness: 0.4,
    metalness: 0.56,
  });
  axeHead.add(eye);

  const blade = taperedBox(0.22, 0.025, 0.1, 0.085, 0.23, 0x8fa8bc, {
    roughness: 0.3,
    metalness: 0.68,
  });
  blade.position.x = -0.15;
  blade.rotation.z = Math.PI / 2;
  axeHead.add(blade);

  const edge = box(0.025, 0.22, 0.052, 0xe1e7e9, {
    roughness: 0.24,
    metalness: 0.74,
  });
  edge.position.x = -0.275;
  axeHead.add(edge);

  const poll = box(0.12, 0.09, 0.085, 0x68737a, {
    roughness: 0.42,
    metalness: 0.52,
  });
  poll.position.x = 0.115;
  axeHead.add(poll);

  for (const y of [0.021, 0.145, 0.436, 0.47]) {
    place(root, cylinder(0.042, 0.042, 0.021, 8, 0xe9ac51), 0, y, 0);
  }
  place(root, cylinder(0.034, 0.036, 0.057, 8, 0xa93921), 0, 0.388, 0);
  for (const side of [-1, 1]) {
    place(axeHead, box(0.067, 0.067, 0.016, 0xeeb556), 0, 0, side * 0.05).rotation.z = Math.PI / 4;
    place(axeHead, box(0.034, 0.034, 0.01, 0x6a3e27), 0, 0, side * 0.06).rotation.z = Math.PI / 4;
  }
  batchParts(root, "woodcuttingAxe");
  batchParts(axeHead, "axeHead");
  return createModelInstance(root);
};
