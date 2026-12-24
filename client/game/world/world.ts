import type { Chart } from "./atlas";
import { createGroundMaterial, createWaterGlintMaterial } from "./terrainMaterials";
import { constructionClient } from "../assets/constructionClient";
import type { ChunkBuild, ChunkSurfaces } from "../assets/construction";
import { unpackGeometry } from "../assets/geometryData";
import { retainResource, releaseResource, sharedGeometry } from "../models/assetCache";
import * as THREE from "three";
import Input from "../../input";
import Camera from "../camera";
import type { DeviceProfile, ViewportSize } from "../../responsive";
import { wallMaterial, type WorldWall } from "../renderer/rendererWall";
import type Entity from "../entity/entity";
import TileMarker from "./tileMarker";
import { mayHitBlocker } from "./blockerBounds";
import TerrainMesh from "./terrainMesh";
import { isObjectVisible, isPointWithinClipDepth } from "../fogVisibility";
import {
  getTileHeight,
  sampleTerrainHeight,
  type TerrainHeightGrid,
} from "./terrainHeight";

export { terrainColor } from "../assets/construction";

const WATER_GLINT_SPEED = 1.15;

export type ChunkCoordinate = { x: number; y: number };
export type ChunkLoad = {
  coordinate: ChunkCoordinate;
  terrain: string[];
  heights: number[];
  walls: WorldWall[];
  blockedTiles?: number[];
};
export type ChunkUpdate = { load?: ChunkLoad[]; unload?: ChunkCoordinate[] };

type ChunkVisual = {
  data: ChunkLoad;
  root: THREE.Group;
  terrainMesh: THREE.Mesh;
  walls?: THREE.Group;
  blockedTiles: Set<number>;
  waterMaterial?: THREE.ShaderMaterial;
  grid: TerrainHeightGrid;
  revision: number;
};

class World {
  readonly scene: THREE.Scene;
  readonly input: Input;
  readonly chunkSize: ChunkCoordinate;
  readonly chunks = new Map<string, ChunkVisual>();
  private readonly hover: TileMarker;
  private readonly click: TileMarker;
  private blockerIds: string[] = [];
  private readonly occupied = new Set<string>();
  waterAnimationTime = 0;
  private readonly pointerRaycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly pointerViewProjection = new THREE.Matrix4();
  private readonly previousPointerViewProjection = new THREE.Matrix4();
  private readonly previousPointerNdc = new THREE.Vector2(Infinity, Infinity);
  private pointerTile: { x: number; y: number } | undefined;
  private pointerTileValid = false;
  private disposed = false;
  private building = false;
  private buildError = false;
  private dirty = new Set<string>();
  private completed = new Map<string, { visual: ChunkVisual; revision: number; surfaces: ChunkSurfaces }>();

  constructor(
    scene: THREE.Scene,
    chunkSize: ChunkCoordinate,
    input: Input,
    readonly atlas: Chart[] = [],
    private readonly getEntityObject?: (id: string) => THREE.Object3D | null | undefined,
  ) {
    this.scene = scene;
    this.chunkSize = chunkSize;
    this.input = input;
    this.hover = new TileMarker(scene, "hover");
    this.click = new TileMarker(scene, "click");
  }

  setMovementBlockers(entities: Entity[]) {
    this.pointerTileValid = false;
    this.occupied.clear();
    this.blockerIds = [];
    for (const entity of entities) {
      const metadata = entity.getComponent("metadata");
      const position = entity.getComponent("position");
      if (!position || metadata?.blocksMovement !== true || entity.getComponent("openable")?.isOpen) continue;
      this.blockerIds.push(entity.getId());
      for (let y = 0; y < (metadata.height ?? 1); y++) {
        for (let x = 0; x < (metadata.width ?? 1); x++) {
          this.occupied.add(`${position.x + x},${position.y + y}`);
        }
      }
    }
  }

  isReady() {
    return !this.disposed && !this.buildError && this.chunks.size > 0 && !this.building && this.dirty.size === 0 && this.completed.size === 0;
  }

  hasBuildError() { return this.buildError; }

  applyChunkUpdate(update: ChunkUpdate) {
    this.pointerTileValid = false;
    const affected = new Map<string, ChunkCoordinate>();
    for (const coordinate of update.unload ?? []) {
      this.disposeChunk(coordinate);
      this.addAffected(affected, coordinate);
    }
    for (const data of update.load ?? []) {
      this.disposeChunk(data.coordinate);
      this.chunks.set(chunkKey(data.coordinate), this.createChunk(data));
      this.addAffected(affected, data.coordinate);
    }
    // Queue builds after registering the full update, so each snapshot includes neighbors.
    for (const coordinate of affected.values()) {
      const visual = this.chunks.get(chunkKey(coordinate));
      if (visual) { visual.revision++; this.dirty.add(chunkKey(coordinate)); }
    }
    this.startNextBuild();
  }

  getVisualHeightAtWorldPosition(worldX: number, worldZ: number) {
    const tile = this.globalToChunk(Math.floor(worldX), Math.floor(worldZ));
    const visual = this.chunks.get(chunkKey(tile.coordinate));
    if (!visual) return 0;
    return sampleTerrainHeight(visual.grid, worldX - tile.origin.x, worldZ - tile.origin.y);
  }

  getVisualHeightAtTile(tileX: number, tileY: number) {
    const tile = this.globalToChunk(tileX, tileY);
    const visual = this.chunks.get(chunkKey(tile.coordinate));
    return visual ? getTileHeight(visual.grid, tile.local.x, tile.local.y) : 0;
  }

  getPointerTile(camera: Camera, viewport: ViewportSize) {
    if (this.input.isPointerBlocked()) return undefined;
    const pointer = this.input.getPointerPosition();
    const innerCamera = camera.getInnerCamera();
    // Picking happens before rendering, so refresh the camera's world matrix here.
    innerCamera.updateMatrixWorld();
    this.pointerNdc.set((pointer.x / viewport.width) * 2 - 1, -(pointer.y / viewport.height) * 2 + 1);
    this.pointerViewProjection.multiplyMatrices(innerCamera.projectionMatrix, innerCamera.matrixWorldInverse);
    if (
      this.pointerTileValid &&
      this.pointerNdc.equals(this.previousPointerNdc) &&
      this.pointerViewProjection.equals(this.previousPointerViewProjection)
    ) return this.pointerTile;

    this.previousPointerNdc.copy(this.pointerNdc);
    this.previousPointerViewProjection.copy(this.pointerViewProjection);
    this.pointerTileValid = true;
    this.pointerRaycaster.setFromCamera(this.pointerNdc, innerCamera);
    // A tree crown or wall can obscure an otherwise walkable tile behind it.
    // Only exact hits count here. Interaction menus have their own padded picking.
    const hit = this.intersectPointerTargets().find(hit =>
      isObjectVisible(hit.object) && isPointWithinClipDepth(hit.point, innerCamera));
    this.pointerTile = undefined;
    if (!hit) return undefined;
    const x = Math.floor(hit.point.x);
    const y = Math.floor(hit.point.z);
    const { coordinate, local } = this.globalToChunk(x, y);
    const chunk = this.chunks.get(chunkKey(coordinate));
    if (!chunk || hit.object !== chunk.terrainMesh) return undefined;
    if (chunk.blockedTiles.has(local.y * this.chunkSize.x + local.x) || this.occupied.has(`${x},${y}`)) return undefined;
    this.pointerTile = { x, y };
    return this.pointerTile;
  }

  private intersectPointerTargets() {
    const targets: THREE.Object3D[] = [];
    for (const chunk of this.chunks.values()) {
      targets.push(chunk.terrainMesh);
      if (chunk.walls) targets.push(chunk.walls);
    }
    for (const id of this.blockerIds) {
      const object = this.getEntityObject?.(id);
      if (object && mayHitBlocker(this.pointerRaycaster.ray, object)) targets.push(object);
    }
    return this.pointerRaycaster.intersectObjects(targets, true);
  }

  showClick(tile: { x: number; y: number }) {
    this.placeMarker(this.click, tile);
  }

  private placeMarker(marker: TileMarker, tile: { x: number; y: number }) {
    if (marker.tile?.x === tile.x && marker.tile.y === tile.y) {
      marker.restartPulse();
      return;
    }
    const { coordinate, origin } = this.globalToChunk(tile.x, tile.y);
    const chunk = this.chunks.get(chunkKey(coordinate));
    if (chunk) marker.show(tile, chunk.grid, origin);
  }

  update(camera: Camera, deltaSeconds: number, profile: DeviceProfile) {
    // Attach at most one completed chunk per frame to limit scene/GPU upload bursts.
    for (const [key, result] of this.completed) {
      this.completed.delete(key);
      if (this.chunks.get(key) !== result.visual || result.visual.revision !== result.revision) continue;
      this.installSurfaces(result.visual, result.surfaces);
      break;
    }
    this.waterAnimationTime += deltaSeconds;
    for (const chunk of this.chunks.values()) {
      if (chunk.waterMaterial) chunk.waterMaterial.uniforms.time.value = this.waterAnimationTime * WATER_GLINT_SPEED;
    }
    this.click.update(deltaSeconds);
    const hovered = profile.canHover && !profile.isCoarsePointer ? this.getPointerTile(camera, profile) : undefined;
    if (!hovered) this.hover.hide();
    else this.placeMarker(this.hover, hovered);
  }

  dispose() {
    this.disposed = true;
    this.dirty.clear();
    this.completed.clear();
    for (const chunk of [...this.chunks.values()]) {
      this.disposeChunk(chunk.data.coordinate);
    }
    this.hover.dispose();
    this.click.dispose();
  }

  private createChunk(data: ChunkLoad): ChunkVisual {
    const root = new THREE.Group();
    root.position.set(data.coordinate.x * this.chunkSize.x, 0, data.coordinate.y * this.chunkSize.y);
    this.scene.add(root);
    const grid = this.createGrid(data);
    const terrainMesh = new TerrainMesh(new THREE.BufferGeometry(), createGroundMaterial());
    terrainMesh.receiveShadow = true;
    root.add(terrainMesh);
    const blockedTiles = new Set(data.blockedTiles);
    for (const wall of data.walls ?? []) blockedTiles.add(wall.y * this.chunkSize.x + wall.x);
    return { data, root, terrainMesh, blockedTiles, grid, revision: 0 };
  }

  private createGrid(data: ChunkLoad): TerrainHeightGrid {
    return {
      sizeX: this.chunkSize.x,
      sizeY: this.chunkSize.y,
      heights: data.heights,
      sampleOutside: (x, y) => {
        const globalX = data.coordinate.x * this.chunkSize.x + x;
        const globalY = data.coordinate.y * this.chunkSize.y + y;
        const converted = this.globalToChunk(globalX, globalY);
        const neighbor = this.chunks.get(chunkKey(converted.coordinate));
        if (!neighbor) return 0;
        return getTileHeight(neighbor.grid, converted.local.x, converted.local.y);
      },
    };
  }

  private startNextBuild() {
    if (this.disposed || this.building) return;
    for (const key of this.dirty) {
      this.dirty.delete(key);
      const visual = this.chunks.get(key);
      if (!visual) continue;
      const revision = visual.revision;
      const heights: number[] = [];
      const terrainBorder: (string | undefined)[] = [];
      for (let y = -1; y <= this.chunkSize.y; y++) {
        for (let x = -1; x <= this.chunkSize.x; x++) {
          // Worker input uses authored height units, including diagonal neighbors.
          const global = this.globalToChunk(visual.data.coordinate.x * this.chunkSize.x + x, visual.data.coordinate.y * this.chunkSize.y + y);
          const neighbor = this.chunks.get(chunkKey(global.coordinate));
          terrainBorder.push(neighbor?.data.terrain[global.local.y * this.chunkSize.x + global.local.x]);
          heights.push(neighbor?.data.heights[global.local.y * this.chunkSize.x + global.local.x] ?? 0);
        }
      }
      const chunk: ChunkBuild = { sizeX: this.chunkSize.x, sizeY: this.chunkSize.y,
        originX: visual.data.coordinate.x * this.chunkSize.x, originY: visual.data.coordinate.y * this.chunkSize.y,
        heights, terrainBorder, terrain: visual.data.terrain, walls: visual.data.walls ?? [] };
      this.building = true;
      constructionClient.run({ kind: "chunk", chunk }).then(result => {
        if (!this.disposed && this.chunks.get(key) === visual && visual.revision === revision && result.kind === "chunk") {
          this.completed.set(key, { visual, revision, surfaces: result.surfaces });
        }
      }).catch(error => { this.buildError = true; console.error("Chunk construction failed", error); }).finally(() => {
        this.building = false;
        this.startNextBuild();
      });
      break;
    }
  }

  private installSurfaces(chunk: ChunkVisual, surfaces: ChunkSurfaces) {
    chunk.terrainMesh.geometry.dispose();
    chunk.terrainMesh.geometry = unpackGeometry(surfaces.terrain);
    for (const name of ["chunkWater", "chunkWalls", "chunkDetails"]) {
      const old = chunk.root.getObjectByName(name);
      if (old) { disposeObject(old); chunk.root.remove(old); }
    }
    if (surfaces.details.attributes.position.array.length > 0) {
      const details = new THREE.Mesh(unpackGeometry(surfaces.details), new THREE.MeshPhongMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      details.receiveShadow = true;
      details.name = "chunkDetails";
      chunk.root.add(details);
    }
    chunk.waterMaterial = undefined;
    if (surfaces.water.attributes.position.array.length > 0) {
      chunk.waterMaterial = createWaterGlintMaterial();
      const water = new THREE.Mesh(unpackGeometry(surfaces.water), chunk.waterMaterial);
      water.name = "chunkWater";
      water.renderOrder = 1;
      chunk.root.add(water);
    }
    const walls = new THREE.Group();
    walls.name = "chunkWalls";
    const geometries = surfaces.wallGeometries.map(([key, data]) => sharedGeometry(key, () => unpackGeometry(data)));
    for (const part of surfaces.walls) {
      const geometry = geometries[part.geometry];
      const material = wallMaterial(part.type);
      retainResource(geometry); retainResource(material);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.fromArray(part.position);
      mesh.quaternion.fromArray(part.quaternion);
      mesh.castShadow = true; mesh.receiveShadow = true;
      walls.add(mesh);
    }
    chunk.root.add(walls);
    chunk.walls = walls;
    this.pointerTileValid = false;
  }

  private disposeChunk(coordinate: ChunkCoordinate) {
    const key = chunkKey(coordinate);
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    for (const marker of [this.hover, this.click]) {
      const tile = marker.tile;
      if (tile && chunkKey(this.globalToChunk(tile.x, tile.y).coordinate) === key) marker.hide();
    }
    this.scene.remove(chunk.root);
    disposeObject(chunk.root);
    this.chunks.delete(key);
    this.dirty.delete(key);
    this.completed.delete(key);
  }

  private addAffected(result: Map<string, ChunkCoordinate>, coordinate: ChunkCoordinate) {
    for (let y = coordinate.y - 1; y <= coordinate.y + 1; y += 1) {
      for (let x = coordinate.x - 1; x <= coordinate.x + 1; x += 1) {
        const next = { x, y }; result.set(chunkKey(next), next);
      }
    }
  }

  private globalToChunk(x: number, y: number) {
    const coordinate = { x: Math.floor(x / this.chunkSize.x), y: Math.floor(y / this.chunkSize.y) };
    const origin = { x: coordinate.x * this.chunkSize.x, y: coordinate.y * this.chunkSize.y };
    return { coordinate, origin, local: { x: x - origin.x, y: y - origin.y } };
  }
}

function chunkKey(coordinate: ChunkCoordinate) { return `${coordinate.x},${coordinate.y}`; }

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) releaseResource(mesh.geometry);
    const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const material of materials) {
      releaseResource(material);
    }
  });
}

export default World;
