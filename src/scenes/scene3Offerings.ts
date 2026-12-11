import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createBananaBunch,
  createDiyaFlameMaterial,
  createMarigoldBlossom,
  createSugarcane,
  createThekua,
  createWovenDaura,
  createWovenSoop,
  getSharedAssets,
  tagOfferingId,
} from './sharedMaterials';

export interface Scene3OfferingsModule extends SceneModule {
  setHighlightedOffering(offeringId: string | null): void;
  getHotspotPositions(): Array<{ id: string; worldPos: THREE.Vector3 }>;
}

interface OfferingEntry {
  id: string;
  pivot: THREE.Group;
  visualGroup: THREE.Group;
  glowRing: THREE.Mesh;
  glowRingMat: THREE.MeshBasicMaterial;
  haloSprite: THREE.Sprite;
  haloMat: THREE.SpriteMaterial;
  basePos: THREE.Vector3;
  baseRotY: number;
  bobPhase: number;
  bobAmp: number;
  hotspotOffset: THREE.Vector3;
  currentScale: number;
  currentGlow: number;
}

/**
 * Scene 3 — Interactive Floating Showcase: Soop, Daura & Thekua
 * A magical weightless constellation of 6 hero sacred offerings hovering above
 * the Ganga: soop, thekua, ganna, coconut, sindoor, and diya.
 */
export function createScene3Offerings(): Scene3OfferingsModule {
  const anchor = SCENE_ANCHORS[3];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);

  const entries: OfferingEntry[] = [];
  const interactiveObjects: THREE.Object3D[] = [];
  let highlightedId: string | null = null;

  // Warm key illumination for the interactive offerings gallery
  const galleryLight = new THREE.PointLight(0xffcf82, 2.8, 16, 1.5);
  galleryLight.position.set(0, 2.2, 3.2);
  group.add(galleryLight);

  // Subtle floating golden constellation ring hovering beneath the offerings
  const orbitGuideMat = new THREE.MeshBasicMaterial({
    color: 0xffd578,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const orbitRing = new THREE.Mesh(new THREE.RingGeometry(2.85, 2.93, 64), orbitGuideMat);
  orbitRing.rotation.x = -Math.PI * 0.5;
  orbitRing.position.y = -0.82;
  group.add(orbitRing);

  // Helper to wrap each hero sculpture with highlight ring, halo, hit-zone, and offeringId tags
  const registerOffering = (
    id: string,
    visualGroup: THREE.Group,
    basePos: THREE.Vector3,
    ringRadius: number,
    bobPhase: number,
    baseRotY = 0,
    hotspotOffset = new THREE.Vector3(0, 0.55, 0)
  ) => {
    const pivot = new THREE.Group();
    pivot.position.copy(basePos);
    group.add(pivot);

    visualGroup.rotation.y = baseRotY;
    pivot.add(visualGroup);

    // Subtle invisible-opacity generous raycast target so hovering feels effortless
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(ringRadius * 0.92, 12, 10),
      hitMat
    );
    hitSphere.position.y = 0.2;
    pivot.add(hitSphere);

    // Golden highlight glow ring that appears smoothly when hovered/selected
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(ringRadius, 0.026, 10, 40),
      glowRingMat
    );
    glowRing.rotation.x = Math.PI * 0.5;
    glowRing.position.y = 0.08;
    pivot.add(glowRing);

    const haloMat = new THREE.SpriteMaterial({
      map: assets.glowSpriteTex,
      color: 0xffc864,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const haloSprite = new THREE.Sprite(haloMat);
    haloSprite.scale.set(ringRadius * 2.5, ringRadius * 2.5, 1);
    haloSprite.position.y = 0.25;
    pivot.add(haloSprite);

    // CRITICAL: Tag EVERY mesh inside this offering with offeringId for clean raycasting
    tagOfferingId(pivot, id);
    interactiveObjects.push(pivot);

    entries.push({
      id,
      pivot,
      visualGroup,
      glowRing,
      glowRingMat,
      haloSprite,
      haloMat,
      basePos: basePos.clone(),
      baseRotY,
      bobPhase,
      bobAmp: 0.11,
      hotspotOffset,
      currentScale: 1,
      currentGlow: 0,
    });
  };

  // -------------------------------------------------------------------------
  // 1. `soop` — Center-Back Woven Bamboo Soop & Daura Brimming with Offerings
  // -------------------------------------------------------------------------
  const soopHero = new THREE.Group();
  const soopTray = createWovenSoop(1.38);
  soopTray.rotation.x = 0.32;
  soopTray.position.set(-0.22, 0.15, 0.18);
  soopHero.add(soopTray);

  // Fill Soop with mini Thekuas, citrus fruit, marigold blossoms & crimson sacred cloth
  const miniCloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.72),
    assets.saffronClothMat
  );
  miniCloth.rotation.x = -Math.PI * 0.5;
  miniCloth.position.set(0, 0.055, -0.04);
  soopTray.add(miniCloth);

  const t1 = createThekua(0.58);
  t1.position.set(-0.26, 0.12, 0.12);
  const t2 = createThekua(0.56);
  t2.position.set(-0.08, 0.18, -0.06);
  t2.rotation.z = 0.18;
  soopTray.add(t1, t2);

  const citrusMat = new THREE.MeshStandardMaterial({
    color: 0xd8b824,
    roughness: 0.52,
    metalness: 0.04,
  });
  const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), citrusMat);
  fruit.position.set(0.26, 0.21, -0.06);
  soopTray.add(fruit);

  const miniFlower1 = createMarigoldBlossom(0.65, 'orange');
  miniFlower1.position.set(0.24, 0.15, 0.28);
  const miniFlower2 = createMarigoldBlossom(0.58, 'yellow');
  miniFlower2.position.set(-0.34, 0.14, -0.22);
  soopTray.add(miniFlower1, miniFlower2);

  // Accompanying woven bamboo Daura basket behind-right of the Soop
  const daura = createWovenDaura(0.82);
  daura.position.set(0.82, 0.06, -0.58);
  daura.rotation.z = -0.14;
  soopHero.add(daura);

  const dauraCloth = new THREE.Mesh(
    new THREE.SphereGeometry(0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    assets.crimsonClothMat
  );
  dauraCloth.position.y = 0.42;
  daura.add(dauraCloth);

  registerOffering(
    'soop',
    soopHero,
    new THREE.Vector3(0.0, 0.72, -0.85),
    1.32,
    0.0,
    -0.08,
    new THREE.Vector3(0, 0.85, 0)
  );

  // -------------------------------------------------------------------------
  // 2. `thekua` — Front-Left Stack of 4 Embossed Golden-Brown Thekua Cookies
  // -------------------------------------------------------------------------
  const thekuaHero = new THREE.Group();
  // Small curved banana leaf coaster beneath the stack
  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.58, 0.03, 20), assets.bananaLeafMat);
  coaster.position.y = -0.02;
  thekuaHero.add(coaster);

  const thekuaSpecs = [
    { x: -0.06, y: 0.09, z: 0.02, ry: 0.2, rz: 0.03 },
    { x: 0.08, y: 0.23, z: -0.04, ry: 1.1, rz: -0.05 },
    { x: -0.04, y: 0.37, z: 0.05, ry: 2.0, rz: 0.04 },
    { x: 0.02, y: 0.52, z: -0.01, ry: 0.55, rz: 0.16 },
  ];
  for (const s of thekuaSpecs) {
    const cookie = createThekua(1.36);
    cookie.position.set(s.x, s.y, s.z);
    cookie.rotation.set(0.18, s.ry, s.rz);
    thekuaHero.add(cookie);
  }
  thekuaHero.rotation.x = 0.26;

  registerOffering(
    'thekua',
    thekuaHero,
    new THREE.Vector3(-2.32, 0.14, 0.88),
    0.82,
    1.1,
    0.32,
    new THREE.Vector3(0, 0.72, 0)
  );

  // -------------------------------------------------------------------------
  // 3. `ganna` — Right-Back Twin Tied Green-Gold Sugarcane Stalks with Leaves
  // -------------------------------------------------------------------------
  const gannaHero = new THREE.Group();
  const cane1 = createSugarcane(2.85);
  cane1.position.set(-0.14, -1.15, 0);
  cane1.rotation.z = -0.14;
  gannaHero.add(cane1);

  const cane2 = createSugarcane(2.75);
  cane2.position.set(0.14, -1.12, 0.06);
  cane2.rotation.z = 0.14;
  cane2.rotation.y = 0.8;
  gannaHero.add(cane2);

  // Saffron & crimson ceremonial tie ribbon binding the twin stalks
  const tieBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.165, 0.038, 10, 20),
    assets.saffronClothMat
  );
  tieBand.rotation.x = Math.PI * 0.5;
  tieBand.position.set(0, 0.15, 0.03);
  gannaHero.add(tieBand);

  const ribbonTailGeo = new THREE.PlaneGeometry(0.12, 0.58);
  const tail1 = new THREE.Mesh(ribbonTailGeo, assets.crimsonClothMat);
  tail1.position.set(-0.1, -0.12, 0.18);
  tail1.rotation.z = 0.25;
  const tail2 = new THREE.Mesh(ribbonTailGeo, assets.saffronClothMat);
  tail2.position.set(0.1, -0.14, 0.18);
  tail2.rotation.z = -0.28;
  gannaHero.add(tail1, tail2);

  registerOffering(
    'ganna',
    gannaHero,
    new THREE.Vector3(2.62, 0.62, -0.45),
    0.96,
    2.2,
    -0.35,
    new THREE.Vector3(0, 1.05, 0)
  );

  // -------------------------------------------------------------------------
  // 4. `coconut` — Left-Back Sacred Green-Gold Coconut & Golden Banana Bunch
  // -------------------------------------------------------------------------
  const coconutHero = new THREE.Group();
  const greenCoconutMat = new THREE.MeshStandardMaterial({
    color: 0x6f962e,
    roughness: 0.52,
    metalness: 0.04,
  });
  const coconutMesh = new THREE.Mesh(new THREE.SphereGeometry(0.42, 22, 18), greenCoconutMat);
  coconutMesh.scale.set(0.92, 1.18, 0.92);
  coconutMesh.position.set(-0.16, 0.28, 0.05);
  coconutMesh.rotation.z = 0.14;
  coconutHero.add(coconutMesh);

  // Calyx crown & vermilion tilak on the sacred coconut
  const calyx = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.22, 0.09, 10),
    assets.coconutMat
  );
  calyx.position.set(-0.22, 0.74, 0.05);
  calyx.rotation.z = 0.14;
  coconutHero.add(calyx);

  const tilak = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), assets.sindoorMat);
  tilak.scale.set(0.75, 1.7, 0.35);
  tilak.position.set(-0.14, 0.34, 0.43);
  coconutHero.add(tilak);

  // Curved fresh golden banana bunch cradled beside the coconut
  const bunch = createBananaBunch(1.05);
  bunch.position.set(0.42, 0.22, 0.12);
  bunch.rotation.set(0.32, -0.35, -0.25);
  coconutHero.add(bunch);

  registerOffering(
    'coconut',
    coconutHero,
    new THREE.Vector3(-2.62, 0.9, -0.62),
    0.92,
    3.1,
    0.35,
    new THREE.Vector3(0, 0.82, 0)
  );

  // -------------------------------------------------------------------------
  // 5. `sindoor` — Front-Right Brass Bowl of Vermilion Sindoor, Ginger & Citrus
  // -------------------------------------------------------------------------
  const sindoorHero = new THREE.Group();

  // Ornate gleaming brass Sindoor bowl
  const bowlPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.22, 0.08),
    new THREE.Vector2(0.42, 0.22),
    new THREE.Vector2(0.46, 0.38),
    new THREE.Vector2(0.41, 0.4),
    new THREE.Vector2(0.34, 0.24),
  ];
  const brassBowl = new THREE.Mesh(new THREE.LatheGeometry(bowlPts, 28), assets.brassMat);
  brassBowl.position.set(-0.08, 0, 0.05);
  sindoorHero.add(brassBowl);

  // Vibrant sculpted conical mound of vermilion Sindoor
  const sindoorMound = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.36, 24),
    assets.sindoorMat
  );
  sindoorMound.position.set(-0.08, 0.45, 0.05);
  sindoorHero.add(sindoorMound);

  // Fresh Chhath citrus (Dabh Nimbu / Pomelo) beside the bowl
  const pomeloMat = new THREE.MeshStandardMaterial({
    color: 0xd9c236,
    roughness: 0.56,
    metalness: 0.04,
  });
  const pomelo = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 14), pomeloMat);
  pomelo.position.set(0.46, 0.2, -0.14);
  sindoorHero.add(pomelo);

  // Sculpted fresh ginger root (Adrak) with natural branching rhizome lobes
  const gingerMat = new THREE.MeshStandardMaterial({
    color: 0xc99c5d,
    roughness: 0.78,
    metalness: 0.02,
  });
  const gingerGroup = new THREE.Group();
  const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), gingerMat);
  g1.scale.set(1.5, 0.85, 0.9);
  const g2 = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), gingerMat);
  g2.position.set(0.13, 0.04, 0.06);
  g2.scale.set(1.2, 0.85, 0.9);
  const g3 = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), gingerMat);
  g3.position.set(-0.12, 0.03, 0.08);
  gingerGroup.add(g1, g2, g3);
  gingerGroup.position.set(0.34, 0.1, 0.34);
  sindoorHero.add(gingerGroup);

  registerOffering(
    'sindoor',
    sindoorHero,
    new THREE.Vector3(2.28, 0.12, 0.92),
    0.84,
    4.2,
    -0.32,
    new THREE.Vector3(0, 0.75, 0)
  );

  // -------------------------------------------------------------------------
  // 6. `diya` — Front-Center-Low Ornate 5-Wick Panchmukhi Terracotta Diya
  // -------------------------------------------------------------------------
  const diyaHero = new THREE.Group();

  // Ornate raised terracotta pedestal + sculpted 5-spout Panchmukhi bowl
  const pedPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.22, 0.1),
    new THREE.Vector2(0.18, 0.22),
    new THREE.Vector2(0.46, 0.36),
    new THREE.Vector2(0.52, 0.48),
    new THREE.Vector2(0.47, 0.5),
    new THREE.Vector2(0.36, 0.36),
    new THREE.Vector2(0.0, 0.32),
  ];
  const panchBowl = new THREE.Mesh(new THREE.LatheGeometry(pedPts, 30), assets.terracottaMat);
  diyaHero.add(panchBowl);

  // Decorative brass trim band around the sculpted terracotta lamp
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.022, 8, 30), assets.brassMat);
  trim.rotation.x = Math.PI * 0.5;
  trim.position.y = 0.46;
  diyaHero.add(trim);

  // Golden ghee pool
  const ghee = new THREE.Mesh(new THREE.CircleGeometry(0.42, 24), assets.gheeMat);
  ghee.rotation.x = -Math.PI * 0.5;
  ghee.position.y = 0.4;
  diyaHero.add(ghee);

  // 5 pinched spouts with cotton wicks & animated GLSL flames
  const spoutGeo = new THREE.ConeGeometry(0.11, 0.24, 4);
  spoutGeo.rotateX(Math.PI * 0.5);
  spoutGeo.scale(1.0, 0.45, 1.0);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.y = a;

    const spout = new THREE.Mesh(spoutGeo, assets.terracottaMat);
    spout.position.set(0, 0.44, 0.54);
    arm.add(spout);

    const wick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.024, 0.2, 8),
      assets.wickMat
    );
    wick.rotation.x = Math.PI * 0.35;
    wick.position.set(0, 0.46, 0.42);
    arm.add(wick);

    const flame = new THREE.Mesh(assets.diyaFlameGeo, createDiyaFlameMaterial(i * 1.25));
    flame.scale.setScalar(1.15);
    flame.position.set(0, 0.5, 0.5);
    arm.add(flame);

    diyaHero.add(arm);
  }

  // Warm central glow sprite & subtle PointLight for the Panchmukhi Diya
  const diyaHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: assets.glowSpriteTex,
      color: 0xffb347,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  diyaHalo.scale.set(2.1, 2.1, 1);
  diyaHalo.position.y = 0.72;
  diyaHero.add(diyaHalo);

  registerOffering(
    'diya',
    diyaHero,
    new THREE.Vector3(0.0, -0.34, 1.58),
    0.85,
    5.1,
    0.0,
    new THREE.Vector3(0, 0.92, 0)
  );

  // -------------------------------------------------------------------------
  // Floating Golden Dust Sparkles Connecting the Constellation
  // -------------------------------------------------------------------------
  const sparkCount = 56;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSeed = new Float32Array(sparkCount * 3);
  for (let i = 0; i < sparkCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 1.2 + Math.random() * 2.8;
    const y = -0.6 + Math.random() * 2.4;
    sparkPos[i * 3] = Math.cos(a) * r;
    sparkPos[i * 3 + 1] = y;
    sparkPos[i * 3 + 2] = Math.sin(a) * r * 0.65;
    sparkSeed[i * 3] = a;
    sparkSeed[i * 3 + 1] = r;
    sparkSeed[i * 3 + 2] = y;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe48f,
    size: 0.16,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sparkles = new THREE.Points(sparkGeo, sparkMat);
  group.add(sparkles);

  // -------------------------------------------------------------------------
  // Interactive Highlighting & Live Hotspot Projection Helpers
  // -------------------------------------------------------------------------
  const setHighlightedOffering = (offeringId: string | null) => {
    highlightedId = offeringId;
  };

  const getInteractiveObjects = (): THREE.Object3D[] => interactiveObjects;

  const getHotspotPositions = (): Array<{ id: string; worldPos: THREE.Vector3 }> => {
    group.updateWorldMatrix(true, true);
    return entries.map((e) => {
      const worldPos = e.hotspotOffset.clone();
      e.pivot.localToWorld(worldPos);
      return { id: e.id, worldPos };
    });
  };

  // -------------------------------------------------------------------------
  // Per-Frame Harmonic Floating & Highlight Smooth Interpolation
  // -------------------------------------------------------------------------
  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;
    const lerpRate = Math.min(1, ctx.delta * 7.5);

    orbitRing.rotation.z = t * 0.12;
    orbitGuideMat.opacity = 0.14 + ctx.weight * 0.14;

    for (const e of entries) {
      const isHighlighted = highlightedId === e.id;

      // Gentle weightless harmonic bobbing
      const bobY = Math.sin(t * 1.15 + e.bobPhase) * e.bobAmp;
      const lift = isHighlighted ? 0.18 : 0.0;
      e.pivot.position.y = THREE.MathUtils.lerp(
        e.pivot.position.y,
        e.basePos.y + bobY + lift,
        lerpRate
      );

      // Smoothly scale up to 1.18x when highlighted
      const targetScale = isHighlighted ? 1.18 : 1.0;
      e.currentScale = THREE.MathUtils.lerp(e.currentScale, targetScale, lerpRate);
      e.pivot.scale.setScalar(e.currentScale);

      // Smoothly illuminate golden halo ring & gently orbit highlighted sculpture
      const targetGlow = isHighlighted ? 1.0 : 0.0;
      e.currentGlow = THREE.MathUtils.lerp(e.currentGlow, targetGlow, lerpRate);

      e.glowRingMat.opacity = e.currentGlow * (0.68 + Math.sin(t * 4.0) * 0.14);
      e.glowRing.rotation.z = t * 1.25;
      e.glowRing.rotation.x = Math.PI * 0.5 + Math.sin(t * 1.6 + e.bobPhase) * 0.16;
      e.haloMat.opacity = 0.12 + e.currentGlow * 0.42;

      if (isHighlighted) {
        e.visualGroup.rotation.y += ctx.delta * 0.95;
      } else {
        const idleRot = e.baseRotY + Math.sin(t * 0.45 + e.bobPhase) * 0.18;
        e.visualGroup.rotation.y = THREE.MathUtils.lerp(
          e.visualGroup.rotation.y,
          idleRot,
          lerpRate * 0.5
        );
      }
    }

    // Gentle orbital drift of golden constellation dust
    const sAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sparkCount; i++) {
      const a = sparkSeed[i * 3] + t * 0.16;
      const r = sparkSeed[i * 3 + 1];
      const y = sparkSeed[i * 3 + 2] + Math.sin(t * 0.9 + i) * 0.16;
      sAttr.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r * 0.65);
    }
    sAttr.needsUpdate = true;
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
    getInteractiveObjects,
    setHighlightedOffering,
    getHotspotPositions,
  };
}
