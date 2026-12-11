import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createBrassKalash,
  createDiya,
  createLeafBoatDiya,
  createLotus,
  createThekua,
  getSharedAssets,
  LotusHandle,
} from './sharedMaterials';

export interface Scene6UshaParanaModule extends SceneModule {
  spawnFloatingDiya(cameraPos: THREE.Vector3, lookDir: THREE.Vector3): number;
  getFloatingDiyaCount(): number;
}

interface UserFloatingDiya {
  group: THREE.Group;
  driftDir: THREE.Vector3;
  speed: number;
  age: number;
  phase: number;
  targetScale: number;
  lateralAxis: THREE.Vector3;
  basePos: THREE.Vector3;
}

const MAX_ACTIVE_USER_DIYAS = 40;

/**
 * Scene 6 — Day 4: Usha Arghya & Parana (The Rising Sun)
 * Radiant golden dawn lotus sanctuary floating over liquid-gold water:
 * grand blooming centerpiece lotus with brass Arghya vessel & Parana bowl,
 * 8 surrounding blooming water lotuses, rising curtains of luminous golden
 * sunrise motes, plus the Interactive Deepdaan Floating Diya Manager.
 */
export function createScene6UshaParana(): Scene6UshaParanaModule {
  const anchor = SCENE_ANCHORS[6];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);

  // -------------------------------------------------------------------------
  // Radiant Golden Dawn Grand Centerpiece Lotus Sanctuary
  // -------------------------------------------------------------------------
  const sanctuaryFloat = new THREE.Group();
  sanctuaryFloat.position.y = 0.2;
  group.add(sanctuaryFloat);

  // Grand centerpiece lotus that smoothly blooms open as user approaches Scene 6
  const grandLotus = createLotus(2.35, 0xffc096, true);
  grandLotus.setOpenness(0.25);
  sanctuaryFloat.add(grandLotus.group);

  // Ornate gleaming brass dawn pedestal inside the grand lotus
  const dawnDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.82, 0.14, 32),
    assets.brassMat
  );
  dawnDisc.position.y = 0.36;
  sanctuaryFloat.add(dawnDisc);

  // Gleaming Brass Arghya Kalash Vessel (left-center of lotus heart)
  const arghyaKalash = createBrassKalash(1.12);
  arghyaKalash.position.set(-0.34, 0.42, -0.08);
  sanctuaryFloat.add(arghyaKalash);

  // Terracotta Parana Bowl holding Fresh Ginger & Thekua Prasad (right-center)
  const paranaGroup = new THREE.Group();
  paranaGroup.position.set(0.46, 0.43, 0.24);
  sanctuaryFloat.add(paranaGroup);

  const paranaBowlPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.32, 0.14),
    new THREE.Vector2(0.35, 0.24),
    new THREE.Vector2(0.31, 0.26),
    new THREE.Vector2(0.22, 0.07),
  ];
  const paranaBowl = new THREE.Mesh(
    new THREE.LatheGeometry(paranaBowlPts, 24),
    assets.terracottaMat
  );
  paranaGroup.add(paranaBowl);

  // Fresh ginger root (Adrak) for breaking the 36-hour fast (Parana)
  const gingerMat = new THREE.MeshStandardMaterial({
    color: 0xd4a664,
    roughness: 0.72,
    metalness: 0.02,
  });
  const ginger1 = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), gingerMat);
  ginger1.scale.set(1.4, 0.85, 0.9);
  ginger1.position.set(-0.08, 0.24, 0.04);
  const ginger2 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), gingerMat);
  ginger2.position.set(0.06, 0.26, 0.09);
  paranaGroup.add(ginger1, ginger2);

  // Sacred golden Thekua prasad nestled inside the Parana bowl
  const prasadThekua = createThekua(0.76);
  prasadThekua.position.set(0.06, 0.26, -0.06);
  prasadThekua.rotation.set(0.22, 0.5, 0.14);
  paranaGroup.add(prasadThekua);

  // Dawn celebratory Diya glowing at the front of the sanctuary pedestal
  const dawnDiya = createDiya(0.82, false);
  dawnDiya.group.position.set(0.04, 0.43, 0.62);
  sanctuaryFloat.add(dawnDiya.group);

  // Warm radiant sunrise PointLight + golden dawn aura sprite behind the grand lotus
  const dawnLight = new THREE.PointLight(0xffd27d, 4.2, 20, 1.4);
  dawnLight.position.set(0, 2.8, 1.2);
  group.add(dawnLight);

  const dawnHaloMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xffd275,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dawnHalo = new THREE.Sprite(dawnHaloMat);
  dawnHalo.position.set(0, 1.9, -1.6);
  dawnHalo.scale.set(8.5, 8.5, 1);
  group.add(dawnHalo);

  // -------------------------------------------------------------------------
  // 8 Surrounding Blooming Water Lotuses Floating on Liquid-Gold Ripples
  // -------------------------------------------------------------------------
  const lotusPalette = [0xffb4c8, 0xffd29e, 0xffe4b8, 0xffa8b8];
  const outerLotuses: Array<{
    handle: LotusHandle;
    radius: number;
    angle: number;
    phase: number;
  }> = [];

  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const radius = 3.55 + (i % 2) * 0.72;
    const scale = 0.78 + (i % 3) * 0.14;
    const handle = createLotus(scale, lotusPalette[i % lotusPalette.length], true);
    handle.setOpenness(0.3);
    handle.group.position.set(Math.cos(angle) * radius, 0.05, Math.sin(angle) * radius);
    group.add(handle.group);
    outerLotuses.push({ handle, radius, angle, phase: i * 0.82 });
  }

  // -------------------------------------------------------------------------
  // Rising Curtains of Luminous Golden Sunrise Motes Ascending Heavenward
  // -------------------------------------------------------------------------
  const moteCount = 128;
  const motePos = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 4); // [x, z, speed, phase]
  for (let i = 0; i < moteCount; i++) {
    const a = (i / moteCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const r = 1.2 + Math.random() * 5.6;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = Math.random() * 7.8;

    motePos[i * 3] = x;
    motePos[i * 3 + 1] = y;
    motePos[i * 3 + 2] = z;

    moteSeeds[i * 4] = x;
    moteSeeds[i * 4 + 1] = z;
    moteSeeds[i * 4 + 2] = 0.42 + Math.random() * 0.58;
    moteSeeds[i * 4 + 3] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe99c,
    size: 0.28,
    transparent: true,
    opacity: 0.86,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sunriseCurtain = new THREE.Points(moteGeo, moteMat);
  group.add(sunriseCurtain);

  // -------------------------------------------------------------------------
  // Interactive Deepdaan Floating Diya Manager (World-Space Layer)
  // -------------------------------------------------------------------------
  // Offset by negative dioramaPos so children sit directly in exact world coordinates
  // regardless of where the user triggers "Float a Diya" along the sacred river.
  const deepdaanWorldGroup = new THREE.Group();
  deepdaanWorldGroup.position.set(
    -anchor.dioramaPos[0],
    -anchor.dioramaPos[1],
    -anchor.dioramaPos[2]
  );
  group.add(deepdaanWorldGroup);

  const activeUserDiyas: UserFloatingDiya[] = [];
  let totalSpawnedCount = 0;
  let recycleCursor = 0;
  const UP = new THREE.Vector3(0, 1, 0);

  const spawnFloatingDiya = (cameraPos: THREE.Vector3, lookDir: THREE.Vector3): number => {
    totalSpawnedCount += 1;

    // Horizontal forward direction toward the river horizon / Sun
    const flatDir = new THREE.Vector3(lookDir.x, 0, lookDir.z);
    if (flatDir.lengthSq() < 0.0001) {
      flatDir.set(0, 0, -1);
    } else {
      flatDir.normalize();
    }
    const right = new THREE.Vector3().crossVectors(flatDir, UP).normalize();

    const forwardDist = 5.8 + Math.random() * 2.4;
    const lateralScatter = (Math.random() - 0.5) * 2.6;
    const spawnPos = new THREE.Vector3(
      cameraPos.x + flatDir.x * forwardDist + right.x * lateralScatter,
      0.04,
      cameraPos.z + flatDir.z * forwardDist + right.z * lateralScatter
    );

    // Gentle drift heading biased forward toward the Sun (-Z)
    const driftDir = flatDir
      .clone()
      .lerp(new THREE.Vector3(0, 0, -1), 0.55)
      .normalize();

    const targetScale = 0.88 + Math.random() * 0.22;
    const speed = 0.52 + Math.random() * 0.34;
    const phase = Math.random() * Math.PI * 2;
    const yaw = Math.atan2(driftDir.x, driftDir.z);

    if (activeUserDiyas.length < MAX_ACTIVE_USER_DIYAS) {
      const boat = createLeafBoatDiya(1.0);
      boat.group.position.copy(spawnPos);
      boat.group.rotation.y = yaw;
      boat.group.scale.setScalar(0.01);
      deepdaanWorldGroup.add(boat.group);

      activeUserDiyas.push({
        group: boat.group,
        driftDir,
        speed,
        age: 0,
        phase,
        targetScale,
        lateralAxis: right.clone(),
        basePos: spawnPos.clone(),
      });
    } else {
      // Gracefully recycle the oldest user-spawned diya to keep GPU budget bounded
      const recycled = activeUserDiyas[recycleCursor % MAX_ACTIVE_USER_DIYAS];
      recycleCursor = (recycleCursor + 1) % MAX_ACTIVE_USER_DIYAS;

      recycled.basePos.copy(spawnPos);
      recycled.driftDir.copy(driftDir);
      recycled.lateralAxis.copy(right);
      recycled.speed = speed;
      recycled.age = 0;
      recycled.phase = phase;
      recycled.targetScale = targetScale;
      recycled.group.position.copy(spawnPos);
      recycled.group.rotation.y = yaw;
      recycled.group.scale.setScalar(0.01);
    }

    return totalSpawnedCount;
  };

  const getFloatingDiyaCount = (): number => totalSpawnedCount;

  // -------------------------------------------------------------------------
  // Per-Frame Dawn Blooming & Deepdaan Drift Animation
  // -------------------------------------------------------------------------
  let smoothedBloom = 0.25;

  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Smoothly bloom the grand lotus and surrounding lotuses as the user approaches Scene 6
    const targetBloom = THREE.MathUtils.clamp(0.18 + ctx.weight * 0.82, 0.18, 1.0);
    smoothedBloom = THREE.MathUtils.lerp(smoothedBloom, targetBloom, Math.min(1, ctx.delta * 2.6));

    const breath = Math.sin(t * 0.9) * 0.035;
    grandLotus.setOpenness(smoothedBloom + breath);

    // Gentle buoyant float of the sanctuary lotus
    sanctuaryFloat.position.y = 0.2 + Math.sin(t * 0.92 + 0.3) * 0.1;
    sanctuaryFloat.rotation.z = Math.sin(t * 0.55) * 0.016;
    arghyaKalash.rotation.y = Math.sin(t * 0.35) * 0.12;

    dawnLight.intensity = 3.8 + smoothedBloom * 1.1 + Math.sin(t * 1.8) * 0.25;
    dawnHaloMat.opacity = 0.32 + smoothedBloom * 0.3 + Math.sin(t * 1.2) * 0.06;

    // Surrounding 8 blooming water lotuses gently orbiting & bobbing
    for (let i = 0; i < outerLotuses.length; i++) {
      const l = outerLotuses[i];
      const a = l.angle + t * 0.08;
      l.handle.group.position.set(
        Math.cos(a) * l.radius,
        0.045 + Math.sin(t * 1.45 + l.phase) * 0.04,
        Math.sin(a) * l.radius
      );
      l.handle.group.rotation.y = -a + 0.5;
      l.handle.setOpenness(
        THREE.MathUtils.clamp(smoothedBloom * 0.92 + Math.sin(t * 1.1 + l.phase) * 0.06, 0.15, 1.0)
      );
    }

    // Rising curtains of golden sunrise motes ascending heavenward
    const posAttr = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const x0 = moteSeeds[i * 4];
      const z0 = moteSeeds[i * 4 + 1];
      const spd = moteSeeds[i * 4 + 2];
      const ph = moteSeeds[i * 4 + 3];

      let y = posAttr.getY(i) + ctx.delta * spd;
      if (y > 8.2) y = 0.12;
      const swayX = Math.sin(t * 0.7 + ph + y * 0.35) * 0.22;
      const swayZ = Math.cos(t * 0.6 + ph + y * 0.35) * 0.22;
      posAttr.setXYZ(i, x0 + swayX, y, z0 + swayZ);
    }
    posAttr.needsUpdate = true;

    // Animate all user-spawned Deepdaan floating leaf-boat diyas
    for (const d of activeUserDiyas) {
      d.age += ctx.delta;

      // Smooth magical bloom-in over the first 0.5s
      const appear = THREE.MathUtils.smoothstep(d.age, 0, 0.5);
      d.group.scale.setScalar(Math.max(0.01, appear * d.targetScale));

      // Gentle drift forward toward the Sun with tranquil lateral river meander
      const travel = d.age * d.speed;
      const meander = Math.sin(t * 0.65 + d.phase) * 0.32;
      const waveBob = Math.sin(t * 2.1 + d.phase) * 0.032;

      d.group.position.set(
        d.basePos.x + d.driftDir.x * travel + d.lateralAxis.x * meander,
        0.04 + waveBob,
        d.basePos.z + d.driftDir.z * travel + d.lateralAxis.z * meander
      );

      // Gentle wave pitch & roll
      d.group.rotation.z = Math.sin(t * 1.85 + d.phase) * 0.055;
      d.group.rotation.x = Math.cos(t * 1.55 + d.phase) * 0.042;
    }
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
    spawnFloatingDiya,
    getFloatingDiyaCount,
  };
}
