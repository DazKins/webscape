import assert from "node:assert/strict";
import test from "node:test";
import { Raycaster, Vector2, Vector3 } from "three";
import Camera from "../game/camera.ts";

function createScene() {
  const camera = new Camera({ getKey: () => false }, { width: 390, height: 844 });
  const target = new Vector3(5, 1, 12);
  camera.snapTo(target);
  camera.update(target);
  const lens = camera.getInnerCamera();
  lens.updateMatrixWorld();
  return { camera, target, lens };
}

test("facing north aligns the camera and minimap without changing the orbit distance or height", () => {
  const { camera, target, lens } = createScene();
  camera.orbitByDrag({ x: 350, y: 0 });
  camera.update(target);
  const offset = lens.position.clone().sub(target);
  assert.notEqual(camera.getMapRotation(), 0);

  camera.faceNorth();
  camera.update(target);
  assert.equal(camera.getMapRotation(), 0);
  assert.ok(Math.abs(lens.position.x - target.x) < 1e-8);
  assert.ok(Math.abs(lens.position.z - target.z - Math.hypot(offset.x, offset.z)) < 1e-8);
  assert.equal(lens.position.y - target.y, offset.y);
});

test("mobile panels leave the player visible and pickable after rotating", () => {
  const { camera, target, lens } = createScene();
  const position = lens.position.clone();
  const checkTarget = (x, y) => {
    const projected = target.clone().project(lens);
    assert.ok(Math.abs(projected.x - x) < 1e-8);
    assert.ok(Math.abs(projected.y - y) < 1e-8);
    const picker = new Raycaster();
    picker.setFromCamera(new Vector2(x, y), lens);
    assert.ok(picker.ray.distanceToPoint(target) < 1e-8);
    assert.deepEqual(lens.position, position);
  };
  camera.setPanelOffset(0, 0.1, true);
  checkTarget(0, 0.2);
  camera.onResize({ width: 844, height: 390 });
  camera.setPanelOffset(0.17, 0, true);
  checkTarget(-0.34, 0);
  assert.equal(lens.aspect, 844 / 390);
  camera.setPanelOffset(0, 0, true);
  checkTarget(0, 0);
});

test("closing a drawer during its transition restores the centered camera", () => {
  const { camera, target, lens } = createScene();
  const initial = lens.projectionMatrix.clone();
  camera.setPanelOffset(0.18, 0, false);
  camera.update(target);
  const x = target.clone().project(lens).x;
  assert.ok(-0.36 < x && x < 0);
  camera.setPanelOffset(0, 0, false);
  for (let frame = 0; frame < 60; frame++) camera.update(target);
  assert.deepEqual(lens.projectionMatrix, initial);
});
