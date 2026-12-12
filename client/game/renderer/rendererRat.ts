import * as THREE from "three";
import TileMotion from "./tileMotion";
import Entity from "../entity/entity";
import { createModel, type ModelInstance } from "../models";
import EntityHealthBar from "../../ui/components/entityHealthBar";
import { createReactCss2dObject, type ReactCss2dObject } from "../../util/reactCss2dObject";
import EntityRenderer, { type TerrainHeightSampler } from "./renderer";

const HEALTH_BAR_Y = 0.75;
const ANIMATION_FADE_SECONDS = 0.08;
const ATTACK_ANIMATION_SECONDS = 0.32;
const ROTATION_SPEED_RADIANS_PER_SECOND = 12;

export default class RendererRat extends EntityRenderer {
  mesh: THREE.Group;
  healthBar: ReactCss2dObject<{ currentHealth: number; maxHealth: number }> | null = null;
  private readonly visualRoot: THREE.Group;
  private readonly modelInstance: ModelInstance;
  private readonly motion: TileMotion;
  private readonly getTickSeconds: () => number;
  private targetRotationY = 0;
  private attackAnimationSecondsRemaining = 0;

  constructor(
    scene: THREE.Scene,
    entity: Entity,
    terrainHeightSampler?: TerrainHeightSampler,
    getTickSeconds: () => number = () => 0.5,
  ) {
    super(scene, entity, terrainHeightSampler);
    this.getTickSeconds = getTickSeconds;

    const metadata = entity.getComponent("metadata") ?? {};
    this.mesh = new THREE.Group();
    this.mesh.userData.entityId = entity.getId();
    this.visualRoot = new THREE.Group();
    this.visualRoot.position.set(0.5, 0, 0.5);
    this.mesh.add(this.visualRoot);

    this.modelInstance = createModel("rat", { color: metadata.color });
    this.visualRoot.add(this.modelInstance.root);

    const position = entity.getComponent("position");
    this.mesh.position.set(
      position.x,
      this.sampleVisualHeight(position.x + 0.5, position.y + 0.5),
      position.y,
    );
    this.motion = new TileMotion(position.x, position.y);
    this.scene.add(this.mesh);
  }

  update(deltaSeconds: number) {
    const position = this.entity.getComponent("position");
    if (!position) {
      return;
    }

    this.motion.update(position.x, position.y, deltaSeconds, this.getTickSeconds());
    const { x, z } = this.motion;
    this.mesh.position.set(x, this.sampleVisualHeight(x + 0.5, z + 0.5), z);
    if (this.motion.moving) this.targetRotationY = this.motion.heading;
    this.updateFacing(deltaSeconds);
    if (this.attackAnimationSecondsRemaining > 0) {
      this.modelInstance.play("attack", ANIMATION_FADE_SECONDS);
      this.attackAnimationSecondsRemaining = Math.max(
        0,
        this.attackAnimationSecondsRemaining - deltaSeconds,
      );
    } else {
      this.modelInstance.play(this.motion.moving ? "run" : "idle", ANIMATION_FADE_SECONDS);
    }
    this.modelInstance.update(deltaSeconds);
    this.updateHealthBar();
  }

  getObject3D(): THREE.Object3D {
    return this.mesh;
  }

  playAttackAnimation() {
    this.attackAnimationSecondsRemaining = ATTACK_ANIMATION_SECONDS;
    this.modelInstance.play("attack", ANIMATION_FADE_SECONDS);
  }

  onRemove() {
    if (this.healthBar) {
      this.mesh.remove(this.healthBar.object);
      this.healthBar.dispose();
    }
    this.modelInstance.dispose();
    this.scene.remove(this.mesh);
  }

  private updateHealthBar() {
    const health = this.entity.getComponent("health");
    if (health) {
      if (!this.healthBar) {
        this.healthBar = createReactCss2dObject(EntityHealthBar, {
          currentHealth: health.currentHealth,
          maxHealth: health.maxHealth,
        });
        this.healthBar.object.position.set(0.5, HEALTH_BAR_Y, 0.5);
        this.mesh.add(this.healthBar.object);
      } else {
        this.healthBar.updateProps({
          currentHealth: health.currentHealth,
          maxHealth: health.maxHealth,
        });
      }
    } else if (this.healthBar) {
      this.mesh.remove(this.healthBar.object);
      this.healthBar.dispose();
      this.healthBar = null;
    }
  }

  private updateFacing(deltaSeconds: number) {
    const delta = Math.atan2(
      Math.sin(this.targetRotationY - this.visualRoot.rotation.y),
      Math.cos(this.targetRotationY - this.visualRoot.rotation.y),
    );
    const step = Math.min(Math.abs(delta), ROTATION_SPEED_RADIANS_PER_SECOND * deltaSeconds);
    this.visualRoot.rotation.y += Math.sign(delta) * step;
  }
}
