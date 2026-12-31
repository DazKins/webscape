import * as THREE from "three";
import { isObjectVisible, isPointWithinClipDepth } from "./fogVisibility.ts";

// CSS pixels keep the extra tolerance consistent across zoom and device pixel ratios.
const PICK_PADDING_PX = 12;

function pickCandidates(
  x: number,
  y: number,
  camera: THREE.Camera,
  viewport: { width: number; height: number },
  objects: THREE.Object3D[],
) {
  // Map the square containing every sample to clip space. Cropping the existing
  // projection preserves camera view offsets, including the mobile panel shift.
  const radius = PICK_PADDING_PX + 1; // Leave a pixel of slack at the outer ring.
  const crop = new THREE.Matrix4().set(
    viewport.width / (2 * radius), 0, 0, (viewport.width / 2 - x) / radius,
    0, viewport.height / (2 * radius), 0, (y - viewport.height / 2) / radius,
    0, 0, 1, 0,
    0, 0, 0, 1,
  );
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    crop.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse),
  );

  // Three's Mesh.raycast requires the ray to cross the world sphere, but the
  // actual triangle can be outside it under a rotated, non-uniform scale.
  // Test only the four side planes and leave depth clipping to the exact hit.
  const sides = frustum.planes.slice(0, 4);
  const sphere = new THREE.Sphere();
  function canHit(object: THREE.Object3D) {
    if (object.raycast === THREE.Object3D.prototype.raycast) return false;
    // Custom raycasts may use a different hit area.
    if (!(object instanceof THREE.Mesh) || object.raycast !== THREE.Mesh.prototype.raycast) return true;
    const geometry = object.geometry;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    sphere.copy(geometry.boundingSphere!).applyMatrix4(object.matrixWorld);
    for (const plane of sides) {
      if (plane.distanceToPoint(sphere.center) < -sphere.radius) return false;
    }
    return true;
  }

  const candidates: THREE.Object3D[] = [];
  function visit(object: THREE.Object3D) {
    if (!object.visible) return;
    if (canHit(object)) {
      candidates.push(object);
      return; // The recursive raycast will visit this subtree in its original order.
    }
    // Children can extend beyond their parent's geometry.
    for (const child of object.children) visit(child);
  }
  for (const object of objects) visit(object);
  return candidates;
}

export function pickEntityAtScreenPoint(
  clientX: number,
  clientY: number,
  camera: THREE.Camera,
  viewport: { width: number; height: number },
  objects: THREE.Object3D[],
): string | null {
  const raycaster = new THREE.Raycaster();
  camera.updateMatrixWorld();
  const candidates = pickCandidates(clientX, clientY, camera, viewport, objects);
  if (!candidates.length) return null;
  const pick = (x: number, y: number) => {
    raycaster.setFromCamera(new THREE.Vector2(
      (x / viewport.width) * 2 - 1,
      -(y / viewport.height) * 2 + 1,
    ), camera);
    const hit = raycaster.intersectObjects(candidates, true).find(hit =>
      isObjectVisible(hit.object) && isPointWithinClipDepth(hit.point, camera));
    let object: THREE.Object3D | null = hit?.object ?? null;
    while (object && !object.userData.entityId) object = object.parent;
    return object && hit ? { id: object.userData.entityId as string, distance: hit.distance } : null;
  };

  // Exact hits always win. Only sample nearby geometry when the pointer misses.
  const direct = pick(clientX, clientY);
  if (direct) return direct.id;
  for (const radius of [PICK_PADDING_PX / 2, PICK_PADDING_PX]) {
    let closest: { id: string; distance: number } | null = null;
    for (let step = 0; step < 16; step++) {
      const angle = step * Math.PI * 2 / 16;
      const hit = pick(clientX + Math.cos(angle) * radius, clientY + Math.sin(angle) * radius);
      if (hit && (!closest || hit.distance < closest.distance)) closest = hit;
    }
    if (closest) return closest.id;
  }
  return null;
}
