import * as THREE from "three";

const originalFarDistances = new WeakMap<THREE.PerspectiveCamera, number>();

// Three's linear fog and camera clipping both use view-space depth, not
// distance from the player or distance along an off-centre picking ray.
export function applyFogClipping(camera: THREE.PerspectiveCamera, fog: THREE.Fog | null) {
  if (!originalFarDistances.has(camera)) originalFarDistances.set(camera, camera.far);
  const far = fog ? Math.min(originalFarDistances.get(camera)!, fog.far) : originalFarDistances.get(camera)!;
  if (camera.far !== far) {
    camera.far = far;
    camera.updateProjectionMatrix();
  }
}

export function isPointWithinClipDepth(point: THREE.Vector3, camera: THREE.Camera): boolean {
  const depth = point.clone().project(camera).z;
  return depth >= -1 && depth < 1;
}

export function isObjectVisible(object: THREE.Object3D): boolean {
  for (let current: THREE.Object3D | null = object; current; current = current.parent) {
    if (!current.visible) return false;
  }
  return true;
}

// Menus can outlive the hit that opened them. Use the full model's bounds so
// large objects remain usable while their nearest edge is still outside fog.
export function isObjectBeforeFarPlane(object: THREE.Object3D, camera: THREE.PerspectiveCamera): boolean {
  if (!isObjectVisible(object)) return false;
  camera.updateMatrixWorld();
  const bounds = new THREE.Box3().setFromObject(object);
  if (bounds.isEmpty()) return false;
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), camera.far).applyMatrix4(camera.matrixWorld);
  const closest = new THREE.Vector3(
    plane.normal.x >= 0 ? bounds.max.x : bounds.min.x,
    plane.normal.y >= 0 ? bounds.max.y : bounds.min.y,
    plane.normal.z >= 0 ? bounds.max.z : bounds.min.z,
  );
  return plane.distanceToPoint(closest) > 0;
}
