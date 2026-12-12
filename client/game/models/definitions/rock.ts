import * as THREE from "three";
import { sharedGeometry } from "../assetCache";
import { batchParts } from "../batch";
import { dodecahedron, place, addContactShadow } from "../primitives";
import { createModelInstance } from "../rig";
import type { ModelFactory } from "../types";

export const createRockModel: ModelFactory = () => {
  const root = new THREE.Group();
  addContactShadow(root, 0.56, 0.49);
  root.name = "rock";
  const rock = dodecahedron(0.42, 0x8b9296);
  rock.scale.set(1.1, 0.65, 0.9);
  rock.rotation.set(0.08, 0.31, -0.05);
  rock.position.y = 0.25;
  // Flatten the base so this reads as an embedded boulder, not a hovering gem.
  rock.geometry = sharedGeometry("embeddedRock", () => {
    const geometry = rock.geometry.clone();
    const positions = geometry.getAttribute("position");
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index);
      const z = positions.getZ(index);
      positions.setXYZ(index, x * (1 + z * 0.2), Math.max(-0.32, positions.getY(index)), z);
    }
    geometry.computeVertexNormals();
    return geometry;
  });
  root.add(rock);
  const bounds = new THREE.Box3().setFromObject(rock);
  rock.position.y -= bounds.min.y;
  for (const [x, z, size, color] of [
    [-0.27, 0.24, 0.19, 0x6f7981], [0.26, 0.28, 0.135, 0xa3a497], [0.08, 0.36, 0.07, 0x798587],
  ]) {
    const scree = place(root, dodecahedron(size, color), x, size * 0.55, z);
    scree.scale.y = 0.64;
    scree.rotation.y = x * 8;
  }
  for (const [x, y, z, size] of [[-0.14, 0.449, 0, 0.184], [-0.22, 0.401, 0.12, 0.125], [0.024, 0.472, 0.04, 0.088]]) {
    const moss = place(root, dodecahedron(size, 0x829545), x, y, z);
    moss.scale.y = 0.29;
    moss.rotation.z = -x;
  }
  batchParts(root, "rock");
  return createModelInstance(root);
};
