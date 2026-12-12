import * as THREE from "three";
import { place, cylinder, sphere, torus } from "../primitives";
import { animation, createModelInstance, joint } from "../rig";
import type { ModelFactory } from "../types";

export const createFishingSpotModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "fishingSpot";

  const hitboxMaterial = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
    colorWrite: false,
  });
  const hitbox = new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1), hitboxMaterial);
  hitbox.name = "fishingSpotHitbox";
  hitbox.position.y = 0.04;
  root.add(hitbox);

  const outerRipple = joint("outerRipple", root);
  const innerRipple = joint("innerRipple", root);
  const float = joint("float", root, [0.08, 0.105, 0.02]);
  for (const [radius, opacityOffset] of [[0.34, 0], [0.21, 0.01]] as const) {
    const ripple = torus(radius, 0.018, 5, 20, opacityOffset === 0 ? 0x8fd9e8 : 0xc6f1f4, {
      roughness: 0.25,
      metalness: 0.05,
    });
    ripple.rotation.x = Math.PI / 2;
    ripple.position.y = 0.035 + opacityOffset;
    ripple.scale.y = 0.82;
    (opacityOffset === 0 ? outerRipple : innerRipple).add(ripple);
  }

  const bobber = sphere(0.075, 8, 6, 0xf3f0dc);
  float.add(bobber);
  place(float, cylinder(0.073, 0.073, 0.032, 8, 0xdd3c26), 0, 0.018, 0);
  place(float, sphere(0.028, 6, 4, 0xff9e37), 0, 0.155, 0);
  const cap = cylinder(0.018, 0.018, 0.13, 6, 0xe44e3f);
  cap.position.y = 0.095;
  float.add(cap);

  const bubbles = joint("bubbles", root);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4;
    place(bubbles, sphere(0.012 + i % 3 * 0.008, 6, 4, 0xcffaff),
      Math.cos(angle) * 0.264, 0.041, Math.sin(angle) * 0.209);
  }
  const idle = animation("idle", 2.8, true, phase => {
    const wave = Math.sin(phase * Math.PI * 2);
    const echo = Math.sin(phase * Math.PI * 2 - 0.8);
    const dip = Math.max(0, Math.sin(phase * Math.PI * 2 - 2)) ** 16;
    return {
      bubbles: { position: [0, dip * 0.072 + echo * 0.016, 0], rotation: [0, wave * 0.44, 0] },
      float: { position: [0, wave * 0.018 - dip * 0.062, 0], rotation: [wave * 0.13, 0, echo * 0.17 + dip * 0.27] },
      outerRipple: { scale: [1 + wave * 0.08, 1, 1 + wave * 0.08] },
      innerRipple: { scale: [1 + echo * 0.1, 1, 1 + echo * 0.1] },
    };
  });
  const instance = createModelInstance(root, { outerRipple, innerRipple, float, bubbles }, [idle]);
  instance.play("idle");
  return instance;
};
