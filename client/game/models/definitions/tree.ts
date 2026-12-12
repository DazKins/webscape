import * as THREE from "three";
import { batchParts } from "../batch";
import { sharedGeometry } from "../assetCache";
import { box, mesh, cylinder, torus, addContactShadow } from "../primitives";
import { animation, createModelInstance, joint } from "../rig";
import type { ModelFactory } from "../types";

const DAMAGE_STAGE_COUNT = 4;
export const TREE_HIT_ANIMATION_SECONDS = 0.28;
const TREE_HIT_SHAKE_RADIANS = THREE.MathUtils.degToRad(4.5);
export function setTreeDamageStage(root: THREE.Object3D, requestedStage: number) {
  const stage = THREE.MathUtils.clamp(Math.floor(requestedStage), 0, DAMAGE_STAGE_COUNT);
  for (let index = 0; index <= DAMAGE_STAGE_COUNT; index += 1) {
    const canopy = root.getObjectByName(`canopyDamage${index}`);
    if (canopy) canopy.visible = stage === index;

    if (index > 0) {
      const chips = root.getObjectByName(`woodChips${index}`);
      if (chips) chips.visible = stage >= index;

      const marks = root.getObjectByName(`chopMarks${index}`);
      if (marks) marks.visible = stage >= index;
    }
  }
}

export const createTreeModel: ModelFactory = (options = {}) => {
  const root = new THREE.Group();
  addContactShadow(root, 0.47, 0.43);
  root.name = "tree";

  const shakePivot = new THREE.Group();
  shakePivot.name = "treeShake";
  root.add(shakePivot);

  const standingTree = new THREE.Group();
  standingTree.name = "standingTree";
  shakePivot.add(standingTree);

  const trunk = cylinder(0.12, 0.16, 0.8, 8, 0x7a4f2a);
  trunk.name = "treeTrunk";
  trunk.position.y = 0.4;
  standingTree.add(trunk);
  for (let index = 0; index < 5; index++) {
    const angle = index * Math.PI * 2 / 5;
    const rootWood = cylinder(0.055, 0.09, 0.24, 5, 0x68442c);
    rootWood.position.set(Math.sin(angle) * 0.11, 0.1, Math.cos(angle) * 0.11);
    rootWood.rotation.set(Math.cos(angle) * 0.6, 0, -Math.sin(angle) * 0.6);
    standingTree.add(rootWood);
  }

  batchParts(standingTree, "treeRoots");
  const crown = joint("crown", standingTree, [0, 0.53, 0]);
  const canopyColors = [
    [0x185947, 0x82b943],
    [0x235d43, 0x96ad43],
    [0x345939, 0xaeaa42],
    [0x485436, 0xc69c42],
    [0x564d35, 0xca8738],
  ] as const;
  for (let stage = 0; stage <= DAMAGE_STAGE_COUNT; stage += 1) {
    const canopy = createDamagedCanopy(stage, canopyColors[stage]);
    canopy.name = `canopyDamage${stage}`;
    canopy.visible = stage === 0;
    crown.add(canopy);
  }

  for (let stage = 1; stage <= DAMAGE_STAGE_COUNT; stage += 1) {
    const marks = createChopMarks(stage);
    marks.name = `chopMarks${stage}`;
    marks.visible = false;
    standingTree.add(marks);

    const chips = createWoodChips(stage);
    chips.name = `woodChips${stage}`;
    chips.visible = false;
    standingTree.add(chips);
  }

  const stump = new THREE.Group();
  stump.name = "stump";
  stump.visible = false;
  shakePivot.add(stump);

  const stumpWood = cylinder(0.14, 0.18, 0.22, 8, 0x7a4f2a);
  stumpWood.position.y = 0.11;
  stump.add(stumpWood);

  const cutSurface = cylinder(0.125, 0.125, 0.012, 8, 0xc39258);
  cutSurface.position.y = 0.226;
  stump.add(cutSurface);
  for (const radius of [0.045, 0.09]) {
    const ring = torus(radius, 0.004, 4, 8, 0x966537);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.234;
    stump.add(ring);
  }

  setTreeDamageStage(root, options.damageStage ?? 0);
  const hit = animation("hit", TREE_HIT_ANIMATION_SECONDS, false, (phase) => {
    const strength = (1 - phase) ** 2 * TREE_HIT_SHAKE_RADIANS;
    return {
      crown: { rotation: [0, 0, -Math.sin(phase * Math.PI * 5) * strength * 1.7] },
      treeShake: {
        rotation: [
          Math.sin(phase * Math.PI * 4) * strength * 0.38,
          0,
          Math.sin(phase * Math.PI * 6) * strength,
        ],
      },
    };
  });
  const breeze = animation("breeze", 4.6, true, phase => {
    const t = phase * Math.PI * 2;
    return { crown: { rotation: [0.014 * Math.sin(t), 0, 0.032 * Math.sin(t) + 0.012 * Math.sin(3 * t)] } };
  });
  const instance = createModelInstance(root, { treeShake: shakePivot, crown }, [hit, breeze]);
  instance.play("breeze");
  return instance;
};

function createDamagedCanopy(
  stage: number,
  colors: readonly [THREE.ColorRepresentation, THREE.ColorRepresentation],
) {
  const canopy = new THREE.Group();
  // Each bough folds along a raised central ridge and droops at the tip.
  // Dark undersides and yellow-green new growth are baked into one mesh.
  const foliage = sharedGeometry(`fir:${stage}`, () => {
    const points: number[] = [], tints: number[] = [];
    const vertex = (angle: number, radius: number, y: number, tint: THREE.Color) => {
      points.push(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      tints.push(tint.r, tint.g, tint.b);
    };
    for (let tier = 0; tier < 5; tier++) {
      const count = 10 - tier;
      const step = 2 * Math.PI / count;
      const base = 0.04 + tier * 0.235;
      const radius = (0.57 - tier * 0.083) * (1 - stage * 0.047);
      const mid = new THREE.Color(colors[0]).lerp(new THREE.Color(colors[1]), tier * 0.145);
      const shade = mid.clone().multiplyScalar(0.51);
      for (let i = 0; i < count; i++) {
        const angle = i * step + tier * 1.81;
        const wave = Math.sin(i * 17 + tier * 13);
        const tip = mid.clone().multiplyScalar(1.27 + wave * 0.28);
        const length = radius * (1 + wave * 0.092);
        const peak = () => vertex(angle, 0, base + 0.55, tier === 4 ? tip : shade);
        const ridge = () => vertex(angle, length * 0.61, base + 0.218 + wave * 0.028, mid);
        const end = () => vertex(angle, length, base - 0.04 + wave * 0.058, tip);
        const left = () => vertex(angle - step / 2, radius * 0.8, base + 0.06, mid);
        const right = () => vertex(angle + step / 2, radius * 0.8, base + 0.06, mid);
        peak(); left(); ridge();
        peak(); ridge(); right();
        ridge(); left(); end();
        ridge(); end(); right();
        vertex(angle, 0, base, shade); end(); left();
        vertex(angle, 0, base, shade); right(); end();
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(tints, 3));
    geometry.computeVertexNormals();
    return geometry;
  });
  canopy.add(mesh(foliage, 0xffffff));
  return canopy;
}

function createChopMarks(stage: number) {
  const marks = new THREE.Group();
  const surfaceRadius = 0.151;
  const y = 0.3 + stage * 0.04;
  for (let side = 0; side < 4; side += 1) {
    const angle = side * Math.PI / 2;
    const mark = box(0.09, 0.028, 0.009, stage % 2 === 0 ? 0xc58d4d : 0xd9ad70);
    mark.position.set(
      Math.sin(angle) * surfaceRadius,
      y,
      Math.cos(angle) * surfaceRadius,
    );
    mark.rotation.y = angle;
    mark.rotation.z = (stage + side) % 2 === 0 ? -0.28 : 0.28;
    marks.add(mark);
  }
  return marks;
}

function createWoodChips(stage: number) {
  const chips = new THREE.Group();
  const angles = [0.45, 2.15, 3.75, 5.35];
  const angle = angles[stage - 1];
  for (let index = 0; index < 2; index += 1) {
    const chip = box(
      0.045 - index * 0.009,
      0.012,
      0.022 + index * 0.008,
      index === 0 ? 0xd0a064 : 0xb9793f,
    );
    const distance = 0.19 + index * 0.055;
    chip.position.set(
      Math.sin(angle + index * 0.28) * distance,
      0.008,
      Math.cos(angle + index * 0.28) * distance,
    );
    chip.rotation.y = angle + index * 0.7;
    chips.add(chip);
  }

  return chips;
}
