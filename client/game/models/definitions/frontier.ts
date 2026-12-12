import * as THREE from "three";
import { batchParts } from "../batch";
import { addContactShadow, box, cone, cylinder, dodecahedron, place, sphere, torus } from "../primitives";
import { animation, createModelInstance, joint } from "../rig";
import type { ModelFactory } from "../types";

const brass = 0xe9ae51;
const wood = 0x74432c;
const slate = 0x364252;

function scenery(name: string, radius = 0.48) {
  const root = new THREE.Group();
  root.name = name;
  addContactShadow(root, radius, radius);
  return root;
}

function finish(root: THREE.Group) {
  batchParts(root, root.name);
  return createModelInstance(root);
}

const fir: ModelFactory = () => {
  const root = scenery("fir");
  place(root, cylinder(0.09, 0.17, 1.2, 7, wood), 0, 0.6, 0);
  for (let i = 0; i < 4; i++) {
    const y = 1.07 + i * 0.46;
    const radius = 0.87 - i * 0.14;
    place(root, cone(radius, 1.23, 8, i % 2 ? 0x275648 : 0x24685e), 0, y, 0).rotation.y = i;
    place(root, cone(radius * 0.88, 1.07, 8, 0xe3f5fc), 0, y + 0.16, 0).rotation.y = i;
  }
  return finish(root);
};

const maple: ModelFactory = () => {
  const root = scenery("maple");
  place(root, cylinder(0.095, 0.2, 1.7, 7, wood), 0, 0.85, 0);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, x = Math.sin(a), z = Math.cos(a);
    const y = 1.42 + 0.14 * i;
    const limb = place(root, cylinder(0.048, 0.081, 0.83, 5, wood), x * 0.24, y - 0.31, z * 0.24);
    limb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 1.2, z).normalize());
    const leaves = place(root, dodecahedron(0.61, [0xb23e1d, 0xd85d19, 0xf39024][Math.floor(i / 2)]), x * 0.51, y, z * 0.51);
    leaves.rotation.y = a;
    leaves.scale.y = 0.8;
    place(root, dodecahedron(0.1, 0xe59835), 0.37 * x, 0.028, 0.37 * z).scale.y = 0.24;
  }
  place(root, dodecahedron(0.59, 0xffb734), 0, 2.41, 0);
  return finish(root);
};

const palm: ModelFactory = () => {
  const root = scenery("palm");
  for (let i = 0; i < 9; i++) {
    place(root, cylinder(0.14, 0.1, 0.23, 7, i % 2 ? 0x965629 : 0xb4763b), 0.16 * Math.sin(i * 0.38), 0.11 + i * 0.2, 0);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, lift = i % 2 ? 0.22 : 0;
    for (let j = 0; j < 3; j++) {
      const r = 0.19 + 0.34 * j;
      const frond = place(root, dodecahedron(0.3, i % 2 ? 0x6ea632 : 0x33815a),
        Math.sin(a) * r, 1.93 + lift * r - (j - 1) ** 2 * 0.16, Math.cos(a) * r);
      frond.scale.set(j === 2 ? 0.36 : 0.63, 0.19, 1.07);
      frond.rotation.set((j - 1) * 0.77 - lift, a, 0, "YXZ");
    }
    if (i < 3) place(root, sphere(0.13, 7, 5, 0x684324), Math.sin(a) * 0.17, 1.62, Math.cos(a) * 0.17);
  }
  return finish(root);
};

const crystal: ModelFactory = () => {
  const root = scenery("crystal");
  place(root, dodecahedron(0.48, slate), 0, 0.09, 0).scale.y = 0.45;
  for (const [x, z, h, tilt] of [[0, -0.12, 1.16, 0.07], [0.21, 0.03, 0.68, -0.37], [-0.22, 0.09, 0.57, 0.39]]) {
    const r = 0.12 + h * 0.05;
    const shaft = place(root, cylinder(r, r * 0.83, h, 5, 0x388ac0), x, 0.1 + h / 2, z);
    shaft.rotation.z = tilt;
    const tip = place(root, cone(r, 0.3, 5, 0x97faff, { emissive: 0x278797 }),
      x - Math.sin(tilt) * (h / 2 + 0.15), shaft.position.y + Math.cos(tilt) * (h / 2 + 0.15), z);
    tip.rotation.z = tilt;
  }
  return finish(root);
};

const marketStall: ModelFactory = () => {
  const root = scenery("marketStall");
  for (const x of [-0.43, 0.43]) {
    place(root, box(0.065, 1.63, 0.07, wood), x, 0.815, -0.28);
    place(root, box(0.055, 1.42, 0.055, wood), x, 0.71, 0.35);
  }
  place(root, box(0.95, 0.61, 0.72, wood), 0, 0.305, 0);
  for (const y of [0.08, 0.55, 0.68]) place(root, box(1, 0.08, 0.8, 0xbc8146), 0, y, 0);
  for (let i = -3; i <= 3; i++) {
    const color = i % 2 ? 0xb72e31 : 0xffeac0;
    place(root, box(0.154, 0.052, 1.07, color), i * 0.152, 1.5, 0).rotation.x = 0.26;
    place(root, sphere(0.09, 7, 5, color), i * 0.152, 1.34, 0.506).scale.set(0.9, 1.15, 0.28);
  }
  for (let i = -2; i <= 2; i++) for (const z of [-0.15, 0.06, 0.23]) {
    place(root, sphere(0.093, 6, 4, i < 0 ? 0xe84a24 : 0x9cc545), i * 0.167, 0.74, z);
  }
  return finish(root);
};

const beacon: ModelFactory = () => {
  const root = scenery("beacon", 1);
  place(root, cylinder(0.76, 0.95, 0.34, 10, slate), 0, 0.17, 0);
  for (let i = 0; i < 5; i++) {
    place(root, cylinder(0.71 - 0.06 * i, 0.77 - 0.06 * i, 0.42, 10, i % 2 ? 0xb6402d : 0xf3dfb5), 0, 0.55 + i * 0.42, 0);
  }
  place(root, cylinder(0.71, 0.51, 0.21, 10, slate), 0, 2.54, 0);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    place(root, cylinder(0.025, 0.034, 0.7, 6, brass), Math.cos(a) * 0.46, 2.99, Math.sin(a) * 0.46);
  }
  const lightSource = place(root, cylinder(0.33, 0.33, 0.62, 8, 0xffdf87, { emissive: 0xffa124 }), 0, 2.97, 0);
  place(root, cone(0.72, 0.55, 8, 0x25676a), 0, 3.58, 0);
  place(root, sphere(0.098, 8, 5, brass), 0, 3.88, 0);
  place(root, box(0.39, 0.72, 0.14, wood), 0, 0.68, 0.69);
  batchParts(root, root.name);
  return createModelInstance(root, {}, [], { lightSource });
};

const bell: ModelFactory = () => {
  const root = scenery("bell", 1);
  for (const x of [-0.76, 0.76]) {
    place(root, box(0.41, 0.25, 1.17, slate), x, 0.125, 0);
    place(root, box(0.2, 1.8, 0.19, wood), x, 1.1, 0);
    for (const z of [-0.23, 0.23]) place(root, box(0.115, 0.9, 0.115, wood), x, 0.62, z).rotation.x = -z * 2.2;
    for (const y of [0.32, 1.72]) place(root, box(0.24, 0.09, 0.24, brass), x, y, 0);
  }
  place(root, box(1.95, 0.19, 0.28, wood), 0, 1.92, 0);
  const yoke = joint("yoke", root, [0, 1.8, 0]);
  place(yoke, cylinder(0.1, 0.33, 0.29, 12, brass), 0, -0.145, 0);
  place(yoke, cylinder(0.33, 0.42, 0.53, 12, 0xba772c), 0, -0.55, 0);
  place(yoke, cylinder(0.42, 0.57, 0.23, 12, brass), 0, -0.93, 0);
  for (const [y, r] of [[-0.32, 0.34], [-0.76, 0.42], [-1.04, 0.56]]) {
    place(yoke, torus(r, 0.032, 5, 12, 0xffd279), 0, y, 0).rotation.x = Math.PI / 2;
  }
  place(yoke, sphere(0.13, 8, 5, slate), 0, -1.13, 0);
  batchParts(root, root.name);
  batchParts(yoke, "bellYoke");
  const instance = createModelInstance(root, { yoke }, [
    animation("sway", 3, true, phase => ({ yoke: { rotation: [0.16 * Math.sin(phase * 2 * Math.PI), 0, 0] } })),
  ]);
  instance.play("sway");
  return instance;
};

export const frontierModels = { fir, maple, palm, crystal, marketStall, beacon, bell };
