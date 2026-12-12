import * as THREE from "three";
import { box, cone, cylinder, place, sphere, torus, taperedBox } from "../primitives";
import { batchParts } from "../batch";
import { animation, createModelInstance, joint } from "../rig";
import type { ModelFactory } from "../types";

const timber = 0x70452c;
const brass = 0xe8aa50;

export const createLanternModel: ModelFactory = () => {
  const root = new THREE.Group();
  place(root, box(0.34, 0.16, 0.34, 0x737b7b), 0, 0.08, 0);
  place(root, cylinder(0.055, 0.08, 1.6, 6, timber), 0, 0.88, 0);
  place(root, box(0.34, 0.08, 0.34, brass), 0, 1.68, 0);
  const lightSource = place(root, box(0.23, 0.3, 0.23, 0xffd68a, { emissive: 0xb47624 }), 0, 1.87, 0);
  for (const x of [-0.14, 0.14]) for (const z of [-0.14, 0.14]) {
    place(root, box(0.035, 0.34, 0.035, brass), x, 1.88, z);
  }
  place(root, box(0.39, 0.048, 0.39, 0x253c46), 0, 2.04, 0);
  place(root, cone(0.3, 0.22, 4, 0x338080), 0, 2.16, 0).rotation.y = Math.PI / 4;
  place(root, sphere(0.046, 7, 4, brass), 0, 2.27, 0);
  place(root, taperedBox(0.16, 0.16, 0.28, 0.28, 0.26, 0x415562), 0, 0.27, 0);
  for (const y of [0.41, 1.41, 1.59]) {
    place(root, cylinder(0.095, 0.095, 0.05, 8, brass), 0, y, 0);
  }
  for (const side of [-1, 1]) {
    place(root, box(0.029, 0.173, 0.026, brass), side * 0.054, 1.821, 0.144).rotation.z = side * 0.72;
    place(root, box(0.029, 0.173, 0.026, brass), side * 0.054, 1.935, 0.144).rotation.z = -side * 0.72;
  }
  batchParts(root, "lantern");
  return createModelInstance(root, {}, [], { lightSource });
};

export const createBenchModel: ModelFactory = () => {
  const root = new THREE.Group();
  for (const x of [-0.34, 0.34]) {
    for (const z of [-0.176, 0.176]) {
      place(root, box(0.09, 0.47, 0.095, timber), x, 0.235, z).rotation.x = -z * 0.6;
      place(root, box(0.11, 0.08, 0.11, 0x39474c), x, 0.04, z * 1.11);
    }
    place(root, box(0.09, 0.094, 0.52, timber), x, 0.405, 0);
    place(root, box(0.08, 0.55, 0.08, timber), x, 0.647, -0.227).rotation.x = -0.14;
    for (const y of [0.675, 0.824]) place(root, sphere(0.021, 6, 4, brass), x, y, -0.137 - (y - 0.675) * 0.14);
  }
  place(root, box(0.69, 0.08, 0.065, timber), 0, 0.236, -0.168);
  for (const z of [-0.16, 0, 0.16]) place(root, box(0.97, 0.078, 0.155, z === 0 ? 0xad6834 : 0xc18747), 0, 0.489, z);
  for (const y of [0.675, 0.824]) {
    place(root, box(0.97, 0.136, 0.07, 0xb97b41), 0, y, -0.17 - (y - 0.675) * 0.14).rotation.x = -0.14;
  }
  batchParts(root, "bench");
  return createModelInstance(root);
};

export const createTavernTableModel: ModelFactory = () => {
  const root = new THREE.Group();
  place(root, cylinder(0.44, 0.44, 0.1, 10, 0x9b6539), 0, 0.65, 0);
  place(root, cylinder(0.09, 0.14, 0.6, 6, timber), 0, 0.3, 0);
  place(root, box(0.64, 0.1, 0.13, timber), 0, 0.05, 0);
  place(root, box(0.13, 0.1, 0.64, timber), 0, 0.05, 0);
  place(root, cylinder(0.095, 0.08, 0.15, 8, 0xd1b68b), 0.2, 0.77, 0.08);
  place(root, cylinder(0.081, 0.081, 0.008, 8, 0x693726), 0.2, 0.846, 0.08);
  place(root, torus(0.05, 0.012, 5, 8, 0xd1b68b), 0.292, 0.777, 0.08);
  place(root, cylinder(0.446, 0.447, 0.033, 10, 0x553422), 0, 0.621, 0);
  place(root, cylinder(0.18, 0.135, 0.04, 10, 0xe3c28e), -0.129, 0.718, -0.07);
  place(root, sphere(0.095, 8, 6, 0xc33b27), -0.13, 0.814, -0.07);
  place(root, cylinder(0.009, 0.014, 0.075, 5, timber), -0.13, 0.92, -0.07).rotation.z = 0.35;
  place(root, sphere(0.049, 5, 4, 0x729342), -0.098, 0.93, -0.07).scale.set(1, 0.24, 0.5);
  batchParts(root, "tavernTable");
  return createModelInstance(root);
};

export const createBookcaseModel: ModelFactory = () => {
  const root = new THREE.Group();
  place(root, box(0.92, 1.35, 0.08, timber), 0, 0.675, -0.2);
  for (const x of [-0.44, 0.44]) place(root, box(0.08, 1.4, 0.46, timber), x, 0.7, 0);
  for (const y of [0.08, 0.48, 0.9, 1.36]) place(root, box(0.94, 0.07, 0.46, 0x9b6539), 0, y, 0);
  const colors = [0x486b77, 0x9b4548, 0x70864c, 0xb19156, 0x65517c];
  for (let shelf = 0; shelf < 3; shelf++) for (let book = 0; book < 5; book++) {
    const height = 0.23 + (book % 3) * 0.035;
    const x = -0.32 + book * 0.155;
    const y = [0.115, 0.515, 0.935][shelf] + height / 2;
    place(root, box(0.12, height, 0.28, colors[(book + shelf) % colors.length]), x, y, 0.04);
    place(root, box(0.084, 0.042, 0.012, brass), x, y + 0.024, 0.185);
    for (const side of [-1, 1]) place(root, box(0.115, 0.012, 0.012, 0xdebf83), x, y + side * (height / 2 - 0.027), 0.184);
  }
  for (const y of [0.052, 1.392]) place(root, box(1, 0.094, 0.52, 0x995d33), 0, y, 0);
  for (const x of [-0.44, 0.44]) place(root, box(0.044, 1.25, 0.033, 0xad7441), x, 0.707, 0.235);
  batchParts(root, "bookcase");
  return createModelInstance(root);
};

export const createShopCounterModel: ModelFactory = () => {
  const root = new THREE.Group();
  place(root, box(0.86, 0.65, 0.6, timber), 0, 0.325, 0);
  place(root, box(0.98, 0.1, 0.72, 0xbd8d55), 0, 0.7, 0);
  place(root, box(0.5, 0.015, 0.62, 0x466a6e), 0, 0.76, 0);
  place(root, cylinder(0.11, 0.08, 0.2, 8, brass), 0.2, 0.86, 0.02);
  place(root, box(0.24, 0.07, 0.23, 0xe0cd99), -0.17, 0.8, 0.06);
  for (const y of [0.065, 0.56]) place(root, box(0.927, 0.085, 0.652, 0x91562c), 0, y, 0);
  for (const x of [-0.37, 0.37]) place(root, box(0.074, 0.54, 0.64, 0x995c2f), x, 0.31, 0);
  place(root, box(0.5, 0.42, 0.038, 0x296266), 0, 0.546, 0.371);
  for (const y of [0.36, 0.4]) place(root, box(0.504, 0.017, 0.044, brass), 0, y, 0.371);
  place(root, box(0.154, 0.154, 0.02, brass), 0, 0.562, 0.394).rotation.z = Math.PI / 4;
  place(root, box(0.092, 0.092, 0.02, 0x296266), 0, 0.562, 0.398).rotation.z = Math.PI / 4;
  place(root, box(0.26, 0.018, 0.242, 0x8a3226), -0.17, 0.84, 0.06);
  batchParts(root, "shopCounter");
  return createModelInstance(root);
};

export const createArcheryTargetModel: ModelFactory = () => {
  const root = new THREE.Group();
  for (const x of [-0.26, 0.26]) place(root, box(0.09, 1.25, 0.12, timber), x, 0.625, 0);
  place(root, cylinder(0.437, 0.437, 0.135, 16, 0x8f6039), 0, 1, 0.005).rotation.x = Math.PI / 2;
  place(root, box(0.713, 0.083, 0.128, 0x995d33), 0, 0.39, 0);
  for (const x of [-0.26, 0.26]) place(root, sphere(0.028, 6, 4, brass), x, 0.39, 0.066);
  const rings: [number, number][] = [[0.43, 0xc2a970], [0.32, 0xe9dcc1], [0.22, 0x475e6a], [0.12, 0xc4513f], [0.05, 0xe9bd54]];
  rings.forEach(([radius, color], i) => {
    const disk = cylinder(radius, radius, 0.04, 16, color);
    disk.rotation.x = Math.PI / 2;
    place(root, disk, 0, 1, 0.08 + i * 0.025);
  });
  batchParts(root, "target");
  return createModelInstance(root);
};

export const createFountainModel: ModelFactory = () => {
  const root = new THREE.Group();
  const stone = 0xb8b9ac, slate = 0x586678, water = 0x46bace;
  place(root, cylinder(0.97, 1, 0.15, 12, slate), 0, 0.075, 0);
  place(root, cylinder(0.91, 0.91, 0.18, 12, 0x29849f), 0, 0.21, 0);
  place(root, cylinder(0.84, 0.84, 0.012, 12, water), 0, 0.301, 0);
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    const x = Math.sin(angle), z = Math.cos(angle);
    place(root, box(0.466, 0.244, 0.14, i % 2 ? 0x899298 : 0x969e9a), x * 0.89, 0.247, z * 0.89).rotation.y = angle;
    place(root, box(0.469, 0.097, 0.195, stone), x * 0.89, 0.388, z * 0.89).rotation.y = angle;
    const stud = place(root, box(0.106, 0.106, 0.026, brass), x * 0.967, 0.243, z * 0.967);
    stud.rotation.set(0, angle, Math.PI / 4);
  }
  place(root, cylinder(0.2, 0.34, 0.19, 8, stone), 0, 0.388, 0);
  place(root, cylinder(0.128, 0.18, 0.55, 8, slate), 0, 0.71, 0);
  for (const y of [0.5, 0.888]) place(root, cylinder(0.204, 0.204, 0.048, 8, brass), 0, y, 0);
  place(root, cylinder(0.451, 0.176, 0.172, 12, stone), 0, 1, 0);
  place(root, cylinder(0.481, 0.451, 0.081, 12, slate), 0, 1.117, 0);
  place(root, cylinder(0.479, 0.484, 0.03, 12, brass), 0, 1.149, 0);
  place(root, cylinder(0.453, 0.453, 0.024, 12, water), 0, 1.173, 0);
  place(root, cylinder(0.079, 0.17, 0.17, 8, stone), 0, 1.245, 0);
  place(root, sphere(0.128, 10, 6, brass, { metalness: 0.55 }), 0, 1.414, 0);

  const waves = joint("waves", root);
  const spray = joint("spray", root);
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * Math.PI / 3;
    const point = (t: number) => {
      const r = 0.422 + 0.21 * t;
      return new THREE.Vector3(Math.sin(a) * r, 1.16 + 0.41 * t - 1.26 * t * t, Math.cos(a) * r);
    };
    for (let j = 0; j < 5; j++) {
      const start = point(j / 5), end = point((j + 1) / 5);
      const stream = cylinder(0.031, 0.035, start.distanceTo(end) + 0.022, 6, j % 2 ? 0x87e3e9 : 0x70cfe7);
      stream.position.lerpVectors(start, end, 0.5);
      stream.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.sub(start).normalize());
      root.add(stream);
    }
    const { x, z } = point(1);
    place(root, sphere(0.088, 8, 4, 0xb6f3ed), x, 0.308, z).scale.y = 0.54;
    place(waves, torus(0.129, 0.009, 4, 12, 0xacedef), x, 0.312, z).rotation.x = Math.PI / 2;
    for (let j = 0; j < 3; j++) {
      const angle = a + j * 2.1;
      place(spray, sphere(0.017, 5, 3, 0xccfafc), x + 0.08 * Math.cos(angle), 0.372 + j * 0.027, z + 0.08 * Math.sin(angle));
    }
  }
  batchParts(root, "fountain");
  batchParts(waves, "basinRipples");
  batchParts(spray, "basinSpray");
  const flow = animation("flow", 1.36, true, phase => {
    const t = phase * Math.PI * 2;
    return {
      waves: { rotation: [0, 0.018 * Math.sin(2 * t), 0], scale: [1, 1 + 0.018 * Math.sin(3 * t), 1] },
      spray: { position: [0, 0.049 * Math.sin(3 * t), 0], rotation: [0, Math.sin(t) * 0.053, 0] },
    };
  });
  const instance = createModelInstance(root, { waves, spray }, [flow]);
  instance.play("flow");
  return instance;
};
