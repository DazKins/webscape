import * as THREE from "three";
import { batchParts } from "../batch";
import { box, place, cylinder, sphere, taperedBox } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createIronSwordModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "ironSword";

  const iron = 0xb2ccdd;
  const ironEdge = 0xf2f4f5;
  const leather = 0x5d3927;
  const brass = 0xe8aa50;

  const pommel = sphere(0.055, 8, 6, brass, {
    roughness: 0.38,
    metalness: 0.65,
  });
  pommel.scale.y = 0.72;
  pommel.position.y = 0.04;
  root.add(pommel);

  const grip = cylinder(0.032, 0.038, 0.15, 8, leather, {
    roughness: 0.92,
  });
  grip.position.y = 0.125;
  root.add(grip);

  const guard = box(0.3, 0.045, 0.055, brass, {
    roughness: 0.38,
    metalness: 0.65,
  });
  guard.position.y = 0.215;
  root.add(guard);

  for (const side of [-1, 1]) {
    const guardTip = sphere(0.035, 7, 5, brass, {
      roughness: 0.38,
      metalness: 0.65,
    });
    guardTip.scale.set(0.75, 1, 0.8);
    guardTip.position.set(side * 0.165, 0.248, 0);
    root.add(guardTip);
  }

  const blade = taperedBox(0.07, 0.028, 0.1, 0.038, 0.43, iron, {
    roughness: 0.36,
    metalness: 0.48,
  });
  blade.position.y = 0.4525;
  root.add(blade);

  const fuller = taperedBox(0.012, 0.031, 0.021, 0.042, 0.4, 0x50718b, {
    roughness: 0.3,
    metalness: 0.55,
  });
  fuller.position.y = 0.4525;
  root.add(fuller);

  const point = taperedBox(0, 0, 0.07, 0.028, 0.14, ironEdge, {
    roughness: 0.36,
    metalness: 0.48,
  });
  point.position.y = 0.7375;
  root.add(point);

  const gold = { metalness: 0.55 };
  for (const y of [0.077, 0.112, 0.147, 0.182]) {
    place(root, cylinder(0.038, 0.04, 0.012, 8, 0x9a5032), 0, y, 0).rotation.z = 0.15;
  }
  for (const side of [-1, 1]) {
    place(root, box(0.089, 0.041, 0.058, brass, gold), 0.132 * side, 0.232, 0).rotation.z = side * 0.39;
    place(root, box(0.067, 0.067, 0.025, 0xffd379, gold), 0, 0.223, 0.033 * side).rotation.z = Math.PI / 4;
    place(root, box(0.042, 0.042, 0.022, 0x159f9d), 0, 0.223, 0.047 * side).rotation.z = Math.PI / 4;
  }
  batchParts(root, "ironSword");
  return createModelInstance(root);
};
