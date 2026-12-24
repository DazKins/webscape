// Run from client with pnpm picking:bench [reference git revision].
// Requires Go and Playwright's full Chromium (pnpm exec playwright install chromium).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { build } from "vite";

const revision = process.argv[2] ?? "fbe697e345e8cacdec3063a3a84079ce355f1cf2";
const reference = execFileSync("git", ["show", `${revision}:client/game/entityPicking.ts`], { encoding: "utf8" });
const temp = mkdtempSync(join(tmpdir(), "webscape-picking-"));
const address = "127.0.0.1:18185";
const origin = `http://${address}`;
let server, browser;
try {
  // Compile both pickers against the same Three.js and switch only the picker
  // inside Game.getEntityAtScreenPoint. No benchmark hooks enter normal builds.
  const outDir = join(temp, "dist");
  await build({
    logLevel: "error",
    build: { outDir },
    plugins: [{
      name: "compare-entity-pickers",
      enforce: "pre",
      load(id) {
        if (id.endsWith("/game/entityPicking.ts?reference")) return reference;
      },
      transform(code, id) {
        if (id.endsWith("/client/main.ts")) return code + "\nwindow.game = game;";
        if (id.endsWith("/game/game.ts")) {
          assert(code.includes("pickEntityAtScreenPoint("));
          return 'import { pickEntityAtScreenPoint as baseline } from "./entityPicking.ts?reference";\n' +
            code.replace("pickEntityAtScreenPoint(", "(window.reference ? baseline : pickEntityAtScreenPoint)(");
        }
      },
    }],
  });

  const config = JSON.parse(readFileSync("../config.json", "utf8"));
  config.client.folder = outDir;
  Object.assign(config.server, { address, devMode: true });
  Object.assign(config.auth, { mode: "none", allowGuests: true, publicUrl: origin });
  config.persistence.driver = "none";
  const configPath = join(temp, "config.json");
  writeFileSync(configPath, JSON.stringify(config));
  const binary = join(temp, "webscape");
  execFileSync("go", ["build", "-o", binary, "."], { cwd: ".." });
  server = spawn(binary, [], { cwd: "..", env: { ...process.env, WEBSCAPE_CONFIG: configPath }, stdio: "inherit" });
  for (let i = 0; ; i++) {
    await delay(100);
    assert(server.exitCode === null && i < 100, "local guest server failed to start");
    if ((await fetch(origin).catch(() => null))?.ok) break;
  }

  browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  const cdp = await page.context().newCDPSession(page);
  page.on("pageerror", console.error);
  await page.goto(origin);
  await page.getByText("Play as guest").click();
  await page.waitForFunction(() => window.game.renderedFrames >= 3, undefined, { timeout: 90000 });
  console.log("scene", await page.evaluate(() => {
    const game = window.game;
    game.update = game.handleGameUpdate = () => {}; // Hold pose and camera across both CPU settings.
    let nodes = 0;
    for (const root of game.scene.children) root.traverse(() => nodes++);
    const gl = game.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return { entities: game.entities.length, nodes, renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) };
  }));

  for (const rate of [1, 4]) {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate });
    const result = await page.evaluate(() => {
      const game = window.game;
      const points = Array.from({ length: 40 }, (_, i) => [(i % 10 + 0.5) * 80, (Math.floor(i / 10) + 0.5) * 50]);
      const edges = [[0, 0], [799, 0], [0, 499], [799, 499], [400, 0], [400, 499], [0, 250], [799, 250], [400, 250], [400, 450]];
      const before = [], after = [];
      let hits = 0;
      function pick([x, y], times) {
        window.reference = times === before;
        const start = performance.now();
        const id = game.getEntityAtScreenPoint(x, y)?.getId() ?? null;
        times.push(performance.now() - start);
        return id;
      }
      // Alternate which implementation goes first to share scheduling noise.
      function compare(point, index) {
        const first = pick(point, index % 2 ? after : before);
        const second = pick(point, index % 2 ? before : after);
        if (first !== second) throw Error(`Mismatch at ${point}: ${first} vs ${second}`);
        if (first) hits++;
      }
      edges.forEach(compare); // Also warm up on the extra probes.
      const extra = { hits, misses: edges.length - hits };
      hits = 0;
      before.length = 0;
      after.length = 0;
      points.forEach(compare);
      function stats(times) {
        times.sort((a, b) => a - b);
        const mean = times.reduce((a, b) => a + b, 0) / times.length;
        const percentile = p => times[Math.ceil(p * times.length) - 1];
        return { mean, p50: percentile(0.5), p95: percentile(0.95) };
      }
      return { before: stats(before), after: stats(after), hits, misses: points.length - hits, extra };
    });
    console.log({ rate, ...result, speedup: result.before.mean / result.after.mean });
  }
} finally {
  await browser?.close();
  server?.kill();
  rmSync(temp, { recursive: true, force: true });
}
