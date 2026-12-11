import * as THREE from 'three';
import {
  ProjectedHotspot,
  SCENE_ANCHORS,
  SceneUpdateContext,
  WorldController,
  WorldFactoryOptions,
} from '../types';
import {
  createAmbientParticles,
  createAtmosphereState,
  interpolateAtmosphere,
} from './atmosphere';
import { createSkyDome } from './skyDome';
import { createSacredRiver } from './sacredRiver';

const AUTO_FLOAT_DURATION_SECONDS = 65;
const OFFERINGS_SCENE_INDEX = 3;

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function isInsideScrollableElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('[data-scrollable]') !== null;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function findOfferingId(obj: THREE.Object3D | null): string | null {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    const id = curr.userData?.offeringId;
    if (typeof id === 'string' && id.length > 0) {
      return id;
    }
    curr = curr.parent;
  }
  return null;
}

export function createChhathWorld(options: WorldFactoryOptions): WorldController {
  const { container, scenes } = options;

  // --- Scene, Fog, Camera, Renderer ---
  const scene = new THREE.Scene();
  const initialAtmosphere = createAtmosphereState();
  interpolateAtmosphere(0, initialAtmosphere);

  const fog = new THREE.FogExp2(
    initialAtmosphere.fogColor.getHex(),
    initialAtmosphere.fogDensity
  );
  scene.fog = fog;
  scene.background = initialAtmosphere.fogColor.clone();

  const getContainerSize = (): { width: number; height: number } => {
    const width = Math.max(container.clientWidth || window.innerWidth || 1, 1);
    const height = Math.max(container.clientHeight || window.innerHeight || 1, 1);
    return { width, height };
  };

  let { width: viewportWidth, height: viewportHeight } = getContainerSize();

  const camera = new THREE.PerspectiveCamera(
    46,
    viewportWidth / viewportHeight,
    0.1,
    600
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(viewportWidth, viewportHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  // --- Lighting Rig ---
  const hemiLight = new THREE.HemisphereLight(
    initialAtmosphere.ambientColor,
    initialAtmosphere.waterShallow,
    initialAtmosphere.ambientIntensity
  );
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(
    initialAtmosphere.sunColor,
    initialAtmosphere.sunLightIntensity
  );
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Warm sculptural bounce/fill light opposite the sun so shadowed clay/bamboo details stay rich
  const fillLight = new THREE.DirectionalLight('#ffb978', 0.48);
  scene.add(fillLight);
  scene.add(fillLight.target);

  // --- Core World Environment Modules ---
  const skyDome = createSkyDome();
  scene.add(skyDome.mesh);

  const sacredRiver = createSacredRiver();
  scene.add(sacredRiver.group);

  const ambientParticles = createAmbientParticles(1150);
  scene.add(ambientParticles.points);

  // Mount all 7 connected diorama scene modules
  const sceneAnchorMap = new Map<number, (typeof SCENE_ANCHORS)[number]>();
  for (const anchor of SCENE_ANCHORS) {
    sceneAnchorMap.set(anchor.index, anchor);
  }
  for (const sceneModule of scenes) {
    scene.add(sceneModule.group);
  }

  // --- Smooth Floating Camera Splines ---
  const cameraPoints = SCENE_ANCHORS.map(
    (a) => new THREE.Vector3(a.cameraPos[0], a.cameraPos[1], a.cameraPos[2])
  );
  const lookAtPoints = SCENE_ANCHORS.map(
    (a) => new THREE.Vector3(a.lookAtPos[0], a.lookAtPos[1], a.lookAtPos[2])
  );

  // Uniform parameterization ensures progress = i/6 lands cleanly on SCENE_ANCHORS[i]
  const cameraCurve = new THREE.CatmullRomCurve3(
    cameraPoints,
    false,
    'catmullrom',
    0.45
  );
  const lookAtCurve = new THREE.CatmullRomCurve3(
    lookAtPoints,
    false,
    'catmullrom',
    0.45
  );

  // --- Navigation & Interaction State ---
  let currentProgress = 0;
  let targetProgress = 0;
  let activeIndex = 0;
  let autoFloat = false;
  let disposed = false;

  const pointer = new THREE.Vector2(0, 0);
  const smoothPointer = new THREE.Vector2(0, 0);
  let pointerOnCanvas = false;

  const raycaster = new THREE.Raycaster();
  let hoveredOfferingId: string | null = null;
  let selectedOfferingId: string | null = null;
  let pointerDownPos = { x: 0, y: 0, onCanvas: false };
  let lastHotspotsWereVisible = false;

  // Listener sets
  const progressListeners = new Set<(progress: number, activeIndex: number) => void>();
  const hoverListeners = new Set<(offeringId: string | null) => void>();
  const selectListeners = new Set<(offeringId: string | null) => void>();
  const hotspotListeners = new Set<(hotspots: ProjectedHotspot[]) => void>();

  // Reusable math vectors (zero GC churn per frame)
  const baseCamPos = new THREE.Vector3();
  const baseLookAt = new THREE.Vector3();
  const finalCamPos = new THREE.Vector3();
  const finalLookAt = new THREE.Vector3();
  const prevCamPos = new THREE.Vector3(...SCENE_ANCHORS[0].cameraPos);
  const forwardVec = new THREE.Vector3();
  const rightVec = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  const camUpVec = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const lookDirTemp = new THREE.Vector3();
  const projectTemp = new THREE.Vector3();
  const fillOffsetTemp = new THREE.Vector3();
  const groundBounceColor = new THREE.Color();
  const atmosphere = createAtmosphereState();

  let smoothBankRoll = 0;
  let lastReportedProgress = -1;
  let lastReportedActiveIndex = -1;

  function emitProgress(force = false): void {
    if (
      force ||
      Math.abs(currentProgress - lastReportedProgress) > 0.00015 ||
      activeIndex !== lastReportedActiveIndex
    ) {
      lastReportedProgress = currentProgress;
      lastReportedActiveIndex = activeIndex;
      for (const cb of progressListeners) {
        cb(currentProgress, activeIndex);
      }
    }
  }

  function collectInteractiveObjects(): THREE.Object3D[] {
    const interactive: THREE.Object3D[] = [];
    for (const s of scenes) {
      if (s.getInteractiveObjects) {
        const objs = s.getInteractiveObjects();
        for (let i = 0; i < objs.length; i++) {
          interactive.push(objs[i]);
        }
      }
    }
    return interactive;
  }

  function computeOfferingsWeight(): number {
    const anchor = sceneAnchorMap.get(OFFERINGS_SCENE_INDEX);
    if (!anchor) return 0;
    return clamp01(1 - Math.abs(currentProgress - anchor.progress) * 5.2);
  }

  function performOfferingRaycast(): string | null {
    const objects = collectInteractiveObjects();
    if (objects.length === 0) return null;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(objects, true);
    for (let i = 0; i < hits.length; i++) {
      const offeringId = findOfferingId(hits[i].object);
      if (offeringId) return offeringId;
    }
    return null;
  }

  function updateHoverState(nextHoverId: string | null): void {
    if (nextHoverId === hoveredOfferingId) return;
    hoveredOfferingId = nextHoverId;
    renderer.domElement.style.cursor = hoveredOfferingId ? 'pointer' : '';
    for (const cb of hoverListeners) {
      cb(hoveredOfferingId);
    }
  }

  // --- Input Event Handlers ---
  const onWheel = (e: WheelEvent): void => {
    if (isInsideScrollableElement(e.target)) return;
    e.preventDefault();

    if (autoFloat) {
      autoFloat = false;
    }

    let deltaY = e.deltaY;
    if (e.deltaMode === 1) {
      deltaY *= 28; // Line mode
    } else if (e.deltaMode === 2) {
      deltaY *= viewportHeight * 0.85; // Page mode
    }

    const clamped = THREE.MathUtils.clamp(deltaY, -220, 220);
    targetProgress = clamp01(targetProgress + clamped * 0.00032);
  };

  let touchActive = false;
  let lastTouchY = 0;
  let touchMovedDistance = 0;

  const onTouchStart = (e: TouchEvent): void => {
    if (e.touches.length !== 1) {
      touchActive = false;
      return;
    }
    if (isInsideScrollableElement(e.target)) {
      touchActive = false;
      return;
    }
    touchActive = true;
    lastTouchY = e.touches[0].clientY;
    touchMovedDistance = 0;
  };

  const onTouchMove = (e: TouchEvent): void => {
    if (!touchActive || e.touches.length !== 1) return;
    if (isInsideScrollableElement(e.target)) return;
    e.preventDefault();

    const y = e.touches[0].clientY;
    const dy = lastTouchY - y;
    lastTouchY = y;
    touchMovedDistance += Math.abs(dy);

    if (touchMovedDistance > 8 && autoFloat) {
      autoFloat = false;
    }

    const sensitivity = 0.00085;
    targetProgress = clamp01(targetProgress + dy * sensitivity);
  };

  const onTouchEnd = (): void => {
    touchActive = false;
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isEditableElement(e.target) || isInsideScrollableElement(e.target)) {
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        e.preventDefault();
        autoFloat = false;
        targetProgress = clamp01(targetProgress + 0.055);
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        e.preventDefault();
        autoFloat = false;
        targetProgress = clamp01(targetProgress - 0.055);
        break;
      case 'PageDown':
        e.preventDefault();
        autoFloat = false;
        goToScene(Math.min(SCENE_ANCHORS.length - 1, activeIndex + 1));
        break;
      case 'PageUp':
        e.preventDefault();
        autoFloat = false;
        goToScene(Math.max(0, activeIndex - 1));
        break;
      case 'Home':
        e.preventDefault();
        autoFloat = false;
        goToScene(0);
        break;
      case 'End':
        e.preventDefault();
        autoFloat = false;
        goToScene(SCENE_ANCHORS.length - 1);
        break;
      default:
        break;
    }
  };

  const updatePointerFromClient = (clientX: number, clientY: number): void => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -(((clientY - rect.top) / rect.height) * 2 - 1);
  };

  const onPointerMove = (e: PointerEvent): void => {
    updatePointerFromClient(e.clientX, e.clientY);
    pointerOnCanvas = e.target === renderer.domElement;

    if (pointerOnCanvas && computeOfferingsWeight() > 0.08) {
      updateHoverState(performOfferingRaycast());
    } else if (hoveredOfferingId !== null) {
      updateHoverState(null);
    }
  };

  const onPointerLeave = (): void => {
    pointerOnCanvas = false;
    pointer.set(0, 0);
    if (hoveredOfferingId !== null) {
      updateHoverState(null);
    }
  };

  const onPointerDown = (e: PointerEvent): void => {
    updatePointerFromClient(e.clientX, e.clientY);
    pointerDownPos = {
      x: e.clientX,
      y: e.clientY,
      onCanvas: e.target === renderer.domElement,
    };
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!pointerDownPos.onCanvas || e.target !== renderer.domElement) return;
    const dx = e.clientX - pointerDownPos.x;
    const dy = e.clientY - pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return; // Ignore drags

    if (computeOfferingsWeight() <= 0.08) return;

    updatePointerFromClient(e.clientX, e.clientY);
    const hitId = performOfferingRaycast();
    for (const cb of selectListeners) {
      cb(hitId);
    }
  };

  const handleResize = (): void => {
    if (disposed) return;
    const next = getContainerSize();
    viewportWidth = next.width;
    viewportHeight = next.height;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    camera.aspect = viewportWidth / viewportHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(viewportWidth, viewportHeight);
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('touchstart', onTouchStart, { passive: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  window.addEventListener('pointerup', onPointerUp, { passive: true });
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  window.addEventListener('resize', handleResize);

  let resizeObserver: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
  }

  // --- Controller Methods ---
  function goToScene(index: number): void {
    const clampedIdx = Math.max(0, Math.min(SCENE_ANCHORS.length - 1, Math.round(index)));
    targetProgress = SCENE_ANCHORS[clampedIdx].progress;
  }

  function setTargetProgress(p: number): void {
    targetProgress = clamp01(p);
  }

  function setAutoFloat(enabled: boolean): void {
    autoFloat = enabled;
    if (enabled && targetProgress >= 0.995) {
      targetProgress = 0;
    }
  }

  function spawnFloatingDiya(): number {
    camera.getWorldDirection(lookDirTemp);
    return options.onSpawnDiya(camera.position.clone(), lookDirTemp.clone());
  }

  // --- Animation Loop ---
  let rafId = 0;
  let lastTime = performance.now();
  let elapsed = 0;

  const animate = (now: number): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(animate);

    const rawDelta = (now - lastTime) * 0.001;
    lastTime = now;
    const delta = Math.min(Math.max(rawDelta, 0.0001), 0.05);
    elapsed += delta;

    // 1. Auto-Float Cinema Mode glide (~65 seconds from 0 to 1)
    if (autoFloat) {
      targetProgress = clamp01(targetProgress + delta / AUTO_FLOAT_DURATION_SECONDS);
      if (targetProgress >= 1.0) {
        autoFloat = false;
      }
    }

    // 2. Smooth framerate-independent progress damping
    const progressEase = 1 - Math.exp(-delta * 4.8);
    currentProgress += (targetProgress - currentProgress) * progressEase;
    if (Math.abs(targetProgress - currentProgress) < 0.00004) {
      currentProgress = targetProgress;
    }
    currentProgress = clamp01(currentProgress);

    activeIndex = Math.max(
      0,
      Math.min(
        SCENE_ANCHORS.length - 1,
        Math.round(currentProgress * (SCENE_ANCHORS.length - 1))
      )
    );

    // 3. Interpolate atmosphere across SCENE_ANCHORS
    interpolateAtmosphere(currentProgress, atmosphere);

    fog.color.copy(atmosphere.fogColor);
    fog.density = atmosphere.fogDensity;
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(atmosphere.fogColor);
    }

    // 4. Evaluate smooth camera spline + buoyant floating breath + pointer parallax + subtle bank
    cameraCurve.getPoint(currentProgress, baseCamPos);
    lookAtCurve.getPoint(currentProgress, baseLookAt);

    // Smooth damped pointer parallax (gently steadier near Scene 3 offerings inspector)
    const offeringsWeight = computeOfferingsWeight();
    const pointerEase = 1 - Math.exp(-delta * 4.2);
    smoothPointer.x += (pointer.x - smoothPointer.x) * pointerEase;
    smoothPointer.y += (pointer.y - smoothPointer.y) * pointerEase;

    forwardVec.subVectors(baseLookAt, baseCamPos).normalize();
    rightVec.crossVectors(forwardVec, worldUp).normalize();
    camUpVec.crossVectors(rightVec, forwardVec).normalize();

    // Gentle buoyant river-float breathing
    const floatBreathY =
      Math.sin(elapsed * 0.65) * 0.115 + Math.cos(elapsed * 0.43) * 0.045;
    const floatBreathX = Math.cos(elapsed * 0.43) * 0.14;
    const floatBreathZ = Math.sin(elapsed * 0.37) * 0.07;

    const parallaxScale = 1.0 - offeringsWeight * 0.35;
    const parallaxX = smoothPointer.x * 0.46 * parallaxScale;
    const parallaxY = smoothPointer.y * 0.22 * parallaxScale;

    finalCamPos
      .copy(baseCamPos)
      .addScaledVector(rightVec, floatBreathX + parallaxX)
      .addScaledVector(upVec, floatBreathY + parallaxY)
      .addScaledVector(forwardVec, floatBreathZ);

    finalLookAt
      .copy(baseLookAt)
      .addScaledVector(rightVec, smoothPointer.x * 0.26 * parallaxScale)
      .addScaledVector(camUpVec, smoothPointer.y * 0.14 * parallaxScale + floatBreathY * 0.22);

    // Subtle lateral banking roll as the camera glides smoothly along the curving river
    const lateralDelta = (finalCamPos.x - prevCamPos.x) / delta;
    prevCamPos.copy(finalCamPos);
    const targetBank =
      THREE.MathUtils.clamp(-lateralDelta * 0.0085, -0.026, 0.026) +
      Math.sin(elapsed * 0.43) * 0.0075 -
      smoothPointer.x * 0.009 * parallaxScale;
    smoothBankRoll += (targetBank - smoothBankRoll) * (1 - Math.exp(-delta * 5.0));

    camera.position.copy(finalCamPos);
    camera.up
      .copy(worldUp)
      .addScaledVector(rightVec, Math.sin(smoothBankRoll))
      .normalize();
    camera.lookAt(finalLookAt);
    camera.updateMatrixWorld();

    // 5. Update Lighting Rig (tracks Surya and camera corridor)
    hemiLight.color.copy(atmosphere.ambientColor);
    groundBounceColor.copy(atmosphere.waterShallow).lerp(atmosphere.fogColor, 0.4);
    hemiLight.groundColor.copy(groundBounceColor);
    hemiLight.intensity = atmosphere.ambientIntensity;

    sunLight.color.copy(atmosphere.sunColor);
    sunLight.intensity = atmosphere.sunLightIntensity;
    sunLight.position
      .copy(finalCamPos)
      .addScaledVector(atmosphere.sunDirection, 80);
    sunLight.target.position.copy(finalLookAt);
    sunLight.target.updateMatrixWorld();

    fillLight.color.copy(atmosphere.ambientColor).lerp(atmosphere.sunGlowColor, 0.35);
    fillLight.intensity = 0.28 + atmosphere.ambientIntensity * 0.35;
    fillOffsetTemp.set(-atmosphere.sunDirection.x * 35, 16, 28);
    fillLight.position.copy(finalCamPos).add(fillOffsetTemp);
    fillLight.target.position.copy(finalLookAt);
    fillLight.target.updateMatrixWorld();

    // 6. Update Sky Dome, Sacred Ganga River & Ambient Particles
    skyDome.update(elapsed, atmosphere, camera.position);
    sacredRiver.update(elapsed, atmosphere, camera.position);
    ambientParticles.update(elapsed, atmosphere, pixelRatio);

    // 7. Update all 7 connected diorama scenes with per-scene proximity weight
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const anchor = sceneAnchorMap.get(s.index) ?? SCENE_ANCHORS[s.index];
      const anchorProgress = anchor ? anchor.progress : 0;
      const weight = clamp01(1 - Math.abs(currentProgress - anchorProgress) * 5.2);

      const ctx: SceneUpdateContext = {
        elapsed,
        delta,
        progress: currentProgress,
        activeIndex,
        weight,
        sunDirection: atmosphere.sunDirection,
        pointer,
      };
      s.update(ctx);
    }

    // 8. Clear hover cleanly if user floated away from Scene 3
    if (offeringsWeight <= 0.05 && hoveredOfferingId !== null) {
      updateHoverState(null);
    }

    // 9. Project Scene 3 Offering Hotspots into 2D viewport coordinates
    if (hotspotListeners.size > 0) {
      if (offeringsWeight > 0.05) {
        const rawPositions = options.getHotspotPositions();
        const projected: ProjectedHotspot[] = [];
        for (let i = 0; i < rawPositions.length; i++) {
          const item = rawPositions[i];
          projectTemp.copy(item.worldPos).project(camera);
          const inFront = projectTemp.z >= -1 && projectTemp.z <= 1;
          const inBounds =
            projectTemp.x >= -1.08 &&
            projectTemp.x <= 1.08 &&
            projectTemp.y >= -1.08 &&
            projectTemp.y <= 1.08;
          projected.push({
            id: item.id,
            x: (projectTemp.x * 0.5 + 0.5) * viewportWidth,
            y: (-projectTemp.y * 0.5 + 0.5) * viewportHeight,
            visible: inFront && inBounds,
          });
        }
        lastHotspotsWereVisible = true;
        for (const cb of hotspotListeners) {
          cb(projected);
        }
      } else if (lastHotspotsWereVisible) {
        lastHotspotsWereVisible = false;
        for (const cb of hotspotListeners) {
          cb([]);
        }
      }
    }

    // 10. Notify HUD progress listeners & render frame
    emitProgress();
    renderer.render(scene, camera);
  };

  // Start rendering immediately
  rafId = requestAnimationFrame(animate);

  return {
    getProgress() {
      return currentProgress;
    },
    setTargetProgress,
    goToScene,
    setAutoFloat,
    isAutoFloat() {
      return autoFloat;
    },
    spawnFloatingDiya,
    getFloatingDiyaCount() {
      return options.getDiyaCount();
    },
    setHighlightedOffering(offeringId: string | null) {
      options.onHighlightOffering(offeringId);
    },
    onProgressChange(cb) {
      progressListeners.add(cb);
      cb(currentProgress, activeIndex);
    },
    onOfferingHover(cb) {
      hoverListeners.add(cb);
    },
    onOfferingSelect(cb) {
      selectListeners.add(cb);
    },
    onHotspotsProjected(cb) {
      hotspotListeners.add(cb);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);

      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', handleResize);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }

      skyDome.dispose();
      sacredRiver.dispose();
      ambientParticles.dispose();

      for (const s of scenes) {
        s.dispose?.();
      }

      progressListeners.clear();
      hoverListeners.clear();
      selectListeners.clear();
      hotspotListeners.clear();

      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
