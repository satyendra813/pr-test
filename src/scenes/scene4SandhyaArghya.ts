import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createDiya,
  createGhatSteps,
  createLeafBoatDiya,
  createMarigoldBlossom,
  createSugarcane,
  createThekua,
  createWovenSoop,
  getSharedAssets,
} from './sharedMaterials';

/**
 * Scene 4 — Day 3: Sandhya Arghya (Offering to the Setting Sun)
 * Dramatic riverside sandstone Ghat descending into molten sunset water,
 * framed by twin tall sugarcane stalks tied with saffron ribbon, 20 flickering
 * clay diyas lining the steps, hovering Arghya Kalash & Soop pouring a luminous
 * parabolic milk-water stream into expanding golden ripples, and 18 drifting
 * leaf-boat diyas gliding toward the horizon Sun.
 */
export function createScene4SandhyaArghya(): SceneModule {
  const anchor = SCENE_ANCHORS[4];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);
  group.rotation.y = 0.34;

  // -------------------------------------------------------------------------
  // Dramatic Riverside Sandstone Ghat Steps + Twin Framed Sugarcane Arch
  // -------------------------------------------------------------------------
  const ghatSteps = createGhatSteps(6.2, 5, 0.29, 0.82);
  ghatSteps.position.set(-0.6, 0, -0.5);
  group.add(ghatSteps);

  // Twin tall sugarcane stalks framing the Ghat steps
  const leftCane = createSugarcane(4.75);
  leftCane.position.set(-3.35, 1.05, -1.7);
  leftCane.rotation.z = -0.14;
  group.add(leftCane);

  const rightCane = createSugarcane(4.75);
  rightCane.position.set(2.15, 1.05, -1.7);
  rightCane.rotation.z = 0.14;
  rightCane.rotation.y = Math.PI;
  group.add(rightCane);

  // Graceful draping saffron ribbon & marigold festoon connecting the twin stalks
  const ribbonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.72, 4.45, -1.7),
    new THREE.Vector3(-1.6, 3.85, -1.55),
    new THREE.Vector3(-0.6, 3.62, -1.5),
    new THREE.Vector3(0.4, 3.85, -1.55),
    new THREE.Vector3(1.52, 4.45, -1.7),
  ]);
  const saffronRibbon = new THREE.Mesh(
    new THREE.TubeGeometry(ribbonCurve, 28, 0.048, 8, false),
    assets.saffronClothMat
  );
  group.add(saffronRibbon);

  // Marigold blooms studded along the draped ribbon
  for (let i = 1; i <= 7; i++) {
    const pt = ribbonCurve.getPoint(i / 8);
    const flower = createMarigoldBlossom(0.75, i % 2 === 0 ? 'orange' : 'yellow');
    flower.position.copy(pt).add(new THREE.Vector3(0, -0.08, 0.04));
    group.add(flower);
  }

  // -------------------------------------------------------------------------
  // 20 Flickering Clay Diyas Lining the Sandstone Ghat Steps
  // -------------------------------------------------------------------------
  for (let step = 0; step < 5; step++) {
    const stepY = (4 - step) * 0.29 + 0.175;
    const stepZ = -0.5 + (step - 2) * 0.42 + 1.05;
    for (let j = 0; j < 4; j++) {
      const x = -2.95 + j * 1.56 + (step % 2) * 0.18;
      const diya = createDiya(0.64, false);
      diya.group.position.set(x, stepY, stepZ);
      diya.group.rotation.y = 0.15;
      group.add(diya.group);
    }
  }

  // Warm sunset illumination over the Ghat steps and Arghya stream
  const sunsetGlow = new THREE.PointLight(0xff8e36, 3.4, 16, 1.5);
  sunsetGlow.position.set(0.6, 2.6, 1.8);
  group.add(sunsetGlow);

  // -------------------------------------------------------------------------
  // Centerpiece: Hovering Tilted Brass Arghya Kalash & Woven Soop
  // -------------------------------------------------------------------------
  const offeringFloat = new THREE.Group();
  offeringFloat.position.set(1.15, 2.08, 1.85);
  group.add(offeringFloat);

  // Gleaming tilted brass Arghya Kalash pouring toward the river
  const vesselPivot = new THREE.Group();
  vesselPivot.position.set(-0.22, 0.24, 0.12);
  offeringFloat.add(vesselPivot);

  const kalashPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.36, 0.2),
    new THREE.Vector2(0.38, 0.42),
    new THREE.Vector2(0.22, 0.62),
    new THREE.Vector2(0.18, 0.72),
    new THREE.Vector2(0.26, 0.8),
    new THREE.Vector2(0.23, 0.82),
  ];
  const arghyaKalash = new THREE.Mesh(new THREE.LatheGeometry(kalashPts, 28), assets.brassMat);
  arghyaKalash.position.y = -0.35;
  vesselPivot.add(arghyaKalash);

  const mauli = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.02, 8, 24),
    assets.crimsonClothMat
  );
  mauli.rotation.x = Math.PI * 0.5;
  mauli.position.y = 0.34;
  vesselPivot.add(mauli);

  // Tilt Kalash outward over the water
  vesselPivot.rotation.z = -0.88;
  vesselPivot.rotation.x = 0.18;

  // Hovering woven bamboo Soop beside the Kalash brimming with sacred prasad
  const arghyaSoop = createWovenSoop(0.95);
  arghyaSoop.position.set(-1.32, -0.26, -0.22);
  arghyaSoop.rotation.set(0.22, 0.35, 0.05);
  offeringFloat.add(arghyaSoop);

  const sThekua1 = createThekua(0.55);
  sThekua1.position.set(-0.18, 0.11, 0.08);
  const sThekua2 = createThekua(0.52);
  sThekua2.position.set(0.18, 0.12, -0.1);
  const sDiya = createDiya(0.58, false);
  sDiya.group.position.set(0.16, 0.06, 0.26);
  const sFlower = createMarigoldBlossom(0.6, 'orange');
  sFlower.position.set(-0.26, 0.13, -0.22);
  arghyaSoop.add(sThekua1, sThekua2, sDiya.group, sFlower);

  // -------------------------------------------------------------------------
  // Mesmerizing Luminous Parabolic Milk & Water Arghya Stream + Golden Ripples
  // -------------------------------------------------------------------------
  const pourStart = new THREE.Vector3(1.42, 2.28, 2.02);
  const pourEnd = new THREE.Vector3(2.38, 0.04, 2.22);
  const arghyaCurve = new THREE.CatmullRomCurve3([
    pourStart,
    new THREE.Vector3(1.82, 1.98, 2.1),
    new THREE.Vector3(2.16, 1.15, 2.17),
    pourEnd,
  ]);

  // Luminous golden-milk core stream ribbon
  const arghyaStreamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c4,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arghyaCore = new THREE.Mesh(
    new THREE.TubeGeometry(arghyaCurve, 28, 0.055, 10, false),
    arghyaStreamMat
  );
  group.add(arghyaCore);

  // 140 luminous golden-white milk & water Arghya particles cascading down the parabola
  const arghyaCount = 140;
  const arghyaPos = new Float32Array(arghyaCount * 3);
  const arghyaT = new Float32Array(arghyaCount);
  const arghyaJitter = new Float32Array(arghyaCount * 2);

  for (let i = 0; i < arghyaCount; i++) {
    arghyaT[i] = Math.random();
    arghyaJitter[i * 2] = (Math.random() - 0.5) * 0.22;
    arghyaJitter[i * 2 + 1] = (Math.random() - 0.5) * 0.22;
  }
  const arghyaGeo = new THREE.BufferGeometry();
  arghyaGeo.setAttribute('position', new THREE.BufferAttribute(arghyaPos, 3));
  const arghyaParticlesMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe8a8,
    size: 0.22,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arghyaParticles = new THREE.Points(arghyaGeo, arghyaParticlesMat);
  group.add(arghyaParticles);

  // Expanding golden ripple rings where the sacred Arghya meets the Ganga
  const goldenRipples: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffcf6e,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.25, 32), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.copy(pourEnd);
    group.add(ring);
    goldenRipples.push({ mesh: ring, mat });
  }

  // -------------------------------------------------------------------------
  // 18 Drifting Leaf-Boat Diyas Floating Across the River Toward the Setting Sun
  // -------------------------------------------------------------------------
  interface DriftingBoat {
    group: THREE.Group;
    x: number;
    z: number;
    speed: number;
    phase: number;
  }
  const driftingBoats: DriftingBoat[] = [];
  for (let i = 0; i < 18; i++) {
    const boat = createLeafBoatDiya(0.72 + (i % 3) * 0.08);
    const x = 1.6 + (i % 6) * 1.65 + Math.sin(i * 2.1) * 0.5;
    const z = 5.5 - (i / 18) * 15.0;
    boat.group.position.set(x, 0.04, z);
    boat.group.rotation.y = Math.PI + (Math.sin(i) * 0.25);
    group.add(boat.group);
    driftingBoats.push({
      group: boat.group,
      x,
      z,
      speed: 0.34 + (i % 5) * 0.07,
      phase: i * 0.85,
    });
  }

  // -------------------------------------------------------------------------
  // Per-Frame Animation
  // -------------------------------------------------------------------------
  const tmpVec = new THREE.Vector3();

  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Gentle buoyant hover of the Arghya Kalash & Soop
    offeringFloat.position.y = 2.08 + Math.sin(t * 1.05 + 0.4) * 0.09;
    vesselPivot.rotation.z = -0.88 + Math.sin(t * 1.4) * 0.045;
    arghyaSoop.position.y = -0.26 + Math.sin(t * 1.2 + 1.4) * 0.06;
    sunsetGlow.intensity = 3.2 + Math.sin(t * 2.6) * 0.3;

    // Flowing luminous parabolic milk & water Arghya particles
    const posAttr = arghyaGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < arghyaCount; i++) {
      arghyaT[i] = (arghyaT[i] + ctx.delta * 0.78) % 1.0;
      const p = arghyaT[i];
      arghyaCurve.getPoint(p, tmpVec);
      const spread = 0.15 + p * 1.05;
      posAttr.setXYZ(
        i,
        tmpVec.x + arghyaJitter[i * 2] * spread,
        tmpVec.y,
        tmpVec.z + arghyaJitter[i * 2 + 1] * spread
      );
    }
    posAttr.needsUpdate = true;

    // Expanding golden ripple rings
    for (let i = 0; i < goldenRipples.length; i++) {
      const cycle = (t * 0.55 + i / goldenRipples.length) % 1.0;
      const r = goldenRipples[i];
      r.mesh.scale.setScalar(0.7 + cycle * 6.2);
      r.mat.opacity = (1.0 - cycle) * 0.62;
    }

    // 18 drifting leaf-boat diyas gliding gently toward the horizon Sun (-Z)
    for (const b of driftingBoats) {
      b.z -= ctx.delta * b.speed;
      if (b.z < -9.5) b.z = 6.2;
      b.group.position.set(
        b.x + Math.sin(t * 0.5 + b.phase) * 0.25,
        0.04 + Math.sin(t * 1.9 + b.phase) * 0.03,
        b.z
      );
      b.group.rotation.z = Math.sin(t * 1.6 + b.phase) * 0.05;
    }
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
  };
}
