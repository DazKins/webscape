import { useEffect, useRef } from "react";
import * as THREE from "three";
import type Game from "../../game/game";
import { createModel, type HumanAppearance } from "../../game/models";
import EquipmentAttachmentController from "../../game/renderer/equipmentAttachmentController";
import styles from "./portrait.module.css";

const size = 160;

// Draw once per appearance or visible gear change, using the existing WebGL context.
// The HUD then displays an ordinary 2D canvas with no per-frame draw calls.
export default function Portrait({ game, entityId }: { game: Game; entityId: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const entity = game.getEntity(entityId);
  const appearance = entity?.getComponent("appearance") as HumanAppearance | undefined;
  const slots = entity?.getComponent("equipped")?.slots;
  const head = slots?.head;
  const chest = slots?.chest;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !appearance) return;
    const { renderer } = game;
    const model = createModel("human", { appearance });
    const gear = new EquipmentAttachmentController(model);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-.31, .31, .31, -.31, .01, 10);
    const key = new THREE.DirectionalLight(0xffefd8, 3.4);
    key.position.set(-3, 5, 4);
    const rim = new THREE.DirectionalLight(0xffdaa1, 4);
    rim.position.set(3, 3, -3);
    scene.add(model.root, key, rim, new THREE.HemisphereLight(0xfffaff, 0xffdfc0, 1.85));
    model.root.rotation.set(.11, .44, 0);
    const top = new THREE.Box3().setFromObject(model.root, true).max.y;
    camera.position.set(0, top - .25, 3.0);
    const target = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
    const previous = renderer.getRenderTarget();
    const clearAlpha = renderer.getClearAlpha();
    try {
      gear.update({ slots: { head, chest } }, 0);
      renderer.setRenderTarget(target);
      renderer.setClearAlpha(0);
      renderer.render(scene, camera);
      const pixels = ctx.createImageData(size, size);
      renderer.readRenderTargetPixels(target, 0, 0, size, size, new Uint8Array(pixels.data.buffer));
      ctx.putImageData(pixels, 0, 0);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearAlpha(clearAlpha);
      target.dispose();
      gear.dispose();
      model.dispose();
    }
  }, [game, appearance, head, chest]);

  return appearance ? <canvas ref={canvas} width={size} height={size} className={styles.portrait} aria-hidden="true" /> : null;
}
