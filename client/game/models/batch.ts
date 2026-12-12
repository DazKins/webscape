import * as THREE from "three";
import { sharedGeometry } from "./assetCache";
import { mesh } from "./primitives";

// Only combine fixed, opaque children of a single pivot. Named parts, sockets,
// luminous glass and independently moving joints retain their own transforms.
export function batchParts(parent: THREE.Group, key: string) {
  const groups = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[]>();
  for (const part of parent.children) {
    if (!(part instanceof THREE.Mesh) || part.name || part.children.length || !part.castShadow) continue;
    const material = part.material;
    if (!(material instanceof THREE.MeshStandardMaterial) || material.transparent || material.emissive.getHex()) continue;
    const finish = material.metalness > 0 ? "metal" : "matte";
    const parts = groups.get(finish) ?? [];
    parts.push(part);
    groups.set(finish, parts);
  }
  for (const [finish, parts] of groups) {
    if (parts.length < 2) continue;
    const geometry = sharedGeometry(`batch:${key}:${finish}`, () => {
      const positions: number[] = [], colors: number[] = [], indices: number[] = [];
      const vertex = new THREE.Vector3(), color = new THREE.Color();
      for (const part of parts) {
        part.updateMatrix();
        const source = part.geometry;
        const position = source.getAttribute("position"), tint = source.getAttribute("color");
        const base = positions.length / 3;
        for (let i = 0; i < position.count; i++) {
          vertex.fromBufferAttribute(position, i).applyMatrix4(part.matrix);
          positions.push(vertex.x, vertex.y, vertex.z);
          color.copy(part.material.color);
          if (tint) color.multiply(new THREE.Color().fromBufferAttribute(tint, i));
          colors.push(color.r, color.g, color.b);
        }
        for (let i = 0; i < (source.index?.count ?? position.count); i++) indices.push(base + (source.index?.getX(i) ?? i));
      }
      const result = new THREE.BufferGeometry();
      result.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      result.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      result.setIndex(indices);
      result.computeVertexNormals();
      return result;
    });
    parent.remove(...parts);
    parent.add(mesh(geometry, 0xffffff, finish === "metal" ? { roughness: 0.48, metalness: 0.5 } : {}));
  }
}
