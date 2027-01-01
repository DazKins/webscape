import assert from "node:assert/strict";
import test from "node:test";
import { Raycaster, Spherical, Vector2, Vector3 } from "three";
import Camera from "../game/camera.ts";

function createScene(getKey = () => false) {
  const camera = new Camera({ getKey }, { width: 390, height: 844 });
  const target = new Vector3(5, 1, 12);
  camera.snapTo(target);
  camera.update(target);
  const lens = camera.getInnerCamera();
  lens.updateMatrixWorld();
  return { camera, target, lens };
}

function assertOrbitStep(start, moved, target, expectedYaw) {
  const before = new Spherical().setFromVector3(start.clone().sub(target));
  const after = new Spherical().setFromVector3(moved.clone().sub(target));
  const pitch = Math.abs(after.phi - before.phi);
  const yaw = Math.abs(after.theta - before.theta);
  assert.ok(Math.abs(yaw - expectedYaw) < 1e-8);
  assert.ok(Math.abs(pitch - expectedYaw / 2) < 1e-8);
}

test("arrow keys tilt at half speed, stop on release and reverse immediately", () => {
  for (const fps of [30, 60, 120]) {
    let keys = [];
    const { camera, target, lens } = createScene(key => keys.includes(key));
    const start = lens.position.clone();
    const frame = () => camera.update(target, {}, 1 / fps);
    keys = ["arrowdown", "arrowleft"];
    frame();
    const moved = lens.position.clone();
    assert.ok(moved.y < start.y && moved.z > start.z);
    assertOrbitStep(start, moved, target, 3 / fps);
    assert.ok(moved.distanceTo(target) < start.distanceTo(target));
    keys = [];
    frame();
    assert.deepEqual(lens.position, moved);
    keys = ["arrowup", "arrowright"];
    frame();
    assert.ok(lens.position.distanceTo(start) < 1e-8);
  }
});

test("diagonal drags tilt at half speed and stop with the pointer", () => {
  const { camera, target, lens } = createScene();
  const start = lens.position.clone();
  camera.orbitByDrag({ x: 25, y: 25 });
  camera.update(target);
  const moved = lens.position.clone();
  assert.ok(moved.y < start.y);
  assertOrbitStep(start, moved, target, 0.2);
  camera.update(target);
  assert.deepEqual(lens.position, moved);
});

test("arrow keys tilt the camera and bring it slightly closer at the lower limit", () => {
  let key = "";
  const { camera, target, lens } = createScene(name => name === key);
  const start = lens.position.clone();
  const rotation = camera.getMapRotation();
  key = "arrowdown";
  camera.update(target, {}, 2);
  const low = lens.position.clone();
  assert.ok(low.y > target.y && low.y < start.y);
  const scale = low.distanceTo(target) / start.distanceTo(target);
  assert.ok(scale > 0.8 && scale < 1);
  camera.update(target, {}, 2);
  assert.ok(lens.position.distanceTo(low) < 0.001);
  key = "arrowup";
  camera.update(target, {}, 2);
  assert.ok(lens.position.y > start.y);
  assert.equal(camera.getMapRotation(), rotation);
});

test("vertical swipes adjust both mobile layouts and survive dialogue framing", () => {
  const { camera, target, lens } = createScene();
  const portrait = { distance: 7.1, height: 6.6 };
  const landscape = { distance: 6.4, height: 4.9 };
  camera.orbitByDrag({ x: 0, y: 150 });
  for (const layout of [portrait, landscape]) {
    camera.update(target, layout, 2);
    assert.ok(lens.position.y - target.y < layout.height);
    assert.ok(lens.position.distanceTo(target) < Math.hypot(layout.distance, layout.height));
  }
  const low = lens.position.clone();
  const conversationTarget = target.clone().add(new Vector3(0, 0, 2));
  camera.update(target, { distance: 4.5, height: 4.1, conversationTarget }, 2);
  assert.ok(lens.position.distanceTo(target.clone().add(new Vector3(4.5, 4.1, 1))) < 0.001);
  camera.update(target, landscape, 2);
  assert.ok(lens.position.distanceTo(low) < 0.001);
  camera.orbitByDrag({ x: 0, y: -300 });
  camera.update(target, landscape, 2);
  assert.ok(lens.position.y - target.y > landscape.height);
});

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
