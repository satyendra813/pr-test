import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createBrassKalash,
  createDiya,
  createLotus,
  createMarigoldBlossom,
  getSharedAssets,
} from './sharedMaterials';

/**
 * Scene 0 — Prologue: Surya Dev & Chhathi Maiya
 * Floating grand sacred lotus pedestal cradling a gleaming brass Kalash,
 * framed by a luminous rotating geometric Surya Mandala, orbiting marigold blossoms,
 * and ascending golden blessing motes.
 */
export function createScene0Invocation(): SceneModule {
  const anchor = SCENE_ANCHORS[0];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);

  // Floating centerpiece assembly (Lotus pedestal + Brass Kalash + rim diyas)
  const floatAssembly = new THREE.Group();
  floatAssembly.position.y = 0.25;
  group.add(floatAssembly);

  // Grand sculpted rose-gold sacred lotus pedestal
  const grandLotus = createLotus(1.85, 0xffa6c4, true);
  grandLotus.setOpenness(0.84);
  floatAssembly.add(grandLotus.group);

  // Engraved brass inner platform resting inside the lotus heart
  const brassPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.54, 0.12, 28),
    assets.brassMat
  );
  brassPedestal.position.y = 0.34;
  floatAssembly.add(brassPedestal);

  const brassRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.63, 0.025, 10, 32),
    assets.copperMat
  );
  brassRim.rotation.x = Math.PI * 0.5;
  brassRim.position.y = 0.4;
  floatAssembly.add(brassRim);

  // Ornate gleaming brass Kalash with mango leaves & sacred coconut
  const kalash = createBrassKalash(1.25);
  kalash.position.y = 0.4;
  floatAssembly.add(kalash);

  // 4 ceremonial terracotta diyas perched around the outer lotus pad
  const pedestalDiyas: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const diya = createDiya(0.72, false);
    diya.group.position.set(Math.cos(a) * 1.65, 0.14, Math.sin(a) * 1.65);
    diya.group.rotation.y = -a + Math.PI * 0.5;
    floatAssembly.add(diya.group);
    pedestalDiyas.push({ group: diya.group, baseY: 0.14, phase: i * 1.57 });
  }

  // Soft warm illumination accent on the Kalash & Lotus
  const sacredLight = new THREE.PointLight(0xffb85c, 2.6, 12, 1.7);
  sacredLight.position.set(0, 2.3, 1.4);
  group.add(sacredLight);

  // -------------------------------------------------------------------------
  // Luminous Rotating Geometric Surya Mandala (framing the distant Sun)
  // -------------------------------------------------------------------------
  const mandalaGroup = new THREE.Group();
  mandalaGroup.position.set(0, 3.05, -2.1);
  group.add(mandalaGroup);

  const goldGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd778,
    roughness: 0.22,
    metalness: 0.85,
    emissive: 0xff9b2f,
    emissiveIntensity: 0.72,
  });

  const filigreeRingMat = new THREE.MeshBasicMaterial({
    color: 0xffdc85,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Outer rotating solar wheel (concentric rings + 12 sculpted sun rays)
  const outerWheel = new THREE.Group();
  mandalaGroup.add(outerWheel);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.036, 10, 64), goldGlowMat);
  outerWheel.add(outerRing);

  const outerFiligree = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.26, 48), filigreeRingMat);
  outerWheel.add(outerFiligree);

  // 12 sculpted tapered golden solar rays (alternating long & medium flame rays)
  const longRayGeo = new THREE.ConeGeometry(0.14, 0.92, 4);
  const shortRayGeo = new THREE.ConeGeometry(0.09, 0.55, 4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rayPivot = new THREE.Group();
    rayPivot.rotation.z = a;

    const ray = new THREE.Mesh(longRayGeo, goldGlowMat);
    ray.position.y = 2.86;
    rayPivot.add(ray);

    // Subtle secondary mini ray halfway between main rays
    const subPivot = new THREE.Group();
    subPivot.rotation.z = a + Math.PI / 12;
    const subRay = new THREE.Mesh(shortRayGeo, goldGlowMat);
    subRay.position.y = 2.66;
    subPivot.add(subRay);

    outerWheel.add(rayPivot);
    outerWheel.add(subPivot);
  }

  // Counter-rotating inner sacred geometry lotus-star ring
  const innerWheel = new THREE.Group();
  mandalaGroup.add(innerWheel);

  const midRing = new THREE.Mesh(new THREE.TorusGeometry(1.58, 0.026, 10, 48), goldGlowMat);
  innerWheel.add(midRing);

  // 8-pointed interlocking sacred geometry diamonds
  const diamondGeo = new THREE.RingGeometry(1.12, 1.18, 4);
  const diamond1 = new THREE.Mesh(diamondGeo, filigreeRingMat);
  const diamond2 = new THREE.Mesh(diamondGeo, filigreeRingMat);
  diamond2.rotation.z = Math.PI * 0.25;
  innerWheel.add(diamond1, diamond2);

  // Beaded golden orbs around mid ring
  const beadGeo = new THREE.SphereGeometry(0.052, 8, 8);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const bead = new THREE.Mesh(beadGeo, goldGlowMat);
    bead.position.set(Math.cos(a) * 1.58, Math.sin(a) * 1.58, 0);
    innerWheel.add(bead);
  }

  // Soft radiant solar aura behind the mandala
  const mandalaHaloMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xffb94a,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mandalaHalo = new THREE.Sprite(mandalaHaloMat);
  mandalaHalo.scale.set(7.4, 7.4, 1);
  mandalaHalo.position.z = -0.15;
  mandalaGroup.add(mandalaHalo);

  // -------------------------------------------------------------------------
  // Ring of 8 Orbiting Floating Marigold Blossoms
  // -------------------------------------------------------------------------
  const marigoldOrbitGroup = new THREE.Group();
  group.add(marigoldOrbitGroup);

  const marigolds: Array<{ mesh: THREE.Group; radius: number; angle: number; speed: number }> = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const radius = 3.15 + (i % 2) * 0.42;
    const blossom = createMarigoldBlossom(1.15, i % 2 === 0 ? 'orange' : 'yellow');
    blossom.position.set(Math.cos(angle) * radius, 0.08, Math.sin(angle) * radius);
    marigoldOrbitGroup.add(blossom);
    marigolds.push({ mesh: blossom, radius, angle, speed: 0.14 });
  }

  // -------------------------------------------------------------------------
  // Gently Rising Golden Blessing Motes
  // -------------------------------------------------------------------------
  const moteCount = 72;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 3); // [angle, radius, speed]
  for (let i = 0; i < moteCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 0.8 + Math.random() * 3.8;
    const y = Math.random() * 5.8;
    motePositions[i * 3] = Math.cos(a) * r;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = Math.sin(a) * r;
    moteSeeds[i * 3] = a;
    moteSeeds[i * 3 + 1] = r;
    moteSeeds[i * 3 + 2] = 0.28 + Math.random() * 0.45;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));

  const moteMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe084,
    size: 0.24,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // -------------------------------------------------------------------------
  // Per-Frame Ethereal Floating Animation
  // -------------------------------------------------------------------------
  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Gentle buoyant bobbing of the grand sacred lotus & Kalash
    floatAssembly.position.y = 0.24 + Math.sin(t * 1.05) * 0.11;
    floatAssembly.rotation.z = Math.sin(t * 0.72) * 0.022;
    floatAssembly.rotation.x = Math.cos(t * 0.58) * 0.018;
    kalash.rotation.y = Math.sin(t * 0.4) * 0.15;

    // Subtle lotus petal breathing
    grandLotus.setOpenness(0.8 + Math.sin(t * 0.85) * 0.06);

    // Subtle flicker on pedestal diyas
    for (const d of pedestalDiyas) {
      d.group.position.y = d.baseY + Math.sin(t * 1.4 + d.phase) * 0.015;
    }

    // Counter-rotating Surya Mandala with breathing aura
    mandalaGroup.position.y = 3.05 + Math.sin(t * 0.8 + 0.6) * 0.14;
    outerWheel.rotation.z = t * 0.12;
    innerWheel.rotation.z = -t * 0.19;
    mandalaHaloMat.opacity = 0.42 + Math.sin(t * 1.3) * 0.08;
    sacredLight.intensity = 2.4 + Math.sin(t * 2.1) * 0.25;

    // Orbiting floating marigold blossoms on the river
    for (let i = 0; i < marigolds.length; i++) {
      const m = marigolds[i];
      const a = m.angle + t * m.speed;
      m.mesh.position.x = Math.cos(a) * m.radius;
      m.mesh.position.z = Math.sin(a) * m.radius;
      m.mesh.position.y = 0.07 + Math.sin(t * 1.5 + i * 0.9) * 0.045;
      m.mesh.rotation.y = -a + t * 0.4;
    }

    // Rising golden blessing motes
    const posAttr = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const a0 = moteSeeds[i * 3];
      const r0 = moteSeeds[i * 3 + 1];
      const spd = moteSeeds[i * 3 + 2];

      let y = posAttr.getY(i) + ctx.delta * spd;
      if (y > 6.2) y = 0.15;
      const swirl = a0 + t * 0.22 + y * 0.18;
      posAttr.setXYZ(i, Math.cos(swirl) * r0, y, Math.sin(swirl) * r0);
    }
    posAttr.needsUpdate = true;
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
  };
}
