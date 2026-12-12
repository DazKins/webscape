import * as THREE from "three";

export default class RendererMagicBolt {
  private readonly root = new THREE.Group();
  private readonly orb = new THREE.Group();
  private readonly spark = new THREE.Object3D();
  private readonly trail = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(1),
    new THREE.MeshBasicMaterial({
      color: 0x77dbff, transparent: true, opacity: 0.78,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
    9,
  );
  private readonly start: THREE.Vector3;

  constructor(parent: THREE.Object3D, start: THREE.Vector3) {
    this.start = start.clone();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.095, 0),
      new THREE.MeshStandardMaterial({
        color: 0xf2fdff,
        emissive: 0xbcefff,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      }),
    );
    this.orb.add(core);

    const aura = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.17, 0),
      new THREE.MeshBasicMaterial({
        color: 0x69cfff,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    aura.rotation.y = Math.PI / 4;
    this.orb.add(aura);
    this.trail.frustumCulled = false;
    this.trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trail.visible = false;
    this.root.add(this.orb, this.trail);

    const light = new THREE.PointLight(0x9ee8ff, 1.8, 2.5);
    this.root.add(light);
    this.root.position.copy(start);
    parent.add(this.root);
  }

  update(progress: number, target: THREE.Vector3) {
    this.pointOnArc(this.root.position, target, progress);
    this.orb.rotation.set(progress * Math.PI * 4, progress * Math.PI * 6, 0);
    // Sample the same arc at earlier phases so a frame drop never leaves a gap.
    this.trail.visible = progress > 0 && progress < 1;
    for (let i = 0; i < this.trail.count; i++) {
      const delay = (i + 1) / this.trail.count;
      const phase = Math.max(0, progress - delay * 0.16);
      this.pointOnArc(this.spark.position, target, phase);
      this.spark.position.sub(this.root.position);
      const angle = phase * 19 + i * 2.4;
      this.spark.position.x += Math.cos(angle) * delay * 0.076;
      this.spark.position.y += Math.sin(angle) * delay * 0.076;
      this.spark.scale.setScalar((0.084 - delay * 0.068) * THREE.MathUtils.smoothstep(phase, 0, 0.08));
      this.spark.rotation.set(angle, angle * 0.7, 0);
      this.spark.updateMatrix();
      this.trail.setMatrixAt(i, this.spark.matrix);
    }
    this.trail.instanceMatrix.needsUpdate = true;
  }

  private pointOnArc(position: THREE.Vector3, target: THREE.Vector3, phase: number) {
    position.lerpVectors(this.start, target, THREE.MathUtils.smoothstep(phase, 0, 1));
    position.y += Math.sin(phase * Math.PI) * 0.2;
  }

  dispose() {
    this.trail.dispose();
    this.root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) {
        return;
      }
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        material.dispose();
      }
    });
    this.root.removeFromParent();
  }
}
