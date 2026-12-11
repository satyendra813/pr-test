import * as THREE from 'three';

/**
 * Shared time uniform updated every frame so every animated diya flame shader
 * across all 7 dioramas and user-spawned Deepdaan diyas flickers in O(1).
 */
export const sharedFlameTimeUniform = { value: 0 };

export function updateSharedSceneShaders(elapsed: number): void {
  sharedFlameTimeUniform.value = elapsed;
}

// ---------------------------------------------------------------------------
// Procedural CanvasTexture Generators
// ---------------------------------------------------------------------------

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createBambooTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  // Warm golden woven bamboo base
  ctx.fillStyle = '#9e7538';
  ctx.fillRect(0, 0, 256, 256);

  const cell = 16;
  const cols = 256 / cell;
  const rows = 256 / cell;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cell;
      const y = r * cell;
      const isHoriz = (r + c) % 2 === 0;

      const grad = isHoriz
        ? ctx.createLinearGradient(x, y, x, y + cell)
        : ctx.createLinearGradient(x, y, x + cell, y);

      const hueShift = ((r * 7 + c * 13) % 11) - 5;
      const bright = `rgb(${214 + hueShift}, ${172 + hueShift}, ${98 + Math.floor(hueShift * 0.6)})`;
      const mid = `rgb(${182 + hueShift}, ${139 + hueShift}, ${72 + Math.floor(hueShift * 0.5)})`;
      const dark = `rgb(${112 + hueShift}, ${81 + hueShift}, ${38})`;

      grad.addColorStop(0.0, dark);
      grad.addColorStop(0.18, mid);
      grad.addColorStop(0.5, bright);
      grad.addColorStop(0.82, mid);
      grad.addColorStop(1.0, dark);

      ctx.fillStyle = grad;
      ctx.fillRect(x + 0.5, y + 0.5, cell - 1, cell - 1);

      // Subtle fibrous striations along the strip direction
      ctx.strokeStyle = 'rgba(72, 46, 16, 0.22)';
      ctx.lineWidth = 0.7;
      for (let s = 3; s < cell - 2; s += 4) {
        ctx.beginPath();
        if (isHoriz) {
          ctx.moveTo(x + 1, y + s);
          ctx.lineTo(x + cell - 1, y + s);
        } else {
          ctx.moveTo(x + s, y + 1);
          ctx.lineTo(x + s, y + cell - 1);
        }
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTerracottaTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  // Warm baked river-clay base gradient
  const baseGrad = ctx.createLinearGradient(0, 0, 0, 256);
  baseGrad.addColorStop(0, '#c66842');
  baseGrad.addColorStop(0.5, '#b85a36');
  baseGrad.addColorStop(1, '#9e4728');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Potter's wheel horizontal striations
  for (let y = 0; y < 256; y += 3) {
    const alpha = 0.04 + Math.sin(y * 0.37) * 0.03;
    ctx.fillStyle = y % 6 === 0 ? `rgba(255, 192, 148, ${alpha})` : `rgba(68, 25, 12, ${alpha})`;
    ctx.fillRect(0, y, 256, 2);
  }

  // Natural clay mineral speckles (deterministic pseudo-random)
  let seed = 4217;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 0.6 + rand() * 1.6;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(242, 168, 120, ${0.06 + rand() * 0.1})`
        : `rgba(76, 29, 14, ${0.07 + rand() * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createThekuaTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  // Deep golden-caramel toasted wheat & jaggery cookie base
  const rad = ctx.createRadialGradient(cx, cy, 12, cx, cy, 126);
  rad.addColorStop(0.0, '#d68c3e');
  rad.addColorStop(0.55, '#b86826');
  rad.addColorStop(0.88, '#8f4716');
  rad.addColorStop(1.0, '#6e320d');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle baked whole-wheat grain speckles
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle =
      rand() > 0.45
        ? `rgba(255, 214, 138, ${0.07 + rand() * 0.1})`
        : `rgba(78, 30, 6, ${0.08 + rand() * 0.12})`;
    ctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }

  // Traditional carved wooden sancha leaf & solar petal motif
  ctx.save();
  ctx.translate(cx, cy);

  // Outer scalloped beaded ring
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const bx = Math.cos(a) * 96;
    const by = Math.sin(a) * 96;
    ctx.fillStyle = 'rgba(72, 28, 6, 0.55)';
    ctx.beginPath();
    ctx.arc(bx + 1.5, by + 1.5, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(248, 194, 108, 0.72)';
    ctx.beginPath();
    ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Carved sunburst / leaf veins
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);

    // Shadowed groove
    ctx.strokeStyle = 'rgba(66, 26, 6, 0.68)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.quadraticCurveTo(50, -14, 82, 0);
    ctx.stroke();

    // Raised golden-toasted ridge
    ctx.strokeStyle = 'rgba(255, 206, 122, 0.65)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(16, -2);
    ctx.quadraticCurveTo(50, -16, 80, -2);
    ctx.stroke();
    ctx.restore();
  }

  // Central carved lotus/sun medallion
  ctx.strokeStyle = 'rgba(68, 26, 6, 0.75)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(252, 204, 122, 0.8)';
  ctx.beginPath();
  ctx.arc(0, 0, 11, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSandstoneTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  // Warm Ganga ghat sandstone base
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#d2b28a');
  g.addColorStop(0.5, '#c29f76');
  g.addColorStop(1, '#ae885e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Sedimentary mineral bands
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.14) * 0.5 + 0.5;
    ctx.fillStyle =
      wave > 0.5
        ? `rgba(245, 224, 190, ${0.05 * wave})`
        : `rgba(92, 66, 40, ${0.06 * (1 - wave)})`;
    ctx.fillRect(0, y, 256, 2);
  }

  // Carved ashlar stone block joints
  ctx.strokeStyle = 'rgba(72, 50, 30, 0.34)';
  ctx.lineWidth = 2;
  const rowH = 64;
  for (let r = 0; r < 4; r++) {
    const y = r * rowH;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();

    const offset = (r % 2) * 64;
    for (let x = offset; x < 256; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + rowH);
      ctx.stroke();
    }
  }

  // Fine stone grain
  let seed = 31337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(255, 238, 210, ${0.06 + rand() * 0.08})`
        : `rgba(74, 52, 32, ${0.06 + rand() * 0.09})`;
    ctx.fillRect(rand() * 256, rand() * 256, 1.8, 1.8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createMarigoldTexture(variant: 'orange' | 'yellow' = 'orange'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  const isOrange = variant === 'orange';
  const rad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 124);
  if (isOrange) {
    rad.addColorStop(0.0, '#ffe066');
    rad.addColorStop(0.35, '#ff8c1a');
    rad.addColorStop(0.75, '#e8580c');
    rad.addColorStop(1.0, '#b83606');
  } else {
    rad.addColorStop(0.0, '#fff4a3');
    rad.addColorStop(0.4, '#ffd22e');
    rad.addColorStop(0.8, '#f0a30a');
    rad.addColorStop(1.0, '#c47104');
  }
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, 256, 256);

  // Ruffled concentric marigold petals
  ctx.save();
  ctx.translate(cx, cy);
  for (let ring = 4; ring >= 1; ring--) {
    const count = 10 + ring * 6;
    const radius = ring * 26;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.27;
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle =
        ring % 2 === 0
          ? isOrange
            ? 'rgba(255, 178, 56, 0.55)'
            : 'rgba(255, 244, 156, 0.58)'
          : isOrange
            ? 'rgba(186, 48, 8, 0.35)'
            : 'rgba(208, 126, 6, 0.34)';
      ctx.beginPath();
      ctx.ellipse(radius, 0, 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBananaLeafTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);

  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.0, '#2a6b28');
  g.addColorStop(0.47, '#3f8f34');
  g.addColorStop(0.5, '#78b84c'); // central midrib
  g.addColorStop(0.53, '#3f8f34');
  g.addColorStop(1.0, '#245e22');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Parallel diagonal leaf veins
  ctx.strokeStyle = 'rgba(154, 212, 92, 0.28)';
  ctx.lineWidth = 1.4;
  for (let y = -40; y < 300; y += 7) {
    ctx.beginPath();
    ctx.moveTo(128, y);
    ctx.lineTo(0, y + 32);
    ctx.moveTo(128, y);
    ctx.lineTo(256, y + 32);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createAlpanaTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  ctx.clearRect(0, 0, 512, 512);
  ctx.save();
  ctx.translate(cx, cy);

  // Outer sacred saffron ring
  ctx.strokeStyle = 'rgba(255, 168, 52, 0.72)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 240, 210, 0.78)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, 206, 0, Math.PI * 2);
  ctx.stroke();

  // 16 lotus petals in chalk-white and vermilion-saffron
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);

    ctx.strokeStyle = 'rgba(255, 236, 198, 0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(96, 0);
    ctx.quadraticCurveTo(152, -22, 196, 0);
    ctx.quadraticCurveTo(152, 22, 96, 0);
    ctx.stroke();

    // Vermilion dot at petal tip
    ctx.fillStyle = 'rgba(235, 72, 36, 0.85)';
    ctx.beginPath();
    ctx.arc(178, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Saffron dot outside ring
    ctx.fillStyle = 'rgba(255, 196, 78, 0.85)';
    ctx.beginPath();
    ctx.arc(238, 0, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // Inner solar star ring
  ctx.strokeStyle = 'rgba(255, 190, 82, 0.78)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(255, 226, 160, 0.65)';
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.quadraticCurveTo(56, -12, 82, 0);
    ctx.quadraticCurveTo(56, 12, 30, 0);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 250, 225, 1.0)');
  g.addColorStop(0.2, 'rgba(255, 206, 108, 0.82)');
  g.addColorStop(0.5, 'rgba(255, 134, 42, 0.34)');
  g.addColorStop(0.8, 'rgba(230, 78, 18, 0.08)');
  g.addColorStop(1.0, 'rgba(200, 50, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.35, 'rgba(255, 246, 220, 0.85)');
  g.addColorStop(0.7, 'rgba(255, 220, 165, 0.25)');
  g.addColorStop(1.0, 'rgba(255, 200, 140, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Animated Diya Flame GLSL ShaderMaterial
// ---------------------------------------------------------------------------

const FLAME_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying float vFlicker;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Height factor (0 at wick base, 1 at flame tip)
    float h = clamp(vUv.y, 0.0, 1.0);
    float t = uTime * 4.6 + uPhase;

    // Multi-frequency breeze sway & organic flicker
    float swayX = (sin(t * 1.3 + h * 3.8) * 0.065 + sin(t * 2.9 + h * 5.0) * 0.028) * h * h;
    float swayZ = (cos(t * 1.1 + h * 3.2) * 0.05 + sin(t * 2.4 + uPhase) * 0.022) * h * h;

    float pulse = 1.0 + sin(t * 3.4) * 0.08 + cos(t * 5.7 + uPhase) * 0.05;
    pos.x += swayX;
    pos.z += swayZ;
    pos.y *= mix(1.0, pulse, h);

    // Slight breathing width
    float widthPulse = 1.0 + sin(t * 2.8 + h * 2.0) * 0.06;
    pos.x *= widthPulse;
    pos.z *= widthPulse;

    vFlicker = 0.88 + 0.12 * sin(t * 4.1 + uPhase);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  varying vec2 vUv;
  varying float vFlicker;

  void main() {
    float h = clamp(vUv.y, 0.0, 1.0);
    float shimmer = 0.92 + 0.08 * sin(uTime * 11.0 + uPhase + h * 8.0);

    // Realistic flame palette: faint blue-amber base -> radiant white-gold core -> saffron-orange tip
    vec3 baseCol = vec3(0.32, 0.48, 0.95);
    vec3 coreCol = vec3(1.0, 0.97, 0.82);
    vec3 midCol  = vec3(1.0, 0.68, 0.16);
    vec3 tipCol  = vec3(0.95, 0.28, 0.05);

    vec3 col = mix(baseCol, coreCol, smoothstep(0.0, 0.22, h));
    col = mix(col, midCol, smoothstep(0.28, 0.68, h));
    col = mix(col, tipCol, smoothstep(0.66, 0.96, h));

    // Hot luminous inner core boost
    float coreGlow = smoothstep(0.1, 0.34, h) * (1.0 - smoothstep(0.4, 0.85, h));
    col += vec3(0.35, 0.28, 0.12) * coreGlow;
    col *= vFlicker * shimmer * 1.25;

    // Soft alpha taper at bottom & flame tip
    float alpha = smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(0.76, 1.0, h));
    alpha = clamp(alpha * 1.15, 0.0, 0.98);

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createDiyaFlameMaterial(phase = 0): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedFlameTimeUniform,
      uPhase: { value: phase },
    },
    vertexShader: FLAME_VERTEX_SHADER,
    fragmentShader: FLAME_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// Singleton Shared Asset Library
// ---------------------------------------------------------------------------

export interface SharedAssets {
  bambooTex: THREE.CanvasTexture;
  terracottaTex: THREE.CanvasTexture;
  thekuaTex: THREE.CanvasTexture;
  sandstoneTex: THREE.CanvasTexture;
  marigoldOrangeTex: THREE.CanvasTexture;
  marigoldYellowTex: THREE.CanvasTexture;
  bananaLeafTex: THREE.CanvasTexture;
  alpanaTex: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  softParticleTex: THREE.CanvasTexture;

  bambooMat: THREE.MeshStandardMaterial;
  bambooRimMat: THREE.MeshStandardMaterial;
  terracottaMat: THREE.MeshStandardMaterial;
  thekuaMat: THREE.MeshStandardMaterial;
  sandstoneMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  copperMat: THREE.MeshStandardMaterial;
  gheeMat: THREE.MeshStandardMaterial;
  wickMat: THREE.MeshStandardMaterial;
  bananaLeafMat: THREE.MeshStandardMaterial;
  mangoLeafMat: THREE.MeshStandardMaterial;
  sugarcaneMat: THREE.MeshStandardMaterial;
  sugarcaneNodeMat: THREE.MeshStandardMaterial;
  saffronClothMat: THREE.MeshStandardMaterial;
  crimsonClothMat: THREE.MeshStandardMaterial;
  sindoorMat: THREE.MeshStandardMaterial;
  coconutMat: THREE.MeshStandardMaterial;
  marigoldOrangeMat: THREE.MeshStandardMaterial;
  marigoldYellowMat: THREE.MeshStandardMaterial;
  alpanaMat: THREE.MeshStandardMaterial;

  diyaBowlGeo: THREE.LatheGeometry;
  diyaFlameGeo: THREE.LatheGeometry;
  lotusPetalGeo: THREE.BufferGeometry;
}

let cachedAssets: SharedAssets | null = null;

function buildDiyaBowlGeometry(): THREE.LatheGeometry {
  // Traditional sculpted clay diya bowl profile (flat base, curved belly, rolled lip)
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.15, 0.025),
    new THREE.Vector2(0.21, 0.075),
    new THREE.Vector2(0.23, 0.125),
    new THREE.Vector2(0.215, 0.135),
    new THREE.Vector2(0.185, 0.105),
    new THREE.Vector2(0.13, 0.052),
    new THREE.Vector2(0.0, 0.042),
  ];
  return new THREE.LatheGeometry(pts, 24);
}

function buildDiyaFlameGeometry(): THREE.LatheGeometry {
  // Tapered teardrop flame profile with UV.y mapped 0 -> 1 from base to tip
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Teardrop radius curve: bulbous near 0.25, tapering smoothly to a fine tip at 1.0
    const r = Math.sin(Math.pow(t, 0.65) * Math.PI) * 0.068 * (1.0 - t * 0.25);
    const y = t * 0.34;
    pts.push(new THREE.Vector2(Math.max(r, 0.001), y));
  }
  return new THREE.LatheGeometry(pts, 14);
}

function buildLotusPetalGeometry(): THREE.BufferGeometry {
  // Sculpted concave pointed lotus petal arching gracefully outward
  const widthSegs = 6;
  const heightSegs = 10;
  const geo = new THREE.PlaneGeometry(1, 1, widthSegs, heightSegs);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    // u in [-0.5..0.5], v in [0..1] (base at y=0, tip at y=1)
    const u = pos.getX(i);
    const v = pos.getY(i) + 0.5;

    // Taper width smoothly into a classic lotus petal silhouette
    const profile = Math.sin(Math.pow(v, 0.72) * Math.PI);
    const x = u * 0.56 * profile;

    // Arch outward along length & cup inward across width
    const y = v * 0.92;
    const cup = (u * u * 4.0) * 0.12 * profile;
    const arch = Math.sin(v * Math.PI * 0.85) * 0.16 - v * v * 0.18;
    const z = arch + cup;

    pos.setXYZ(i, x, y, z);
  }

  geo.computeVertexNormals();
  return geo;
}

export function getSharedAssets(): SharedAssets {
  if (cachedAssets) return cachedAssets;

  const bambooTex = createBambooTexture();
  const terracottaTex = createTerracottaTexture();
  const thekuaTex = createThekuaTexture();
  const sandstoneTex = createSandstoneTexture();
  const marigoldOrangeTex = createMarigoldTexture('orange');
  const marigoldYellowTex = createMarigoldTexture('yellow');
  const bananaLeafTex = createBananaLeafTexture();
  const alpanaTex = createAlpanaTexture();
  const glowSpriteTex = createGlowSpriteTexture();
  const softParticleTex = createSoftParticleTexture();

  cachedAssets = {
    bambooTex,
    terracottaTex,
    thekuaTex,
    sandstoneTex,
    marigoldOrangeTex,
    marigoldYellowTex,
    bananaLeafTex,
    alpanaTex,
    glowSpriteTex,
    softParticleTex,

    bambooMat: new THREE.MeshStandardMaterial({
      map: bambooTex,
      roughness: 0.76,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    bambooRimMat: new THREE.MeshStandardMaterial({
      color: 0xc29244,
      roughness: 0.68,
      metalness: 0.05,
    }),
    terracottaMat: new THREE.MeshStandardMaterial({
      map: terracottaTex,
      roughness: 0.84,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    thekuaMat: new THREE.MeshStandardMaterial({
      map: thekuaTex,
      roughness: 0.64,
      metalness: 0.06,
    }),
    sandstoneMat: new THREE.MeshStandardMaterial({
      map: sandstoneTex,
      roughness: 0.88,
      metalness: 0.02,
    }),
    brassMat: new THREE.MeshStandardMaterial({
      color: 0xe6bc5c,
      roughness: 0.24,
      metalness: 0.88,
      emissive: 0x3b2406,
      emissiveIntensity: 0.22,
    }),
    copperMat: new THREE.MeshStandardMaterial({
      color: 0xd97d48,
      roughness: 0.3,
      metalness: 0.82,
      emissive: 0x2e1204,
      emissiveIntensity: 0.16,
    }),
    gheeMat: new THREE.MeshStandardMaterial({
      color: 0xf4c24a,
      roughness: 0.18,
      metalness: 0.15,
      emissive: 0x6e4308,
      emissiveIntensity: 0.35,
    }),
    wickMat: new THREE.MeshStandardMaterial({
      color: 0xf4ebd6,
      roughness: 0.9,
      metalness: 0.0,
    }),
    bananaLeafMat: new THREE.MeshStandardMaterial({
      map: bananaLeafTex,
      roughness: 0.45,
      metalness: 0.06,
      side: THREE.DoubleSide,
    }),
    mangoLeafMat: new THREE.MeshStandardMaterial({
      color: 0x2f7d2b,
      roughness: 0.42,
      metalness: 0.08,
      side: THREE.DoubleSide,
    }),
    sugarcaneMat: new THREE.MeshStandardMaterial({
      color: 0x769c36,
      roughness: 0.48,
      metalness: 0.08,
    }),
    sugarcaneNodeMat: new THREE.MeshStandardMaterial({
      color: 0xd8c97a,
      roughness: 0.6,
      metalness: 0.05,
    }),
    saffronClothMat: new THREE.MeshStandardMaterial({
      color: 0xff8a1f,
      roughness: 0.72,
      metalness: 0.05,
      emissive: 0x521d04,
      emissiveIntensity: 0.2,
      side: THREE.DoubleSide,
    }),
    crimsonClothMat: new THREE.MeshStandardMaterial({
      color: 0xc92228,
      roughness: 0.65,
      metalness: 0.08,
      emissive: 0x380608,
      emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    }),
    sindoorMat: new THREE.MeshStandardMaterial({
      color: 0xe62b17,
      roughness: 0.88,
      metalness: 0.02,
      emissive: 0x5e0a04,
      emissiveIntensity: 0.32,
    }),
    coconutMat: new THREE.MeshStandardMaterial({
      color: 0x6b4222,
      roughness: 0.9,
      metalness: 0.03,
    }),
    marigoldOrangeMat: new THREE.MeshStandardMaterial({
      map: marigoldOrangeTex,
      roughness: 0.65,
      metalness: 0.02,
      emissive: 0x5e2204,
      emissiveIntensity: 0.2,
      side: THREE.DoubleSide,
    }),
    marigoldYellowMat: new THREE.MeshStandardMaterial({
      map: marigoldYellowTex,
      roughness: 0.65,
      metalness: 0.02,
      emissive: 0x573602,
      emissiveIntensity: 0.18,
      side: THREE.DoubleSide,
    }),
    alpanaMat: new THREE.MeshStandardMaterial({
      map: alpanaTex,
      transparent: true,
      roughness: 0.78,
      metalness: 0.02,
      depthWrite: false,
    }),

    diyaBowlGeo: buildDiyaBowlGeometry(),
    diyaFlameGeo: buildDiyaFlameGeometry(),
    lotusPetalGeo: buildLotusPetalGeometry(),
  };

  return cachedAssets;
}

// ---------------------------------------------------------------------------
// Reusable Sculpted Cultural Builders
// ---------------------------------------------------------------------------

export interface DiyaHandle {
  group: THREE.Group;
  flameMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  light: THREE.PointLight | null;
  phase: number;
}

let diyaCounter = 0;

export function createDiya(scale = 1, withPointLight = false): DiyaHandle {
  const assets = getSharedAssets();
  const group = new THREE.Group();
  const phase = (diyaCounter++ * 1.732) % (Math.PI * 2);

  // Sculpted terracotta bowl
  const bowl = new THREE.Mesh(assets.diyaBowlGeo, assets.terracottaMat);
  group.add(bowl);

  // Pinched triangular clay spout lip extending along +Z
  const spoutGeo = new THREE.ConeGeometry(0.085, 0.16, 4);
  spoutGeo.rotateX(Math.PI * 0.5);
  spoutGeo.scale(1.0, 0.42, 1.0);
  const spout = new THREE.Mesh(spoutGeo, assets.terracottaMat);
  spout.position.set(0, 0.1, 0.22);
  group.add(spout);

  // Decorative terracotta rim ridge
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.215, 0.014, 8, 24),
    assets.terracottaMat
  );
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.125;
  group.add(rim);

  // Warm glistening ghee pool inside bowl
  const ghee = new THREE.Mesh(
    new THREE.CircleGeometry(0.175, 20),
    assets.gheeMat
  );
  ghee.rotation.x = -Math.PI * 0.5;
  ghee.position.y = 0.085;
  group.add(ghee);

  // Rolled cotton wick resting toward the pinched spout
  const wick = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.018, 0.16, 8),
    assets.wickMat
  );
  wick.rotation.x = Math.PI * 0.36;
  wick.position.set(0, 0.11, 0.12);
  group.add(wick);

  // Animated GLSL flame
  const flameMat = createDiyaFlameMaterial(phase);
  const flameMesh = new THREE.Mesh(assets.diyaFlameGeo, flameMat);
  flameMesh.position.set(0, 0.145, 0.17);
  group.add(flameMesh);

  // Warm additive radial glow sprite (fast & luminous for dozens of diyas)
  const spriteMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xffb347,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowSprite = new THREE.Sprite(spriteMat);
  glowSprite.position.set(0, 0.26, 0.17);
  glowSprite.scale.set(0.92, 0.92, 1);
  group.add(glowSprite);

  let light: THREE.PointLight | null = null;
  if (withPointLight) {
    light = new THREE.PointLight(0xff9f38, 2.2 * scale, 7.5 * scale, 1.8);
    light.position.set(0, 0.32, 0.17);
    group.add(light);
  }

  group.scale.setScalar(scale);

  return { group, flameMesh, glowSprite, light, phase };
}

export function createMarigoldBlossom(
  scale = 1,
  variant: 'orange' | 'yellow' = 'orange'
): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();
  const mat = variant === 'orange' ? assets.marigoldOrangeMat : assets.marigoldYellowMat;

  // Layered ruffled marigold dome
  const lower = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), mat);
  lower.scale.set(1.0, 0.56, 1.0);
  group.add(lower);

  const mid = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.055, 8, 14), mat);
  mid.rotation.x = Math.PI * 0.5;
  mid.position.y = 0.04;
  group.add(mid);

  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mat);
  crown.scale.set(1.0, 0.72, 1.0);
  crown.position.y = 0.085;
  group.add(crown);

  // Small green calyx base underneath
  const calyx = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.08, 0.04, 8),
    assets.mangoLeafMat
  );
  calyx.position.y = -0.06;
  group.add(calyx);

  group.scale.setScalar(scale);
  return group;
}

export function createLeafBoatDiya(scale = 1): DiyaHandle & { boatGroup: THREE.Group } {
  const assets = getSharedAssets();
  const boatGroup = new THREE.Group();

  // Sculpted curved betel / banana leaf canoe
  const leafGeo = new THREE.PlaneGeometry(0.62, 1.12, 8, 12);
  const pos = leafGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // [-0.31..0.31]
    const y = pos.getY(i); // [-0.56..0.56]
    const ny = y / 0.56; // [-1..1]
    const nx = x / 0.31; // [-1..1]

    // Taper toward bow & stern
    const taper = Math.max(0.06, Math.cos(ny * Math.PI * 0.48));
    const sx = x * taper;

    // Raise hull edges and bow/stern tips into a buoyant boat
    const edgeLift = nx * nx * 0.11 * taper;
    const tipLift = ny * ny * 0.14;
    const z = edgeLift + tipLift;

    pos.setXYZ(i, sx, y, z);
  }
  leafGeo.rotateX(-Math.PI * 0.5);
  leafGeo.computeVertexNormals();

  const boatMesh = new THREE.Mesh(leafGeo, assets.bananaLeafMat);
  boatGroup.add(boatMesh);

  // Nestled glowing terracotta diya inside leaf boat
  const diya = createDiya(0.76, false);
  diya.group.position.set(0, 0.03, 0.03);
  boatGroup.add(diya.group);

  // Two festive marigold petals flanking the diya
  const petalGeo = new THREE.SphereGeometry(0.065, 8, 6);
  petalGeo.scale(1.2, 0.3, 0.85);
  const p1 = new THREE.Mesh(petalGeo, assets.marigoldOrangeMat);
  p1.position.set(-0.14, 0.065, -0.18);
  p1.rotation.y = 0.4;
  boatGroup.add(p1);

  const p2 = new THREE.Mesh(petalGeo, assets.marigoldYellowMat);
  p2.position.set(0.13, 0.065, -0.2);
  p2.rotation.y = -0.5;
  boatGroup.add(p2);

  boatGroup.scale.setScalar(scale);

  return {
    ...diya,
    group: boatGroup,
    boatGroup,
  };
}

export interface LotusHandle {
  group: THREE.Group;
  setOpenness(openness: number): void;
}

export function createLotus(
  scale = 1,
  colorHex = 0xff9ec7,
  withLilyPad = true
): LotusHandle {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  const baseColor = new THREE.Color(colorHex);
  const outerMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().multiplyScalar(0.88),
    roughness: 0.42,
    metalness: 0.05,
    emissive: baseColor.clone().multiplyScalar(0.18),
    emissiveIntensity: 0.45,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().lerp(new THREE.Color(0xfff4e0), 0.35),
    roughness: 0.36,
    metalness: 0.05,
    emissive: baseColor.clone().multiplyScalar(0.24),
    emissiveIntensity: 0.55,
    side: THREE.DoubleSide,
  });

  if (withLilyPad) {
    // Sculpted notched circular floating lotus leaf pad
    const padGeo = new THREE.CylinderGeometry(1.18, 1.14, 0.04, 28, 1, false, 0.16, Math.PI * 1.9);
    const pad = new THREE.Mesh(padGeo, assets.bananaLeafMat);
    pad.position.y = -0.03;
    group.add(pad);
  }

  // Three concentric petal tiers stored for smooth blooming animation
  const outerPivots: THREE.Group[] = [];
  const midPivots: THREE.Group[] = [];
  const innerPivots: THREE.Group[] = [];

  const addTier = (
    count: number,
    radius: number,
    petalScale: [number, number, number],
    mat: THREE.Material,
    angleOffset: number,
    targetArr: THREE.Group[]
  ) => {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + angleOffset;
      const pivot = new THREE.Group();
      pivot.rotation.y = angle;
      pivot.position.set(Math.sin(angle) * radius, 0.02, Math.cos(angle) * radius);

      const petal = new THREE.Mesh(assets.lotusPetalGeo, mat);
      petal.scale.set(petalScale[0], petalScale[1], petalScale[2]);
      pivot.add(petal);

      group.add(pivot);
      targetArr.push(pivot);
    }
  };

  addTier(9, 0.24, [1.05, 1.05, 1.0], outerMat, 0.0, outerPivots);
  addTier(8, 0.17, [0.85, 0.88, 0.9], innerMat, Math.PI / 8, midPivots);
  addTier(6, 0.11, [0.64, 0.72, 0.8], innerMat, Math.PI / 6, innerPivots);

  // Golden central lotus receptacle (Kamal Gatta pod) & stamen crown
  const podMat = new THREE.MeshStandardMaterial({
    color: 0xffcf4a,
    roughness: 0.35,
    metalness: 0.3,
    emissive: 0x995808,
    emissiveIntensity: 0.45,
  });
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.14, 14), podMat);
  pod.position.y = 0.1;
  group.add(pod);

  // Ring of golden stamens
  const stamenGeo = new THREE.SphereGeometry(0.024, 6, 6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const s = new THREE.Mesh(stamenGeo, assets.brassMat);
    s.position.set(Math.cos(a) * 0.2, 0.17 + (i % 2) * 0.03, Math.sin(a) * 0.2);
    group.add(s);
  }

  // Soft warm inner lotus glow
  const glowMat = new THREE.SpriteMaterial({
    map: assets.glowSpriteTex,
    color: 0xffd584,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.position.y = 0.28;
  glow.scale.set(1.15, 1.15, 1);
  group.add(glow);

  const setOpenness = (openness: number) => {
    const t = THREE.MathUtils.clamp(openness, 0, 1);
    const outerTilt = THREE.MathUtils.lerp(0.42, 1.24, t);
    const midTilt = THREE.MathUtils.lerp(0.24, 0.88, t);
    const innerTilt = THREE.MathUtils.lerp(0.1, 0.54, t);

    for (const p of outerPivots) p.children[0].rotation.x = outerTilt;
    for (const p of midPivots) p.children[0].rotation.x = midTilt;
    for (const p of innerPivots) p.children[0].rotation.x = innerTilt;

    glowMat.opacity = 0.24 + t * 0.34;
  };

  setOpenness(0.72);
  group.scale.setScalar(scale);

  return { group, setOpenness };
}

export function createSugarcane(height = 4.2): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  const segments = Math.max(5, Math.round(height * 1.7));
  const segH = height / segments;

  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const rBottom = THREE.MathUtils.lerp(0.072, 0.044, t0);
    const rTop = THREE.MathUtils.lerp(0.072, 0.044, (i + 1) / segments);

    // Slight natural graceful curve along the stalk
    const xOff = Math.sin(t0 * Math.PI * 0.8) * 0.055;
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBottom, segH * 0.96, 10),
      assets.sugarcaneMat
    );
    seg.position.set(xOff, (i + 0.5) * segH, 0);
    group.add(seg);

    // Raised pale-gold jointed node ring
    if (i > 0) {
      const node = new THREE.Mesh(
        new THREE.TorusGeometry(rBottom * 1.04, 0.014, 6, 12),
        assets.sugarcaneNodeMat
      );
      node.rotation.x = Math.PI * 0.5;
      node.position.set(xOff, i * segH, 0);
      group.add(node);
    }
  }

  // Crown of long slender arching sugarcane leaves
  const leafGeo = new THREE.PlaneGeometry(0.13, 1.35, 2, 10);
  const pos = leafGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + 0.675; // [0..1.35]
    const t = y / 1.35;
    // Taper to needle point
    const widthScale = Math.sin(Math.pow(t, 0.55) * Math.PI * 0.96) + 0.05;
    const archZ = Math.pow(t, 1.7) * 0.62;
    const droopY = y - Math.pow(t, 2.3) * 0.36;
    pos.setXYZ(i, x * widthScale, droopY, archZ);
  }
  leafGeo.computeVertexNormals();

  const topX = Math.sin(Math.PI * 0.8) * 0.055;
  const leafCount = 8;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2 + (i % 2) * 0.25;
    const leaf = new THREE.Mesh(leafGeo, assets.mangoLeafMat);
    leaf.position.set(topX, height - 0.35 + (i % 3) * 0.14, 0);
    leaf.rotation.y = a;
    leaf.rotation.x = 0.22 + (i % 3) * 0.18;
    const s = 0.8 + (i % 3) * 0.18;
    leaf.scale.set(s, s, s);
    group.add(leaf);
  }

  return group;
}

export function createBrassKalash(scale = 1): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  // Lathe-sculpted authentic sacred brass Kalash silhouette
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24, 0.0),
    new THREE.Vector2(0.26, 0.05),
    new THREE.Vector2(0.22, 0.11),
    new THREE.Vector2(0.42, 0.28),
    new THREE.Vector2(0.48, 0.48),
    new THREE.Vector2(0.44, 0.68),
    new THREE.Vector2(0.28, 0.84),
    new THREE.Vector2(0.2, 0.96),
    new THREE.Vector2(0.25, 1.06),
    new THREE.Vector2(0.32, 1.12),
    new THREE.Vector2(0.29, 1.15),
    new THREE.Vector2(0.18, 1.02),
  ];
  const kalashBody = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), assets.brassMat);
  group.add(kalashBody);

  // Decorative embossed brass belly bands
  const bellyBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.478, 0.016, 8, 32),
    assets.copperMat
  );
  bellyBand.rotation.x = Math.PI * 0.5;
  bellyBand.position.y = 0.5;
  group.add(bellyBand);

  // Sacred crimson-gold Mauli (Kalava) thread ring tied around neck
  const mauliRed = new THREE.Mesh(
    new THREE.TorusGeometry(0.215, 0.022, 8, 24),
    assets.crimsonClothMat
  );
  mauliRed.rotation.x = Math.PI * 0.5;
  mauliRed.position.y = 0.94;
  group.add(mauliRed);

  const mauliGold = new THREE.Mesh(
    new THREE.TorusGeometry(0.222, 0.012, 8, 24),
    assets.saffronClothMat
  );
  mauliGold.rotation.x = Math.PI * 0.5;
  mauliGold.position.y = 0.975;
  group.add(mauliGold);

  // Crown of 5 sculpted glossy green mango leaves (Aam Pallav)
  const mangoLeafGeo = assets.lotusPetalGeo;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.position.set(Math.sin(a) * 0.22, 1.07, Math.cos(a) * 0.22);
    pivot.rotation.y = a;

    const leaf = new THREE.Mesh(mangoLeafGeo, assets.mangoLeafMat);
    leaf.scale.set(0.55, 0.72, 0.65);
    leaf.rotation.x = 1.08;
    pivot.add(leaf);
    group.add(pivot);
  }

  // Whole sacred coconut (Nariyal) perched upright atop the Kalash
  const coconut = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 20, 16),
    assets.coconutMat
  );
  coconut.scale.set(0.92, 1.18, 0.92);
  coconut.position.y = 1.32;
  group.add(coconut);

  // Crimson sindoor tilak mark on front of coconut
  const tilak = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 10, 8),
    assets.sindoorMat
  );
  tilak.scale.set(0.8, 1.5, 0.4);
  tilak.position.set(0, 1.34, 0.235);
  group.add(tilak);

  group.scale.setScalar(scale);
  return group;
}

export function createWovenSoop(scale = 1): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  // Traditional Chhath bamboo Soop (winnowing tray with curved back wall & open front)
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-0.78, 0.62);
  baseShape.lineTo(0.78, 0.62);
  baseShape.quadraticCurveTo(0.84, -0.05, 0.56, -0.58);
  baseShape.quadraticCurveTo(0.0, -0.82, -0.56, -0.58);
  baseShape.quadraticCurveTo(-0.84, -0.05, -0.78, 0.62);

  const floorGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  floorGeo.rotateX(Math.PI * 0.5);
  const floor = new THREE.Mesh(floorGeo, assets.bambooMat);
  group.add(floor);

  // Raised U-shaped woven side & back rim wall (open toward +Z front)
  const wallPts = [
    new THREE.Vector3(-0.76, 0.0, 0.56),
    new THREE.Vector3(-0.78, 0.0, -0.1),
    new THREE.Vector3(-0.54, 0.0, -0.56),
    new THREE.Vector3(0.0, 0.0, -0.72),
    new THREE.Vector3(0.54, 0.0, -0.56),
    new THREE.Vector3(0.78, 0.0, -0.1),
    new THREE.Vector3(0.76, 0.0, 0.56),
  ];
  const wallCurve = new THREE.CatmullRomCurve3(wallPts);
  const sampled = wallCurve.getPoints(32);

  // Build smooth tapered wall ribbon rising higher at the back (-Z)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i];
    const t = i / (sampled.length - 1);
    const backFactor = Math.sin(t * Math.PI); // 0 at front tips, 1 at back center
    const h = 0.04 + backFactor * 0.28;

    positions.push(p.x, p.y, p.z);
    positions.push(p.x * 1.06, p.y + h, p.z * 1.06);

    uvs.push(t * 3.0, 0);
    uvs.push(t * 3.0, 1);

    if (i < sampled.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  wallGeo.setIndex(indices);
  wallGeo.computeVertexNormals();

  const wall = new THREE.Mesh(wallGeo, assets.bambooMat);
  group.add(wall);

  // Braided top bamboo rim along the wall crest
  const crestPts = sampled.map((p, i) => {
    const t = i / (sampled.length - 1);
    const h = 0.04 + Math.sin(t * Math.PI) * 0.28;
    return new THREE.Vector3(p.x * 1.06, p.y + h, p.z * 1.06);
  });
  const rimCurve = new THREE.CatmullRomCurve3(crestPts);
  const rimTube = new THREE.Mesh(
    new THREE.TubeGeometry(rimCurve, 32, 0.026, 8, false),
    assets.bambooRimMat
  );
  group.add(rimTube);

  group.scale.setScalar(scale);
  return group;
}

export function createWovenDaura(scale = 1): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  // Deep round woven bamboo Daura basket
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.45, 0.0),
    new THREE.Vector2(0.58, 0.14),
    new THREE.Vector2(0.72, 0.42),
    new THREE.Vector2(0.78, 0.56),
    new THREE.Vector2(0.73, 0.58),
    new THREE.Vector2(0.64, 0.36),
    new THREE.Vector2(0.44, 0.08),
    new THREE.Vector2(0.0, 0.06),
  ];
  const basket = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), assets.bambooMat);
  group.add(basket);

  // Braided upper rim ring
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.76, 0.036, 8, 28),
    assets.bambooRimMat
  );
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.56;
  group.add(rim);

  group.scale.setScalar(scale);
  return group;
}

export function createThekua(scale = 1): THREE.Mesh {
  const assets = getSharedAssets();
  const geo = new THREE.SphereGeometry(0.24, 22, 16);
  // Sculpted plump oval leaf-shaped traditional Thekua cookie
  geo.scale(1.18, 0.36, 0.88);
  const mesh = new THREE.Mesh(geo, assets.thekuaMat);
  mesh.scale.setScalar(scale);
  return mesh;
}

export function createBananaBunch(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const bananaMat = new THREE.MeshStandardMaterial({
    color: 0xf4c73b,
    roughness: 0.48,
    metalness: 0.04,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x4b3214,
    roughness: 0.85,
  });
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0x5c7d28,
    roughness: 0.72,
  });

  // Crown stalk
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 0.14, 8), stemMat);
  crown.position.set(0, 0.32, 0);
  group.add(crown);

  for (let i = 0; i < 5; i++) {
    const spread = (i - 2) * 0.22;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(spread * 0.35, 0.28, 0),
      new THREE.Vector3(spread * 0.75, 0.12, 0.14),
      new THREE.Vector3(spread * 0.9, -0.1, 0.18),
      new THREE.Vector3(spread * 0.72, -0.26, 0.05),
    ]);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.052, 8, false), bananaMat);
    group.add(tube);

    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), tipMat);
    tip.position.set(spread * 0.72, -0.27, 0.04);
    group.add(tip);
  }

  group.scale.setScalar(scale);
  return group;
}

export function createGhatSteps(
  width: number,
  steps: number,
  stepHeight: number,
  stepDepth: number
): THREE.Group {
  const assets = getSharedAssets();
  const group = new THREE.Group();

  // Build carved sandstone steps descending gently into the river
  for (let i = 0; i < steps; i++) {
    const h = stepHeight;
    const d = stepDepth * (steps - i);
    const y = (steps - 1 - i) * stepHeight + stepHeight * 0.5 - 0.12;
    const z = -i * stepDepth * 0.5;

    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(width, h, d),
      assets.sandstoneMat
    );
    slab.position.set(0, y, z);
    group.add(slab);

    // Subtle beveled front nosing lip for sculpted architectural finish
    const lip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, width + 0.04, 8),
      assets.sandstoneMat
    );
    lip.rotation.z = Math.PI * 0.5;
    lip.position.set(0, y + h * 0.45, z + d * 0.5);
    group.add(lip);
  }

  // Sculpted side low balustrades / carved pillars at the top terrace corners
  const topY = steps * stepHeight - 0.12;
  const backZ = -(steps - 1) * stepDepth * 0.5 - stepDepth * 0.25;
  for (const side of [-1, 1]) {
    const post = new THREE.Group();
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.16, 12),
      assets.sandstoneMat
    );
    base.position.y = 0.08;
    post.add(base);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.55, 12),
      assets.sandstoneMat
    );
    shaft.position.y = 0.42;
    post.add(shaft);

    const finial = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      assets.sandstoneMat
    );
    finial.scale.set(1, 0.72, 1);
    finial.position.y = 0.74;
    post.add(finial);

    post.position.set(side * (width * 0.46), topY, backZ);
    group.add(post);
  }

  return group;
}

/**
 * Helper to recursively tag every mesh inside an object tree with offeringId
 * so raycasting hits cleanly on any sub-part.
 */
export function tagOfferingId(root: THREE.Object3D, offeringId: string): void {
  root.userData.offeringId = offeringId;
  root.traverse((obj) => {
    obj.userData.offeringId = offeringId;
  });
}
