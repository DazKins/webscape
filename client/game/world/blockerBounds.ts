import * as THREE from "three";

const radii = new WeakMap<THREE.Object3D, number>();
const sphere = new THREE.Sphere();

// Include hidden variants and allow any rotation about every joint. Summing
// pivot offsets and using the largest scale at each step bounds every pose
// as long as the parts don't translate, resize or change geometry.
function pivotRadius(object: THREE.Object3D): number {
  let radius = 0;
  if (object instanceof THREE.Mesh) {
    const geometry = object.geometry;
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const bounds = geometry.boundingSphere;
    radius = bounds.center.length() + bounds.radius;
  }
  for (const child of object.children) {
    const { x, y, z } = child.scale;
    const scale = Math.max(Math.abs(x), Math.abs(y), Math.abs(z));
    radius = Math.max(radius, child.position.length() + scale * pivotRadius(child));
  }
  return radius;
}

export function registerRigidBlocker(model: THREE.Object3D) {
  radii.set(model, pivotRadius(model));
}

export function mayHitBlocker(ray: THREE.Ray, object: THREE.Object3D) {
  // Only prune a plain wrapper around a registered model. Other attachments
  // and unbounded animations still get the normal recursive raycast.
  if (object.children.length !== 1 || object.raycast !== THREE.Object3D.prototype.raycast) return true;
  const model = object.children[0];
  const radius = radii.get(model);
  if (radius === undefined) return true;
  sphere.center.setFromMatrixPosition(model.matrixWorld);
  sphere.radius = radius * model.matrixWorld.getMaxScaleOnAxis();
  return ray.intersectsSphere(sphere);
}
