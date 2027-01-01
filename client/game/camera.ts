import * as THREE from "three";
import type Input from "../input.ts";
import type { ViewportSize } from "../responsive.ts";

const NORTH_ANGLE = Math.PI / 2;
const DEFAULT_DISTANCE = 5;
const DEFAULT_HEIGHT = 5;
const MAX_TILT = THREE.MathUtils.degToRad(20);
const TILT_ZOOM = 0.12;
const ORBIT_RADIANS_PER_SECOND = 3;
const ORBIT_RADIANS_PER_PIXEL = 0.008;
const TILT_SENSITIVITY = 0.5;

export default class Camera {
  private camera: THREE.PerspectiveCamera;
  private input: Input;

  private baseDistance = DEFAULT_DISTANCE;
  private baseHeight = DEFAULT_HEIGHT;
  private tiltWeight = 1;
  private angle = 0;
  private tilt = 0;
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
    this.camera.position.z = DEFAULT_DISTANCE;
    this.camera.position.y = DEFAULT_HEIGHT;
    this.input = input;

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
    this.orbit(delta.x, -delta.y, ORBIT_RADIANS_PER_PIXEL);
  }

  private orbit(horizontal: number, vertical: number, radiansPerUnit: number) {
    this.angle += horizontal * radiansPerUnit;
    const tiltDelta = vertical * radiansPerUnit * TILT_SENSITIVITY;
    this.tilt = THREE.MathUtils.clamp(this.tilt + tiltDelta, -MAX_TILT, MAX_TILT);
  }

  update(
    target: THREE.Vector3,
    options: { distance?: number; height?: number; conversationTarget?: THREE.Vector3 } = {},
    deltaSeconds = 1 / 60,
  ) {
    const frameScale = deltaSeconds * 60;
    const smoothing = 1 - Math.pow(0.9, frameScale);

    const horizontal = (this.input.getKey("arrowleft") ? 1 : 0) - (this.input.getKey("arrowright") ? 1 : 0);
    const vertical = (this.input.getKey("arrowup") ? 1 : 0) - (this.input.getKey("arrowdown") ? 1 : 0);
    this.orbit(horizontal, vertical, ORBIT_RADIANS_PER_SECOND * deltaSeconds);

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

    // Ease layout and dialogue changes first so manual tilt and zoom respond directly.
    this.baseDistance += ((options.distance ?? DEFAULT_DISTANCE) - this.baseDistance) * smoothing;
    this.baseHeight += ((options.height ?? DEFAULT_HEIGHT) - this.baseHeight) * smoothing;
    this.tiltWeight += ((options.conversationTarget ? 0 : 1) - this.tiltWeight) * smoothing;
    const tilt = this.tilt * this.tiltWeight;
    let distance = this.baseDistance;
    let height = this.baseHeight;
    if (tilt !== 0) {
      const pitch = Math.atan2(height, distance) + tilt;
      const radius = Math.hypot(distance, height) * (1 + (tilt / MAX_TILT) * TILT_ZOOM);
      distance = radius * Math.cos(pitch);
      height = radius * Math.sin(pitch);
    }

    this.camera.position.x = this.focus.x + Math.cos(this.angle) * distance;
    this.camera.position.y = this.focus.y + height;
    this.camera.position.z = this.focus.z + Math.sin(this.angle) * distance;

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
