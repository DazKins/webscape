import * as THREE from "three";
import { sharedGeometry } from "../assetCache";
import { batchParts } from "../batch";
import { place, box, cone, cylinder, dodecahedron, sphere, taperedBox, torus } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

// Small inventory objects share the same low-poly palette as the equipment.
function itemModel(name: string, build: (root: THREE.Group) => void): ModelFactory {
  return () => {
    const root = new THREE.Group();
    root.name = name;
    build(root);
    const bounds = new THREE.Box3().setFromObject(root);
    const center = bounds.getCenter(new THREE.Vector3());
    for (const child of root.children) {
      child.position.add(new THREE.Vector3(-center.x, -bounds.min.y, -center.z));
    }
    batchParts(root, `item:${name}`);
    return createModelInstance(root);
  };
}

export const createHealthPotionModel = itemModel("healthPotion", (root) => {
  const bottle = sphere(0.12, 8, 6, 0xd92346, { roughness: 0.25, metalness: 0.05 });
  bottle.scale.y = 1.2;
  place(root, bottle, 0, 0.14, 0);
  place(root, cylinder(0.05, 0.065, 0.09, 8, 0xd4c6dc), 0, 0.29, 0);
  for (const y of [0.267, 0.325]) place(root, cylinder(0.069, 0.069, 0.017, 8, 0xffc969), 0, y, 0);
  place(root, cylinder(0.096, 0.078, 0.036, 8, 0x922543), 0, 0.024, 0);
  place(root, sphere(0.018, 6, 4, 0xffb4a1), -0.062, 0.204, 0.069).scale.set(0.6, 1.3, 0.7);
  place(root, cylinder(0.052, 0.05, 0.045, 8, 0x9c7244), 0, 0.35, 0);
  place(root, box(0.12, 0.09, 0.015, 0xefdfb7), 0, 0.14, 0.114);
  place(root, box(0.07, 0.022, 0.018, 0xa62f43), 0, 0.14, 0.125);
  place(root, box(0.022, 0.065, 0.018, 0xa62f43), 0, 0.14, 0.125);
});

export const createBreadModel = itemModel("bread", (root) => {
  const loaf = sphere(0.18, 10, 6, 0xc38943);
  loaf.scale.set(0.75, 0.6, 1.5);
  place(root, loaf, 0, 0.09, 0);
  for (const z of [-0.12, 0, 0.12]) {
    const score = sphere(0.086, 8, 4, 0xffdc91);
    score.scale.set(1, 0.17, 0.22);
    score.rotation.y = -0.3;
    place(root, score, 0, 0.192 - Math.abs(z) * 0.192, z);
  }
});

export const createAppleModel = itemModel("apple", (root) => {
  const fruit = sphere(0.13, 10, 8, 0xb33429, { roughness: 0.5 });
  fruit.geometry = sharedGeometry("appleFruit", () => {
    const geometry = fruit.geometry.clone();
    const positions = geometry.getAttribute("position");
    for (let index = 0; index < positions.count; index++) {
      const y = positions.getY(index);
      if (y > 0.09) positions.setY(index, y - (y - 0.09) * 0.5);
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  fruit.scale.set(1.04, 1, 1.02);
  place(root, fruit, 0, 0.13, 0);
  place(root, cylinder(0.012, 0.017, 0.075, 5, 0x65452c), 0, 0.266, 0);
  place(root, sphere(0.026, 6, 4, 0xff9c68), -0.059, 0.199, 0.088).scale.set(0.7, 1.12, 0.54);
  const leaf = sphere(0.06, 5, 3, 0x58853b);
  leaf.scale.set(1, 0.15, 0.5);
  leaf.rotation.z = 0.4;
  leaf.rotation.x = 0.5;
  place(root, leaf, 0.05, 0.29, 0);
});

export const createIronOreModel = itemModel("ironOre", (root) => {
  const rock = dodecahedron(0.2, 0x444758);
  place(root, dodecahedron(0.051, 0xd89665), 0.105, 0.154, 0.118).scale.set(0.81, 0.67, 1.13);
  rock.scale.set(1, 0.72, 0.9);
  place(root, rock, 0, 0.12, 0);
  for (const [x, z] of [[-0.08, 0.05], [0.09, -0.04], [0, 0.1]]) {
    const seam = dodecahedron(0.07, 0xb49b89, { metalness: 0.6, roughness: 0.5 });
    seam.scale.set(1.17, 0.82, 0.75);
    seam.rotation.z = x * 5;
    place(root, seam, x, 0.23, z);
  }
});

export const createStoneItemModel = itemModel("stone", (root) => {
  const stone = dodecahedron(0.2, 0x929995);
  stone.scale.set(1.2, 0.6, 0.9);
  root.add(stone);
  place(root, dodecahedron(0.101, 0x697580), -0.125, -0.047, 0.114).scale.y = 0.69;
  place(root, dodecahedron(0.058, 0xacb0a8), 0.037, -0.074, 0.157).scale.y = 0.67;
});

export const createWoodModel = itemModel("wood", (root) => {
  for (const x of [-0.07, 0.07]) {
    place(root, box(0.11, 0.055, 0.5, 0xb0824e), x, 0.035, 0);
    place(root, box(0.008, 0.008, 0.25, 0xd69b57), x - 0.032, 0.064, -0.093);
    place(root, box(0.012, 0.008, 0.45, 0x7b512e), x + 0.02, 0.065, 0);
  }
});

export const createLogsModel = itemModel("logs", (root) => {
  for (const z of [-0.125, 0.125]) {
    const binding = place(root, torus(0.175, 0.012, 4, 9, 0xd7b172), 0, 0.137, z);
    binding.scale.set(1.067, 1.03, 1);
  }
  for (const [x, y] of [[-0.09, 0.09], [0.09, 0.09], [0, 0.23]]) {
    const log = cylinder(0.09, 0.095, 0.46, 8, 0x71462d);
    log.rotation.x = Math.PI / 2;
    place(root, log, x, y, 0);
    for (const z of [-0.235, 0.235]) {
      const end = cylinder(0.075, 0.075, 0.01, 8, 0xd0a067);
      end.rotation.x = Math.PI / 2;
      place(root, end, x, y, z);
      place(root, torus(0.041, 0.005, 4, 8, 0x95633d), x, y, z * 1.03);
    }
  }
});

export const createArrowModel = itemModel("arrow", (root) => {
  const shaft = cylinder(0.014, 0.014, 0.65, 7, 0x8a5a32);
  shaft.rotation.x = Math.PI / 2;
  root.add(shaft);
  for (const z of [-0.181, -0.149, 0.308]) {
    place(root, cylinder(0.019, 0.019, 0.021, 7, 0xf8b952), 0, 0, z).rotation.x = Math.PI / 2;
  }
  const point = taperedBox(0, 0, 0.075, 0.02, 0.13, 0xcbd1d4, { metalness: 0.45, roughness: 0.35 });
  point.rotation.x = Math.PI / 2;
  place(root, point, 0, 0, 0.39);
  for (let index = 0; index < 3; index++) {
    const fin = new THREE.Group();
    fin.rotation.z = index * Math.PI * 2 / 3;
    const feather = taperedBox(0.095, 0.008, 0.14, 0.008, 0.04, 0xc44b3d);
    feather.rotation.y = Math.PI / 2;
    feather.position.set(0, 0.022, -0.26);
    fin.add(feather);
    place(fin, box(0.009, 0.038, 0.019, 0xffe9b0), 0, 0.022, -0.265).rotation.x = -0.35;
    root.add(fin);
  }
});

export const createFishModel = itemModel("fish", (root) => {
  const body = sphere(0.14, 10, 6, 0x79b1b8);
  body.scale.set(1.7, 0.4, 0.7);
  root.add(body);
  for (const [x, z] of [[-0.085, -0.024], [-0.017, -0.04], [0.044, -0.024]]) {
    place(root, sphere(0.016, 5, 3, 0x487985), x, 0.05, z).scale.y = 0.47;
  }
  place(root, sphere(0.08, 6, 4, 0xb9d6cb), 0.072, 0.011, 0.046).scale.set(1.18, 0.41, 0.68);
  const tail = cone(0.105, 0.15, 3, 0x507f90);
  tail.rotation.z = -Math.PI / 2;
  tail.scale.x = 0.28;
  place(root, tail, -0.25, 0, 0);
  place(root, sphere(0.018, 6, 4, 0x172e33), 0.14, 0.052, 0.037);
  const fin = cone(0.055, 0.1, 3, 0x507f90);
  fin.rotation.x = Math.PI / 2;
  place(root, fin, 0, 0.01, 0.09);
});

export const createMysteriousKeyModel = itemModel("mysteriousKey", (root) => {
  const ring = torus(0.065, 0.019, 6, 10, 0xc7a34f, { metalness: 0.6 });
  ring.rotation.x = Math.PI / 2;
  place(root, ring, 0, 0.02, -0.13);
  place(root, box(0.03, 0.03, 0.25, 0xc7a34f), 0, 0.02, 0.045);
  for (const z of [-0.04, 0.047]) place(root, cylinder(0.026, 0.026, 0.019, 7, 0x926133), 0, 0.02, z).rotation.x = Math.PI / 2;
  place(root, box(0.045, 0.042, 0.045, 0x2a8888), 0, 0.022, -0.198).rotation.y = Math.PI / 4;
  for (const z of [0.09, 0.15]) place(root, box(0.08, 0.03, 0.028, 0xc7a34f), 0.03, 0.02, z);
});

export const createAncientScrollModel = itemModel("ancientScroll", (root) => {
  place(root, box(0.25, 0.02, 0.33, 0xe0c994), 0, 0.045, 0);
  for (const z of [-0.16, 0.16]) {
    const roll = cylinder(0.045, 0.045, 0.29, 8, 0xebd5a4);
    roll.rotation.z = Math.PI / 2;
    place(root, roll, 0, 0.045, z);
    for (const x of [-0.147, 0.147]) place(root, cylinder(0.034, 0.034, 0.008, 8, 0xa9743f), x, 0.045, z).rotation.z = Math.PI / 2;
  }
  for (const z of [-0.07, -0.025, 0.02, 0.065]) place(root, box(0.15, 0.006, 0.01, 0x876542), 0, 0.058, z);
  place(root, cylinder(0.035, 0.035, 0.01, 8, 0xad2928), 0.05, 0.065, 0.08);
  place(root, box(0.023, 0.008, 0.023, 0xf5b859), 0.05, 0.072, 0.08).rotation.y = Math.PI / 4;
});

export const createChainmailChestplateModel = itemModel("chainmailChestplate", (root) => {
  const torso = taperedBox(0.31, 0.09, 0.36, 0.09, 0.4, 0x737f89, { metalness: 0.5 });
  torso.rotation.x = Math.PI / 2;
  place(root, torso, 0, 0.06, 0);
  for (const x of [-0.215, 0.215]) {
    const sleeve = box(0.14, 0.08, 0.17, 0x737f89, { metalness: 0.5 });
    sleeve.rotation.y = Math.sign(x) * 0.2;
    place(root, sleeve, x, 0.06, -0.1);
    place(root, box(0.027, 0.086, 0.175, 0xd9a451, { metalness: 0.5 }),
      x * 1.25, 0.06, -0.111).rotation.y = sleeve.rotation.y;
  }
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 5; col++) {
      const ring = torus(0.024, 0.006, 4, 6, 0xc0c6cb, { metalness: 0.6 });
      ring.rotation.x = Math.PI / 2;
      place(root, ring, -0.12 + col * 0.057 + (row % 2) * 0.015, 0.11, -0.1 + row * 0.065);
    }
  }
  place(root, cylinder(0.061, 0.061, 0.012, 10, 0x303b43), 0, 0.11, -0.156);
  const collar = torus(0.065, 0.012, 5, 10, 0xb5bec5, { metalness: 0.5 });
  collar.rotation.x = Math.PI / 2;
  place(root, collar, 0, 0.118, -0.156);
  place(root, box(0.315, 0.099, 0.038, 0x533521), 0, 0.06, 0.182);
  place(root, box(0.073, 0.021, 0.05, 0xe6af57), 0, 0.118, 0.182);
  place(root, box(0.042, 0.01, 0.026, 0x533521), 0, 0.13, 0.182);
});

export const createIronLeggingsModel = itemModel("ironLeggings", (root) => {
  place(root, box(0.083, 0.034, 0.062, 0xd9a451), 0, 0.117, -0.2);
  place(root, box(0.32, 0.1, 0.1, 0x5d6772), 0, 0.06, -0.2);
  for (const x of [-0.085, 0.085]) {
    const leg = taperedBox(0.1, 0.085, 0.145, 0.1, 0.45, 0x8c969f, { metalness: 0.5 });
    leg.rotation.x = Math.PI / 2;
    place(root, leg, x, 0.06, 0.025);
    const knee = sphere(0.075, 8, 5, 0xb6bec4, { metalness: 0.5 });
    knee.scale.set(0.95, 0.4, 0.9);
    place(root, knee, x, 0.105, 0.065);
    place(root, box(0.042, 0.013, 0.042, 0xe6af57), x, 0.135, 0.065).rotation.y = Math.PI / 4;
    place(root, box(0.11, 0.093, 0.026, 0x576775), x, 0.06, 0.227);
  }
});

export const createLeatherBootsModel = itemModel("leatherBoots", (root) => {
  for (const x of [-0.095, 0.095]) {
    place(root, box(0.14, 0.05, 0.27, 0x392a21), x, 0.03, 0.035);
    const toe = sphere(0.09, 8, 5, 0x855738);
    toe.scale.set(0.76, 0.7, 1.3);
    place(root, toe, x, 0.093, 0.065);
    place(root, taperedBox(0.13, 0.14, 0.105, 0.12, 0.22, 0x70482f), x, 0.18, -0.015);
    place(root, box(0.057, 0.037, 0.025, 0xefbb66), x, 0.24, 0.052);
    place(root, box(0.14, 0.035, 0.145, 0xb18453), x, 0.28, -0.015);
  }
});

export const createWoodenShieldModel = itemModel("woodenShield", (root) => {
  place(root, cylinder(0.26, 0.26, 0.06, 10, 0x92704a), 0, 0.04, 0);
  const rim = torus(0.25, 0.022, 6, 10, 0x8b969c, { metalness: 0.5 });
  rim.rotation.x = Math.PI / 2;
  place(root, rim, 0, 0.06, 0);
  place(root, cylinder(0.06, 0.075, 0.04, 8, 0xb1bbc0), 0, 0.09, 0);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    place(root, sphere(0.014, 6, 4, 0xebad54), Math.sin(a) * 0.226, 0.077, Math.cos(a) * 0.226);
  }
  place(root, cylinder(0.092, 0.096, 0.013, 10, 0xc4813e), 0, 0.079, 0);
  for (const x of [-0.11, 0.11]) place(root, box(0.012, 0.006, 0.43, 0x62472e), x, 0.074, 0);
});

// Visible diagnostic for future content without a registered item model.
export const createUnknownItemModel = itemModel("unknownItem", (root) => {
  root.add(dodecahedron(0.16, 0xc675db));
  place(root, torus(0.169, 0.017, 5, 10, 0xffce77), 0, 0, 0).rotation.x = 1.24;
});

export const createGoldModel = itemModel("gold", (root) => {
  for (const [x, z, count] of [[-0.1, 0.06, 3], [0.1, -0.04, 5], [0.12, 0.15, 1]]) {
    for (let index = 0; index < count; index++) {
      place(root, cylinder(0.105, 0.105, 0.028, 12, index % 2 ? 0xdca531 : 0xf5c653), x, 0.014 + index * 0.031, z);
    }
    const rim = torus(0.081, 0.005, 4, 12, 0xffdd82, { metalness: 0.55, roughness: 0.4 });
    rim.rotation.x = Math.PI / 2;
    place(root, rim, x, count * 0.031 - 0.001, z);
    const stamp = box(0.067, 0.009, 0.067, 0xb88029, { metalness: 0.5 });
    stamp.rotation.y = Math.PI / 4;
    place(root, box(0.037, 0.01, 0.037, 0xffe084), x, count * 0.031 + 0.002, z).rotation.y = Math.PI / 4;
    place(root, stamp, x, count * 0.031, z);
  }
});
