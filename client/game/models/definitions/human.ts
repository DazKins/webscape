import * as THREE from "three";
import { batchParts } from "../batch";
import { box, place, cylinder, dodecahedron, sphere, sphereCap, taperedBox, torus, addContactShadow } from "../primitives";
import { humanAppearanceColors, type HairStyle } from "../humanAppearance";
import { animation, createModelInstance, joint } from "../rig";
import type { ModelFactory, ModelPose } from "../types";

const TAU = Math.PI * 2;
export const HUMAN_RUN_ANIMATION_SECONDS = 0.8;
export const HUMAN_STRIDE_TILES = 1.6;

export const HUMAN_CHOP_ANIMATION_SECONDS = 0.6;
export const HUMAN_CHOP_CONTACT_SECONDS = 0.5;
export const HUMAN_PICKUP_ANIMATION_SECONDS = 0.65;

export const createHumanModel: ModelFactory = (options = {}) => {
  const root = new THREE.Group();
  addContactShadow(root, 0.38, 0.26);
  root.name = "human";

  const hips = joint("hips", root, [0, 0.61, 0]);
  const torso = joint("torso", hips, [0, 0.08, 0]);
  const head = joint("head", torso, [0, 0.4, 0]);
  const headwear = joint("headwear", head, [0, 0.07, 0]);
  const leftShoulder = joint("leftShoulder", torso, [0.23, 0.31, 0]);
  const rightShoulder = joint("rightShoulder", torso, [-0.23, 0.31, 0]);
  const leftElbow = joint("leftElbow", leftShoulder, [0, -0.28, 0]);
  const rightElbow = joint("rightElbow", rightShoulder, [0, -0.28, 0]);
  const rightHand = joint("rightHand", rightElbow, [0, -0.25, 0]);
  const leftHand = joint("leftHand", leftElbow, [0, -0.25, 0]);
  const leftHip = joint("leftHip", hips, [0.105, -0.07, 0]);
  const rightHip = joint("rightHip", hips, [-0.105, -0.07, 0]);
  const leftKnee = joint("leftKnee", leftHip, [0, -0.26, 0]);
  const rightKnee = joint("rightKnee", rightHip, [0, -0.26, 0]);

  const leftAnkle = joint("leftAnkle", leftKnee, [0, -0.235, 0]);
  const rightAnkle = joint("rightAnkle", rightKnee, [0, -0.235, 0]);

  const appearance = options.appearance;
  const tunicColor = appearance
    ? humanAppearanceColors.tunic[appearance.tunicColor]
    : options.color ?? 0x4f8ab8;
  const tunicShadow = new THREE.Color(tunicColor).multiplyScalar(0.72);
  const tunicHighlight = new THREE.Color(tunicColor).offsetHSL(0, -0.04, 0.1);
  const skinColor = appearance
    ? humanAppearanceColors.skin[appearance.skinTone]
    : 0xe3b58e;
  const hairColor = appearance
    ? humanAppearanceColors.hair[appearance.hairColor]
    : 0x4b3327;
  const trousersColor = appearance
    ? humanAppearanceColors.trousers[appearance.trousersColor]
    : 0x34435a;
  const bootColor = appearance
    ? humanAppearanceColors.shoes[appearance.shoeColor]
    : 0x553b2d;

  const pelvis = taperedBox(0.3, 0.2, 0.33, 0.22, 0.18, tunicShadow);
  pelvis.name = "tunicSkirt";
  hips.add(pelvis);
  place(pelvis, taperedBox(0.334, 0.224, 0.336, 0.226, 0.016, tunicHighlight), 0, -0.069, 0);

  const tunic = joint("tunic", torso);

  const chest = taperedBox(0.38, 0.22, 0.3, 0.18, 0.32, tunicColor);
  chest.position.y = 0.16;
  tunic.add(chest);

  const belt = box(0.32, 0.05, 0.21, 0x543c2c);
  belt.position.y = 0.035;
  tunic.add(belt);
  const buckle = box(0.065, 0.055, 0.022, 0xc7a05a, { metalness: 0.45 });
  buckle.position.set(0, 0.035, 0.114);
  tunic.add(buckle);
  const buckleInset = box(0.033, 0.028, 0.006, 0x543c2c);
  buckleInset.position.set(0, 0.035, 0.128);
  tunic.add(buckleInset);
  const accessories = joint("accessories", tunic);
  // A cross-body strap, satchel and folded neckerchief stay under the tunic
  // visibility group so a mail shirt replaces the entire outfit cleanly.
  for (const side of [-1, 1]) {
    const strap = place(accessories, box(0.049, 0.35, 0.018, 0x663b24), 0.008, 0.184, side * 0.105);
    strap.rotation.set(side * 0.064, 0, -0.74);
    place(strap, box(0.008, 0.346, 0.021, 0xa76a36), -0.017, 0, 0);
    place(strap, box(0.056, 0.017, 0.026, 0xf1bc59), 0, 0.06, 0);
    place(accessories, box(0.026, 0.064, 0.225, 0x87512d), side * 0.098, 0.035, 0);
  }
  place(accessories, box(0.104, 0.102, 0.083, 0x693b25), -0.138, 0.006, 0.101);
  place(accessories, box(0.112, 0.056, 0.09, 0xa96131), -0.138, 0.034, 0.106);
  place(accessories, sphere(0.011, 6, 4, 0xffc055), -0.138, 0.018, 0.151);
  const scarf = place(accessories, cylinder(0.111, 0.148, 0.075, 9, 0xa43223), 0, 0.327, 0);
  scarf.scale.z = 0.84;
  scarf.rotation.z = 0.09;
  const fold = place(accessories, torus(0.103, 0.029, 5, 10, 0xdd5130), 0, 0.35, 0.008);
  fold.rotation.set(Math.PI / 2 - 0.16, 0.12, 0);
  place(accessories, taperedBox(0.165, 0.035, 0.016, 0.022, 0.087, 0xc43e24), -0.026, 0.29, 0.128).rotation.z = -0.22;
  const scarfTail = joint("scarfTail", tunic, [0.068, 0.344, -0.09]);
  const fabric = place(scarfTail, taperedBox(0.062, 0.03, 0.096, 0.018, 0.214, 0xc54326), 0, -0.107, 0);
  place(fabric, box(0.094, 0.016, 0.023, 0xf6954f), 0, -0.08, 0);
  scarfTail.rotation.set(0.46, 0, 0.23);

  const features = joint("features", head);
  const neck = cylinder(0.06, 0.07, 0.09, 8, skinColor);
  neck.position.y = -0.035;
  features.add(neck);
  const face = sphere(0.15, 10, 8, skinColor);
  face.scale.set(0.96, 1.07, 0.98);
  face.position.y = 0.105;
  features.add(face);
  const hair = new THREE.Group();
  hair.name = "hair";
  head.add(hair);
  addHair(hair, appearance?.hairStyle ?? "cropped", hairColor);
  const eyes = joint("eyes", head, [0, 0.11, 0]);
  for (const side of [-1, 1]) {
    const x = side * 0.055;
    const eye = place(eyes, sphere(0.019, 8, 5, 0x291e20), x, 0, 0.134);
    eye.scale.set(0.87, 1.26, 0.68);
    place(eyes, sphere(0.0055, 5, 4, 0xfff9df, { emissive: 0x554836 }), x - 0.004, 0.009, 0.145);
    const brow = place(head, box(0.044, 0.009, 0.01, hairColor), x, 0.151, 0.129);
    brow.rotation.set(0, side * 0.38, side * -0.11);
    const smile = place(head, box(0.024, 0.005, 0.006, 0x6e382e), side * 0.011, 0.047, 0.132);
    smile.rotation.z = side * 0.18;
    smile.rotation.y = side * 0.15;
  }
  const nose = sphere(0.028, 6, 4, skinColor);
  nose.scale.set(0.65, 0.65, 0.82);
  nose.position.set(0, 0.084, 0.142);
  features.add(nose);
  for (const side of [-1, 1]) {
    const ear = sphere(0.032, 6, 4, skinColor);
    ear.scale.set(0.5, 1, 0.7);
    ear.position.set(side * 0.141, 0.09, 0);
    features.add(ear);
  }

  addArm(leftShoulder, leftElbow, leftHand, skinColor, tunicColor);
  addArm(rightShoulder, rightElbow, rightHand, skinColor, tunicColor);
  addLeg(leftHip, leftKnee, leftAnkle, trousersColor, bootColor);
  addLeg(rightHip, rightKnee, rightAnkle, trousersColor, bootColor);

  // Batch by one palette choice at a time, never by the whole appearance.
  batchParts(accessories, "travellingGear");
  batchParts(head, `expression:${hairColor}`);
  batchParts(features, `face:${skinColor}`);
  batchParts(eyes, "eyes");
  batchParts(hair, `hair:${appearance?.hairStyle ?? "cropped"}:${hairColor}`);
  for (const arm of [leftElbow, rightElbow]) batchParts(arm, `forearm:${skinColor}`);

  const joints = {
    hips,
    eyes,
    scarfTail,
    torso,
    head,
    leftShoulder,
    rightShoulder,
    leftElbow,
    rightElbow,
    rightHand,
    leftHand,
    leftHip,
    rightHip,
    leftKnee,
    rightKnee,
    leftAnkle,
    rightAnkle,
  };

  const idle = animation("idle", 2, true, (phase): ModelPose => {
    const wave = Math.sin(phase * TAU);
    const breath = (Math.sin(phase * TAU - Math.PI / 2) + 1) * 0.5;
    return {
      eyes: { scale: [1, 1 - 0.96 * Math.exp(-((phase - 0.71) ** 2) / 0.00032), 1] },
      scarfTail: { rotation: [0.04 * wave, 0, 0.045 * breath] },
      hips: { position: [wave * 0.014, breath * 0.005, 0] },
      torso: {
        rotation: [0, wave * 0.018, wave * 0.012],
        scale: [1 + breath * 0.008, 1 + breath * 0.015, 1 + breath * 0.008],
      },
      head: { rotation: [wave * 0.037, -wave * 0.118, 0.022 * breath] },
      leftElbow: { rotation: [-0.19 + wave * 0.044, 0, 0] },
      rightElbow: { rotation: [-0.24 - wave * 0.035, 0, 0] },
      leftShoulder: { rotation: [wave * 0.05, 0, 0.115] },
      rightShoulder: { rotation: [-wave * 0.05, 0, -0.115] },
    };
  });

  const run = animation("run", HUMAN_RUN_ANIMATION_SECONDS, true, (phase): ModelPose => {
    const angle = phase * TAU;
    const stride = Math.cos(angle);
    const pump = Math.cos(angle - 0.28);
    const bounce = -0.023 - 0.047 * Math.sin(angle) ** 2;
    return {
      hips: { position: [0.015 * stride, bounce, 0] },
      torso: { rotation: [0.21, -stride * 0.155, -pump * 0.04] },
      head: { rotation: [-0.163 + Math.sin(2 * angle) * 0.043, stride * 0.12, pump * 0.025] },
      scarfTail: { rotation: [0.92 + 0.18 * Math.sin(angle * 2 - 0.65), pump * 0.21, 0.12 * stride] },
      leftShoulder: { rotation: [0.04 - pump * 0.81, 0.11, 0.16] },
      rightShoulder: { rotation: [0.04 + pump * 0.81, -0.11, -0.16] },
      leftElbow: { rotation: [-0.97 - stride * 0.32, 0, 0] },
      rightElbow: { rotation: [-0.97 + stride * 0.32, 0, 0] },
      ...strideLegPose("left", phase, bounce),
      ...strideLegPose("right", phase + 0.5, bounce),
    };
  });

  const pickup = animation("pickup", HUMAN_PICKUP_ANIMATION_SECONDS, false, (phase): ModelPose => {
    const bend = THREE.MathUtils.smoothstep(phase, 0, 0.4)
      * (1 - THREE.MathUtils.smoothstep(phase, 0.55, 1));
    const legBend = bend;
    return {
      hips: { position: [0, -0.52 * (1 - Math.cos(legBend)), 0] },
      leftHip: { rotation: [-legBend, 0, 0] },
      rightHip: { rotation: [-legBend, 0, 0] },
      leftKnee: { rotation: [2 * legBend, 0, 0] },
      rightKnee: { rotation: [2 * legBend, 0, 0] },
      leftAnkle: { rotation: [-legBend, 0, 0] },
      rightAnkle: { rotation: [-legBend, 0, 0] },
      torso: { rotation: [1.05 * bend, 0.22 * bend, -0.08 * bend] },
      head: { rotation: [0.15 * bend, 0, 0] },
      rightShoulder: { rotation: [-0.85 * bend, 0, -0.12 * bend] },
      rightElbow: { rotation: [-0.15 * bend, 0, 0] },
      leftShoulder: { rotation: [0.12 * bend, 0, 0.54 * bend] },
      scarfTail: { rotation: [-0.36 * bend, 0, 0] },
    };
  });

  const attack = animation("attack", 0.38, false, (phase): ModelPose => {
    const windUp = THREE.MathUtils.smoothstep(phase, 0, 0.28);
    const strike = THREE.MathUtils.smoothstep(phase, 0.28, 0.58);
    const recover = THREE.MathUtils.smoothstep(phase, 0.58, 1);
    const shoulderSwing = -1.9 * windUp + 0.9 * strike + recover;
    const elbowBend = THREE.MathUtils.lerp(0, -0.65, windUp)
      + THREE.MathUtils.lerp(0, 0.5, strike)
      + THREE.MathUtils.lerp(0, 0.15, recover);
    const torsoTwist = THREE.MathUtils.lerp(0, 0.22, windUp)
      + THREE.MathUtils.lerp(0, -0.42, strike)
      + THREE.MathUtils.lerp(0, 0.2, recover);
    const followThrough = strike * (1 - recover);
    return {
      hips: { rotation: [0, -torsoTwist * 0.25, 0] },
      torso: { rotation: [0.15 * followThrough, torsoTwist * 1.34, -0.064 * followThrough] },
      scarfTail: { rotation: [followThrough * 0.46, -torsoTwist, 0] },
      head: { rotation: [-0.083 * followThrough, -torsoTwist * 0.71, 0] },
      rightShoulder: { rotation: [shoulderSwing, 0, 0.12 * (windUp - recover)] },
      rightElbow: { rotation: [elbowBend, 0, 0] },
      rightHand: { rotation: [-0.25 * windUp + 1.35 * strike - 1.1 * recover, 0, 0] },
      leftShoulder: { rotation: [-0.12 * followThrough, 0, -0.04 * followThrough] },
    };
  });

  const cast = animation("cast", 1.5, false, (phase): ModelPose => {
    const gather = THREE.MathUtils.smoothstep(phase, 0, 0.45);
    const release = THREE.MathUtils.smoothstep(phase, 0.45, 2 / 3);
    const recover = THREE.MathUtils.smoothstep(phase, 2 / 3, 1);
    const charge = gather * (1 - release);
    const surge = release * (1 - recover);
    const intensity = charge + surge;
    return {
      ...staffArmPose(0.25 - 0.095 * charge + 0.204 * surge, 0.24 * charge + 0.074 * surge),
      head: { rotation: [-0.14 * charge + 0.095 * surge, -0.13 * charge, 0] },
      scarfTail: { rotation: [0.68 * surge, 0.36 * charge, 0] },
      leftShoulder: { rotation: [-0.62 * charge - 1.38 * surge, -0.12 * intensity, 0.46 * charge] },
      leftElbow: { rotation: [-1.22 * charge - 0.16 * surge, 0, 0] },
      leftHand: { rotation: [0.15 * intensity, 0, -0.2 * intensity] },
    };
  });

  const shoot = animation("shoot", 1.5, false, (phase): ModelPose => {
    const draw = THREE.MathUtils.smoothstep(phase, 0, 2 / 3);
    const recover = THREE.MathUtils.smoothstep(phase, 2 / 3, 1);
    const aim = draw * (1 - recover);
    return {
      hips: { rotation: [0, -0.08 * aim, 0] },
      scarfTail: { rotation: [0.27 * aim, 0, -0.17 * aim] },
      torso: { rotation: [-0.04 * aim, -0.2 * aim, 0] },
      head: { rotation: [0.03 * aim, 0.15 * aim, 0] },
      leftShoulder: { rotation: [-1.42 * aim, -0.08 * aim, -0.08 * aim] },
      leftElbow: { rotation: [-0.12 * aim, 0, 0] },
      leftHand: { rotation: [2.1 + (1.54 - 2.1) * aim, 0, -0.12 * aim] },
      rightShoulder: { rotation: [-1.08 * aim, 0.55 * aim, 0.18 * aim] },
      rightElbow: { rotation: [-1.15 * aim, 0, 0] },
      rightHand: { rotation: [0, 0, 0.25 * aim] },
    };
  });

  const chop = animation("chop", HUMAN_CHOP_ANIMATION_SECONDS, false, (phase): ModelPose => {
    const windUpEnd = 0.3;
    const sideEnd = 0.48;
    const hitEnd = HUMAN_CHOP_CONTACT_SECONDS / HUMAN_CHOP_ANIMATION_SECONDS;
    const down = new THREE.Vector3(0, -1, 0);
    const windUpDirection = new THREE.Vector3(
      -Math.cos(THREE.MathUtils.degToRad(10)) / Math.sqrt(2),
      Math.sin(THREE.MathUtils.degToRad(10)),
      -Math.cos(THREE.MathUtils.degToRad(10)) / Math.sqrt(2),
    );
    const sideDirection = new THREE.Vector3(-1, 0, 0);
    const hitDirection = new THREE.Vector3(
      0,
      -Math.sin(THREE.MathUtils.degToRad(15)),
      Math.cos(THREE.MathUtils.degToRad(15)),
    );

    let armDirection: THREE.Vector3;
    if (phase <= windUpEnd) {
      const progress = THREE.MathUtils.smoothstep(phase, 0, windUpEnd);
      armDirection = down.clone().lerp(windUpDirection, progress).normalize();
    } else if (phase <= sideEnd) {
      const progress = THREE.MathUtils.smoothstep(phase, windUpEnd, sideEnd);
      armDirection = windUpDirection.clone().lerp(sideDirection, progress).normalize();
    } else if (phase <= hitEnd) {
      const progress = THREE.MathUtils.smoothstep(phase, sideEnd, hitEnd);
      armDirection = sideDirection.clone().lerp(hitDirection, progress).normalize();
    } else {
      const progress = THREE.MathUtils.smoothstep(phase, hitEnd, 1);
      armDirection = hitDirection.clone().lerp(down, progress).normalize();
    }

    const shoulderRotation = new THREE.Quaternion().setFromUnitVectors(down, armDirection);
    const shoulderEuler = new THREE.Euler().setFromQuaternion(shoulderRotation, "XYZ");
    const idleHandRotation = new THREE.Quaternion();
    const axeHalfTurn = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, -Math.sin(0.08), Math.cos(0.08)),
      Math.PI,
    );
    const windUpHandRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(60), 0, 0),
    ).multiply(axeHalfTurn);
    const hitHandRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        THREE.MathUtils.degToRad(-105),
        Math.PI / 2 - 0.08,
        Math.PI / 2,
      ),
    ).multiply(axeHalfTurn);
    let handRotation: THREE.Quaternion;
    if (phase <= windUpEnd) {
      const progress = THREE.MathUtils.smoothstep(phase, 0, windUpEnd);
      handRotation = new THREE.Quaternion().slerpQuaternions(
        idleHandRotation,
        windUpHandRotation,
        progress,
      );
    } else if (phase <= hitEnd) {
      const progress = THREE.MathUtils.smoothstep(phase, windUpEnd, hitEnd);
      handRotation = new THREE.Quaternion().slerpQuaternions(
        windUpHandRotation,
        hitHandRotation,
        progress,
      );
    } else {
      const progress = THREE.MathUtils.smoothstep(phase, hitEnd, 1);
      handRotation = new THREE.Quaternion().slerpQuaternions(
        hitHandRotation,
        idleHandRotation,
        progress,
      );
    }
    const handEuler = new THREE.Euler().setFromQuaternion(handRotation, "XYZ");
    const effort = Math.sin(phase * Math.PI) ** 2;
    return {
      torso: { rotation: [0.09 * effort, 0.21 * effort, 0] },
      scarfTail: { rotation: [0.36 * effort, -0.5 * effort, 0] },
      head: { rotation: [-0.025 * effort, -0.04 * effort, 0] },
      leftShoulder: { rotation: [-0.18 * effort, 0, -0.12 * effort] },
      leftElbow: { rotation: [-0.3 * effort, 0, 0] },
      rightShoulder: { rotation: [shoulderEuler.x, shoulderEuler.y, shoulderEuler.z] },
      rightHand: { rotation: [handEuler.x, handEuler.y, handEuler.z] },
    };
  });

  const fishWait = animation("fishWait", 3.2, true, (phase): ModelPose => {
    const wave = Math.sin(phase * Math.PI * 2);
    return {
      hips: { position: [0.012 * wave, wave * 0.003, 0] },
      scarfTail: { rotation: [0.09 * wave, 0, wave * 0.16] },
      torso: { rotation: [0.025 + wave * 0.006, -0.025 + wave * 0.004, 0] },
      head: { rotation: [0.145 + wave * 0.036, wave * 0.049, 0] },
      rightShoulder: { rotation: [-0.84 + wave * 0.018, 0.08, 0.16] },
      rightElbow: { rotation: [-0.7 + wave * 0.015, 0, 0] },
      rightHand: { rotation: [0.65 + wave * 0.025, 0, wave * 0.018] },
      leftShoulder: { rotation: [-0.32 - wave * 0.012, 0, -0.16] },
      leftElbow: { rotation: [-0.44 + wave * 0.012, 0, 0] },
    };
  });

  const fishAction = animation("fishAction", 0.5, false, (phase): ModelPose => {
    const pull = THREE.MathUtils.smoothstep(phase, 0, 0.29) * (1 - THREE.MathUtils.smoothstep(phase, 0.32, 1));
    const recover = Math.sin(Math.min(1, phase * 1.35) * Math.PI);
    return {
      hips: { rotation: [-0.08 * pull, 0, 0] },
      scarfTail: { rotation: [0.39 * recover, 0.27 * pull, 0] },
      torso: { rotation: [0.025 - 0.22 * pull, -0.025 - 0.08 * pull, 0.06 * pull] },
      head: { rotation: [0.145 + 0.12 * pull, 0, 0] },
      rightShoulder: { rotation: [-0.84 - 0.72 * pull, 0.08, 0.16] },
      rightElbow: { rotation: [-0.7 - 0.35 * recover, 0, 0] },
      rightHand: { rotation: [0.65 - 0.65 * pull, 0, 0.22 * pull] },
      leftShoulder: { rotation: [-0.32 - 0.28 * pull, 0, -0.16] },
      leftElbow: { rotation: [-0.44 - 0.2 * pull, 0, 0] },
    };
  });

  const bowIdle = animation("bowIdle", 2, true, (phase) => ({
    ...idle.sample(phase),
    leftHand: { rotation: [2.1, 0, 0] },
  }));
  const bowRun = animation("bowRun", HUMAN_RUN_ANIMATION_SECONDS, true, (phase) => ({
    ...run.sample(phase),
    leftShoulder: { rotation: [0, 0, -0.08] },
    leftElbow: { rotation: [-0.12, 0, 0] },
    leftHand: { rotation: [2.22, 0, 0] },
  }));
  const staffIdle = animation("staffIdle", 2, true, (phase) => ({
    ...idle.sample(phase), ...staffArmPose(0.25, 0),
  }));
  const staffRun = animation("staffRun", HUMAN_RUN_ANIMATION_SECONDS, true, (phase) => {
    // Lift the planted tip before the grip passes the body, keeping the
    // stride compact. The wrist cancels the arm's rotation throughout.
    const plantedUntil = 0.3;
    const planted = phase < plantedUntil;
    const swing = (phase - plantedUntil) / (1 - plantedUntil);
    const z = planted ? THREE.MathUtils.lerp(0.3, 0.1, THREE.MathUtils.smoothstep(phase, 0, plantedUntil))
      : THREE.MathUtils.lerp(0.1, 0.3, THREE.MathUtils.smoothstep(swing, 0, 1));
    const lift = planted ? 0 : Math.sin(swing * Math.PI) ** 2 * 0.06;
    const stridePose = run.sample(phase);
    return { ...stridePose, ...staffArmPose(z, lift, stridePose.hips.position?.[1] ?? 0) };
  });

  const instance = createModelInstance(root, joints, [
    idle,
    run,
    bowIdle,
    bowRun,
    staffIdle,
    staffRun,
    attack,
    pickup,
    cast,
    shoot,
    chop,
    fishWait,
    fishAction,
  ], {
    ...joints,
    headwear,
  });
  instance.play("idle");
  return instance;
};

function addHair(
  head: THREE.Group,
  style: HairStyle,
  color: THREE.ColorRepresentation,
) {
  const shade = new THREE.Color(color).multiplyScalar(0.69);
  const highlight = new THREE.Color(color).multiplyScalar(1.32);
  const back = place(head, sphere(0.158, 10, 6, shade), 0, 0.145, -0.04);
  back.scale.set(0.94, 0.9, 0.82);
  if (style !== "curls") {
    for (let i = -2; i <= 2; i++) {
      const lock = place(head, dodecahedron(0.068, i % 2 ? color : highlight),
        i * 0.052, 0.229 - Math.abs(i) * 0.014, 0.084 - i * i * 0.013);
      lock.scale.set(0.69, 1.07, 0.84);
      lock.rotation.z = style === "swept" ? -0.84 : -0.32 + i * 0.11;
    }
    for (const side of [-1, 1]) {
      const lock = place(head, taperedBox(0.041, 0.089, 0.019, 0.024, 0.116, color), side * 0.128, 0.155, 0.042);
      lock.rotation.z = side * 0.04;
    }
  }
  switch (style) {
    case "cropped": {
      const cap = sphereCap(0.156, 10, 4, Math.PI * 0.385, color);
      cap.scale.set(0.96, 1.08, 0.98);
      cap.position.set(0, 0.122, -0.004);
      head.add(cap);
      break;
    }
    case "swept": {
      const cap = sphereCap(0.158, 10, 4, Math.PI * 0.4, color);
      cap.scale.set(0.98, 1.06, 1);
      cap.position.set(0, 0.124, -0.006);
      head.add(cap);

      const fringe = taperedBox(0.16, 0.055, 0.055, 0.045, 0.075, color);
      fringe.position.set(0.028, 0.19, 0.124);
      fringe.rotation.z = -0.34;
      fringe.rotation.x = -0.12;
      head.add(fringe);
      break;
    }
    case "bob": {
      const cap = sphereCap(0.16, 10, 4, Math.PI * 0.402, color);
      cap.scale.set(1, 1.04, 1);
      cap.position.set(0, 0.122, -0.008);
      head.add(cap);
      for (const side of [-1, 1]) {
        const sideLock = taperedBox(0.045, 0.105, 0.035, 0.08, 0.19, color);
        sideLock.position.set(side * 0.137, 0.055, -0.012);
        sideLock.rotation.z = side * -0.035;
        head.add(sideLock);
      }
      const back = taperedBox(0.22, 0.045, 0.18, 0.035, 0.16, color);
      back.position.set(0, 0.065, -0.132);
      head.add(back);
      break;
    }
    case "curls": {
      const curlPositions: ReadonlyArray<readonly [number, number, number]> = [
        [-0.085, 0.216, 0.075], [0.01, 0.239, 0.083], [0.095, 0.208, 0.063],
        [-0.09, 0.22, -0.035], [0, 0.245, -0.04], [0.09, 0.22, -0.035],
        [-0.13, 0.15, -0.045], [-0.05, 0.17, -0.105], [0.05, 0.17, -0.105],
        [0.13, 0.15, -0.045], [-0.135, 0.075, -0.035], [0.135, 0.075, -0.035],
      ];
      for (const [x, y, z] of curlPositions) {
        const curl = dodecahedron(0.068, color);
        curl.position.set(x, y, z);
        curl.scale.y = 0.9;
        head.add(curl);
      }
      break;
    }
  }
}

function addArm(
  shoulder: THREE.Group,
  elbow: THREE.Group,
  wrist: THREE.Group,
  skinColor: THREE.ColorRepresentation,
  tunicColor: THREE.ColorRepresentation,
) {
  const sleeve = cylinder(0.07, 0.065, 0.16, 7, tunicColor);
  sleeve.name = shoulder.name === "leftShoulder" ? "leftSleeve" : "rightSleeve";
  sleeve.position.y = -0.08;
  shoulder.add(sleeve);
  const trim = new THREE.Color(tunicColor).multiplyScalar(1.5);
  place(sleeve, sphere(0.073, 8, 5, tunicColor), 0, 0.067, 0).scale.y = 0.62;
  place(sleeve, cylinder(0.072, 0.073, 0.036, 8, trim), 0, -0.069, 0);
  place(elbow, cylinder(0.055, 0.05, 0.114, 8, 0x653c28), 0, -0.159, 0);
  for (const y of [-0.113, -0.2]) place(elbow, cylinder(0.057, 0.055, 0.017, 8, 0xbf8041), 0, y, 0);
  place(wrist, sphere(0.026, 6, 4, skinColor), shoulder.name === "leftShoulder" ? -0.034 : 0.034, 0.005, 0.034);
  const upperArm = cylinder(0.057, 0.052, 0.14, 7, skinColor);
  upperArm.position.y = -0.22;
  shoulder.add(upperArm);
  const forearm = cylinder(0.052, 0.045, 0.23, 7, skinColor);
  forearm.position.y = -0.115;
  elbow.add(forearm);
  place(elbow, sphere(0.053, 7, 5, skinColor), 0, 0, 0);
  const hand = sphere(0.058, 7, 5, skinColor);
  wrist.add(hand);
}

// Solve a two-segment arm in the character's vertical forward plane. The
// staff grip is 0.78 units above its tip, so a zero lift places it on the floor.
function staffArmPose(z: number, lift: number, bounce = 0): ModelPose {
  const y = 0.78 + lift - 1.0 - bounce;
  const upper = 0.28;
  const lower = 0.25;
  const elbow = -Math.acos(THREE.MathUtils.clamp(
    (y * y + z * z - upper * upper - lower * lower) / (2 * upper * lower), -1, 1,
  ));
  const shoulder = Math.atan2(-z, -y)
    - Math.atan2(lower * Math.sin(elbow), upper + lower * Math.cos(elbow));
  return {
    hips: { position: [0, bounce, 0], rotation: [0, 0, 0] },
    torso: { rotation: [0, 0, 0] },
    rightShoulder: { rotation: [shoulder, 0, 0] },
    rightElbow: { rotation: [elbow, 0, 0] },
    rightHand: { rotation: [-shoulder - elbow, 0, 0] },
  };
}

function addLeg(
  hip: THREE.Group,
  knee: THREE.Group,
  ankle: THREE.Group,
  trousersColor: THREE.ColorRepresentation,
  bootColor: THREE.ColorRepresentation,
) {
  const side = hip.name === "leftHip" ? "left" : "right";
  const thigh = cylinder(0.078, 0.066, 0.25, 7, trousersColor);
  thigh.name = `${side}Trousers`;
  thigh.position.y = -0.125;
  hip.add(thigh);
  const shin = cylinder(0.063, 0.055, 0.22, 7, bootColor);
  shin.name = `${side}Shin`;
  shin.position.y = -0.11;
  knee.add(shin);
  place(shin, sphere(0.064, 7, 5, bootColor), 0, 0.113, 0);
  const foot = box(0.12, 0.08, 0.2, bootColor);
  foot.name = `${side}Foot`;
  foot.position.set(0, 0, 0.04);
  ankle.add(foot);
  place(foot, box(0.132, 0.022, 0.213, 0x332321), 0, -0.032, 0);
  place(foot, box(0.126, 0.058, 0.09, new THREE.Color(bootColor).multiplyScalar(1.55)), 0, 0.008, 0.061);
  place(shin, cylinder(0.064, 0.061, 0.029, 8, 0x975832), 0, -0.056, 0);
  place(shin, box(0.039, 0.032, 0.012, 0xdca449), 0, -0.055, 0.061);
  const cuff = cylinder(0.066, 0.065, 0.045, 7, bootColor);
  cuff.name = `${side}Cuff`;
  cuff.position.y = -0.025;
  knee.add(cuff);
}

// Swing feet clear the ground; stance feet stay level while travelling backward.
function strideLegPose(side: "left" | "right", phase: number, bounce: number): ModelPose {
  // Contact is centred on phase 0.75. During stance, cancel the body's
  // forward travel. The cubic swing matches that velocity at both ends.
  const halfStance = 0.11;
  const step = HUMAN_STRIDE_TILES * halfStance;
  const offset = (phase + 0.75) % 1 - 0.5;
  const t = ((phase + 0.25 - halfStance) % 1) / (1 - 2 * halfStance);
  const swing = t < 1;
  const z = swing
    ? (2 * t - 1) * (step + (HUMAN_STRIDE_TILES + 2 * step) * t * (1 - t))
    : -HUMAN_STRIDE_TILES * offset;
  const arc = swing ? Math.sin(t * Math.PI) ** 2 : 0;
  const lead = Math.sin(t * TAU);
  const lift = arc * (0.18 + 0.045 * lead);
  const roll = arc * (0.25 + 0.33 * lead);

  // Ease into full extension. Raise the ankle slightly as the leg reaches
  // its limit, preserving forward motion without snapping the knee straight.
  const upper = 0.26;
  const lower = 0.235;
  const desired = Math.hypot(0.045 + lift - (0.54 + bounce), z);
  const maxReach = upper + lower - 0.015;
  const softZone = 0.04;
  const excess = desired - (maxReach - softZone);
  const reach = excess > 0 ? maxReach - softZone * Math.exp(-excess / softZone) : desired;
  const y = -Math.sqrt(reach * reach - z * z);
  const knee = Math.acos(THREE.MathUtils.clamp(
    (y * y + z * z - upper * upper - lower * lower) / (2 * upper * lower), -1, 1,
  ));
  const hip = Math.atan2(-z, -y)
    - Math.atan2(lower * Math.sin(knee), upper + lower * Math.cos(knee));
  return {
    [`${side}Hip`]: { rotation: [hip, 0, 0] },
    [`${side}Knee`]: { rotation: [knee, 0, 0] },
    [`${side}Ankle`]: { rotation: [-hip - knee + roll, 0, 0] },
  };
}
