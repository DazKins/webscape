import * as THREE from "three";
import { sharedGeometry } from "../assetCache";
import { batchParts } from "../batch";
import { place, cylinder, box, dodecahedron, mesh } from "../primitives";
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
  // The old mine supports, rails and broken sleepers lead into the recess.
  for (const side of [-1, 1]) {
    const x = side * 0.435;
    place(root, box(0.13, 1.216, 0.153, 0x794627), x, 0.676, 0.555).rotation.z = side * 0.057;
    for (const y of [0.223, 1.057]) {
      const clampX = x - side * (y - 0.676) * 0.057;
      place(root, box(0.155, 0.082, 0.169, 0x434950), clampX, y, 0.555);
      place(root, cylinder(0.022, 0.022, 0.024, 6, 0xd69b57), clampX, y, 0.644).rotation.x = Math.PI / 2;
    }
    place(root, box(0.094, 0.454, 0.128, 0x9f6437), side * 0.312, 1.083, 0.546).rotation.z = side * 0.813;
    place(root, box(0.048, 0.046, 0.833, 0x555969), side * 0.19, 0.139, 0.457);
  }
  place(root, box(1.234, 0.155, 0.167, 0x945531), 0, 1.254, 0.549).rotation.z = -0.025;
  for (let i = 0; i < 4; i++) place(root, box(0.525, 0.043, 0.114, 0x634129), 0, 0.1, 0.167 + i * 0.209);
  for (const [x, y, z, size] of [[-0.18, 1.786, 0.192, 0.255], [0.484, 1.61, 0.177, 0.203], [-0.615, 1.552, 0.35, 0.184]]) {
    place(root, dodecahedron(size, 0x738a39), x, y, z).scale.set(1.1, 0.39, 1);
    place(root, dodecahedron(size * 0.66, 0x99af4a), x + 0.122, y - 0.018, z + 0.108).scale.y = 0.41;
  }
  batchParts(root, "mineEntrance");
  return createModelInstance(root);
};
