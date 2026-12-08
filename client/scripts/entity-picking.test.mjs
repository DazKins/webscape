import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { pickEntityAtScreenPoint } from "../game/entityPicking.ts";
import { applyFogClipping, isObjectBeforeFarPlane } from "../game/fogVisibility.ts";

const viewport = { width: 200, height: 200 };
const camera = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.1, 100);
camera.position.z = 10;
camera.updateMatrixWorld();

function entity(id, x = 0, z = 0, size = 20) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial());
  mesh.position.set(x, 0, z);
  mesh.userData.entityId = id;
  mesh.updateMatrixWorld();
  return mesh;
}
const pick = (x, y, objects) => pickEntityAtScreenPoint(x, y, camera, viewport, objects);

test("padding selects just outside the model but leaves distant ground clear", () => {
  const target = entity("rat");
  assert.equal(pick(118, 100, [target]), "rat");
  assert.equal(pick(122.1, 100, [target]), null);
  assert.equal(pick(118, 118, [target]), "rat");
});

test("a direct hit wins over a nearby padded target", () => {
  assert.equal(pick(100, 100, [entity("nearby", 12, 2), entity("direct")]), "direct");
});

test("overlapping direct hits select the front entity", () => {
  assert.equal(pick(100, 100, [entity("back"), entity("front", 0, 2)]), "front");
});

test("nested meshes resolve the owning entity", () => {
  const group = new THREE.Group();
  group.userData.entityId = "rat";
  const mesh = entity("unused");
  delete mesh.userData.entityId;
  group.add(mesh);
  group.updateMatrixWorld();
  assert.equal(pick(100, 100, [group]), "rat");
});

test("fog rejects direct and padded hits and restores outdoor picking", () => {
  const view = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  view.updateMatrixWorld();
  const target = entity("hidden", 0, -20, 2);
  applyFogClipping(view, new THREE.Fog(0, 5, 10));
  assert.equal(view.far, 10);
  for (const x of [100, 111]) {
    assert.equal(pickEntityAtScreenPoint(x, 100, view, viewport, [target]), null);
  }
  applyFogClipping(view, null);
  assert.equal(view.far, 100);
  assert.equal(pickEntityAtScreenPoint(100, 100, view, viewport, [target]), "hidden");
});

test("fog cutoff uses camera depth, not ray distance, at screen edges", () => {
  const view = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  view.updateMatrixWorld();
  applyFogClipping(view, new THREE.Fog(0, 5, 10));
  const target = entity("edge", 7, -9, 1);
  const screen = target.position.clone().project(view);
  assert.equal(pickEntityAtScreenPoint((screen.x + 1) * 100, 100, view, viewport, [target]), "edge");
});

test("invisible geometry and invisible ancestors cannot be selected", () => {
  const hidden = entity("hidden", 0, 2);
  hidden.visible = false;
  assert.equal(pick(100, 100, [hidden, entity("behind")]), "behind");
  const parent = new THREE.Group();
  parent.visible = false;
  parent.add(entity("child"));
  parent.updateMatrixWorld();
  assert.equal(pick(100, 100, [parent]), null);
});

test("menu visibility retains partially visible models and rejects fully fogged models", () => {
  const view = new THREE.PerspectiveCamera(75, 1, 0.1, 100);
  applyFogClipping(view, new THREE.Fog(0, 5, 10));
  const model = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4), new THREE.MeshBasicMaterial());
  model.position.z = -11;
  assert.equal(isObjectBeforeFarPlane(model, view), true);
  model.position.z = -13;
  assert.equal(isObjectBeforeFarPlane(model, view), false);
  // Turning toward the same object changes its depth, not its server position.
  view.position.z = -20; view.lookAt(0, 0, -13);
  assert.equal(isObjectBeforeFarPlane(model, view), true);
  applyFogClipping(view, null);
  assert.equal(view.far, 100);
});
