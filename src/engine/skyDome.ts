import * as THREE from 'three';
import { InterpolatedAtmosphere } from './atmosphere';

export interface SkyDomeController {
  mesh: THREE.Mesh;
  update(elapsed: number, atmosphere: InterpolatedAtmosphere, cameraPos: THREE.Vector3): void;
  dispose(): void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vWorldDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSkyTop;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uSunDir;
  uniform float uSunScale;
  uniform float uStarOpacity;
  uniform float uTime;

  varying vec3 vWorldDir;

  // Lightweight 3D hash for crisp procedural starfield
  float hash31(vec3 p) {
    p = fract(p * vec3(443.8975, 397.2973, 491.1871));
    p += dot(p.zxy, p.yxz + 19.19);
    return fract(p.x * p.y * p.z);
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * valueNoise(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  float starLayer(vec3 dir, float density, float sizeThreshold, float timeOffset) {
    vec3 grid = dir * density;
    vec3 cell = floor(grid);
    vec3 f = fract(grid) - 0.5;

    float h = hash31(cell);
    if (h < sizeThreshold) return 0.0;

    // Jitter star center inside cell so stars look organic, not gridded
    vec3 jitter = vec3(
      hash31(cell + 17.1) - 0.5,
      hash31(cell + 31.7) - 0.5,
      hash31(cell + 53.3) - 0.5
    ) * 0.68;

    float dist = length(f - jitter);
    float starCore = smoothstep(0.16, 0.015, dist);
    float twinkle = 0.55 + 0.45 * sin(uTime * (1.8 + fract(h * 13.7) * 3.2) + h * 62.83 + timeOffset);
    float brightness = smoothstep(sizeThreshold, 1.0, h);
    return starCore * twinkle * (0.35 + 0.65 * brightness);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float y = dir.y;

    // 1. Vertical 3-stop atmospheric gradient with velvety horizon haze
    float midFactor = smoothstep(0.0, 0.34, max(y, 0.0));
    float topFactor = smoothstep(0.18, 0.88, max(y, 0.0));
    vec3 skyCol = mix(uSkyHorizon, uSkyMid, midFactor);
    skyCol = mix(skyCol, uSkyTop, topFactor);

    // Smooth atmospheric haze band hugging the horizon
    float horizonBand = exp(-abs(y) * 11.0);
    skyCol = mix(skyCol, uSkyHorizon, horizonBand * 0.55);

    // Below horizon: blend cleanly toward fogColor so water horizon never shows a seam
    if (y < 0.0) {
      float belowT = smoothstep(0.0, -0.18, y);
      skyCol = mix(uSkyHorizon, uFogColor, belowT * 0.85);
    }

    // 2. Gentle high-altitude atmospheric cloud veils (lit warmly by Surya)
    float sunDot = dot(dir, uSunDir);
    float sunDotClamped = max(sunDot, 0.0);

    if (y > 0.015) {
      vec2 cloudUV = dir.xz / (y + 0.16) * 0.72;
      cloudUV += vec2(uTime * 0.0045, -uTime * 0.006);
      float cloud = fbmClouds(cloudUV);
      float cloudMask = smoothstep(0.52, 0.86, cloud) * smoothstep(0.015, 0.16, y) * (1.0 - smoothstep(0.52, 0.92, y));
      vec3 cloudColor = mix(uSkyMid * 1.12, uSunGlowColor, 0.32 + 0.5 * pow(sunDotClamped, 3.0));
      cloudColor = mix(cloudColor, uSkyHorizon * 1.08, 0.35);
      // Keep clouds ultra-subtle during deep night
      float cloudStrength = mix(0.22, 0.06, uStarOpacity);
      skyCol = mix(skyCol, cloudColor, cloudMask * cloudStrength);
    }

    // 3. Radiant procedural Surya (Sun) disc, multi-layered corona & god-ray shimmer
    float sunAngle = acos(clamp(sunDot, -1.0, 1.0));
    float scale = max(uSunScale, 0.25);

    // Visibility fades gracefully when sun dips below horizon (e.g., Kosi Bharna night)
    float sunAboveHorizon = smoothstep(-0.04, 0.035, uSunDir.y);
    float horizonOccult = smoothstep(-0.012, 0.014, y);

    // Broad atmospheric solar scattering bloom (persists subtly at twilight)
    float scatterBroad = pow(sunDotClamped, 4.5) * (0.28 + 0.24 * sunAboveHorizon);
    float scatterMid = pow(sunDotClamped, 18.0) * (0.38 * scale) * (0.2 + 0.8 * sunAboveHorizon);
    skyCol += uSunGlowColor * (scatterBroad + scatterMid) * (0.55 + 0.45 * horizonOccult);

    // Inner glowing solar corona & crisp solar disc
    float discRadius = 0.036 * scale;
    float sunDisc = 1.0 - smoothstep(discRadius * 0.76, discRadius * 1.06, sunAngle);
    float innerCorona = exp(-sunAngle / (0.045 * scale)) * 0.95;
    float outerCorona = exp(-sunAngle / (0.14 * scale)) * 0.42;

    // Subtle sacred radial god-ray shimmer around Surya
    vec3 refUp = abs(uSunDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 sunRight = normalize(cross(refUp, uSunDir));
    vec3 sunUp = cross(uSunDir, sunRight);
    vec3 relDir = dir - uSunDir * sunDot;
    float rayAngle = atan(dot(relDir, sunUp), dot(relDir, sunRight) + 1e-5);

    float rayWave1 = 0.5 + 0.5 * sin(rayAngle * 12.0 + uTime * 0.22);
    float rayWave2 = 0.5 + 0.5 * sin(rayAngle * 7.0 - uTime * 0.16);
    float rays = pow(max(rayWave1 * 0.6 + rayWave2 * 0.4, 0.0), 2.2);
    float rayEnvelope = exp(-sunAngle / (0.24 * scale)) * smoothstep(discRadius * 0.6, discRadius * 2.2, sunAngle);
    float godRays = rays * rayEnvelope * 0.36;

    // Combine Surya layers
    float sunIntensity = sunAboveHorizon * horizonOccult;
    vec3 solarLight = uSunGlowColor * (outerCorona + godRays)
                    + mix(uSunGlowColor, uSunColor, 0.65) * innerCorona
                    + mix(uSunColor, vec3(1.0, 0.99, 0.93), 0.55) * (sunDisc * 2.1);
    skyCol += solarLight * sunIntensity;

    // 4. Procedural twinkling starfield (fades in magically for twilight & Kosi Bharna night)
    if (uStarOpacity > 0.005 && y > 0.01) {
      float starAltitude = smoothstep(0.02, 0.24, y);
      float sunSuppress = 1.0 - smoothstep(0.92, 0.995, sunDotClamped) * sunAboveHorizon;

      float brightStars = starLayer(dir, 95.0, 0.968, 0.0);
      float fineStars = starLayer(dir, 185.0, 0.955, 2.1) * 0.68;

      // Subtle warm/cool starlight tint variation
      float tintHash = hash31(floor(dir * 95.0) + 7.3);
      vec3 starTint = mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.93, 0.78), tintHash);

      skyCol += starTint * (brightStars * 1.15 + fineStars * 0.75) * starAltitude * sunSuppress * uStarOpacity;
    }

    gl_FragColor = vec4(skyCol, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSkyDome(): SkyDomeController {
  const geometry = new THREE.SphereGeometry(420, 48, 32);

  const uniforms = {
    uSkyTop: { value: new THREE.Color('#1c1836') },
    uSkyMid: { value: new THREE.Color('#7d3b4d') },
    uSkyHorizon: { value: new THREE.Color('#f49a4c') },
    uFogColor: { value: new THREE.Color('#c96f4b') },
    uSunColor: { value: new THREE.Color('#ffe299') },
    uSunGlowColor: { value: new THREE.Color('#ff9642') },
    uSunDir: { value: new THREE.Vector3(0, 0.16, -0.987) },
    uSunScale: { value: 1.15 },
    uStarOpacity: { value: 0.25 },
    uTime: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'SacredSkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    update(elapsed: number, atmosphere: InterpolatedAtmosphere, cameraPos: THREE.Vector3) {
      mesh.position.copy(cameraPos);
      uniforms.uTime.value = elapsed;
      uniforms.uSkyTop.value.copy(atmosphere.skyTop);
      uniforms.uSkyMid.value.copy(atmosphere.skyMid);
      uniforms.uSkyHorizon.value.copy(atmosphere.skyHorizon);
      uniforms.uFogColor.value.copy(atmosphere.fogColor);
      uniforms.uSunColor.value.copy(atmosphere.sunColor);
      uniforms.uSunGlowColor.value.copy(atmosphere.sunGlowColor);
      uniforms.uSunDir.value.copy(atmosphere.sunDirection);
      uniforms.uSunScale.value = atmosphere.sunScale;
      uniforms.uStarOpacity.value = atmosphere.starOpacity;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
