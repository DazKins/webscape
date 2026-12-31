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

test("both padding rings retain their priority, depth and tie ordering", () => {
  const inner = entity("inner", 6, 0, 2);
  const outer = entity("outer", 12, 3, 2);
  assert.equal(pick(100, 100, [outer, inner]), "inner");
  assert.equal(pick(100, 100, [inner, entity("nearer", -6, 2, 2)]), "nearer");
  assert.equal(pick(100, 100, [entity("later sample", -6, 0, 2), inner]), "inner");
  assert.equal(pick(100, 100, [entity("first"), entity("second")]), "first");
});

test("a material-hidden drop target stays selectable under a moving parent", () => {
  const item = entity("drop", 60, 0, 2);
  const target = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ visible: false }));
  target.position.x = -60;
  item.add(target);
  item.updateMatrixWorld();
  assert.equal(pick(100, 100, [item]), "drop");
  item.rotation.z = Math.PI / 2;
  item.updateMatrixWorld();
  assert.equal(pick(100, 100, [item]), null);
  assert.equal(pick(160, 160, [item]), "drop");
  target.visible = false;
  assert.equal(pick(160, 160, [item]), null);
});

test("padding reaches outside the viewport with a shifted perspective camera", () => {
  const view = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
  view.setViewOffset(200, 200, 40, 20, 200, 200);
  view.updateMatrixWorld();
  const target = entity("edge", 0, -10, 0.1);
  target.position.set(-1.12, 0.5, 0).unproject(view);
  target.position.multiplyScalar(-10 / target.position.z);
  target.updateMatrixWorld();
  assert.equal(pickEntityAtScreenPoint(0, 50, view, viewport, [target]), "edge");
  assert.equal(pickEntityAtScreenPoint(1, 50, view, viewport, [target]), null);
});

test("custom raycasts can hit beyond their geometry and suppress child traversal", () => {
  const target = entity("custom", 80, 0, 1);
  target.add(entity("child", -80, 2));
  target.updateMatrixWorld();
  target.raycast = (raycaster, hits) => {
    hits.push({ object: target, distance: 10, point: raycaster.ray.at(10, new THREE.Vector3()) });
    return false;
  };
  assert.equal(pick(100, 100, [target]), "custom");
});

test("a scaled, rotated mesh can project beyond its world sphere into the fog cutoff", () => {
  const view = new THREE.PerspectiveCamera(90, 1, 0.1, 10);
  const group = new THREE.Group();
  group.userData.entityId = "edge";
  group.scale.z = 10;
  group.position.z = -18;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 16));
  mesh.rotation.y = Math.PI / 4;
  group.add(mesh);
  group.updateMatrixWorld();
  // The world sphere starts at depth 10.89, but the front face is at depth 8.
  assert.equal(pickEntityAtScreenPoint(100, 100, view, viewport, [group]), "edge");
});
