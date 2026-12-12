import { useEffect, useRef, useState } from "react";
import WorldMap from "./worldMap";
import type Game from "../../game/game";
import type { ChunkLoad } from "../../game/world/world";
import styles from "./minimap.module.css";
import DayCycleIndicator from "./dayCycleIndicator";

const SIZE = 192;
const CENTER = SIZE / 2;
const MAP_RADIUS = 74;
const TILE_SCALE = 4;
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
        context.scale(TILE_SCALE, TILE_SCALE);
        context.translate(-focus.x, -focus.z);
        context.imageSmoothingEnabled = false;
        const radius = MAP_RADIUS / TILE_SCALE;
        for (const { data } of world.chunks.values()) {
          const x = data.coordinate.x * world.chunkSize.x;
          const y = data.coordinate.y * world.chunkSize.y;
          if (x > focus.x + radius || y > focus.z + radius ||
              x + world.chunkSize.x < focus.x - radius ||
              y + world.chunkSize.y < focus.z - radius) continue;
          let terrainImage = terrainImages.get(data);
          if (!terrainImage) {
            terrainImage = document.createElement("canvas");
            terrainImage.width = world.chunkSize.x * TILE_SCALE;
            terrainImage.height = world.chunkSize.y * TILE_SCALE;
            const terrainContext = terrainImage.getContext("2d");
            if (!terrainContext) continue;
            terrainContext.scale(TILE_SCALE, TILE_SCALE);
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
        const target = game.waypoint;
        if (target && target.mapId === world.atlas[0]?.id) {
          const dx = target.x + 0.5 - focus.x, dy = target.y + 0.5 - focus.z;
          const clamp = Math.min(1, (radius - 2) / Math.max(1, Math.hypot(dx, dy)));
          context.translate(focus.x + dx * clamp, focus.z + dy * clamp);
          context.rotate(Math.PI / 4 - rotation);
          context.fillStyle = "#ffbb40";
          context.strokeStyle = "#492517";
          context.lineWidth = 0.4;
          context.fillRect(-1, -1, 2, 2);
          context.strokeRect(-1, -1, 2, 2);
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
    game.addEventListener("worldChanged", updateName);
    game.addEventListener("frameRendered", draw);
    return () => {
      game.removeEventListener("worldChanged", updateName);
      game.removeEventListener("frameRendered", draw);
    };
  }, [game]);

  return (
    <div data-hud="map" className={styles.minimap}>
      <canvas
        ref={canvasRef}
        className={styles.map}
        role="img"
        aria-label="Local terrain minimap and compass, rotating with the camera. The white dot is you; the chevron points in the direction your character is facing."
      />
      {location && <div className={styles.location}>{location}</div>}
      <DayCycleIndicator game={game} />
      <WorldMap game={game} />
    </div>
  );
}
