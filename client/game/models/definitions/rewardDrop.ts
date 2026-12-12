import * as THREE from "three";
import { batchParts } from "../batch";
import { place, box, cylinder, sphere, torus, addContactShadow } from "../primitives";
import { animation, joint, createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createRewardDropModel: ModelFactory = () => {
  const root = new THREE.Group();
  addContactShadow(root, 0.38, 0.31);
  root.name = "rewarddrop";
  const bag = sphere(0.28, 10, 7, 0x9d713e);
  bag.scale.set(1, 0.8, 0.85);
  bag.position.y = 0.225;
  root.add(bag);
  const neck = cylinder(0.1, 0.17, 0.15, 9, 0xbc9159);
  neck.position.y = 0.43;
  root.add(neck);
  const mouth = cylinder(0.13, 0.08, 0.09, 9, 0xbf965e);
  mouth.position.y = 0.52;
  root.add(mouth);
  const tie = torus(0.111, 0.018, 5, 10, 0xead09b);
  tie.rotation.x = Math.PI / 2;
  tie.position.y = 0.48;
  root.add(tie);
  for (const side of [-1, 1]) {
    const loop = torus(0.043, 0.01, 5, 8, 0xead09b);
    loop.position.set(side * 0.038, 0.46, 0.132);
    loop.rotation.z = side * 0.4;
    root.add(loop);
  }
  place(root, cylinder(0.102, 0.1, 0.005, 9, 0x48301d), 0, 0.566, 0);
  const tag = joint("tag", root, [0, 0.434, 0.165]);
  place(tag, box(0.025, 0.175, 0.016, 0x573720), 0, -0.09, 0.05).rotation.x = -0.55;
  const coin = cylinder(0.075, 0.075, 0.018, 10, 0xe8bd55, { metalness: 0.5, roughness: 0.4 });
  coin.rotation.x = Math.PI / 2;
  place(tag, coin, 0, -0.178, 0.094);
  place(tag, box(0.074, 0.074, 0.014, 0x995124), 0, -0.178, 0.105).rotation.z = Math.PI / 4;
  place(tag, box(0.044, 0.044, 0.014, 0xffdb71), 0, -0.178, 0.11).rotation.z = Math.PI / 4;
  batchParts(root, "rewardBag");
  const sway = animation("idle", 2.4, true, phase => ({
    tag: { rotation: [0, 0, Math.sin(phase * Math.PI * 4) * 0.1] },
  }));
  const instance = createModelInstance(root, { tag }, [sway]);
  instance.play("idle");
  return instance;
};
