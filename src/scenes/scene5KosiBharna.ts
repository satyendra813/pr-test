import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createDiya,
  createMarigoldBlossom,
  createSugarcane,
  getSharedAssets,
} from './sharedMaterials';

/**
 * Scene 5 — Sacred Night: Kosi Bharna & Chhath Geet
 * Iconic 6-sugarcane Kosi Mandap canopy bound at the apex with crimson-gold
 * cloth ribbon over a floating earthen altar, sculpted terracotta Kosi pot
 * with decorative ridges crowned by 12 glowing earthen diyas, 3 expanding
 * translucent Chhath Geet soundwave rings, and 45 bobbing warm fireflies.
 */
export function createScene5KosiBharna(): SceneModule {
  const anchor = SCENE_ANCHORS[5];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);
  group.rotation.y = -0.32;

  // Floating Mandap & Altar assembly
  const mandapFloat = new THREE.Group();
  mandapFloat.position.y = 0.26;
  group.add(mandapFloat);

  // -------------------------------------------------------------------------
  // Floating Circular Earthen Altar Platform with Saffron Alpana
  // -------------------------------------------------------------------------
  const altarBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.55, 2.15, 0.34, 32),
    assets.terracottaMat
  );
  altarBase.position.y = -0.14;
  mandapFloat.add(altarBase);

  const altarRim = new THREE.Mesh(
    new THREE.TorusGeometry(2.52, 0.07, 10, 36),
    assets.sandstoneMat
  );
  altarRim.rotation.x = Math.PI * 0.5;
  altarRim.position.y = 0.03;
  mandapFloat.add(altarRim);

  const altarAlpana = new THREE.Mesh(new THREE.CircleGeometry(2.3, 36), assets.alpanaMat);
  altarAlpana.rotation.x = -Math.PI * 0.5;
  altarAlpana.position.y = 0.04;
  mandapFloat.add(altarAlpana);

  // -------------------------------------------------------------------------
  // Iconic Kosi Mandap: 6 Tall Sugarcane Stalks Forming a Ceremonial Canopy
  // -------------------------------------------------------------------------
  const baseRadius = 2.05;
  const apexY = 4.38;
  const caneLength = Math.hypot(baseRadius, apexY) + 0.35;

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const bx = Math.cos(a) * baseRadius;
    const bz = Math.sin(a) * baseRadius;

    // Orient each sugarcane stalk cleanly from perimeter base to the canopy apex
    const pivot = new THREE.Group();
    pivot.position.set(bx, 0.04, bz);

    const targetDir = new THREE.Vector3(-bx, apexY, -bz).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      targetDir
    );
    pivot.quaternion.copy(quat);

    const stalk = createSugarcane(caneLength);
    pivot.add(stalk);
    mandapFloat.add(pivot);
  }

  // Crimson-gold ceremonial cloth wrap & marigold crown binding the canopy apex
  const apexKnotGroup = new THREE.Group();
  apexKnotGroup.position.set(0, apexY - 0.12, 0);
  mandapFloat.add(apexKnotGroup);

  const crimsonWrap = new THREE.Mesh(
    new THREE.TorusGeometry(0.28, 0.11, 10, 24),
    assets.crimsonClothMat
  );
  crimsonWrap.rotation.x = Math.PI * 0.5;
  apexKnotGroup.add(crimsonWrap);

  const goldRibbonBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.048, 8, 24),
    assets.saffronClothMat
  );
  goldRibbonBand.rotation.x = Math.PI * 0.5;
  goldRibbonBand.position.y = -0.06;
  apexKnotGroup.add(goldRibbonBand);

  // Flowing ceremonial crimson-gold cloth streamers cascading down from the apex
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const streamer = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 1.35),
      i % 2 === 0 ? assets.crimsonClothMat : assets.saffronClothMat
    );
    streamer.position.set(Math.cos(a) * 0.42, -0.68, Math.sin(a) * 0.42);
    streamer.rotation.y = -a + Math.PI * 0.5;
    streamer.rotation.x = 0.24;
    apexKnotGroup.add(streamer);
  }

  // Marigold ring around apex knot
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = createMarigoldBlossom(0.62, i % 2 === 0 ? 'orange' : 'yellow');
    m.position.set(Math.cos(a) * 0.34, -0.14, Math.sin(a) * 0.34);
    apexKnotGroup.add(m);
  }

  // -------------------------------------------------------------------------
  // Sculpted Terracotta Kosi Pot with Decorative Ridges & Clay Elephants + 12 Diyas
  // -------------------------------------------------------------------------
  const kosiGroup = new THREE.Group();
  kosiGroup.position.y = 0.06;
  mandapFloat.add(kosiGroup);

  // Sculpted broad terracotta Kosi ritual vessel
  const kosiPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.68, 0.22),
    new THREE.Vector2(0.78, 0.54),
    new THREE.Vector2(0.72, 0.84),
    new THREE.Vector2(0.56, 1.04),
    new THREE.Vector2(0.66, 1.16),
    new THREE.Vector2(0.6, 1.2),
    new THREE.Vector2(0.46, 0.96),
  ];
  const kosiPot = new THREE.Mesh(new THREE.LatheGeometry(kosiPts, 32), assets.terracottaMat);
  kosiGroup.add(kosiPot);

  // Decorative vermilion & saffron ceremonial stripes painted around the Kosi belly
  const stripe1 = new THREE.Mesh(
    new THREE.TorusGeometry(0.765, 0.025, 8, 32),
    assets.saffronClothMat
  );
  stripe1.rotation.x = Math.PI * 0.5;
  stripe1.position.y = 0.55;
  kosiGroup.add(stripe1);

  const stripe2 = new THREE.Mesh(
    new THREE.TorusGeometry(0.725, 0.022, 8, 32),
    assets.sindoorMat
  );
  stripe2.rotation.x = Math.PI * 0.5;
  stripe2.position.y = 0.72;
  kosiGroup.add(stripe2);

  // 4 traditional sculpted clay elephants (Hathi) perched proudly around the Kosi base
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const hathi = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), assets.terracottaMat);
    body.scale.set(1.25, 0.92, 0.88);
    body.position.y = 0.22;
    hathi.add(body);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), assets.terracottaMat);
    head.position.set(0.18, 0.3, 0);
    hathi.add(head);

    // Sculpted curved trunk
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.26, 0.28, 0),
      new THREE.Vector3(0.35, 0.22, 0),
      new THREE.Vector3(0.32, 0.1, 0),
    ]);
    const trunk = new THREE.Mesh(
      new THREE.TubeGeometry(trunkCurve, 8, 0.032, 6, false),
      assets.terracottaMat
    );
    hathi.add(trunk);

    // Legs
    const legGeo = new THREE.CylinderGeometry(0.035, 0.04, 0.18, 6);
    for (const [lx, lz] of [
      [-0.1, -0.08],
      [-0.1, 0.08],
      [0.1, -0.08],
      [0.1, 0.08],
    ]) {
      const leg = new THREE.Mesh(legGeo, assets.terracottaMat);
      leg.position.set(lx, 0.09, lz);
      hathi.add(leg);
    }

    // Small decorative terracotta saddle blanket
    const blanket = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.06, 0.24),
      assets.saffronClothMat
    );
    blanket.position.set(0, 0.33, 0);
    hathi.add(blanket);

    hathi.position.set(Math.cos(a) * 1.12, 0.0, Math.sin(a) * 1.12);
    hathi.rotation.y = -a;
    kosiGroup.add(hathi);
  }

  // 12 Flickering Glowing Earthen Diyas: 6 crowning the Kosi rim + 6 circling the sacred altar
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const crownDiya = createDiya(0.68, false);
    crownDiya.group.position.set(Math.cos(a) * 0.62, 1.16, Math.sin(a) * 0.62);
    crownDiya.group.rotation.y = -a + Math.PI * 0.5;
    kosiGroup.add(crownDiya.group);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const baseDiya = createDiya(0.76, false);
    baseDiya.group.position.set(Math.cos(a) * 1.56, 0.04, Math.sin(a) * 1.56);
    baseDiya.group.rotation.y = -a + Math.PI * 0.5;
    kosiGroup.add(baseDiya.group);
  }

  // Warm golden night PointLight radiating out from the 12 Kosi diyas into the indigo night
  const kosiNightLight = new THREE.PointLight(0xff9f32, 5.2, 20, 1.45);
  kosiNightLight.position.set(0, 1.75, 0);
  mandapFloat.add(kosiNightLight);

  // Soft warm ambient glow sprite inside the canopy
  const canopyGlowMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xffa638,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const canopyGlow = new THREE.Sprite(canopyGlowMat);
  canopyGlow.position.set(0, 1.45, 0);
  canopyGlow.scale.set(4.6, 4.6, 1);
  mandapFloat.add(canopyGlow);

  // -------------------------------------------------------------------------
  // 3 Translucent Golden-Amber Expanding Chhath Geet Soundwave Rings
  // -------------------------------------------------------------------------
  const soundwaves: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; offset: number }> = [];
  for (let i = 0; i < 3; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffc668,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.52, 56), mat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 1.65;
    group.add(ring);
    soundwaves.push({ mesh: ring, mat, offset: i / 3 });
  }

  // -------------------------------------------------------------------------
  // 45 Gently Bobbing Warm Fireflies in the Indigo Night
  // -------------------------------------------------------------------------
  const fireflyCount = 45;
  const ffPos = new Float32Array(fireflyCount * 3);
  const ffSeed = new Float32Array(fireflyCount * 4); // [angle, radius, baseY, speed]
  for (let i = 0; i < fireflyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.6 + Math.random() * 3.8;
    const y = 0.5 + Math.random() * 4.4;
    ffSeed[i * 4] = a;
    ffSeed[i * 4 + 1] = r;
    ffSeed[i * 4 + 2] = y;
    ffSeed[i * 4 + 3] = 0.35 + Math.random() * 0.55;

    ffPos[i * 3] = Math.cos(a) * r;
    ffPos[i * 3 + 1] = y;
    ffPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe478,
    size: 0.24,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  group.add(fireflies);

  // -------------------------------------------------------------------------
  // Per-Frame Vigil Animation
  // -------------------------------------------------------------------------
  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Gentle buoyant breathing of the floating Kosi Mandap altar
    mandapFloat.position.y = 0.26 + Math.sin(t * 0.88 + 0.9) * 0.085;
    mandapFloat.rotation.z = Math.sin(t * 0.52) * 0.014;

    // Organic candlelit flicker from the 12 Kosi diyas
    const candleFlicker = 0.9 + Math.sin(t * 6.4) * 0.07 + Math.cos(t * 10.2) * 0.05;
    kosiNightLight.intensity = 5.2 * candleFlicker;
    canopyGlowMat.opacity = 0.48 * candleFlicker;

    // 3 expanding golden-amber Chhath Geet folk melody soundwaves
    for (const sw of soundwaves) {
      const cycle = (t * 0.22 + sw.offset) % 1.0;
      const scale = 0.9 + cycle * 2.85;
      sw.mesh.scale.setScalar(scale);
      sw.mesh.position.y = 1.35 + cycle * 1.45;
      sw.mat.opacity = Math.sin(cycle * Math.PI) * 0.42;
    }

    // 45 warm fireflies gently dancing through the night air
    const posAttr = ffGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fireflyCount; i++) {
      const a0 = ffSeed[i * 4];
      const r0 = ffSeed[i * 4 + 1];
      const y0 = ffSeed[i * 4 + 2];
      const spd = ffSeed[i * 4 + 3];

      const a = a0 + Math.sin(t * 0.4 * spd + i) * 0.55 + t * 0.08 * spd;
      const r = r0 + Math.sin(t * 0.7 * spd + i * 1.3) * 0.35;
      const y = y0 + Math.sin(t * 1.25 * spd + i * 2.1) * 0.34;

      posAttr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r);
    }
    posAttr.needsUpdate = true;
    ffMat.opacity = 0.72 + Math.sin(t * 2.4) * 0.2;
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
  };
}
