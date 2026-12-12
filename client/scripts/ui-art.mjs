// Bake the game's models into lightweight HUD art. Run from client with node scripts/ui-art.mjs.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build } from "vite";

const out = "ui/art";
await mkdir(out + "/items", { recursive: true });
const bundle = await build({
  configFile: false,
  logLevel: "error",
  plugins: [{
    name: "art-studio",
    resolveId(id) { if (id === "studio") return id; },
    load(id) {
      if (id === "studio") return `
        import * as T from "three";
        import {createModel} from "/game/models/registry.ts";
        import World from "/game/world/world.ts";
        import Lighting from "/game/environmentLighting.ts";
        import AmbientOcclusion from "/game/ambientOcclusion.ts";
        Object.assign(window, {T, createModel, World, Lighting, AmbientOcclusion});
      `;
    },
  }],
  build: { write: false, rollupOptions: { input: "studio", output: { format: "iife" } } },
});
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.output.find(file => file.isEntry).code });
  const icons = await page.evaluate(() => {
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(144, 144);
    const scene = new T.Scene();
    const key = new T.DirectionalLight(0xffefd8, 3.4);
    key.position.set(-3, 5, 4);
    const rim = new T.DirectionalLight(0xffdaa1, 4.8);
    rim.position.set(3, 3, -3);
    scene.add(key, rim, new T.HemisphereLight(0xfffaff, 0xffdfc0, 1.85));
    const icons = {};
    // Pitch, yaw and roll keep long items diagonal and show the face of each object.
    const angles = {
      ironSword: [0.1, -0.22, -0.76], woodcuttingAxe: [0.2, 0.23, -0.74],
      fishingRod: [0.2, 0.2, -0.55], magicStaff: [0.1, 0.18, -0.74],
      woodenBow: [0.15, 0.25, -0.68], arrow: [-1.35, 0.05, -0.78],
      bread: [0.74, -0.94], logs: [0.5, -0.8], wood: [0.65, -0.8],
      healthPotion: [0.18, 0.08, -0.18], gold: [0.53, -0.3],
      mysteriousKey: [1.4, 0, 0.72], ancientScroll: [1.15, 0, -0.38],
      woodenShield: [1.17, -0.3, -0.17],
      fish: [], apple: [], stone: [], ironOre: [], leatherHelmet: [], leatherBoots: [],
      ironLeggings: [1.2, -0.25], chainmailChestplate: [1.3, -0.25], unknownItem: [],
    };
    for (const [id, [x = 0.4, y = -0.46, z = 0]] of Object.entries(angles)) {
      const model = createModel(id);
      const root = model.root;
      scene.add(root);
      root.rotation.set(x, y, z, "ZXY");
      const bounds = new T.Box3().setFromObject(root, true);
      const size = bounds.getSize(new T.Vector3());
      const half = Math.max(size.x, size.y) * 0.57;
      const camera = new T.OrthographicCamera(-half, half, half, -half, 0.01, 10);
      camera.position.copy(bounds.getCenter(new T.Vector3()));
      camera.position.z += 3;
      renderer.render(scene, camera);
      icons[id] = renderer.domElement.toDataURL("image/webp", 0.97);
      scene.remove(root);
      model.dispose();
    }
    renderer.dispose();
    return icons;
  });
  const save = (name, data) => writeFile(out + "/" + name + ".webp", Buffer.from(data.split(",")[1], "base64"));
  for (const [id, url] of Object.entries(icons)) await save("items/" + id, url);

  const chunk = JSON.parse(await readFile("../game-project/chunks/starter.json", "utf8"));
  const village = await page.evaluate(async chunk => {
    const renderer = new T.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(1920, 1200);
    const scene = new T.Scene();
    const lighting = new Lighting(scene);
    lighting.configureRenderer(renderer);
    const world = new World(scene, { x: 32, y: 32 }, {});
    world.applyChunkUpdate({ load: [chunk] });
    while (!world.isReady()) {
      if (world.hasBuildError()) throw Error("Cannot load village");
      await new Promise(resolve => setTimeout(resolve, 10));
      world.update(null, 0, {});
    }
    world.update(null, 1.5, {});
    function place(id, x, z, rotation, appearance) {
      const model = createModel(id, { appearance });
      scene.add(model.root);
      model.root.position.set(x, world.getVisualHeightAtWorldPosition(x, z), z);
      model.root.rotation.y = rotation;
      const source = model.getSocket("lightSource");
      if (source) lighting.registerSource(source);
      model.update(1.5);
    }
    for (const { components: c } of chunk.entities) {
      if (!c.renderable) continue;
      place(c.renderable.type, c.position.x + (c.metadata.width || 1) / 2,
        c.position.y + (c.metadata.height || 1) / 2, 0, c.appearance);
    }
    place("human", 17.05, 16.3, -1.05);
    place("lantern", 18.27, 16.34, 0);
    for (let i = 0; i < 18; i++) place("tree", 9 + i * 0.86, 1 + i % 3, i);
    const floor = world.getVisualHeightAtWorldPosition(15.5, 14.2);
    const fill = new T.PointLight(0xffbc75, 5, 4);
    fill.position.set(16.5, floor + 2, 17.7);
    scene.add(fill);
    const focus = new T.Vector3(15.5, floor + 0.81, 14.2);
    const camera = new T.PerspectiveCamera(38, 1.6, 0.1, 100);
    camera.position.set(15.6, floor + 2.5, 21.2);
    camera.lookAt(focus);
    lighting.update(0.505, focus, camera);
    scene.fog = new T.Fog(0x595c79, 8, 19);
    new AmbientOcclusion().render(renderer, scene, camera);
    return renderer.domElement.toDataURL("image/webp", 0.9);
  }, chunk);
  await save("willowbrook", village);
} finally {
  await browser.close();
}
