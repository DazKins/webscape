import * as THREE from "three";
import { box, cylinder } from "../primitives";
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

  // Carved marks suggest writing without baking a particular message into the asset.
  for (const [x, y, width] of [[-0.05, 1.28, 0.42], [0.02, 1.21, 0.51], [-0.08, 1.05, 0.37], [0.04, 0.98, 0.46]]) {
    const mark = box(width, 0.014, 0.006, 0x58432f);
    mark.position.set(x, y, 0.086);
    root.add(mark);
  }
  const foot = box(0.25, 0.06, 0.24, 0x797565);
  foot.position.y = 0.03;
  root.add(foot);
  return createModelInstance(root);
};
