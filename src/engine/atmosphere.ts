import * as THREE from 'three';
import { AtmospherePreset, SCENE_ANCHORS } from '../types';

export interface InterpolatedAtmosphere {
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  sunColor: THREE.Color;
  sunGlowColor: THREE.Color;
  sunElevation: number;
  sunAzimuth: number;
  sunScale: number;
  sunDirection: THREE.Vector3;
  fogColor: THREE.Color;
  fogDensity: number;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  waterSpecular: THREE.Color;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  sunLightIntensity: number;
  starOpacity: number;
  particleColor: THREE.Color;
}

interface ParsedAtmospherePreset {
  skyTop: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  sunColor: THREE.Color;
  sunGlowColor: THREE.Color;
  sunElevation: number;
  sunAzimuth: number;
  sunScale: number;
  fogColor: THREE.Color;
  fogDensity: number;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  waterSpecular: THREE.Color;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  sunLightIntensity: number;
  starOpacity: number;
  particleColor: THREE.Color;
}

function parsePreset(preset: AtmospherePreset): ParsedAtmospherePreset {
  return {
    skyTop: new THREE.Color(preset.skyTop),
    skyMid: new THREE.Color(preset.skyMid),
    skyHorizon: new THREE.Color(preset.skyHorizon),
    sunColor: new THREE.Color(preset.sunColor),
    sunGlowColor: new THREE.Color(preset.sunGlowColor),
    sunElevation: preset.sunElevation,
    sunAzimuth: preset.sunAzimuth,
    sunScale: preset.sunScale,
    fogColor: new THREE.Color(preset.fogColor),
    fogDensity: preset.fogDensity,
    waterDeep: new THREE.Color(preset.waterDeep),
    waterShallow: new THREE.Color(preset.waterShallow),
    waterSpecular: new THREE.Color(preset.waterSpecular),
    ambientColor: new THREE.Color(preset.ambientColor),
    ambientIntensity: preset.ambientIntensity,
    sunLightIntensity: preset.sunLightIntensity,
    starOpacity: preset.starOpacity,
    particleColor: new THREE.Color(preset.particleColor),
  };
}

const PARSED_PRESETS: ParsedAtmospherePreset[] = SCENE_ANCHORS.map((anchor) =>
  parsePreset(anchor.atmosphere)
);

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export function createAtmosphereState(): InterpolatedAtmosphere {
  const base = PARSED_PRESETS[0];
  const state: InterpolatedAtmosphere = {
    skyTop: base.skyTop.clone(),
    skyMid: base.skyMid.clone(),
    skyHorizon: base.skyHorizon.clone(),
    sunColor: base.sunColor.clone(),
    sunGlowColor: base.sunGlowColor.clone(),
    sunElevation: base.sunElevation,
    sunAzimuth: base.sunAzimuth,
    sunScale: base.sunScale,
    sunDirection: new THREE.Vector3(),
    fogColor: base.fogColor.clone(),
    fogDensity: base.fogDensity,
    waterDeep: base.waterDeep.clone(),
    waterShallow: base.waterShallow.clone(),
    waterSpecular: base.waterSpecular.clone(),
    ambientColor: base.ambientColor.clone(),
    ambientIntensity: base.ambientIntensity,
    sunLightIntensity: base.sunLightIntensity,
    starOpacity: base.starOpacity,
    particleColor: base.particleColor.clone(),
  };
  updateSunDirection(state.sunElevation, state.sunAzimuth, state.sunDirection);
  return state;
}

function updateSunDirection(
  elevation: number,
  azimuth: number,
  out: THREE.Vector3
): void {
  const cosEl = Math.cos(elevation);
  const sinEl = Math.sin(elevation);
  // River corridor faces -Z, so azimuth 0 places Surya straight ahead over the horizon
  out.set(Math.sin(azimuth) * cosEl, sinEl, -Math.cos(azimuth) * cosEl).normalize();
}

/**
 * Smoothly interpolates AtmospherePreset values across SCENE_ANCHORS
 * for any normalized progress in [0..1] using smoothstep easing between adjacent anchors.
 */
export function interpolateAtmosphere(
  progress: number,
  target: InterpolatedAtmosphere = createAtmosphereState()
): InterpolatedAtmosphere {
  const p = Math.max(0, Math.min(1, progress));
  const lastIndex = SCENE_ANCHORS.length - 1;

  let idxA = 0;
  let idxB = 0;
  let rawT = 0;

  if (p <= SCENE_ANCHORS[0].progress) {
    idxA = 0;
    idxB = 0;
    rawT = 0;
  } else if (p >= SCENE_ANCHORS[lastIndex].progress) {
    idxA = lastIndex;
    idxB = lastIndex;
    rawT = 0;
  } else {
    for (let i = 0; i < lastIndex; i++) {
      const p0 = SCENE_ANCHORS[i].progress;
      const p1 = SCENE_ANCHORS[i + 1].progress;
      if (p >= p0 && p <= p1) {
        idxA = i;
        idxB = i + 1;
        rawT = p1 > p0 ? (p - p0) / (p1 - p0) : 0;
        break;
      }
    }
  }

  const t = smoothstep01(rawT);
  const a = PARSED_PRESETS[idxA];
  const b = PARSED_PRESETS[idxB];

  target.skyTop.copy(a.skyTop).lerp(b.skyTop, t);
  target.skyMid.copy(a.skyMid).lerp(b.skyMid, t);
  target.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);
  target.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  target.sunGlowColor.copy(a.sunGlowColor).lerp(b.sunGlowColor, t);
  target.sunElevation = THREE.MathUtils.lerp(a.sunElevation, b.sunElevation, t);
  target.sunAzimuth = THREE.MathUtils.lerp(a.sunAzimuth, b.sunAzimuth, t);
  target.sunScale = THREE.MathUtils.lerp(a.sunScale, b.sunScale, t);
  target.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
  target.fogDensity = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  target.waterDeep.copy(a.waterDeep).lerp(b.waterDeep, t);
  target.waterShallow.copy(a.waterShallow).lerp(b.waterShallow, t);
  target.waterSpecular.copy(a.waterSpecular).lerp(b.waterSpecular, t);
  target.ambientColor.copy(a.ambientColor).lerp(b.ambientColor, t);
  target.ambientIntensity = THREE.MathUtils.lerp(a.ambientIntensity, b.ambientIntensity, t);
  target.sunLightIntensity = THREE.MathUtils.lerp(a.sunLightIntensity, b.sunLightIntensity, t);
  target.starOpacity = THREE.MathUtils.lerp(a.starOpacity, b.starOpacity, t);
  target.particleColor.copy(a.particleColor).lerp(b.particleColor, t);

  updateSunDirection(target.sunElevation, target.sunAzimuth, target.sunDirection);
  return target;
}

export interface AmbientParticleSystem {
  points: THREE.Points;
  update(elapsed: number, atmosphere: InterpolatedAtmosphere, pixelRatio: number): void;
  dispose(): void;
}

const PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uStarOpacity;

  attribute float aScale;
  attribute float aPhase;
  attribute float aSpeed;
  attribute float aWarmth;

  varying float vAlpha;
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    vec3 pos = position;

    // Gentle upward vertical drift looping seamlessly between y = 0.25 and y = 14.25
    float minY = 0.25;
    float heightSpan = 14.0;
    float y = minY + mod((pos.y - minY) + uTime * aSpeed, heightSpan);

    // Organic horizontal swaying and gentle longitudinal breath
    float swayX = sin(uTime * (0.45 + aSpeed * 0.55) + aPhase) * (0.65 + aScale * 0.35);
    float swayZ = cos(uTime * (0.34 + aSpeed * 0.42) + aPhase * 1.37) * 0.55;

    pos.x += swayX;
    pos.y = y;
    pos.z += swayZ;

    // Soft fade near the water surface and upper sky ceiling
    float heightRatio = (y - minY) / heightSpan;
    float verticalFade = smoothstep(0.0, 0.14, heightRatio) * (1.0 - smoothstep(0.76, 1.0, heightRatio));

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = max(-mvPosition.z, 1.0);

    // Distance attenuation so close motes stay soft and distant ones melt into haze
    float distFade = smoothstep(1.2, 4.5, dist) * (1.0 - smoothstep(55.0, 125.0, dist));

    // Fireflies/embers pulse gently and become slightly more luminous at night
    float twinkle = 0.58 + 0.42 * sin(uTime * (1.7 + aSpeed * 2.2) + aPhase * 5.0);
    float nightBoost = mix(1.0, 1.35, uStarOpacity);

    vTwinkle = twinkle;
    vWarmth = aWarmth;
    vAlpha = verticalFade * distFade * (0.55 + 0.45 * twinkle) * nightBoost;

    float baseSize = (18.0 + 22.0 * aScale) * mix(1.0, 1.18, uStarOpacity);
    gl_PointSize = clamp((baseSize * uPixelRatio) / dist, 1.5, 42.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uSunGlowColor;
  uniform float uStarOpacity;

  varying float vAlpha;
  varying float vTwinkle;
  varying float vWarmth;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Soft incandescent core + airy outer golden halo
    float core = exp(-d * d * 28.0);
    float halo = pow(max(0.0, 1.0 - d * 2.0), 2.3);
    float intensity = core * 1.15 + halo * 0.65;

    // Blend between warm sunlit pollen/ember tint and luminous pale gold core
    vec3 warmTint = mix(uColor, uSunGlowColor, vWarmth * 0.42);
    vec3 coreWhite = mix(warmTint, vec3(1.0, 0.97, 0.86), core * (0.65 + 0.25 * uStarOpacity));

    float alpha = intensity * vAlpha * (0.62 + 0.38 * vTwinkle);
    if (alpha < 0.005) discard;

    gl_FragColor = vec4(coreWhite, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Creates a global floating golden-pollen / ember / firefly particle corridor
 * spanning the entire sacred river journey (z: +25 to -210).
 */
export function createAmbientParticles(count = 1150): AmbientParticleSystem {
  const geometry = new THREE.BufferGeometry();

  const positions = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const phases = new Float32Array(count);
  const speeds = new Float32Array(count);
  const warmth = new Float32Array(count);

  // Deterministic pseudo-random generator for balanced, repeatable aesthetics
  let seed = 1082026;
  const rand = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    // Concentrate particles gracefully around the river channel with wider gentle spread
    const spread = (rand() - 0.5) * 2.0;
    const x = Math.sign(spread) * Math.pow(Math.abs(spread), 0.78) * 30.0;
    const y = 0.25 + rand() * 14.0;
    const z = 25.0 - rand() * 235.0; // z in [25 .. -210]

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    scales[i] = 0.45 + rand() * 1.15;
    phases[i] = rand() * Math.PI * 2.0;
    speeds[i] = 0.18 + rand() * 0.42;
    warmth[i] = rand();
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute('aWarmth', new THREE.BufferAttribute(warmth, 1));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uColor: { value: new THREE.Color('#ffd97d') },
    uSunGlowColor: { value: new THREE.Color('#ff9642') },
    uStarOpacity: { value: 0.25 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: PARTICLE_VERTEX_SHADER,
    fragmentShader: PARTICLE_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'SacredAmbientParticles';
  points.frustumCulled = false;

  return {
    points,
    update(elapsed: number, atmosphere: InterpolatedAtmosphere, pixelRatio: number) {
      uniforms.uTime.value = elapsed;
      uniforms.uPixelRatio.value = pixelRatio;
      uniforms.uColor.value.copy(atmosphere.particleColor);
      uniforms.uSunGlowColor.value.copy(atmosphere.sunGlowColor);
      uniforms.uStarOpacity.value = atmosphere.starOpacity;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
