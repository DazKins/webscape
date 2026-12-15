import { useEffect, useRef, useState } from "react";
import WorldMap from "./worldMap";
import type Game from "../../game/game";
import type { ChunkLoad } from "../../game/world/world";
import styles from "./minimap.module.css";
import DayCycleIndicator from "./dayCycleIndicator";

const SIZE = 192;
const CENTER = SIZE / 2;
const MAP_RADIUS = 74;
const DEFAULT_TILE_SCALE = 4;
const MIN_TILE_SCALE = 2;
const MAX_TILE_SCALE = 12;
const inks: Record<string, string> = {
  grass: "#728450", grassShort: "#849258", grassLong: "#576e44", stone: "#aba28b",
  dirt: "#986f50", road: "#ddc391", water: "#427982",
  snow: "#d8e3de", shale: "#747e88", clay: "#c97e55", sand: "#e5c58c", meadow: "#c4b463", planks: "#cc915d",
};

export default function Minimap({ game }: { game: Game }) {
  const [location, setLocation] = useState(game.worldName);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let tileScale = DEFAULT_TILE_SCALE;
    const zoom = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 :
        event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? SIZE : 1;
      const factor = 2 ** (-event.deltaY * unit / 400);
      tileScale = Math.max(MIN_TILE_SCALE, Math.min(MAX_TILE_SCALE, tileScale * factor));
    };

    // Chunk payloads are replaced on updates. Unloaded chunks can be collected.
    const terrainImages = new WeakMap<ChunkLoad, HTMLCanvasElement>();
    const draw = () => {
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      const resolution = Math.round(SIZE * pixelRatio);
      if (canvas.width !== resolution || canvas.height !== resolution) {
        canvas.width = resolution;
        canvas.height = resolution;
      }
      context.setTransform(resolution / SIZE, 0, 0, resolution / SIZE, 0, 0);
      context.clearRect(0, 0, SIZE, SIZE);
      const rotation = game.camera.getMapRotation();
      const focus = game.getEntityFocusPoint(game.myPlayerId);
      const world = game.world;

      context.save();
      context.translate(CENTER, CENTER);
      context.beginPath();
      context.arc(0, 0, MAP_RADIUS, 0, Math.PI * 2);
      context.fillStyle = "#283930";
      context.fill();
      context.clip();
      if (world && focus) {
        context.rotate(rotation);
        context.save();
        context.scale(tileScale, tileScale);
        context.translate(-focus.x, -focus.z);
        context.imageSmoothingEnabled = false;
        const radius = MAP_RADIUS / tileScale;
        for (const { data } of world.chunks.values()) {
          const x = data.coordinate.x * world.chunkSize.x;
          const y = data.coordinate.y * world.chunkSize.y;
          if (x > focus.x + radius || y > focus.z + radius ||
              x + world.chunkSize.x < focus.x - radius ||
              y + world.chunkSize.y < focus.z - radius) continue;
          let terrainImage = terrainImages.get(data);
          if (!terrainImage) {
            terrainImage = document.createElement("canvas");
            terrainImage.width = world.chunkSize.x;
            terrainImage.height = world.chunkSize.y;
            const terrainContext = terrainImage.getContext("2d");
            if (!terrainContext) continue;
            data.terrain.forEach((type, index) => {
              terrainContext.fillStyle = inks[type] ?? "#827563";
              terrainContext.fillRect(index % world.chunkSize.x, Math.floor(index / world.chunkSize.x), 1, 1);
            });
            terrainContext.fillStyle = "#563f2b";
            for (const wall of data.walls ?? []) terrainContext.fillRect(wall.x, wall.y, 1, 1);
            terrainImages.set(data, terrainImage);
          }
          context.drawImage(terrainImage, x, y, world.chunkSize.x, world.chunkSize.y);
        }
        context.restore();

        // Keep the waypoint the same size and inside the rim at every zoom.
        const target = game.waypoint;
        if (target && target.mapId === world.atlas[0]?.id) {
          const dx = (target.x + 0.5 - focus.x) * tileScale;
          const dy = (target.y + 0.5 - focus.z) * tileScale;
          const clamp = Math.min(1, (MAP_RADIUS - 8) / Math.max(1, Math.hypot(dx, dy)));
          context.translate(dx * clamp, dy * clamp);
          context.rotate(Math.PI / 4 - rotation);
          context.fillStyle = "#ffbb40";
          context.strokeStyle = "#492517";
          context.lineWidth = 1.6;
          context.fillRect(-4, -4, 8, 8);
          context.strokeRect(-4, -4, 8, 8);
        }
      }
      context.restore();

      context.save();
      context.translate(CENTER, CENTER);
      context.rotate(rotation);
      context.strokeStyle = "#bfa36a";
      context.lineWidth = 1;
      context.beginPath();
      for (let tick = 0; tick < 64; tick++) {
        if (tick % 16 !== 0) {
          context.moveTo(0, -77);
          context.lineTo(0, tick % 4 === 0 ? -84 : -80);
        }
        context.rotate(Math.PI / 32);
      }
      context.stroke();
      context.restore();
      context.strokeStyle = "#d5b06e";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(CENTER, CENTER, MAP_RADIUS, 0, Math.PI * 2);
      context.stroke();

      // Labels orbit with the terrain but remain upright for readability.
      context.font = "bold 16px Georgia, serif";
      context.textAlign = "center";
      context.textBaseline = "middle";
      ["N", "E", "S", "W"].forEach((label, index) => {
        const angle = rotation - Math.PI / 2 + index * Math.PI / 2;
        context.fillStyle = label === "N" ? "#ff9172" : "#f2dba1";
        context.fillText(label, CENTER + Math.cos(angle) * 85, CENTER + Math.sin(angle) * 85);
      });

      // Match the rendered player's smooth facing, then rotate into map space.
      const facing = game.entityRenderSystem.getRenderers()[game.myPlayerId]?.getFacingRotationY();
      context.fillStyle = "#ffffff";
      if (focus) {
        if (facing != null) {
          context.save();
          context.translate(CENTER, CENTER);
          // Three.js yaw zero faces +Z (south); the chevron starts north-up.
          context.rotate(rotation + Math.PI - facing);
          context.beginPath();
          context.moveTo(0, -11);
          context.lineTo(-4, -5);
          context.lineTo(4, -5);
          context.closePath();
          context.fill();
          context.restore();
        }
        context.beginPath();
        context.arc(CENTER, CENTER, 3.5, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = "#17232c";
        context.lineWidth = 1.5;
        context.stroke();
      }
    };

    const updateName = () => setLocation(game.worldName);
    updateName();
    draw();
    canvas.addEventListener("wheel", zoom, { passive: false });
    game.addEventListener("worldChanged", updateName);
    game.addEventListener("frameRendered", draw);
    return () => {
      canvas.removeEventListener("wheel", zoom);
      game.removeEventListener("worldChanged", updateName);
      game.removeEventListener("frameRendered", draw);
    };
  }, [game]);

  return (
    <div data-hud="map" className={styles.minimap}>
      <button
        type="button"
        className={styles.map}
        aria-label="Face north"
        aria-description="Scroll to zoom the minimap. The white dot is you. The chevron shows which way you face."
        title="Click to face north · Scroll to zoom the minimap"
        onClick={() => game.camera.faceNorth()}
        onPointerEnter={() => game.setPointerOverUi(true)}
        onPointerLeave={() => game.setPointerOverUi(false)}
        onPointerDown={event => event.stopPropagation()}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}
      >
        <canvas ref={canvasRef} aria-hidden="true" />
      </button>
      {location && <div className={styles.location}>{location}</div>}
      <DayCycleIndicator game={game} />
      <WorldMap game={game} />
    </div>
  );
}
