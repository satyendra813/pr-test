import * as THREE from 'three';
import { SCENE_ANCHORS, SceneModule, SceneUpdateContext } from '../types';
import {
  createBananaBunch,
  createDiya,
  getSharedAssets,
} from './sharedMaterials';

/**
 * Scene 2 — Day 2: Lohanda & Kharna (Clay Hearth & 36-Hour Fast)
 * Floating serene earthen courtyard platform with a sculpted traditional U-shaped
 * Mitti ka Chulha, glowing mango-wood logs, pulsing ember PointLight, rising embers
 * & soft smoke, brass/earthen Handi filled with Gur ki Kheer (Rasiya), banana leaf
 * platter with Rotis & bananas, and 7 levitating orbiting glowing diyas.
 */
export function createScene2Kharna(): SceneModule {
  const anchor = SCENE_ANCHORS[2];
  const assets = getSharedAssets();
  const group = new THREE.Group();
  group.position.set(...anchor.dioramaPos);
  // Angle slightly toward camera at front-left (-X, +Z)
  group.rotation.y = -0.38;

  // Floating courtyard assembly
  const courtyard = new THREE.Group();
  courtyard.position.y = 0.36;
  group.add(courtyard);

  // -------------------------------------------------------------------------
  // Serene Floating Earthen Courtyard Platform (Lipai mud terrace)
  // -------------------------------------------------------------------------
  const earthenMat = new THREE.MeshStandardMaterial({
    map: assets.terracottaTex,
    color: 0xc98a5b,
    roughness: 0.92,
    metalness: 0.02,
  });

  const platformBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.65, 2.25, 0.38, 32),
    earthenMat
  );
  platformBase.position.y = -0.14;
  courtyard.add(platformBase);

  const platformRim = new THREE.Mesh(
    new THREE.TorusGeometry(2.62, 0.075, 10, 36),
    assets.terracottaMat
  );
  platformRim.rotation.x = Math.PI * 0.5;
  platformRim.position.y = 0.05;
  courtyard.add(platformRim);

  // Sacred courtyard Alpana pattern beneath the hearth
  const courtyardAlpana = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 36),
    assets.alpanaMat
  );
  courtyardAlpana.rotation.x = -Math.PI * 0.5;
  courtyardAlpana.position.y = 0.058;
  courtyard.add(courtyardAlpana);

  // -------------------------------------------------------------------------
  // Traditional U-Shaped Mitti ka Chulha (Handmade Clay Hearth)
  // -------------------------------------------------------------------------
  const chulhaGroup = new THREE.Group();
  chulhaGroup.position.set(-0.42, 0.06, -0.18);
  courtyard.add(chulhaGroup);

  // Extruded horseshoe / U-shaped thick earthen clay stove walls (open toward +Z)
  const chulhaWallShape = new THREE.Shape();
  const segs = 24;
  const startA = -Math.PI * 0.25;
  const endA = Math.PI * 1.25;
  for (let i = 0; i <= segs; i++) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.cos(a) * 0.72;
    const y = Math.sin(a) * 0.72;
    if (i === 0) chulhaWallShape.moveTo(x, y);
    else chulhaWallShape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.cos(a) * 0.44;
    const y = Math.sin(a) * 0.44;
    chulhaWallShape.lineTo(x, y);
  }
  chulhaWallShape.closePath();

  const chulhaGeo = new THREE.ExtrudeGeometry(chulhaWallShape, {
    depth: 0.62,
    bevelEnabled: true,
    bevelThickness: 0.055,
    bevelSize: 0.045,
    bevelSegments: 3,
  });
  // Rotate so extrusion rises along +Y and the mouth opens toward +Z
  chulhaGeo.rotateX(-Math.PI * 0.5);
  const chulhaBody = new THREE.Mesh(chulhaGeo, assets.terracottaMat);
  chulhaGroup.add(chulhaBody);

  // Three sculpted clay pot-rest lugs (Kundi) atop the chulha rim
  const lugGeo = new THREE.SphereGeometry(0.1, 10, 8);
  lugGeo.scale(1.1, 0.8, 1.1);
  for (const a of [-Math.PI * 0.5, Math.PI * 0.12, Math.PI * 0.88]) {
    const lug = new THREE.Mesh(lugGeo, assets.terracottaMat);
    lug.position.set(Math.cos(a) * 0.56, 0.67, -Math.sin(a) * 0.56);
    chulhaGroup.add(lug);
  }

  // Glowing coal bed inside the hearth
  const emberBedMat = new THREE.MeshStandardMaterial({
    color: 0x3b1206,
    emissive: 0xff4c0a,
    emissiveIntensity: 1.5,
    roughness: 0.9,
  });
  const emberBed = new THREE.Mesh(new THREE.CircleGeometry(0.42, 18), emberBedMat);
  emberBed.rotation.x = -Math.PI * 0.5;
  emberBed.position.y = 0.04;
  chulhaGroup.add(emberBed);

  // Sacred Mango-Wood Logs jutting into the hearth opening
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x4f3018,
    roughness: 0.92,
    metalness: 0.02,
  });
  const charredTipMat = new THREE.MeshStandardMaterial({
    color: 0x260b04,
    emissive: 0xff5a12,
    emissiveIntensity: 1.8,
    roughness: 0.85,
  });

  const logSpecs = [
    { x: -0.14, z: 0.42, ry: 0.28, len: 0.85 },
    { x: 0.14, z: 0.45, ry: -0.32, len: 0.82 },
    { x: 0.0, z: 0.52, ry: 0.04, len: 0.72 },
  ];
  for (const l of logSpecs) {
    const logGroup = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.068, l.len, 8), woodMat);
    shaft.rotation.x = Math.PI * 0.5;
    logGroup.add(shaft);

    const glowingTip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), charredTipMat);
    glowingTip.position.z = -l.len * 0.5;
    logGroup.add(glowingTip);

    logGroup.position.set(l.x, 0.11, l.z);
    logGroup.rotation.y = l.ry;
    chulhaGroup.add(logGroup);
  }

  // Warm orange pulsing ember PointLight + glowing fire sprite inside hearth
  const hearthLight = new THREE.PointLight(0xff7824, 3.8, 12, 1.6);
  hearthLight.position.set(0, 0.42, 0.22);
  chulhaGroup.add(hearthLight);

  const fireCoreMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xff7b22,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireCore = new THREE.Sprite(fireCoreMat);
  fireCore.position.set(0, 0.28, 0.06);
  fireCore.scale.set(1.05, 0.85, 1);
  chulhaGroup.add(fireCore);

  // -------------------------------------------------------------------------
  // Earthen/Brass Handi Pot Filled with Rich Amber Gur ki Kheer (Rasiya)
  // -------------------------------------------------------------------------
  const handiGroup = new THREE.Group();
  handiGroup.position.set(0, 0.64, 0);
  chulhaGroup.add(handiGroup);

  const handiPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.04),
    new THREE.Vector2(0.46, 0.22),
    new THREE.Vector2(0.48, 0.38),
    new THREE.Vector2(0.36, 0.54),
    new THREE.Vector2(0.33, 0.62),
    new THREE.Vector2(0.4, 0.68),
    new THREE.Vector2(0.37, 0.7),
    new THREE.Vector2(0.3, 0.56),
  ];
  const handiBody = new THREE.Mesh(new THREE.LatheGeometry(handiPts, 28), assets.copperMat);
  handiGroup.add(handiBody);

  // Rich glistening amber-gold Gur ki Kheer (Rasiya) inside the Handi
  const kheerMat = new THREE.MeshStandardMaterial({
    color: 0xd9872b,
    emissive: 0x6b3208,
    emissiveIntensity: 0.36,
    roughness: 0.22,
    metalness: 0.12,
  });
  const kheerSurface = new THREE.Mesh(new THREE.CircleGeometry(0.32, 24), kheerMat);
  kheerSurface.rotation.x = -Math.PI * 0.5;
  kheerSurface.position.y = 0.61;
  handiGroup.add(kheerSurface);

  // Brass stirring ladle resting on Handi rim
  const ladle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.68, 8), assets.brassMat);
  ladle.position.set(0.24, 0.76, -0.05);
  ladle.rotation.z = -0.58;
  handiGroup.add(ladle);

  // -------------------------------------------------------------------------
  // Fresh Green Banana Leaf Platter with Stacked Rotis & Golden Bananas
  // -------------------------------------------------------------------------
  const leafPlatter = new THREE.Group();
  leafPlatter.position.set(1.06, 0.08, 0.42);
  leafPlatter.rotation.y = -0.45;
  courtyard.add(leafPlatter);

  // Curved fresh green banana leaf
  const platterLeafGeo = new THREE.PlaneGeometry(1.18, 1.55, 8, 10);
  const lpPos = platterLeafGeo.attributes.position;
  for (let i = 0; i < lpPos.count; i++) {
    const x = lpPos.getX(i);
    const y = lpPos.getY(i);
    const nx = x / 0.59;
    const ny = y / 0.775;
    const taper = Math.max(0.18, Math.cos(ny * Math.PI * 0.44));
    const lift = nx * nx * 0.06 + ny * ny * 0.05;
    lpPos.setXYZ(i, x * taper, y, lift);
  }
  platterLeafGeo.rotateX(-Math.PI * 0.5);
  platterLeafGeo.computeVertexNormals();
  const platterLeaf = new THREE.Mesh(platterLeafGeo, assets.bananaLeafMat);
  leafPlatter.add(platterLeaf);

  // Stacked soft wheat Rotis (3 layered golden-cream flatbreads)
  const rotiMat = new THREE.MeshStandardMaterial({
    color: 0xe8c486,
    roughness: 0.78,
    metalness: 0.02,
  });
  for (let i = 0; i < 3; i++) {
    const roti = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.29, 0.022, 20), rotiMat);
    roti.position.set(-0.08 + i * 0.02, 0.045 + i * 0.024, 0.24 - i * 0.015);
    roti.rotation.z = (i - 1) * 0.03;
    leafPlatter.add(roti);
  }

  // Fresh curved golden banana bunch beside the Rotis
  const bananas = createBananaBunch(0.72);
  bananas.position.set(0.06, 0.24, -0.32);
  bananas.rotation.x = 0.65;
  bananas.rotation.z = 0.42;
  leafPlatter.add(bananas);

  // Small terracotta bowl of Rasiya prasad on the leaf
  const prasadCup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.1, 0.12, 16),
    assets.terracottaMat
  );
  prasadCup.position.set(0.24, 0.09, 0.16);
  leafPlatter.add(prasadCup);
  const prasadFill = new THREE.Mesh(new THREE.CircleGeometry(0.135, 16), kheerMat);
  prasadFill.rotation.x = -Math.PI * 0.5;
  prasadFill.position.set(0.24, 0.145, 0.16);
  leafPlatter.add(prasadFill);

  // -------------------------------------------------------------------------
  // Animated Rising Embers & Soft Translucent Smoke Particles
  // -------------------------------------------------------------------------
  const emberCount = 46;
  const emberPos = new Float32Array(emberCount * 3);
  const emberPhase = new Float32Array(emberCount);
  for (let i = 0; i < emberCount; i++) {
    emberPhase[i] = Math.random();
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xff8c2b,
    size: 0.13,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const embers = new THREE.Points(emberGeo, emberMat);
  chulhaGroup.add(embers);

  const smokeCount = 26;
  const smokePos = new Float32Array(smokeCount * 3);
  const smokePhase = new Float32Array(smokeCount);
  for (let i = 0; i < smokeCount; i++) {
    smokePhase[i] = i / smokeCount;
  }
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({
    map: assets.softParticleTex,
    color: 0xffe4cc,
    size: 0.72,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  chulhaGroup.add(smoke);

  // -------------------------------------------------------------------------
  // 7 Glowing Terracotta Diyas Softly Levitating & Orbiting in a Sacred Halo
  // -------------------------------------------------------------------------
  const haloDiyas: Array<{ group: THREE.Group; baseAngle: number; baseY: number; radius: number }> = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const radius = 2.95 + (i % 2) * 0.28;
    const baseY = 1.05 + Math.sin(i * 1.4) * 0.32;
    const diya = createDiya(0.84, false);
    diya.group.position.set(Math.cos(a) * radius, baseY, Math.sin(a) * radius);
    group.add(diya.group);
    haloDiyas.push({ group: diya.group, baseAngle: a, baseY, radius });
  }

  // -------------------------------------------------------------------------
  // Per-Frame Ethereal Animation
  // -------------------------------------------------------------------------
  const update = (ctx: SceneUpdateContext) => {
    const t = ctx.elapsed;

    // Gentle buoyant float of the earthen courtyard
    courtyard.position.y = 0.36 + Math.sin(t * 0.95 + 1.1) * 0.095;
    courtyard.rotation.z = Math.sin(t * 0.6) * 0.018;

    // Warm organic pulsing ember glow inside the Chulha
    const firePulse = 0.85 + Math.sin(t * 5.2) * 0.12 + Math.cos(t * 8.4) * 0.06;
    hearthLight.intensity = 3.6 * firePulse;
    emberBedMat.emissiveIntensity = 1.35 * firePulse;
    fireCoreMat.opacity = 0.72 * firePulse;
    fireCore.scale.set(1.0 + firePulse * 0.12, 0.8 + firePulse * 0.14, 1);

    // Rising glowing embers
    const eAttr = emberGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < emberCount; i++) {
      emberPhase[i] = (emberPhase[i] + ctx.delta * (0.28 + (i % 5) * 0.05)) % 1.0;
      const p = emberPhase[i];
      const swirl = i * 2.1 + t * 1.2 + p * 3.5;
      const rad = 0.16 + p * 0.55;
      eAttr.setXYZ(i, Math.cos(swirl) * rad, 0.25 + p * 2.9, Math.sin(swirl) * rad + 0.12);
    }
    eAttr.needsUpdate = true;

    // Soft translucent rising sacred smoke / steam
    const sAttr = smokeGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < smokeCount; i++) {
      smokePhase[i] = (smokePhase[i] + ctx.delta * 0.16) % 1.0;
      const p = smokePhase[i];
      const driftX = Math.sin(t * 0.8 + i) * 0.26 * p;
      const driftZ = Math.cos(t * 0.6 + i * 1.3) * 0.22 * p;
      sAttr.setXYZ(i, driftX, 1.15 + p * 2.8, driftZ);
    }
    sAttr.needsUpdate = true;

    // 7 levitating diyas slowly orbiting in a sacred halo
    for (let i = 0; i < haloDiyas.length; i++) {
      const d = haloDiyas[i];
      const a = d.baseAngle + t * 0.22;
      d.group.position.x = Math.cos(a) * d.radius;
      d.group.position.z = Math.sin(a) * d.radius;
      d.group.position.y = d.baseY + Math.sin(t * 1.45 + i * 0.9) * 0.14;
      d.group.rotation.y = -a;
    }
  };

  return {
    id: anchor.id,
    index: anchor.index,
    group,
    update,
  };
}
