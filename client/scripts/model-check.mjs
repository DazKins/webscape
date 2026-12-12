import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import net from "node:net";
import { chromium } from "playwright";

const port = await new Promise((resolve, reject) => {
  const server = net.createServer();
  server.on("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const port = server.address().port;
    server.close(() => resolve(port));
  });
});
const origin = `http://127.0.0.1:${port}`;
const server = spawn("node_modules/.bin/vite", ["--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(origin)).ok) break;
    } catch { /* Vite is starting. */ }
    assert(attempt < 100, "Vite failed to start");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(`${origin}/model-lab.html?capture=1`);
  const result = await page.evaluate(async () => {
    const THREE = await import("/node_modules/three/build/three.module.js");
    const { createModel, modelNames, modelAssets } = await import("/game/models/registry.ts");
    const { clearSharedAssets } = await import("/game/models/assetCache.ts");
    const { getEquipmentPresentation } = await import("/game/models/equipment.ts");
    const { default: EquipmentAttachmentController } = await import("/game/renderer/equipmentAttachmentController.ts");
    const { default: RendererArrow } = await import("/game/renderer/rendererArrow.ts");
    const { default: RendererMagicBolt } = await import("/game/renderer/rendererMagicBolt.ts");
    const { default: RendererChest } = await import("/game/renderer/rendererChest.ts");
    const { default: TileMotion } = await import("/game/renderer/tileMotion.ts");
    const { default: Camera } = await import("/game/camera.ts");
    const { HUMAN_STRIDE_TILES, HUMAN_RUN_ANIMATION_SECONDS } = await import("/game/models/definitions/human.ts");
    const { default: Entity } = await import("/game/entity/entity.ts");
    const errors = [];
    let animations = 0;
    let resources = 0;
    function check(condition, message) { if (!condition) errors.push(message); }
    function transforms(root) {
      root.updateMatrixWorld(true);
      const values = [];
      root.traverse(object => values.push(...object.matrixWorld.elements));
      return values;
    }
    function same(a, b) { return a.length === b.length && a.every((value, index) => Math.abs(value - b[index]) < 1e-6); }
    // The lab keeps a human mounted. Release cache ownership first so the
    // first model's materials are not also owned by that live preview.
    clearSharedAssets();
    const modelCases = modelNames.map(name => ({ name, options: {} }));
    for (const name of ["chainmailChestplate", "ironLeggings", "leatherBoots"]) {
      modelCases.push({ name, options: { equipped: true } });
    }
    for (const { name, options } of modelCases) {
      const model = createModel(name, options);
      const owned = new Set();
      model.root.traverse(object => {
        if (!object.isMesh) return;
        owned.add(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) owned.add(material);
        const positions = object.geometry.getAttribute("position");
        check(Array.from(positions.array).every(Number.isFinite), `${name}: invalid geometry`);
      });
      for (const clip of model.animations) {
        animations++;
        model.seek(clip.name, 0);
        const start = transforms(model.root);
        for (let step = 0; step <= 32; step++) {
          const phase = step / 32;
          for (const joint of Object.keys(clip.sample(phase))) {
            check(Boolean(model.root.getObjectByName(joint)), `${name}/${clip.name}: missing joint ${joint}`);
          }
          model.seek(clip.name, phase);
          check(transforms(model.root).every(Number.isFinite), `${name}/${clip.name}: invalid pose at ${phase}`);
          if (name === "human" && ["run", "bowRun", "staffRun"].includes(clip.name)) {
            for (const side of ["left", "right"]) {
              const ankle = model.root.getObjectByName(`${side}Ankle`);
              const foot = ankle.children[0];
              const bounds = new THREE.Box3().setFromObject(foot);
              check(bounds.min.y >= -0.015, `${clip.name}/${side}: foot below ground at ${phase}: ${bounds.min.y}`);
            }
          }
        }
        if (clip.loop) check(same(start, transforms(model.root)), `${name}/${clip.name}: loop seam`);
        model.seek(clip.name, 0.37);
        const sought = transforms(model.root);
        model.seek(clip.name, 0);
        model.update(clip.duration * 0.37);
        check(same(sought, transforms(model.root)), `${name}/${clip.name}: seek and playback disagree`);
      }
      for (const resource of owned) {
        let disposed = 0;
        resource.addEventListener("dispose", () => disposed++);
        resource.userData ??= {};
        resource.userData.disposeCount = () => disposed;
      }
      model.dispose();
      model.dispose();
      modelAssets.clear();
      clearSharedAssets();
      for (const resource of owned) check(resource.userData.disposeCount() === 1, `${name}: resource not disposed exactly once`);
      resources += owned.size;
    }
    // Alternate punctual and delayed packets. Once up to speed the player
    // should travel continuously, without ever passing a confirmed tile.
    for (const fps of [30, 60, 120]) {
      const motion = new TileMotion(0, 0);
      const camera = new Camera({ getKey: () => false }, { width: 1280, height: 720 });
      const focus = new THREE.Vector3();
      let target = 1;
      for (let frame = 0; frame < fps * 5; frame++) {
        if (frame / fps >= target * 0.5 + (target % 2) * 0.035) target++;
        const distance = motion.update(0, target, 1 / fps, 0.5);
        check(distance > 0 && motion.z <= target, `${fps}fps: pause or overshoot at frame ${frame}`);
        if (frame > fps * 0.15) {
          check(Math.abs(distance - 2 / fps) < 1e-6, `${fps}fps: uneven travel at frame ${frame}`);
        }
        focus.z = motion.z;
        camera.update(focus, {}, 1 / fps);
        const lag = focus.z - camera.getPosition().z;
        check(lag >= 0 && lag < 0.08, `${fps}fps: camera lost player at frame ${frame}`);
      }
      motion.update(0, target, 0.5, 0.5);
      check(!motion.moving && motion.z === target, `${fps}fps: failed to stop`);
      focus.z = target;
      const conversationTarget = new THREE.Vector3(0, 0, target + 2);
      camera.update(focus, { conversationTarget }, 1);
      check(Math.abs(camera.getPosition().z - target - 1) < 0.01, "camera: missed dialogue midpoint");
      camera.update(focus, {}, 1);
      check(Math.abs(camera.getPosition().z - target) < 0.01, "camera: failed to return to player");
    }
    const turn = new TileMotion(0, 0);
    turn.update(1, 0, 0.5, 0.5);
    turn.update(1, 1, 0.04, 0.5);
    check(turn.x < 1 && turn.z === 0, "motion: cut across a corner");
    const aroundCorner = turn.update(1, 1, 0.05, 0.5);
    check(turn.x === 1 && turn.z > 0 && Math.abs(aroundCorner - 0.1) < 1e-6, "motion: lost travel on turn");
    turn.update(1, 1, 1, 0.5);
    check(Math.abs(turn.update(2, 2, 1, 0.5) - Math.SQRT2) < 1e-6, "motion: incorrect diagonal distance");
    check(turn.update(10, 5, 0.01, 0.5) === 0 && turn.x === 10 && turn.z === 5, "motion: ran through teleport");

    const human = createModel("human");
    const frames = Math.round(HUMAN_RUN_ANIMATION_SECONDS * 60);
    for (const clip of ["run", "bowRun", "staffRun"]) {
      for (const side of ["left", "right"]) {
        const knee = human.root.getObjectByName(`${side}Knee`);
        const ankle = human.root.getObjectByName(`${side}Ankle`);
        const contacts = [];
        for (let frame = 0; frame <= frames; frame++) {
          const previous = knee.rotation.x;
          const phase = frame / frames;
          human.seek(clip, phase);
          check(knee.rotation.x > 0.1, `${clip}/${side}: locked knee at ${phase}`);
          if (frame > 0) check(Math.abs(knee.rotation.x - previous) < Math.PI / 12, `${clip}/${side}: knee snap at ${phase}`);
          const foot = ankle.getWorldPosition(new THREE.Vector3());
          if (foot.y <= 0.046) contacts.push(foot.z + phase * HUMAN_STRIDE_TILES);
        }
        check(contacts.length >= 5 && Math.max(...contacts) - Math.min(...contacts) < 0.001,
          `${clip}/${side}: foot did not stay planted`);
      }
    }
    human.seek("idle", 0);
    const attachments = new EquipmentAttachmentController(human);
    const bareObjects = [];
    human.root.traverse(object => bareObjects.push(object));
    const bareVisibility = bareObjects.map(object => object.visible);
    for (const name of modelNames) {
      const presentation = getEquipmentPresentation(name);
      if (!presentation) continue;
      attachments.update({ slots: { equipment: { id: name, renderModel: name } } }, 0);
      const equipment = attachments.getAttachmentObject("equipment");
      const socket = human.getSocket(presentation.equipped.socket);
      check(equipment?.parent === socket, `${name}: missing attachment`);
      for (const part of presentation.equipped.hideParts ?? []) {
        check(human.root.getObjectByName(part)?.visible === false, `${name}: ${part} not hidden`);
      }
      for (const clip of human.animations) {
        for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
          human.seek(clip.name, phase);
          check(transforms(human.root).every(Number.isFinite), `${name}/${clip.name}: invalid attachment`);
          for (const [partName, socketName] of Object.entries(presentation.equipped.parts ?? {})) {
            const part = human.root.getObjectByName(partName);
            const partSocket = human.getSocket(socketName);
            check(part?.parent === partSocket && same(part.matrixWorld.elements, partSocket.matrixWorld.elements),
              `${name}/${clip.name}: ${partName} does not follow ${socketName}`);
            if (name === "leatherBoots" && partName.endsWith("Foot") && ["run", "bowRun", "staffRun"].includes(clip.name)) {
              check(new THREE.Box3().setFromObject(part).min.y >= -0.015, `${clip.name}: equipped boot below ground`);
            }
          }
        }
      }
      attachments.update(undefined, 0);
      const remaining = [];
      human.root.traverse(object => remaining.push(object));
      check(remaining.length === bareObjects.length, `${name}: detached parts remain after unequip`);
      check(bareObjects.every((object, index) => object.visible === bareVisibility[index]), `${name}: visibility not restored`);
    }
    const fullSet = {
      head: { id: "helmet", renderModel: "leatherHelmet" },
      chest: { id: "mail", renderModel: "chainmailChestplate" },
      legs: { id: "leggings", renderModel: "ironLeggings" },
      feet: { id: "boots", renderModel: "leatherBoots" },
      offhand: { id: "shield", renderModel: "woodenShield" },
      weapon: { id: "sword", renderModel: "ironSword" },
    };
    attachments.update({ slots: fullSet }, 0);
    const otherHuman = createModel("human");
    check(otherHuman.root.getObjectByName("tunic").visible, "equipment hides another player's clothing");
    const otherAttachments = new EquipmentAttachmentController(otherHuman);
    otherAttachments.update({ slots: fullSet }, 0);
    const retainedBoot = otherHuman.root.getObjectByName("leftBootFoot");
    let disposedLiveBoot = false;
    retainedBoot.traverse(object => object.geometry?.addEventListener("dispose", () => { disposedLiveBoot = true; }));
    for (const slot of ["legs", "feet"]) {
      attachments.update({ slots: { ...fullSet, [slot]: null } }, 0);
      check(!human.root.getObjectByName("leftShin").visible, `removing ${slot} reveals shin still covered by other armour`);
      attachments.update({ slots: fullSet }, 0);
    }
    attachments.update({ slots: { ...fullSet, chest: { id: "replacement", renderModel: "chainmailChestplate" } } }, 0);
    const sleeves = [];
    human.root.traverse(object => { if (object.name === "leftMailSleeve") sleeves.push(object); });
    check(sleeves.length === 1, "replacing armour leaves duplicate sleeve");
    attachments.update({ slots: { head: { id: "unknown", renderModel: "notRegistered" } } }, 0);
    check(human.root.getObjectByName("hair").visible, "unsupported equipment hides hair");
    attachments.update({ slots: fullSet }, 0);
    attachments.dispose();
    modelAssets.clear();
    clearSharedAssets();
    check(!disposedLiveBoot && retainedBoot.parent === otherHuman.getSocket("leftAnkle"), "unequipping/disposal breaks another player's armour");
    check(bareObjects.every((object, index) => object.visible === bareVisibility[index]), "dispose does not restore clothing");
    otherAttachments.dispose();
    otherHuman.dispose();
    for (const clip of ["attack", "pickup", "chop"]) {
      human.seek(clip, 0);
      const start = transforms(human.root);
      human.seek(clip, 1);
      check(same(start, transforms(human.root)), `${clip}: does not recover to starting pose`);
    }
    human.seek("fishWait", 0);
    const waiting = transforms(human.root);
    for (const phase of [0, 1]) {
      human.seek("fishAction", phase);
      check(same(waiting, transforms(human.root)), `fishAction: does not join waiting pose at ${phase}`);
    }
    human.seek("pickup", 0.5);
    check(human.getSocket("rightHand").getWorldPosition(new THREE.Vector3()).y < 0.16, "pickup: hand does not reach the ground");
    human.dispose();
    // A newly interested client must immediately see the replicated open lid.
    const chestEntity = new Entity("chest-check");
    chestEntity.updateComponent("position", { x: 0, y: 0 });
    chestEntity.updateComponent("openable", { isOpen: true });
    const chestScene = new THREE.Scene();
    const chestRenderer = new RendererChest(chestScene, chestEntity);
    const hinge = chestRenderer.getObject3D().getObjectByName("lidHinge");
    check(hinge.rotation.x < -1.5, "chest: initial open state not rendered");
    chestEntity.updateComponent("openable", { isOpen: false });
    chestRenderer.update(0.2);
    check(hinge.rotation.x > -1.9 && hinge.rotation.x < 0, "chest: closing does not interpolate");
    chestRenderer.update(1);
    check(Math.abs(hinge.rotation.x) < 1e-6, "chest: does not close");
    chestRenderer.onRemove();
    check(chestScene.children.length === 0, "chest: not removed");
    for (const Renderer of [RendererArrow, RendererMagicBolt]) {
      const parent = new THREE.Group();
      const projectile = new Renderer(parent, new THREE.Vector3(0, 1, 0));
      const target = new THREE.Vector3(2, 0.5, 3);
      projectile.update(0.5, target);
      const first = transforms(parent);
      const trail = parent.getObjectByProperty("isInstancedMesh", true);
      const sparks = trail?.instanceMatrix.array.slice();
      projectile.update(0.25, target);
      projectile.update(0.5, target);
      check(same(first, transforms(parent)), `${Renderer.name}: depends on frame count`);
      if (Renderer === RendererMagicBolt) {
        check(trail?.visible && same(sparks, trail.instanceMatrix.array), "magic trail depends on frame count");
      }
      projectile.update(1, target);
      check(!trail?.visible, "trail remains visible on impact");
      check(transforms(parent).every(Number.isFinite), `${Renderer.name}: invalid impact pose`);
      projectile.dispose();
      check(parent.children.length === 0, `${Renderer.name}: not removed`);
    }
    return { models: modelNames.length, animations, resources, errors };
  });
  assert.deepEqual(result.errors, []);
  console.log(`Checked ${result.models} models, ${result.animations} animations, ${result.resources} owned resources, equipment sockets and both projectile effects.`);
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
