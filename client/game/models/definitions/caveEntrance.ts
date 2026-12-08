import * as THREE from "three";
import { sharedGeometry } from "../assetCache";
import { box, dodecahedron, mesh } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

/** A two-by-two tile rock outcrop with a recessed tunnel facing local +z. */
export const createCaveEntranceModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "caveEntrance";
  const threshold = box(1.92, 0.08, 1.78, 0x5b5c55);
  threshold.position.y = 0.04;
  root.add(threshold);

  // The rear outcrop closes the silhouette from every viewing angle.
  const back = dodecahedron(0.75, 0x696d64);
  back.scale.set(1.2, 1.12, 0.55);
  back.position.set(0, 0.86, -0.43);
  root.add(back);

  for (const x of [-0.62, 0.62]) {
    const wall = dodecahedron(0.42, 0x696d64);
    wall.scale.set(0.85, 1.7, 1);
    wall.position.set(x, 0.72, -0.12);
    root.add(wall);
  }

  const tunnel = sharedGeometry("caveEntrance:tunnel", () => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.49, 0.08);
    shape.lineTo(0.49, 0.08);
    shape.lineTo(0.49, 0.99);
    shape.lineTo(0.32, 1.32);
    shape.lineTo(0, 1.45);
    shape.lineTo(-0.34, 1.3);
    shape.lineTo(-0.49, 0.98);
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  });
  const darkness = mesh(tunnel, 0x121713);
  darkness.position.z = 0.04;
  darkness.castShadow = false;
  root.add(darkness);

  const stones: [number, number, number, number, number, number, number][] = [
    [-0.68, 0.29, 0.3, 0.82, 0.65, 1.25, 0x7b7e72],
    [0.68, 0.3, 0.32, 0.84, 0.68, 1.25, 0x72786d],
    [-0.69, 0.86, 0.25, 0.76, 0.85, 1.16, 0x85877a],
    [0.7, 0.89, 0.24, 0.74, 0.83, 1.2, 0x7a7e73],
    [-0.51, 1.38, 0.18, 0.88, 0.69, 1.24, 0x7c8175],
    [0.49, 1.43, 0.17, 0.93, 0.73, 1.25, 0x8a8d7e],
    [-0.02, 1.62, 0.12, 1.04, 0.64, 1.4, 0x939383],
  ];
  stones.forEach(([x, y, z, sx, sy, sz, color], index) => {
    const stone = dodecahedron(0.36, color);
    stone.scale.set(sx, sy, sz);
    stone.position.set(x, y, z);
    stone.rotation.set(0, index * 0.31, (index % 3 - 1) * 0.12);
    root.add(stone);
  });

  // Small moss patches and scree soften the threshold without obscuring the opening.
  for (const [x, z] of [[-0.75, 0.72], [0.74, 0.68], [-0.72, -0.62]]) {
    const scree = dodecahedron(0.12, 0x74776b);
    scree.scale.y = 0.55;
    scree.position.set(x, 0.14, z);
    root.add(scree);
  }
  for (const x of [-0.68, 0.69]) {
    const moss = dodecahedron(0.14, 0x52634b);
    moss.scale.set(1.1, 0.22, 0.8);
    moss.position.set(x, 0.14, 0.54);
    root.add(moss);
  }
  return createModelInstance(root);
};
