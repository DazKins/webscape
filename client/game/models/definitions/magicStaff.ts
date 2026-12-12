import * as THREE from "three";
import { batchParts } from "../batch";
import { torus, place, cylinder, dodecahedron, sphere } from "../primitives";
import { animation, createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createMagicStaffModel: ModelFactory = () => {
  const root = new THREE.Group();
  root.name = "magicStaff";

  const wood = 0x6f482b;
  const darkWood = 0x3f281b;
  const shaftPoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.012, 0.31, 0.006),
    new THREE.Vector3(-0.01, 0.62, -0.004),
    new THREE.Vector3(0.014, 0.93, 0.007),
    new THREE.Vector3(0.026, 1.22, 0),
  ];
  for (let index = 0; index < shaftPoints.length - 1; index++) {
    addConnectedShaftSegment(
      root,
      shaftPoints[index],
      shaftPoints[index + 1],
      index % 2 === 0 ? wood : darkWood,
      0.04 - index * 0.002,
    );
  }

  for (const [index, point] of shaftPoints.slice(1, -1).entries()) {
    const knot = sphere(0.045 - index * 0.003, 7, 5, index % 2 === 0 ? darkWood : wood, {
      roughness: 0.98,
    });
    knot.position.copy(point);
    knot.scale.set(1.12, 0.75, 0.96);
    root.add(knot);
  }

  const crownBase = sphere(0.065, 7, 5, darkWood, { roughness: 0.95 });
  crownBase.position.copy(shaftPoints[shaftPoints.length - 1]);
  crownBase.scale.set(1.05, 0.8, 1.05);
  root.add(crownBase);

  const crown = new THREE.Group();
  crown.name = "magicStaffCrown";
  crown.position.set(0.026, 1.31, 0);
  const crystal = dodecahedron(0.115, 0x47cfea, {
    roughness: 0.22,
    emissive: 0x105078,
  });
  crystal.scale.set(0.78, 1.25, 0.78);
  crown.add(crystal);
  const glow = sphere(0.065, 8, 6, 0xf3fdff, {
    roughness: 0.1,
    emissive: 0xc8f5ff,
  });
  crown.add(glow);
  root.add(crown);

  for (const y of [0.086, 0.67, 0.86, 1.15, 1.196]) {
    place(root, cylinder(0.048, 0.051, 0.03, 8, 0xd5a154), y > 1 ? 0.024 : 0, y, 0);
  }
  place(root, torus(0.154, 0.014, 5, 12, 0xe0ac55), 0.026, 1.338, 0);
  batchParts(root, "staff");
  const pulse = animation("pulse", 2.6, true, phase => {
    const wave = Math.sin(phase * Math.PI * 2);
    return { magicStaffCrown: { position: [0, 0.024 + wave * 0.015, 0], rotation: [0, wave * 0.63, 0] } };
  });
  const instance = createModelInstance(root, { magicStaffCrown: crown }, [pulse]);
  instance.play("pulse");
  return instance;
};

function addConnectedShaftSegment(
  parent: THREE.Object3D,
  start: THREE.Vector3,
  end: THREE.Vector3,
  color: THREE.ColorRepresentation,
  radius: number,
) {
  const direction = end.clone().sub(start);
  const length = direction.length();
  const segment = cylinder(
    radius * 0.9,
    radius,
    length + 0.025,
    7,
    color,
    { roughness: 0.97 },
  );
  segment.position.copy(start).add(end).multiplyScalar(0.5);
  segment.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );
  parent.add(segment);
}
