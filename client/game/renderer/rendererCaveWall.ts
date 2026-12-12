import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { sharedGeometry } from "../models/assetCache";

// A small deterministic set keeps worker transfers and cached geometry bounded.
// The solid centre joins adjacent tiles; the layered outcrops break up its outline.
export function caveWallGeometry(variant: number): THREE.BufferGeometry {
  return sharedGeometry(`caveWall:v2:${variant}`, () => {
    const random = (seed: number) => {
      const value = Math.sin(variant * 78.233 + seed * 12.9898) * 43758.5453;
      return value - Math.floor(value);
    };
    const height = 1.55 + random(1) * 0.35;
    const outline = [[-0.43, -0.57], [0.43, -0.57], [0.57, -0.43], [0.57, 0.43],
      [0.43, 0.57], [-0.43, 0.57], [-0.57, 0.43], [-0.57, -0.43]];
    const rings = [-0.14, height * 0.3, height * 0.68, height].map((level, ring) =>
      outline.map(([x, z], corner) => {
        const spread = 0.98 + random(40 + ring * 8 + corner) * 0.24;
        return [x * spread, level + (ring === 0 ? 0 : (random(80 + ring * 8 + corner) - 0.5) * 0.24), z * spread];
      }));
    const vertices: number[] = [];
    const triangle = (a: number[], b: number[], c: number[]) => vertices.push(...a, ...b, ...c);
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let corner = 0; corner < outline.length; corner++) {
        const next = (corner + 1) % outline.length;
        triangle(rings[ring][corner], rings[ring + 1][corner], rings[ring][next]);
        triangle(rings[ring][next], rings[ring + 1][corner], rings[ring + 1][next]);
      }
    }
    for (let corner = 0; corner < outline.length; corner++) {
      triangle(rings[3][corner], [0, height + 0.12, 0], rings[3][(corner + 1) % outline.length]);
    }
    const core = new THREE.BufferGeometry();
    core.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    core.computeVertexNormals();
    const parts: THREE.BufferGeometry[] = [core];
    // Overlapping, faceted masses, with a broad foot and an irregular crown.
    for (let i = 0; i < 5; i++) {
      const rock = new THREE.DodecahedronGeometry(1, 0);
      const angle = i * Math.PI / 2 + random(2) * 0.4;
      const crown = i === 4;
      rock.scale(crown ? 0.59 : 0.47, crown ? 0.48 : 0.6 + random(i + 3) * 0.24, crown ? 0.59 : 0.47);
      rock.rotateY(random(i + 8) * Math.PI);
      rock.rotateZ((random(i + 13) - 0.5) * 0.25);
      rock.translate(crown ? 0 : Math.cos(angle) * 0.24, crown ? height - 0.13 : 0.6, crown ? 0 : Math.sin(angle) * 0.24);
      parts.push(rock);
    }
    parts.forEach(part => part.deleteAttribute("uv"));
    const geometry = mergeGeometries(parts)!;
    parts.forEach(part => part.dispose());
    const positions = geometry.getAttribute("position");
    const colors = new Float32Array(positions.count * 3);
    // One colour per triangle preserves the rocky facets, including in the worker.
    for (let i = 0; i < positions.count; i += 3) {
      const shade = 0.82 + random(i + 21) * 0.3;
      const elevation = (positions.getY(i) + positions.getY(i + 1) + positions.getY(i + 2)) / 3;
      const color = new THREE.Color(0x434957).lerp(new THREE.Color(0x959988),
        THREE.MathUtils.smoothstep(elevation, -0.1, height)).multiplyScalar(shade);
      for (let j = 0; j < 3; j++) color.toArray(colors, (i + j) * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
  });
}

export function addCaveWall(
  scene: THREE.Object3D,
  material: THREE.Material,
  x: number,
  y: number,
  sampleHeight: (x: number, z: number) => number,
) {
  const hash = Math.abs(Math.imul(x + 17, 73856093) ^ Math.imul(y + 31, 19349663));
  const mesh = new THREE.Mesh(caveWallGeometry(hash % 12), material);
  mesh.position.set(x + 0.5, sampleHeight(x + 0.5, y + 0.5), y + 0.5);
  mesh.rotation.y = (hash % 4) * Math.PI / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}
