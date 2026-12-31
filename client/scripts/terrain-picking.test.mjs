import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { packGeometry, unpackGeometry } from "../game/assets/geometryData.ts";
import { applyFogClipping, isPointWithinClipDepth } from "../game/fogVisibility.ts";
import { mayHitBlocker, registerRigidBlocker } from "../game/world/blockerBounds.ts";
import { createTerrainSurfaceGeometry, TERRAIN_HEIGHT_SCALE, TERRAIN_SEGMENTS } from "../game/world/terrainHeight.ts";
import TerrainMesh from "../game/world/terrainMesh.ts";

function chunk(x, z, sizeX, sizeY, heightAt) {
  const grid = {
    sizeX, sizeY,
    heights: Array.from({ length: sizeX * sizeY }, (_, i) => heightAt(x + i % sizeX, z + Math.floor(i / sizeX))),
    sampleOutside: (u, v) => heightAt(x + u, z + v) * TERRAIN_HEIGHT_SCALE,
  };
  const geometry = createTerrainSurfaceGeometry(grid, [], () => 0xffffff);
  const mesh = new TerrainMesh(unpackGeometry(packGeometry(geometry)), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  mesh.position.set(x, 0, z);
  mesh.updateMatrixWorld();
  return mesh;
}

function compare(raycaster, meshes) {
  const expected = [];
  for (const mesh of meshes) THREE.Mesh.prototype.raycast.call(mesh, raycaster, expected);
  expected.sort((a, b) => a.distance - b.distance);
  const actual = raycaster.intersectObjects(meshes);
  const summarize = hits => hits.map(hit => [hit.object.id, hit.faceIndex, hit.distance, ...hit.point.toArray()]);
  assert.deepEqual(summarize(actual), summarize(expected));
  return actual;
}

test("preserves all triangle hits and tie order across slopes, seams and negative chunks", () => {
  const meshes = [];
  for (const x of [-5, 0]) for (const z of [-3, 0]) {
    meshes.push(chunk(x, z, 5, 3, (i, j) => (i + j) % 2 ? 10 : 0));
  }
  for (const x of [-5, -1.5, -1, -1e-10, 0, 1e-10, 0.25, 0.5, 4.75, 5]) {
    for (const z of [-3, -0.25, 0, 1, 2.5, 3]) {
      const origin = new THREE.Vector3(x, 9, z);
      compare(new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)), meshes);
      compare(new THREE.Raycaster(origin, new THREE.Vector3(-x, -6, -z).normalize()), meshes);
    }
  }
  const horizontal = new THREE.Raycaster(new THREE.Vector3(-6, 2, 0.5), new THREE.Vector3(1, 0, 0));
  assert(compare(horizontal, meshes).length > 4);
  horizontal.near = 3;
  horizontal.far = 6;
  assert(compare(horizontal, meshes).length > 0);
});

test("off-axis terrain retains camera-depth fog clipping and skips unrelated triangles", () => {
  const mesh = chunk(-16, -16, 32, 32, () => 0);
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  camera.position.y = 5;
  camera.rotation.x = -Math.PI / 2;
  camera.updateMatrixWorld();
  applyFogClipping(camera, new THREE.Fog(0, 2, 6));
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(new THREE.Vector2(0.87, 0.41), camera);
  const [hit] = compare(raycaster, [mesh]);
  assert(hit.distance > camera.far);
  assert(isPointWithinClipDepth(hit.point, camera));
  applyFogClipping(camera, new THREE.Fog(0, 2, 4));
  assert(!isPointWithinClipDepth(hit.point, camera));

  let vertices = 0;
  mesh.getVertexPosition = function (...args) {
    vertices++;
    return THREE.Mesh.prototype.getVertexPosition.apply(this, args);
  };
  assert(raycaster.intersectObject(mesh).length > 0);
  assert.equal(vertices, TERRAIN_SEGMENTS ** 2 * 6);
  assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: Infinity });
});

test("picking restores the render range on errors and respects partial draw ranges", () => {
  const mesh = chunk(0, 0, 3, 3, () => 0);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(1.5, 2, 1.5), new THREE.Vector3(0, -1, 0));
  mesh.getVertexPosition = () => { throw new Error("interrupted raycast"); };
  assert.throws(() => raycaster.intersectObject(mesh), /interrupted raycast/);
  assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: Infinity });
  delete mesh.getVertexPosition;
  mesh.geometry.setDrawRange(0, 6);
  assert.deepEqual(compare(raycaster, [mesh]), []);
  assert.deepEqual(mesh.geometry.drawRange, { start: 0, count: 6 });
});

test("blocker bounds include hidden variants after joint rotation and root movement", () => {
  const wrapper = new THREE.Group();
  const model = new THREE.Group();
  const joint = new THREE.Group();
  joint.position.y = 0.5;
  joint.scale.set(1, 2, 1);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  canopy.visible = false;
  canopy.position.y = 1.5;
  joint.add(canopy);
  model.add(joint);
  wrapper.add(model);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(-2, 5, -4), new THREE.Vector3(0, -1, 0));
  assert(mayHitBlocker(raycaster.ray, wrapper)); // Unknown models always pass.
  registerRigidBlocker(model);
  wrapper.position.set(20, 0, -4);
  wrapper.updateMatrixWorld();
  assert(!mayHitBlocker(raycaster.ray, wrapper));
  canopy.visible = true;
  joint.rotation.z = Math.PI / 2;
  model.scale.x = 1.5;
  wrapper.position.x = 2.5;
  wrapper.updateMatrixWorld();
  assert(raycaster.intersectObject(wrapper).length > 0);
  assert(mayHitBlocker(raycaster.ray, wrapper));
  wrapper.position.x = 20;
  wrapper.add(new THREE.Group());
  wrapper.updateMatrixWorld();
  assert(mayHitBlocker(raycaster.ray, wrapper)); // Other attachments aren't in the bound.
});
