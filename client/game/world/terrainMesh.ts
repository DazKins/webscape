import * as THREE from "three";
import { TERRAIN_SEGMENTS } from "./terrainHeight.ts";

// createTerrainSurfaceGeometry emits one contiguous run of indices per tile,
// in row-major order. Include both sides of shared edges despite roundoff.
const INDICES_PER_TILE = TERRAIN_SEGMENTS ** 2 * 6;
const EDGE_PADDING = 1e-7;

export default class TerrainMesh extends THREE.Mesh {
  private readonly inverse = new THREE.Matrix4();
  private readonly localRay = new THREE.Ray();
  private readonly box = new THREE.Box3();

  override raycast(raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
    const geometry = this.geometry;
    const bounds = geometry.boundingBox;
    if (!bounds) return super.raycast(raycaster, hits);
    const { x: width, z: height } = bounds.max;
    const { start, count } = geometry.drawRange;
    if (geometry.index?.count !== width * height * INDICES_PER_TILE || start !== 0 || count !== Infinity) {
      return super.raycast(raycaster, hits);
    }

    const ray = this.localRay.copy(raycaster.ray).applyMatrix4(this.inverse.copy(this.matrixWorld).invert());
    if (!ray.intersectsBox(bounds)) return;

    // A ray crosses a contiguous span of tiles in each row. Keep the full
    // packed height range, then let Three test the original triangles in order.
    const box = this.box.copy(bounds).expandByScalar(EDGE_PADDING);
    try {
      for (let y = 0; y < height; y++) {
        box.min.z = y - EDGE_PADDING;
        box.max.z = y + 1 + EDGE_PADDING;
        box.min.x = -EDGE_PADDING;
        box.max.x = width + EDGE_PADDING;
        if (!ray.intersectsBox(box)) continue;

        let first = width;
        let last = -1;
        for (let x = 0; x < width; x++) {
          box.min.x = x - EDGE_PADDING;
          box.max.x = x + 1 + EDGE_PADDING;
          if (!ray.intersectsBox(box)) continue;
          first = Math.min(first, x);
          last = x;
        }
        if (last < first) continue;
        geometry.setDrawRange((y * width + first) * INDICES_PER_TILE, (last - first + 1) * INDICES_PER_TILE);
        super.raycast(raycaster, hits);
      }
    } finally {
      geometry.setDrawRange(start, count);
    }
  }
}
