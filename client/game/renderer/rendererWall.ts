import * as THREE from "three";
import { sharedGeometry, sharedMaterial } from "../models/assetCache";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { addCaveWall } from "./rendererCaveWall";

export type WorldWall = {
  id: string;
  type: string;
  x: number;
  y: number;
};

type WallTileIndex = ReadonlyMap<string, string>;

const WALL_HEIGHT = 1.0;
const WALL_THICKNESS = 0.34;
const PILLAR_SIZE = 0.58;
const PILLAR_HEIGHT = 1.08;
const BEVEL_RADIUS = 0.055;

export function addWallGeometry(
  scene: THREE.Object3D,
  walls: WorldWall[],
  terrainHeightSampler: (x: number, z: number) => number,
  textured = true,
) {
  const wallTiles = createWallTileIndex(walls);
  const materials = new Map<string, THREE.MeshStandardMaterial>();

  for (const wall of walls) {
    const material = getWallMaterial(materials, wall.type, textured);
    if (wall.type === "cave") {
      addCaveWall(scene, material, wall.x, wall.y, terrainHeightSampler);
      continue;
    }
    const neighbours = {
      north: hasWallTile(wallTiles, wall.x, wall.y - 1, wall.type),
      east: hasWallTile(wallTiles, wall.x + 1, wall.y, wall.type),
      south: hasWallTile(wallTiles, wall.x, wall.y + 1, wall.type),
      west: hasWallTile(wallTiles, wall.x - 1, wall.y, wall.type),
    };

    addWallTile(scene, material, wall.x, wall.y, terrainHeightSampler, neighbours);
  }
}

function createWallTileIndex(walls: WorldWall[]): WallTileIndex {
  const wallTiles = new Map<string, string>();
  for (const wall of walls) {
    wallTiles.set(wallTileKey(wall.x, wall.y), wall.type);
  }
  return wallTiles;
}

function addWallTile(
  scene: THREE.Object3D,
  material: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  terrainHeightSampler: (x: number, z: number) => number,
  neighbours: { north: boolean; east: boolean; south: boolean; west: boolean }
) {
  const horizontal = neighbours.east || neighbours.west;
  const vertical = neighbours.north || neighbours.south;
  const connectionCount = Object.values(neighbours).filter(Boolean).length;
  const centerX = x + 0.5;
  const centerZ = y + 0.5;
  const terrainHeight = terrainHeightSampler(centerX, centerZ);

  if (!horizontal && !vertical) {
    addPillar(scene, material, x, y, terrainHeight);
    return;
  }

  // Build each connection once. Shearing the panel makes its lower and upper
  // edges meet both terrain heights without tilting its end faces or pillars.
  if (neighbours.east) {
    addSlopedBox(
      scene,
      material,
      centerX,
      centerZ,
      centerX + 1,
      centerZ,
      terrainHeight,
      terrainHeightSampler(centerX + 1, centerZ)
    );
  }

  if (neighbours.south) {
    addSlopedBox(
      scene,
      material,
      centerX,
      centerZ,
      centerX,
      centerZ + 1,
      terrainHeight,
      terrainHeightSampler(centerX, centerZ + 1)
    );
  }

  if (connectionCount !== 2 || horizontal === vertical) {
    addPillar(scene, material, x, y, terrainHeight);
  }
}

function addPillar(
  scene: THREE.Object3D,
  material: THREE.MeshStandardMaterial,
  x: number,
  y: number,
  terrainHeight: number
) {
  addBox(
    scene,
    material,
    x + 0.5,
    y + 0.5,
    PILLAR_SIZE,
    PILLAR_HEIGHT,
    PILLAR_SIZE,
    terrainHeight
  );
}

function addSlopedBox(
  scene: THREE.Object3D,
  material: THREE.MeshStandardMaterial,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  startTerrainHeight: number,
  endTerrainHeight: number
) {
  const horizontal = startZ === endZ;
  const width = horizontal ? endX - startX : WALL_THICKNESS;
  const depth = horizontal ? WALL_THICKNESS : endZ - startZ;
  const delta = endTerrainHeight - startTerrainHeight;
  const geometry = sharedGeometry(`wallPanel:${width}:${depth}:${delta}`, () => {
    const geometry = new RoundedBoxGeometry(width, WALL_HEIGHT, depth, 2, BEVEL_RADIUS);
    const positions = geometry.getAttribute("position") as THREE.BufferAttribute;
    const terrainHeightDelta = endTerrainHeight - startTerrainHeight;
    const connectionLength = horizontal ? width : depth;

    for (let index = 0; index < positions.count; index += 1) {
      const distanceFromCenter = horizontal ? positions.getX(index) : positions.getZ(index);
      positions.setY(
        index,
        positions.getY(index) + (distanceFromCenter / connectionLength) * terrainHeightDelta
      );
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    return geometry;
  });

  const wall = new THREE.Mesh(geometry, material);
  wall.castShadow = true;
  wall.receiveShadow = true;
  wall.position.set(
    (startX + endX) / 2,
    (startTerrainHeight + endTerrainHeight) / 2 + WALL_HEIGHT / 2,
    (startZ + endZ) / 2
  );
  scene.add(wall);
}

function addBox(
  scene: THREE.Object3D,
  material: THREE.MeshStandardMaterial,
  x: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  terrainHeight: number
) {
  const wall = new THREE.Mesh(
    sharedGeometry(`wallBox:${width}:${height}:${depth}`, () => new RoundedBoxGeometry(width, height, depth, 2, BEVEL_RADIUS)),
    material
  );
  wall.castShadow = true;
  wall.receiveShadow = true;
  wall.position.set(x, terrainHeight + height / 2, z);
  scene.add(wall);
}

function getWallMaterial(
  materials: Map<string, THREE.MeshStandardMaterial>,
  type: string,
  textured: boolean,
): THREE.MeshStandardMaterial {
  const existing = materials.get(type);
  if (existing) {
    return existing;
  }

  const material = wallMaterial(type, textured);
  materials.set(type, material);
  return material;
}

function createWallTexture(type: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("failed to create wall texture");
  }

  const base = new THREE.Color(wallColor(type));
  ctx.fillStyle = colorToCss(base);
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 1) {
    const shade = (noise(y, type.length) - 0.5) * 0.09;
    ctx.fillStyle = colorToCss(offsetColor(base, shade));
    ctx.fillRect(0, y, size, 1);
  }

  for (let x = 0; x < size; x += 8) {
    const shade = (noise(x, type.charCodeAt(0) || 1) - 0.5) * 0.12;
    ctx.fillStyle = colorToCss(offsetColor(base, shade));
    ctx.globalAlpha = 0.22;
    ctx.fillRect(x, 0, 2, size);
  }
  ctx.globalAlpha = 1;

  if (type === "stone") {
    ctx.strokeStyle = colorToCss(offsetColor(base, -0.09));
    ctx.lineWidth = 3;
    for (let row = 0; row < 4; row++) {
      const y = row * 32;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      for (let x = (row % 2) * 32; x <= size; x += 64) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 32);
      }
      ctx.stroke();
    }
  } else if (type === "wood") {
    ctx.fillStyle = colorToCss(offsetColor(base, -0.07));
    for (let x = 0; x < size; x += 32) ctx.fillRect(x, 0, 2, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function offsetColor(color: THREE.Color, amount: number): THREE.Color {
  return new THREE.Color(
    clamp(color.r + amount),
    clamp(color.g + amount),
    clamp(color.b + amount)
  );
}

function colorToCss(color: THREE.Color): string {
  return `#${color.getHexString()}`;
}

function clamp(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function noise(value: number, seed: number): number {
  const x = Math.sin(value * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function hasWallTile(wallTiles: WallTileIndex, x: number, y: number, type: string): boolean {
  return wallTiles.get(wallTileKey(x, y)) === type;
}

function wallTileKey(x: number, y: number): string {
  return `${x},${y}`;
}

function wallColor(type: string): number {
  switch (type) {
    case "wood":
      return 0x8a5a34;
    case "stone":
      return 0x8b9296;
    default:
      return 0xd3d3d3;
  }
}

export function wallMaterial(type: string, textured = true) {
  return sharedMaterial(`wall:${type}:${textured}`, () => {
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: textured && type !== "cave" ? createWallTexture(type) : null,
      vertexColors: type === "cave", flatShading: type === "cave",
      roughness: type === "cave" ? 1 : 0.78, metalness: 0,
    });
    material.userData.wallType = type;
    return material;
  });
}
