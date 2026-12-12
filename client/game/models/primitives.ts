import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import * as THREE from "three";
import { sharedGeometry, sharedMaterial } from "./assetCache";

type MeshOptions = {
  roughness?: number;
  metalness?: number;
  emissive?: THREE.ColorRepresentation;
};

export function mesh(
  geometry: THREE.BufferGeometry,
  color: THREE.ColorRepresentation,
  options: MeshOptions = {},
): THREE.Mesh {
  const materialParameters: THREE.MeshStandardMaterialParameters = {
    color,
    flatShading: true,
    vertexColors: geometry.hasAttribute("color"),
    roughness: options.roughness ?? 0.82,
    metalness: (options.metalness ?? 0) * 0.58,
  };
  if (options.emissive !== undefined) {
    materialParameters.emissive = options.emissive;
  }
  const material = sharedMaterial(JSON.stringify({
    ...materialParameters,
    color: new THREE.Color(color).toArray(),
    emissive: options.emissive === undefined ? 0 : new THREE.Color(options.emissive).toArray(),
  }), () => new THREE.MeshStandardMaterial(materialParameters));
  const result = new THREE.Mesh(geometry, material);
  result.castShadow = true;
  result.receiveShadow = true;
  return result;
}

export function box(
  width: number,
  height: number,
  depth: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(sharedGeometry(`box:${width}:${height}:${depth}`, () => cutBox(width, height, depth)), color, options);
}

export function taperedBox(
  topWidth: number,
  topDepth: number,
  bottomWidth: number,
  bottomDepth: number,
  height: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  const geometry = sharedGeometry(`taperedBox:${topWidth}:${topDepth}:${bottomWidth}:${bottomDepth}:${height}`, () => {
    const topX = topWidth / 2;
    const topZ = topDepth / 2;
    const bottomX = bottomWidth / 2;
    const bottomZ = bottomDepth / 2;
    const halfHeight = height / 2;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(
        [
          -bottomX, -halfHeight, -bottomZ,
          bottomX, -halfHeight, -bottomZ,
          bottomX, -halfHeight, bottomZ,
          -bottomX, -halfHeight, bottomZ,
          -topX, halfHeight, -topZ,
          topX, halfHeight, -topZ,
          topX, halfHeight, topZ,
          -topX, halfHeight, topZ,
        ],
        3,
      ),
    );
    geometry.setIndex([
      0, 1, 2, 0, 2, 3,
      4, 7, 6, 4, 6, 5,
      0, 3, 7, 0, 7, 4,
      1, 5, 6, 1, 6, 2,
      0, 4, 5, 0, 5, 1,
      3, 2, 6, 3, 6, 7,
    ]);
    geometry.computeVertexNormals();
    return geometry;
  });
  return mesh(geometry, color, options);
}

export function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(
    sharedGeometry(`cylinder:${radiusTop}:${radiusBottom}:${height}:${segments}`, () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments)),
    color,
    options,
  );
}

export function cone(
  radius: number,
  height: number,
  segments: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(sharedGeometry(`cone:${radius}:${height}:${segments}`, () => new THREE.ConeGeometry(radius, height, segments)), color, options);
}

export function sphere(
  radius: number,
  widthSegments: number,
  heightSegments: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(
    sharedGeometry(`sphere:${radius}:${widthSegments}:${heightSegments}`, () => new THREE.SphereGeometry(radius, widthSegments, heightSegments)),
    color,
    options,
  );
}

export function sphereCap(
  radius: number,
  widthSegments: number,
  heightSegments: number,
  thetaLength: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(
    sharedGeometry(`sphereCap:${radius}:${widthSegments}:${heightSegments}:${thetaLength}`, () => new THREE.SphereGeometry(
      radius,
      widthSegments,
      heightSegments,
      0,
      Math.PI * 2,
      0,
      thetaLength,
    )),
    color,
    options,
  );
}

export function dodecahedron(
  radius: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(sharedGeometry(`dodecahedron:${radius}`, () => new THREE.DodecahedronGeometry(radius, 0)), color, options);
}

export function torus(
  radius: number,
  tube: number,
  radialSegments: number,
  tubularSegments: number,
  color: THREE.ColorRepresentation,
  options?: MeshOptions,
) {
  return mesh(
    sharedGeometry(`torus:${radius}:${tube}:${radialSegments}:${tubularSegments}`, () => new THREE.TorusGeometry(radius, tube, radialSegments, tubularSegments)),
    color,
    options,
  );
}

export function place<T extends THREE.Object3D>(parent: THREE.Object3D, object: T, x: number, y: number, z: number): T {
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

// A single flat chamfer catches the key light along timber and metal edges.
// Tiny trim stays at twelve triangles.
function cutBox(width: number, height: number, depth: number) {
  const size = Math.min(width, height, depth);
  if (size < 0.032) return new THREE.BoxGeometry(width, height, depth);
  const bevel = Math.min(0.024, size * 0.165);
  const points: THREE.Vector3[] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    for (let axis = 0; axis < 3; axis++) {
      const point = new THREE.Vector3(width / 2 - bevel, height / 2 - bevel, depth / 2 - bevel);
      point.setComponent(axis, point.getComponent(axis) + bevel);
      points.push(point.multiply(new THREE.Vector3(x, y, z)));
    }
  }
  return new ConvexGeometry(points);
}

// Small contact shadows also anchor feet in the shade and under point lights.
// Cloning a template preserves this subclass and its non-pickable behaviour.
class ContactShadow extends THREE.Mesh {
  override raycast() {}
}

export function addContactShadow(parent: THREE.Group, width: number, depth: number) {
  const geometry = sharedGeometry("contactShadow", () => {
    const disk = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
    const colors = new Float32Array(disk.getAttribute("position").count * 4);
    colors[3] = 0.44;
    disk.setAttribute("color", new THREE.BufferAttribute(colors, 4));
    return disk;
  });
  const material = sharedMaterial("contactShadow", () => new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  }));
  const shadow = place(parent, new ContactShadow(geometry, material), 0, 0.007, 0);
  shadow.scale.set(width, 1, depth);
}
