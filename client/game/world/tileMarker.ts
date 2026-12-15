import * as THREE from "three";
import { createTileHighlightGeometry, type TerrainHeightGrid } from "./terrainHeight";

type Tile = { x: number; y: number };
const PULSE_SECONDS = 0.34;

// Both marks follow the same triangulated surface as the terrain. Animate the
// ink in tile coordinates so the expanding ring stays on the ground on slopes.
function markerMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { pulse: { value: -1 } },
    vertexShader: `
      varying vec2 tile;
      void main() {
        tile = uv - .5;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float pulse;
      varying vec2 tile;
      float inside(float d) {
        float aa = max(.001, .6 * fwidth(d));
        return 1. - smoothstep(-aa, aa, d);
      }
      void main() {
        vec2 p = abs(tile);
        float diamond = p.x + p.y;
        vec3 gold = vec3(1., .68, .23);
        vec3 ivory = vec3(1., .91, .58);
        if (pulse < 0.) {
          // A faint wash with a fine rim and four brighter clipped corners.
          float edge = max(max(p.x, p.y) - .45, (diamond - .81) * .707);
          float corner = smoothstep(.19, .25, min(p.x, p.y));
          float rim = inside(abs(edge) - mix(.009, .025, corner));
          float pip = inside(diamond - .065);
          float alpha = .095 * inside(edge) + rim * (.24 + .48 * corner) + .62 * pip;
          gl_FragColor = vec4(mix(gold, ivory, max(corner * rim, pip)), alpha);
        } else {
          float pop = 1. - (1. - pulse) * (1. - pulse);
          float radius = mix(.09, .46, pop);
          float ring = inside(abs(length(p) - radius) - mix(.045, .012, pop));
          float spark = inside(diamond - .14 * (1. - pop));
          float fade = 1. - smoothstep(.12, 1., pulse);
          gl_FragColor = vec4(mix(ivory, gold, pop), max(spark, ring) * fade);
        }
        #include <colorspace_fragment>
      }`,
  });
}

export default class TileMarker {
  readonly mesh = new THREE.Mesh(new THREE.BufferGeometry(), markerMaterial());
  tile?: Tile;

  constructor(scene: THREE.Scene, private readonly kind: "hover" | "click") {
    this.mesh.renderOrder = kind === "click" ? 3 : 2;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  restartPulse() {
    if (this.kind === "click") this.mesh.material.uniforms.pulse.value = 0;
  }

  show(tile: Tile, grid: TerrainHeightGrid, origin: Tile) {
    this.restartPulse();
    this.mesh.geometry.dispose();
    this.mesh.geometry = createTileHighlightGeometry(grid, tile.x - origin.x, tile.y - origin.y);
    this.mesh.position.set(origin.x, 0, origin.y);
    this.mesh.visible = true;
    this.tile = tile;
  }

  update(deltaSeconds: number) {
    if (!this.tile || this.kind !== "click") return;
    const pulse = this.mesh.material.uniforms.pulse;
    pulse.value += deltaSeconds / PULSE_SECONDS;
    if (pulse.value >= 1) this.hide();
  }

  hide() {
    this.mesh.visible = false;
    this.tile = undefined;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
