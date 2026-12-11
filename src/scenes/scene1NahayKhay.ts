import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createDiya,
  createGhatSteps,
  getSharedAssets,
} from './sharedMaterials';

/**
 * Scene 1 — Day 1: Nahay Khay (Cleansing & Sattvic Purity)
 * Sculpted stepped sandstone Ghat terrace with saffron alpana ring,
 * floating brass Lota pouring a sparkling curtain of pure Ganga water,
 * hovering Sattvic platter (Lauki, Arwa rice, Chana Dal, brass spoon, morning diya),
 * 20 drifting marigold petals, and rising morning mist rings.
 */
export function createScene1NahayKhay(): SceneModule {
  const anchor = SCENE_ANCHORS[1];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);
  // Orient slightly toward camera approaching from +X, +Z
  group.rotation.y = 0.38;

  // -------------------------------------------------------------------------
  // Sculpted Stepped Sandstone Ghat Terrace + Saffron Alpana Ring
  // -------------------------------------------------------------------------
  const ghatGroup = new THREE.Group();
  const ghatSteps = createGhatSteps(5.4, 4, 0.3, 0.85);
  ghatSteps.position.set(0, 0, -0.4);
  ghatGroup.add(ghatSteps);

  // Sacred saffron-white Alpana / Rangoli ring on the upper sandstone terrace
  const alpana = new THREE.Mesh(new THREE.CircleGeometry(1.45, 36), assets.alpanaMat);
  alpana.rotation.x = -Math.PI * 0.5;
  alpana.position.set(-0.55, 1.09, -1.0);
  ghatGroup.add(alpana);

  group.add(ghatGroup);

  // -------------------------------------------------------------------------
  // Floating Brass Lota Pouring Sparkling Ganga Water Curtain
  // -------------------------------------------------------------------------
  const lotaPivot = new THREE.Group();
  lotaPivot.position.set(1.38, 2.25, 1.35);
  group.add(lotaPivot);

  // Sculpted brass Lota (traditional rounded holy water pot)
  const lotaPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.32, 0.16),
    new THREE.Vector2(0.34, 0.34),
    new THREE.Vector2(0.24, 0.48),
    new THREE.Vector2(0.18, 0.56),
    new THREE.Vector2(0.24, 0.64),
    new THREE.Vector2(0.21, 0.65),
  ];
  const lotaMesh = new THREE.Mesh(new THREE.LatheGeometry(lotaPts, 28), assets.brassMat);
  lotaMesh.position.y = -0.3;
  lotaPivot.add(lotaMesh);

  // Subtle decorative copper neck band on the Lota
  const lotaBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.014, 8, 24),
    assets.copperMat
  );
  lotaBand.rotation.x = Math.PI * 0.5;
  lotaBand.position.y = 0.22;
  lotaPivot.add(lotaBand);

  // Tilt Lota gracefully toward the river (+Z, +X)
  lotaPivot.rotation.z = -0.78;
  lotaPivot.rotation.x = 0.25;

  // Translucent shimmering water stream arc from Lota rim to river surface
  const streamOrigin = new THREE.Vector3(1.68, 2.08, 1.48);
  const streamCurve = new THREE.CatmullRomCurve3([
    streamOrigin,
    new THREE.Vector3(1.94, 1.62, 1.64),
    new THREE.Vector3(2.14, 0.88, 1.78),
    new THREE.Vector3(2.24, 0.04, 1.86),
  ]);
  const streamMat = new THREE.MeshPhysicalMaterial({
    color: 0x9cf2f7,
    emissive: 0x3ec4c9,
    emissiveIntensity: 0.32,
    roughness: 0.1,
    metalness: 0.05,
    transparent: true,
    opacity: 0.66,
  });
  const streamTube = new THREE.Mesh(
    new THREE.TubeGeometry(streamCurve, 24, 0.045, 8, false),
    streamMat
  );
  group.add(streamTube);

  // Sparkling curtain of turquoise-gold Ganga water droplets
  const dropletCount = 85;
  const dropPositions = new Float32Array(dropletCount * 3);
  const dropProgress = new Float32Array(dropletCount);
  const dropSpread = new Float32Array(dropletCount * 2);

  for (let i = 0; i < dropletCount; i++) {
    dropProgress[i] = Math.random();
    dropSpread[i * 2] = (Math.random() - 0.5) * 0.18;
    dropSpread[i * 2 + 1] = (Math.random() - 0.5) * 0.18;
  }
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(dropPositions, 3));
  const dropMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xc2fff8,
    size: 0.16,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const waterDroplets = new THREE.Points(dropGeo, dropMat);
  group.add(waterDroplets);

  // Expanding splash ripples where Ganga water returns to the river
  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xbff8ff,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const splashRipples: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.24, 28), rippleMat.clone());
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(2.24, 0.04, 1.86);
    group.add(ring);
    splashRipples.push(ring);
  }

  // -------------------------------------------------------------------------
  // Hovering Sattvic Offering Platter (Lauki, Arwa Rice, Chana Dal, Spoon, Diya)
  // -------------------------------------------------------------------------
  const platterFloat = new THREE.Group();
  platterFloat.position.set(-0.62, 1.72, -0.78);
  group.add(platterFloat);

  // Carved warm teak/sandstone floating chowki pedestal
  const chowkiTop = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.06, 0.12, 24),
    assets.sandstoneMat
  );
  platterFloat.add(chowkiTop);

  const brassThaliRim = new THREE.Mesh(
    new THREE.TorusGeometry(1.02, 0.028, 10, 32),
    assets.brassMat
  );
  brassThaliRim.rotation.x = Math.PI * 0.5;
  brassThaliRim.position.y = 0.08;
  platterFloat.add(brassThaliRim);

  // Fresh green banana leaf mat atop the pedestal
  const leafMatDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.98, 24),
    assets.bananaLeafMat
  );
  leafMatDisc.rotation.x = -Math.PI * 0.5;
  leafMatDisc.position.y = 0.072;
  platterFloat.add(leafMatDisc);

  // Sculpted fresh green Lauki (bottle gourd)
  const laukiPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.15, 0.05),
    new THREE.Vector2(0.22, 0.22),
    new THREE.Vector2(0.21, 0.42),
    new THREE.Vector2(0.14, 0.6),
    new THREE.Vector2(0.11, 0.78),
    new THREE.Vector2(0.07, 0.9),
    new THREE.Vector2(0.01, 0.94),
  ];
  const laukiMat = new THREE.MeshStandardMaterial({
    color: 0x7cb848,
    roughness: 0.36,
    metalness: 0.06,
  });
  const lauki = new THREE.Mesh(new THREE.LatheGeometry(laukiPts, 20), laukiMat);
  lauki.rotation.z = Math.PI * 0.46;
  lauki.rotation.y = 0.35;
  lauki.position.set(0.32, 0.24, -0.34);
  platterFloat.add(lauki);

  // Small curved stem on the Lauki
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.025, 0.12, 6),
    assets.mangoLeafMat
  );
  stem.rotation.z = Math.PI * 0.4;
  stem.position.set(-0.56, 0.26, -0.18);
  platterFloat.add(stem);

  // Helper for sculpted terracotta Sattvic katori bowls
  const createKatori = (fillColor: number, x: number, z: number, moundHeight: number) => {
    const katori = new THREE.Group();
    const bowlPts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.28, 0.12),
      new THREE.Vector2(0.3, 0.22),
      new THREE.Vector2(0.27, 0.23),
      new THREE.Vector2(0.18, 0.05),
    ];
    const bowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 20), assets.terracottaMat);
    katori.add(bowl);

    const fillMat = new THREE.MeshStandardMaterial({
      color: fillColor,
      roughness: 0.62,
      metalness: 0.04,
    });
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.255, 16, 12), fillMat);
    mound.scale.set(1.0, moundHeight, 1.0);
    mound.position.y = 0.18;
    katori.add(mound);

    katori.position.set(x, 0.075, z);
    platterFloat.add(katori);
  };

  // White Arwa rice bowl & Golden Chana Dal bowl
  createKatori(0xfaf4e6, -0.36, 0.28, 0.46);
  createKatori(0xe8a828, 0.32, 0.32, 0.26);

  // Gleaming brass spoon (Chamach) resting beside the bowls
  const spoonGroup = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.016, 0.036), assets.brassMat);
  spoonGroup.add(handle);
  const scoop = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), assets.brassMat);
  scoop.scale.set(1.3, 0.32, 0.9);
  scoop.position.set(0.24, 0.01, 0);
  spoonGroup.add(scoop);
  spoonGroup.position.set(-0.02, 0.1, 0.66);
  spoonGroup.rotation.y = -0.25;
  platterFloat.add(spoonGroup);

  // Lit morning diya on the Sattvic platter
  const morningDiya = createDiya(0.88, false);
  morningDiya.group.position.set(0.58, 0.08, 0.06);
  morningDiya.group.rotation.y = 0.5;
  platterFloat.add(morningDiya.group);

  // -------------------------------------------------------------------------
  // 20 Gently Drifting Orange & Yellow Marigold Petals on the Water
  // -------------------------------------------------------------------------
  const petalGeo = new THREE.SphereGeometry(0.095, 8, 6);
  petalGeo.scale(1.35, 0.22, 0.85);
  const floatingPetals: Array<{
    mesh: THREE.Mesh;
    baseX: number;
    baseZ: number;
    phase: number;
    speed: number;
  }> = [];

  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 1.4 - 0.5;
    const dist = 1.9 + (i % 5) * 0.58;
    const bx = Math.sin(a) * dist + 0.3;
    const bz = Math.cos(a) * dist + 0.85;
    const petal = new THREE.Mesh(
      petalGeo,
      i % 2 === 0 ? assets.marigoldOrangeMat : assets.marigoldYellowMat
    );
    petal.position.set(bx, 0.035, bz);
    petal.rotation.y = i * 1.1;
    group.add(petal);
    floatingPetals.push({
      mesh: petal,
      baseX: bx,
      baseZ: bz,
      phase: i * 0.72,
      speed: 0.7 + (i % 4) * 0.2,
    });
  }

  // -------------------------------------------------------------------------
  // Soft Rising Morning Mist Rings
  // -------------------------------------------------------------------------
  const mistRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = [];
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xfff0d6,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.8, 2.9, 32), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.set(0.4, 0.2 + i * 0.6, 0.4);
    group.add(ring);
    mistRings.push({ mesh: ring, mat, phase: i * 0.25 });
  }

  // -------------------------------------------------------------------------
  // Per-Frame Animation
  // -------------------------------------------------------------------------
  const tmpPt = new THREE.Vector3();

  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Gentle buoyant float for Sattvic platter & pouring Lota
    platterFloat.position.y = 1.72 + Math.sin(t * 1.1 + 0.5) * 0.09;
    platterFloat.rotation.y = Math.sin(t * 0.35) * 0.08;

    lotaPivot.position.y = 2.25 + Math.sin(t * 1.35) * 0.07;
    lotaPivot.rotation.z = -0.78 + Math.sin(t * 1.2) * 0.05;

    // Sparkling falling Ganga water droplets along curve
    const posAttr = dropGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dropletCount; i++) {
      dropProgress[i] = (dropProgress[i] + ctx.delta * 0.85) % 1.0;
      const p = dropProgress[i];
      streamCurve.getPoint(p, tmpPt);
      const fan = 0.2 + p * 1.1;
      posAttr.setXYZ(
        i,
        tmpPt.x + dropSpread[i * 2] * fan,
        tmpPt.y,
        tmpPt.z + dropSpread[i * 2 + 1] * fan
      );
    }
    posAttr.needsUpdate = true;

    // Expanding splash ripples on the river surface
    for (let i = 0; i < splashRipples.length; i++) {
      const r = splashRipples[i];
      const cycle = (t * 0.65 + i / splashRipples.length) % 1.0;
      const scale = 0.6 + cycle * 4.4;
      r.scale.setScalar(scale);
      (r.material as THREE.MeshBasicMaterial).opacity = (1.0 - cycle) * 0.48;
    }

    // Drifting marigold petals on the river ripples
    for (const p of floatingPetals) {
      p.mesh.position.x = p.baseX + Math.sin(t * 0.55 * p.speed + p.phase) * 0.24;
      p.mesh.position.z = p.baseZ + Math.cos(t * 0.48 * p.speed + p.phase) * 0.18;
      p.mesh.position.y = 0.032 + Math.sin(t * 1.6 + p.phase) * 0.022;
      p.mesh.rotation.y += ctx.delta * 0.25;
    }

    // Soft rising morning mist rings
    for (const m of mistRings) {
      const cycle = (t * 0.14 + m.phase) % 1.0;
      m.mesh.position.y = 0.12 + cycle * 2.4;
      const sc = 0.85 + cycle * 0.95;
      m.mesh.scale.setScalar(sc);
      m.mat.opacity = Math.sin(cycle * Math.PI) * 0.14;
    }
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
  };
}
