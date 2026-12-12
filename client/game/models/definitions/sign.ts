import * as THREE from "three";
import { batchParts } from "../batch";
import { place, taperedBox, box, cylinder } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

/** A weathered notice board; the authored conversation supplies its readable text. */
export const createSignModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "sign";
  const post = box(0.13, 1.42, 0.13, 0x654a32);
  post.position.set(0, 0.71, -0.045);
  root.add(post);

  for (const [y, width, color] of [[1.02, 0.86, 0xa47c4b], [1.25, 0.92, 0x927044]]) {
    const plank = box(width, 0.21, 0.09, color);
    plank.position.set(0, y, 0.035);
    plank.rotation.z = y === 1.02 ? -0.025 : 0.018;
    root.add(plank);
    for (const x of [-0.33, 0.33]) {
      const nail = cylinder(0.014, 0.014, 0.008, 6, 0x423e35);
      nail.rotation.x = Math.PI / 2;
      nail.position.set(x, y, 0.086);
      root.add(nail);
    }
  }

  const foot = box(0.25, 0.06, 0.24, 0x797565);
  foot.position.y = 0.03;
  root.add(foot);
  place(root, taperedBox(0.043, 0.043, 0.18, 0.18, 0.119, 0x916037), 0, 1.483, -0.046);
  place(root, box(0.173, 0.064, 0.167, 0x45444a), 0, 1.401, -0.04);
  for (const y of [0.178, 0.826]) place(root, box(0.145, 0.048, 0.15, 0xbc894b), 0, y, -0.045);
  place(root, box(0.428, 0.395, 0.018, 0xeac882), 0.013, 1.142, 0.099).rotation.z = -0.038;
  for (const [i, width] of [0.233, 0.322, 0.266, 0.17].entries()) {
    place(root, box(width, 0.015, 0.006, 0x83462c), -0.148 + width / 2, 1.253 - i * 0.062, 0.112);
  }
  place(root, cylinder(0.054, 0.054, 0.019, 9, 0xbd3624), 0.147, 1, 0.117).rotation.x = Math.PI / 2;
  batchParts(root, "sign");
  return createModelInstance(root);
};
