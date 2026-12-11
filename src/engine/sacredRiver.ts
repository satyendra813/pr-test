import * as THREE from 'three';
import { InterpolatedAtmosphere } from './atmosphere';

export interface SacredRiverController {
  group: THREE.Group;
  update(elapsed: number, atmosphere: InterpolatedAtmosphere, cameraPos: THREE.Vector3): void;
  dispose(): void;
}

const WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vWorldPos;
  varying float vWaveHeight;

  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);

    // Multi-directional tranquil Ganga surface ripples (world-space locked)
    float w1 = sin(worldPosition.x * 0.28 + worldPosition.z * 0.16 + uTime * 0.85) * 0.026;
    float w2 = cos(worldPosition.x * 0.19 - worldPosition.z * 0.31 + uTime * 0.68) * 0.022;
    float w3 = sin((worldPosition.x * 0.52 + worldPosition.z * 0.44) - uTime * 1.15) * 0.011;
    float w4 = cos((worldPosition.x * 0.11 + worldPosition.z * 0.09) + uTime * 0.42) * 0.016;

    // Dampen vertical displacement gently near dioramas & far horizon
    float wave = w1 + w2 + w3 + w4;
    worldPosition.y += wave;

    vWorldPos = worldPosition.xyz;
    vWaveHeight = wave;

    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uWaterDeep;
  uniform vec3 uWaterShallow;
  uniform vec3 uWaterSpecular;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uSunDir;
  uniform float uSunScale;
  uniform float uStarOpacity;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying float vWaveHeight;

  // Smooth procedural value noise for organic micro-ripples
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  // Analytical layered ripple normal in world space
  vec3 computeWaterNormal(vec2 xz, float t, float distAtten) {
    float dx = 0.0;
    float dz = 0.0;

    // Primary slow swells drifting gently toward viewer (+Z)
    float p1 = xz.x * 0.42 + xz.y * 0.68 - t * 0.92;
    dx += cos(p1) * 0.42 * 0.065;
    dz += cos(p1) * 0.68 * 0.065;

    float p2 = -xz.x * 0.58 + xz.y * 0.85 - t * 1.18;
    dx += -cos(p2) * 0.58 * 0.052;
    dz += cos(p2) * 0.85 * 0.052;

    // Cross ripples for diamond-shaped sunlight glints
    float p3 = xz.x * 1.35 + xz.y * 1.95 - t * 1.65;
    dx += cos(p3) * 1.35 * 0.026;
    dz += cos(p3) * 1.95 * 0.026;

    float p4 = -xz.x * 1.75 + xz.y * 2.45 + t * 1.42;
    dx += -cos(p4) * 1.75 * 0.020;
    dz += cos(p4) * 2.45 * 0.020;

    // Fine organic micro-facets using noise derivatives
    vec2 uvA = xz * 0.62 + vec2(t * 0.14, -t * 0.28);
    vec2 uvB = xz * 1.45 + vec2(-t * 0.19, -t * 0.36);
    float eps = 0.12;
    float nA0 = noise2D(uvA);
    float nAx = noise2D(uvA + vec2(eps, 0.0));
    float nAz = noise2D(uvA + vec2(0.0, eps));
    float nB0 = noise2D(uvB);
    float nBx = noise2D(uvB + vec2(eps, 0.0));
    float nBz = noise2D(uvB + vec2(0.0, eps));

    dx += ((nAx - nA0) * 0.42 + (nBx - nB0) * 0.28) * distAtten;
    dz += ((nAz - nA0) * 0.58 + (nBz - nB0) * 0.38) * distAtten;

    // Attenuate normal roughness softly at long range to prevent aliasing shimmer
    float strength = mix(0.28, 1.0, distAtten);
    return normalize(vec3(-dx * strength, 1.0, -dz * strength));
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 0.0001);

    float distAtten = 1.0 - smoothstep(20.0, 145.0, dist);
    vec3 N = computeWaterNormal(vWorldPos.xz, uTime, distAtten);

    // 1. Fresnel sky-to-water reflection
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.04 + 0.96 * pow(1.0 - NdotV, 4.2);

    // Channel depth profile: slightly shallower warm glow near shores & wave crests
    float bankProximity = smoothstep(14.0, 36.0, abs(vWorldPos.x));
    float shallowMix = clamp(0.28 + 0.35 * bankProximity + vWaveHeight * 4.0 + (1.0 - NdotV) * 0.25, 0.0, 1.0);
    vec3 baseWater = mix(uWaterDeep, uWaterShallow, shallowMix);

    // Reflected sky gradient
    vec3 R = reflect(-V, N);
    float reflY = clamp(R.y, 0.0, 1.0);
    vec3 skyRefl = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.35, reflY));
    skyRefl = mix(skyRefl, uSkyTop, smoothstep(0.25, 0.85, reflY));

    vec3 col = mix(baseWater, skyRefl, clamp(fresnel * 0.88, 0.0, 0.92));

    // 2. Dazzling shimmering golden Sun reflection path (anisotropic specular glints)
    vec3 sunDir = normalize(uSunDir);
    float sunAbove = smoothstep(-0.04, 0.05, sunDir.y);

    // Lift low-angle reflection vector slightly for a broader golden path across foreground water
    vec3 effectiveSunDir = normalize(vec3(sunDir.x, max(sunDir.y, 0.065), sunDir.z));
    vec3 H = normalize(effectiveSunDir + V);
    float NdotH = max(dot(N, H), 0.0);

    // Anisotropic spread: tight horizontally, flowing down the river toward the viewer
    vec2 viewHoriz = normalize(vec2(-V.x, -V.z) + vec2(0.0001));
    vec2 sunHoriz = normalize(effectiveSunDir.xz + vec2(0.0001));
    float azAlign = max(dot(viewHoriz, sunHoriz), 0.0);

    // Broad molten path + sparkling diamond glints
    float broadPath = pow(azAlign, 12.0 / max(uSunScale, 0.55)) * pow(NdotH, 16.0) * 0.95;
    float tightGlints = pow(max(dot(R, effectiveSunDir), 0.0), 95.0) * 1.45;
    float sparkleGlints = pow(NdotH, 260.0) * (1.8 + 0.8 * uSunScale);

    // Break glints organically with ripple peaks
    float rippleSparkle = smoothstep(0.35, 0.92, noise2D(vWorldPos.xz * 1.9 + vec2(0.0, -uTime * 0.95)));
    float sunSpec = (broadPath + tightGlints * (0.55 + 0.65 * rippleSparkle) + sparkleGlints * (0.45 + 0.95 * rippleSparkle)) * sunAbove;

    vec3 sunSpecColor = mix(uSunGlowColor, uWaterSpecular, 0.55);
    col += sunSpecColor * sunSpec * (0.85 + 0.4 * uSunScale);
    col += uSunColor * sparkleGlints * sunAbove * 0.55;

    // 3. Soft twilight & night lantern/starlight reflection path (Kosi Bharna magic)
    float nightFactor = clamp(uStarOpacity * 0.85 + (1.0 - sunAbove) * 0.6, 0.0, 1.0);
    if (nightFactor > 0.01) {
      float channelCoord = vWorldPos.x * 0.075;
      float centerChannel = exp(-(channelCoord * channelCoord));
      float nightShimmer = pow(NdotH, 42.0) * 0.55 + pow(NdotH, 160.0) * 0.95 * rippleSparkle;
      float starGlint = pow(max(0.0, noise2D(vWorldPos.xz * 2.4 + vec2(uTime * 0.25, -uTime * 0.55)) - 0.62) / 0.38, 3.0);

      col += uWaterSpecular * nightShimmer * (0.35 + 0.65 * centerChannel) * nightFactor * 0.72;
      col += mix(uSkyHorizon, vec3(0.85, 0.92, 1.0), 0.45) * starGlint * fresnel * nightFactor * 0.38;
    }

    // Subtle dark-water shore shading near distant banks
    float farBankShade = smoothstep(28.0, 38.0, abs(vWorldPos.x));
    col = mix(col, col * 0.68, farBankShade * 0.65);

    // 4. Seamless horizon & distance fog blend (zero hard edges)
    float fogCoord = dist * uFogDensity;
    float expFog = 1.0 - exp(-(fogCoord * fogCoord));
    float radialHorizon = smoothstep(75.0, 225.0, dist);
    float sideFade = smoothstep(82.0, 118.0, abs(vWorldPos.x));
    float totalFog = clamp(max(expFog, max(radialHorizon, sideFade)), 0.0, 1.0);

    vec3 horizonTarget = mix(uFogColor, uSkyHorizon, 0.42 + 0.52 * radialHorizon);
    col = mix(col, horizonTarget, totalFog);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const SHORE_LIGHTS_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uNightGlow;

  attribute float aPhase;
  attribute float aSize;

  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPos.z, 1.0);
    float flicker = 0.72 + 0.28 * sin(uTime * 3.1 + aPhase) * cos(uTime * 1.9 + aPhase * 1.7);
    float distFade = 1.0 - smoothstep(90.0, 210.0, dist);

    vAlpha = flicker * distFade * (0.28 + 0.72 * uNightGlow);
    gl_PointSize = clamp((aSize * uPixelRatio * (0.85 + 0.35 * uNightGlow)) / dist, 1.5, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SHORE_LIGHTS_FRAGMENT = /* glsl */ `
  uniform vec3 uGlowColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float glow = exp(-d * d * 20.0) + pow(max(0.0, 1.0 - d * 2.0), 2.5) * 0.45;
    vec3 col = mix(uGlowColor, vec3(1.0, 0.96, 0.82), smoothstep(0.24, 0.0, d));
    gl_FragColor = vec4(col, glow * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function buildSculptedBankStrip(
  side: -1 | 1,
  material: THREE.Material
): { mesh: THREE.Mesh; geometry: THREE.BufferGeometry } {
  const width = 34;
  const length = 265;
  const geom = new THREE.PlaneGeometry(width, length, 18, 84);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const localX = pos.getX(i); // [-17 .. +17]
    const localZ = pos.getZ(i);

    // Distance inland from water's edge [0..1]
    const inland = side === 1 ? (localX + width * 0.5) / width : (width * 0.5 - localX) / width;
    const worldZ = localZ - 95;

    // Gentle rolling riverbank profile dipping slightly below y = 0 at shoreline
    const ridge1 = Math.sin(worldZ * 0.045 + side * 1.3) * 0.95;
    const ridge2 = Math.cos(worldZ * 0.11 - side * 2.1) * 0.45;
    const ridge3 = Math.sin(worldZ * 0.23 + localX * 0.18) * 0.2;

    const baseSlope = -0.35 + Math.pow(inland, 1.35) * 5.8;
    const y = baseSlope + (ridge1 + ridge2 + ridge3) * smoothstepJS(0.05, 0.45, inland);

    pos.setY(i, y);
  }

  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, material);
  // Inner shoreline edge sits at |x| = 32, extending inland to |x| = 66
  mesh.position.set(side * (32 + width * 0.5), 0, -95);
  mesh.name = side === -1 ? 'WestRiverbank' : 'EastRiverbank';
  return { mesh, geometry: geom };
}

function smoothstepJS(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function buildDistantShores(disposables: Array<{ dispose(): void }>): {
  shoresGroup: THREE.Group;
  shoreMaterial: THREE.MeshStandardMaterial;
  pavilionMaterial: THREE.MeshStandardMaterial;
  foliageMaterial: THREE.MeshStandardMaterial;
  shoreLightsUniforms: {
    uTime: { value: number };
    uPixelRatio: { value: number };
    uNightGlow: { value: number };
    uGlowColor: { value: THREE.Color };
  };
} {
  const shoresGroup = new THREE.Group();
  shoresGroup.name = 'DistantGangaShores';

  const shoreMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c2128'),
    roughness: 0.95,
    metalness: 0.02,
    flatShading: true,
  });
  const pavilionMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3c2b30'),
    roughness: 0.88,
    metalness: 0.05,
  });
  const foliageMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1d2724'),
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  disposables.push(shoreMaterial, pavilionMaterial, foliageMaterial);

  const westBank = buildSculptedBankStrip(-1, shoreMaterial);
  const eastBank = buildSculptedBankStrip(1, shoreMaterial);
  disposables.push(westBank.geometry, eastBank.geometry);
  shoresGroup.add(westBank.mesh, eastBank.mesh);

  // Shared geometries for silhouetted Ghat Chhatri Pavilions
  const plinthGeom = new THREE.BoxGeometry(4.4, 1.3, 4.4);
  const stepGeom = new THREE.BoxGeometry(5.6, 0.55, 5.6);
  const pillarGeom = new THREE.CylinderGeometry(0.14, 0.17, 2.7, 6);
  const eavesGeom = new THREE.CylinderGeometry(2.3, 2.85, 0.55, 8);
  const domeGeom = new THREE.SphereGeometry(1.75, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const finialGeom = new THREE.ConeGeometry(0.22, 0.95, 6);
  disposables.push(plinthGeom, stepGeom, pillarGeom, eavesGeom, domeGeom, finialGeom);

  const createChhatri = (scale: number): THREE.Group => {
    const g = new THREE.Group();

    const step = new THREE.Mesh(stepGeom, pavilionMaterial);
    step.position.y = 0.25;
    g.add(step);

    const plinth = new THREE.Mesh(plinthGeom, pavilionMaterial);
    plinth.position.y = 1.05;
    g.add(plinth);

    const offsets: Array<[number, number]> = [
      [-1.55, -1.55],
      [1.55, -1.55],
      [-1.55, 1.55],
      [1.55, 1.55],
    ];
    for (const [px, pz] of offsets) {
      const pillar = new THREE.Mesh(pillarGeom, pavilionMaterial);
      pillar.position.set(px, 2.95, pz);
      g.add(pillar);
    }

    const eaves = new THREE.Mesh(eavesGeom, pavilionMaterial);
    eaves.position.y = 4.5;
    g.add(eaves);

    const dome = new THREE.Mesh(domeGeom, pavilionMaterial);
    dome.position.y = 4.7;
    g.add(dome);

    const finial = new THREE.Mesh(finialGeom, pavilionMaterial);
    finial.position.y = 6.75;
    g.add(finial);

    g.scale.setScalar(scale);
    return g;
  };

  // Deterministic PRNG for peaceful, balanced far-shore composition
  let seed = 432108;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Place distant ghat pavilions peacefully along left & right shores (x = ±37..44)
  const pavilionZPositions = [-4, -34, -64, -96, -126, -158, -190];
  for (let i = 0; i < pavilionZPositions.length; i++) {
    const baseZ = pavilionZPositions[i];
    for (const side of [-1, 1] as const) {
      const x = side * (37.5 + rand() * 5.5);
      const z = baseZ + (rand() - 0.5) * 14.0;
      const chhatri = createChhatri(0.85 + rand() * 0.45);
      chhatri.position.set(x, 0.2 + rand() * 0.65, z);
      chhatri.rotation.y = rand() * Math.PI * 0.5;
      shoresGroup.add(chhatri);
    }
  }

  // Graceful silhouetted riverside palms along far shores (x = ±35..54)
  const trunkGeom = new THREE.CylinderGeometry(0.12, 0.28, 7.2, 6, 4);
  const trunkPos = trunkGeom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < trunkPos.count; i++) {
    const ty = trunkPos.getY(i) + 3.6; // [0..7.2]
    const bend = Math.pow(ty / 7.2, 2.0) * 1.1;
    trunkPos.setX(i, trunkPos.getX(i) + bend);
  }
  trunkGeom.translate(0, 3.6, 0);
  trunkGeom.computeVertexNormals();

  const frondGeom = new THREE.ConeGeometry(0.55, 3.2, 4);
  frondGeom.scale(1.0, 1.0, 0.18);
  frondGeom.rotateZ(-Math.PI * 0.42);
  frondGeom.translate(1.4, 0, 0);
  disposables.push(trunkGeom, frondGeom);

  const createPalmSilhouette = (scale: number): THREE.Group => {
    const palm = new THREE.Group();
    const trunk = new THREE.Mesh(trunkGeom, foliageMaterial);
    palm.add(trunk);

    const crown = new THREE.Group();
    crown.position.set(1.1, 7.1, 0);
    const frondCount = 6;
    for (let f = 0; f < frondCount; f++) {
      const frond = new THREE.Mesh(frondGeom, foliageMaterial);
      frond.rotation.y = (f / frondCount) * Math.PI * 2.0;
      frond.rotation.z = -0.18 - (f % 2) * 0.12;
      crown.add(frond);
    }
    palm.add(crown);
    palm.scale.setScalar(scale);
    return palm;
  };

  for (let i = 0; i < 38; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (35.5 + rand() * 17.5);
    const z = 14 - rand() * 224;
    const palm = createPalmSilhouette(0.75 + rand() * 0.65);
    palm.position.set(x, 0.35 + (Math.abs(x) - 35) * 0.12, z);
    palm.rotation.y = rand() * Math.PI * 2.0;
    shoresGroup.add(palm);
  }

  // Distant warm ghat shore diya/lantern glimmers along both shorelines
  const lightCount = 96;
  const lightPositions = new Float32Array(lightCount * 3);
  const lightPhases = new Float32Array(lightCount);
  const lightSizes = new Float32Array(lightCount);

  for (let i = 0; i < lightCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    lightPositions[i * 3] = side * (33.5 + rand() * 8.5);
    lightPositions[i * 3 + 1] = 0.35 + rand() * 2.2;
    lightPositions[i * 3 + 2] = 15 - rand() * 225;
    lightPhases[i] = rand() * Math.PI * 2.0;
    lightSizes[i] = 28.0 + rand() * 24.0;
  }

  const lightsGeom = new THREE.BufferGeometry();
  lightsGeom.setAttribute('position', new THREE.BufferAttribute(lightPositions, 3));
  lightsGeom.setAttribute('aPhase', new THREE.BufferAttribute(lightPhases, 1));
  lightsGeom.setAttribute('aSize', new THREE.BufferAttribute(lightSizes, 1));

  const shoreLightsUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uNightGlow: { value: 0.4 },
    uGlowColor: { value: new THREE.Color('#ffaa4c') },
  };

  const lightsMat = new THREE.ShaderMaterial({
    uniforms: shoreLightsUniforms,
    vertexShader: SHORE_LIGHTS_VERTEX,
    fragmentShader: SHORE_LIGHTS_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  disposables.push(lightsGeom, lightsMat);

  const shoreLights = new THREE.Points(lightsGeom, lightsMat);
  shoreLights.name = 'DistantGhatLights';
  shoreLights.frustumCulled = false;
  shoresGroup.add(shoreLights);

  return {
    shoresGroup,
    shoreMaterial,
    pavilionMaterial,
    foliageMaterial,
    shoreLightsUniforms,
  };
}

export function createSacredRiver(): SacredRiverController {
  const group = new THREE.Group();
  group.name = 'SacredGangaRiver';

  const disposables: Array<{ dispose(): void }> = [];

  // Wide expansive river mesh (width: 240, length: 320, centered around z = -85)
  const riverWidth = 240;
  const riverLength = 320;
  const segX = 110;
  const segZ = 160;
  const gridStepZ = riverLength / segZ; // 2.0 units

  const waterGeometry = new THREE.PlaneGeometry(riverWidth, riverLength, segX, segZ);
  waterGeometry.rotateX(-Math.PI / 2);

  const waterUniforms = {
    uTime: { value: 0 },
    uWaterDeep: { value: new THREE.Color('#1d1c38') },
    uWaterShallow: { value: new THREE.Color('#8a463c') },
    uWaterSpecular: { value: new THREE.Color('#ffcf78') },
    uSkyTop: { value: new THREE.Color('#1c1836') },
    uSkyMid: { value: new THREE.Color('#7d3b4d') },
    uSkyHorizon: { value: new THREE.Color('#f49a4c') },
    uSunColor: { value: new THREE.Color('#ffe299') },
    uSunGlowColor: { value: new THREE.Color('#ff9642') },
    uSunDir: { value: new THREE.Vector3(0, 0.16, -0.987) },
    uSunScale: { value: 1.15 },
    uStarOpacity: { value: 0.25 },
    uFogColor: { value: new THREE.Color('#c96f4b') },
    uFogDensity: { value: 0.0085 },
  };

  const waterMaterial = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: WATER_VERTEX_SHADER,
    fragmentShader: WATER_FRAGMENT_SHADER,
    fog: false,
  });

  disposables.push(waterGeometry, waterMaterial);

  const waterMesh = new THREE.Mesh(waterGeometry, waterMaterial);
  waterMesh.name = 'GangaWaterSurface';
  waterMesh.position.set(0, 0, -85);
  waterMesh.frustumCulled = false;
  group.add(waterMesh);

  // Distant sculpted riverbanks, silhouetted ghat chhatris, palms & shoreline diya glimmers
  const {
    shoresGroup,
    shoreMaterial,
    pavilionMaterial,
    foliageMaterial,
    shoreLightsUniforms,
  } = buildDistantShores(disposables);
  group.add(shoresGroup);

  const tempShoreTint = new THREE.Color();
  const baseShoreColor = new THREE.Color('#2d2226');
  const basePavilionColor = new THREE.Color('#423032');
  const baseFoliageColor = new THREE.Color('#1b2622');

  return {
    group,
    update(elapsed: number, atmosphere: InterpolatedAtmosphere, cameraPos: THREE.Vector3) {
      // Snap water mesh along Z to vertex grid spacing so horizon is always ~245 units ahead without vertex shimmer
      const targetZ = Math.round((cameraPos.z - 85) / gridStepZ) * gridStepZ;
      waterMesh.position.z = targetZ;

      waterUniforms.uTime.value = elapsed;
      waterUniforms.uWaterDeep.value.copy(atmosphere.waterDeep);
      waterUniforms.uWaterShallow.value.copy(atmosphere.waterShallow);
      waterUniforms.uWaterSpecular.value.copy(atmosphere.waterSpecular);
      waterUniforms.uSkyTop.value.copy(atmosphere.skyTop);
      waterUniforms.uSkyMid.value.copy(atmosphere.skyMid);
      waterUniforms.uSkyHorizon.value.copy(atmosphere.skyHorizon);
      waterUniforms.uSunColor.value.copy(atmosphere.sunColor);
      waterUniforms.uSunGlowColor.value.copy(atmosphere.sunGlowColor);
      waterUniforms.uSunDir.value.copy(atmosphere.sunDirection);
      waterUniforms.uSunScale.value = atmosphere.sunScale;
      waterUniforms.uStarOpacity.value = atmosphere.starOpacity;
      waterUniforms.uFogColor.value.copy(atmosphere.fogColor);
      waterUniforms.uFogDensity.value = atmosphere.fogDensity;

      // Harmonize distant shore silhouette hues gently with the time of day
      tempShoreTint.copy(atmosphere.fogColor).multiplyScalar(0.32);
      shoreMaterial.color.copy(baseShoreColor).lerp(tempShoreTint, 0.45);
      pavilionMaterial.color.copy(basePavilionColor).lerp(tempShoreTint, 0.35);
      foliageMaterial.color.copy(baseFoliageColor).lerp(tempShoreTint, 0.3);

      // Shore lantern glimmers brighten warmly during twilight and Kosi Bharna night
      const twilightFactor = Math.max(
        atmosphere.starOpacity,
        THREE.MathUtils.clamp(1.0 - atmosphere.sunElevation * 3.8, 0, 1)
      );
      shoreLightsUniforms.uTime.value = elapsed;
      shoreLightsUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
      shoreLightsUniforms.uNightGlow.value = twilightFactor;
      shoreLightsUniforms.uGlowColor.value.copy(atmosphere.particleColor);
    },
    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
