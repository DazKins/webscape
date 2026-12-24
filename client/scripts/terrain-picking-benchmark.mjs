// After pnpm run build, point this at a local guest server serving that build:
// node scripts/terrain-picking-benchmark.mjs http://127.0.0.1:18190
import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const cdp = await page.context().newCDPSession(page);
  // Expose the instance only in this browser, without shipping a debug hook.
  await page.route("**/assets/index-*.js", async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/registerWsClient\((\w+)\)\{this.wsClient=/,
      "registerWsClient($1){window.game=this;this.wsClient=");
    await route.fulfill({ response, body });
  });
  await page.goto(process.argv[2] ?? "http://127.0.0.1:18190");
  await page.getByText("Play as guest").click();
  await page.waitForFunction(() => window.game?.renderedFrames >= 3, undefined, { timeout: 90000 });
  console.log(await page.evaluate(() => {
    const game = window.game;
    game.update = game.handleGameUpdate = () => {};
    return { entities: game.entities.length, chunks: game.world.chunks.size, blockers: game.world.blockerIds.length };
  }));

  for (const rate of [1, 4]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    const results = await page.evaluate(rate => {
      const { world, input, camera, viewport } = window.game;
      const chunks = [...world.chunks.values()];
      const terrain = chunks.map(chunk => chunk.terrainMesh);
      const meshRaycast = Object.getPrototypeOf(Object.getPrototypeOf(terrain[0])).raycast;
      const optimized = world.intersectPointerTargets;
      // Original recursive traversal, including invisible variants.
      function reference() {
        const targets = [];
        for (const chunk of world.chunks.values()) {
          targets.push(chunk.terrainMesh);
          if (chunk.walls) targets.push(chunk.walls);
        }
        for (const id of world.blockerIds) {
          const object = world.getEntityObject(id);
          if (object) targets.push(object);
        }
        return world.pointerRaycaster.intersectObjects(targets, true);
      }

      const points = Array.from({ length: 100 }, (_, i) => ({ x: (i % 10 + 0.5) * 80, y: (Math.floor(i / 10) + 0.5) * 50 }));
      let cursor;
      input.getPointerPosition = () => cursor;
      function sweep(original, subset) {
        for (const mesh of terrain) {
          if (original) mesh.raycast = meshRaycast;
          else delete mesh.raycast;
        }
        const intersect = subset ? () => world.pointerRaycaster.intersectObjects(subset, true)
          : original ? reference : optimized;
        let hits;
        world.intersectPointerTargets = () => (hits = intersect.call(world));
        const pick = point => {
          cursor = point;
          return world.getPointerTile(camera, viewport);
        };
        for (let i = 0; i < 5; i++) pick(points[i * 16]);
        const times = [];
        const intersections = [];
        const tiles = points.map(point => {
          const start = performance.now();
          const tile = pick(point);
          times.push(performance.now() - start);
          intersections.push(hits.map(hit => [hit.object.id, hit.faceIndex, hit.distance, ...hit.point.toArray()]));
          return tile;
        });
        times.sort((a, b) => a - b);
        const stats = { n: tiles.length, hits: tiles.filter(Boolean).length, p50: times[50], p95: times[95],
          mean: times.reduce((a, b) => a + b) / times.length };
        return { stats, tiles, intersections };
      }
      const before = sweep(true);
      const after = sweep(false);
      // Isolate original raycast costs on the same pose, without CPU throttling.
      let contributions;
      if (rate === 1) {
        const walls = chunks.map(chunk => chunk.walls).filter(Boolean);
        const blockers = world.blockerIds.map(id => world.getEntityObject(id)).filter(Boolean);
        contributions = {
          terrain: sweep(true, terrain).stats.p50,
          walls: sweep(true, walls).stats.p50,
          blockers: sweep(true, blockers).stats.p50,
        };
      }
      for (const mesh of terrain) delete mesh.raycast;
      world.intersectPointerTargets = optimized;
      return { before, after, contributions };
    }, rate);
    assert.deepEqual(results.after.tiles, results.before.tiles);
    assert.deepEqual(results.after.intersections, results.before.intersections);
    assert(results.before.stats.hits > 0);
    console.log({ rate, before: results.before.stats, after: results.after.stats });
    if (results.contributions) console.log("Original component medians (ms)", results.contributions);
  }
} finally {
  await browser.close();
}
