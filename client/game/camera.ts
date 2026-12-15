import * as THREE from "three";
import type Input from "../input.ts";
import type { ViewportSize } from "../responsive.ts";

const NORTH_ANGLE = Math.PI / 2;

export default class Camera {
  private camera: THREE.PerspectiveCamera;
  private input: Input;

  private distance: number;
  private renderedDistance: number;
  private angle: number;
  private height: number;
  private renderedHeight: number;
  private orbitSpeed: number;
  private heightSpeed: number;
  private dragOrbitSpeed: number;
  private dragHeightSpeed: number;
  private minHeight: number;
  private maxHeight: number;
  private cameraTarget: THREE.Vector3;
  private readonly conversationOffset = new THREE.Vector3();
  private readonly panelOffset = new THREE.Vector2();
  private readonly renderedPanelOffset = new THREE.Vector2();
  private readonly focus = new THREE.Vector3();

  constructor(input: Input, viewport: ViewportSize) {
    this.camera = new THREE.PerspectiveCamera(
      75,
      viewport.width / viewport.height,
      0.1,
      1000
    );
    this.camera.position.z = 5;
    this.camera.position.y = 5;
    this.input = input;

    this.distance = 5;
    this.renderedDistance = this.distance;
    this.angle = 0;
    this.height = 5;
    this.renderedHeight = this.height;
    this.orbitSpeed = 0.05;
    this.heightSpeed = 0.1;
    this.dragOrbitSpeed = 0.008;
    this.dragHeightSpeed = 0.012;
    this.minHeight = 2;
    this.maxHeight = 10;
    this.cameraTarget = new THREE.Vector3(0, 0, 0);
  }

  snapTo(target: THREE.Vector3) {
    this.cameraTarget.copy(target);
    this.conversationOffset.set(0, 0, 0);
  }

  getPosition(): THREE.Vector3 {
    return this.camera.position;
  }

  getInnerCamera(): THREE.PerspectiveCamera {
    return this.camera;
  }

  faceNorth() {
    this.angle = NORTH_ANGLE;
  }

  getMapRotation(): number {
    // World +X is east and +Z is south; rotate north-up terrain into camera space.
    return NORTH_ANGLE - this.angle;
  }

  // Shift the projection, keeping the same world position, scale and picking ray math.
  setPanelOffset(horizontal: number, vertical: number, immediate: boolean) {
    this.panelOffset.set(horizontal, vertical);
    if (immediate) this.updatePanelOffset(1);
  }

  private updatePanelOffset(blend: number) {
    const offset = this.renderedPanelOffset;
    offset.lerp(this.panelOffset, blend);
    if (offset.distanceToSquared(this.panelOffset) < 1e-7) offset.copy(this.panelOffset);
    if (offset.lengthSq() === 0) {
      this.camera.clearViewOffset();
      return;
    }
    const width = this.camera.aspect;
    this.camera.setViewOffset(width, 1, width * offset.x, offset.y, width, 1);
  }

  orbitByDrag(delta: { x: number; y: number }) {
    this.angle += delta.x * this.dragOrbitSpeed;
    this.height = Math.max(
      this.minHeight,
      Math.min(this.maxHeight, this.height + delta.y * this.dragHeightSpeed)
    );
  }

  update(
    target: THREE.Vector3,
    options: { distance?: number; height?: number; conversationTarget?: THREE.Vector3 } = {},
    deltaSeconds = 1 / 60,
  ) {
    const frameScale = deltaSeconds * 60;
    const smoothing = 1 - Math.pow(0.9, frameScale);
    let heightChangedByInput = false;

    if (this.input.getKey("arrowleft")) {
      this.angle += this.orbitSpeed * frameScale;
    }
    if (this.input.getKey("arrowright")) {
      this.angle -= this.orbitSpeed * frameScale;
    }

    if (this.input.getKey("arrowup")) {
      this.height = Math.min(this.height + this.heightSpeed * frameScale, this.maxHeight);
      heightChangedByInput = true;
    }
    if (this.input.getKey("arrowdown")) {
      this.height = Math.max(this.height - this.heightSpeed * frameScale, this.minHeight);
      heightChangedByInput = true;
    }

    const desiredDistance = options.distance ?? this.distance;
    const desiredHeight = options.height ?? this.height;

    // Track travel tightly, keeping gentle transitions for slopes and dialogue.
    const follow = 1 - Math.exp(-deltaSeconds / 0.04);
    this.cameraTarget.x += (target.x - this.cameraTarget.x) * follow;
    this.cameraTarget.z += (target.z - this.cameraTarget.z) * follow;
    this.cameraTarget.y += (target.y - this.cameraTarget.y) * (1 - Math.exp(-deltaSeconds / 0.09));
    if (options.conversationTarget) {
      this.focus.subVectors(options.conversationTarget, target).multiplyScalar(0.5);
      this.conversationOffset.lerp(this.focus, smoothing);
    } else {
      this.conversationOffset.multiplyScalar(1 - smoothing);
    }
    this.focus.addVectors(this.cameraTarget, this.conversationOffset);
    this.renderedDistance += (desiredDistance - this.renderedDistance) * smoothing;
    if (heightChangedByInput && options.height === undefined) {
      this.renderedHeight = desiredHeight;
    } else {
      this.renderedHeight += (desiredHeight - this.renderedHeight) * smoothing;
    }

    this.camera.position.x =
      this.focus.x + Math.cos(this.angle) * this.renderedDistance;
    this.camera.position.y = this.focus.y + this.renderedHeight;
    this.camera.position.z =
      this.focus.z + Math.sin(this.angle) * this.renderedDistance;

    this.camera.lookAt(this.focus);
    if (!this.renderedPanelOffset.equals(this.panelOffset)) {
      this.updatePanelOffset(1 - Math.exp(-deltaSeconds / 0.065));
    }
  }

  onResize(viewport: ViewportSize) {
    this.camera.aspect = viewport.width / viewport.height;
    this.updatePanelOffset(1);
  }
}
