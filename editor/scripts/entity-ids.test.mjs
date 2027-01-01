import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { runnerImport } from "vite";

const root = join(import.meta.dirname, "..");
const folder = join(root, "..", "game-project");
const { module: { openGameProjectFolder } } = await runnerImport("./src/fileSystem.ts", { root });
const { module: { createBlankWorld, normalizeWorld, serializeWorld } } = await runnerImport("./src/worldFormat.ts", { root });

function readOnlyDirectory(path) {
  return {
    getDirectoryHandle: async (name) => readOnlyDirectory(join(path, name)),
    getFileHandle: async (name) => ({
      getFile: async () => ({ text: () => readFile(join(path, name), "utf8") }),
    }),
  };
}

test("opening the shipped project preserves every authored entity ID", async (t) => {
  globalThis.window = { showDirectoryPicker: async () => readOnlyDirectory(folder) };
  t.after(() => { delete globalThis.window; });

  const { worlds } = await openGameProjectFolder();
  const manifest = JSON.parse(await readFile(join(folder, "game.json"), "utf8"));
  for (const path of Object.values(manifest.maps).flatMap((map) => map.chunks)) {
    const original = JSON.parse(await readFile(join(folder, path), "utf8"));
    const serialized = JSON.parse(serializeWorld(worlds[path]));
    assert.deepEqual(serialized.entities.map(e => e.id), original.entities.map(e => e.id), path);
  }
});

test("entity IDs and references round-trip with their exact case", () => {
  const world = createBlankWorld();
  world.entities.push(
    { id: "Gate.A", components: { position: { x: 1, y: 0 }, arrival: {} } },
    { id: "gate.a", components: { position: { x: 2, y: 0 }, portal: { mode: "shared", mapId: "overworld", arrivalId: "Gate.A" } } },
  );
  assert.deepEqual(JSON.parse(serializeWorld(normalizeWorld(world))).entities, world.entities);
});

test("missing, empty and non-string entity IDs are rejected", () => {
  for (const id of [undefined, null, "", 123]) {
    const world = createBlankWorld();
    world.entities[0].id = id;
    assert.throws(() => normalizeWorld(world), /entity id/);
  }
});

test("chunk and wall IDs still require lowercase", () => {
  const world = createBlankWorld();
  assert.throws(() => normalizeWorld({ ...world, id: "Market" }), /lowercase/);
  const walls = [{ id: "StoneWall", type: "stone", x: 1, y: 0 }];
  assert.throws(() => normalizeWorld({ ...world, walls }), /wall id/);
});
