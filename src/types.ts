import * as THREE from 'three';

export type SceneId =
  | 'invocation'
  | 'nahay-khay'
  | 'kharna'
  | 'offerings'
  | 'sandhya-arghya'
  | 'kosi-bharna'
  | 'usha-arghya';

export interface AtmospherePreset {
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunGlowColor: string;
  /** Sun elevation angle in radians (-0.05 below horizon to ~0.65 high) */
  sunElevation: number;
  /** Sun horizontal offset angle in radians */
  sunAzimuth: number;
  sunScale: number;
  fogColor: string;
  fogDensity: number;
  waterDeep: string;
  waterShallow: string;
  waterSpecular: string;
  ambientColor: string;
  ambientIntensity: number;
  sunLightIntensity: number;
  starOpacity: number;
  particleColor: string;
}

export interface SceneAnchor {
  id: SceneId;
  index: number;
  /** Scroll progress center [0..1] where this scene peaks */
  progress: number;
  /** World position of the scene diorama centerpiece */
  dioramaPos: [number, number, number];
  /** World position of the camera at this scene */
  cameraPos: [number, number, number];
  /** World position the camera looks toward */
  lookAtPos: [number, number, number];
  atmosphere: AtmospherePreset;
}

export interface OfferingHotspotInfo {
  id: string;
  name: string;
  hindiName: string;
  tagline: string;
  description: string;
  ecoNote: string;
}

export interface SceneUpdateContext {
  elapsed: number;
  delta: number;
  /** Global normalized scroll/journey progress [0..1] */
  progress: number;
  /** Active scene index [0..6] */
  activeIndex: number;
  /** Local proximity weight [0..1] for a given scene */
  weight: number;
  /** Current sun world direction */
  sunDirection: THREE.Vector3;
  /** Pointer normalized device coords [-1..1] */
  pointer: THREE.Vector2;
}

export interface SceneModule {
  id: SceneId;
  index: number;
  group: THREE.Group;
  update(ctx: SceneUpdateContext): void;
  /** Optional interactive 3D meshes with userData.offeringId */
  getInteractiveObjects?(): THREE.Object3D[];
  dispose?(): void;
}

export interface ProjectedHotspot {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface WorldFactoryOptions {
  container: HTMLElement;
  scenes: SceneModule[];
  onSpawnDiya: (cameraPos: THREE.Vector3, lookDir: THREE.Vector3) => number;
  getDiyaCount: () => number;
  onHighlightOffering: (offeringId: string | null) => void;
  getHotspotPositions: () => Array<{ id: string; worldPos: THREE.Vector3 }>;
}

export interface ScenesBundle {
  scenes: SceneModule[];
  spawnFloatingDiya: (cameraPos: THREE.Vector3, lookDir: THREE.Vector3) => number;
  getFloatingDiyaCount: () => number;
  setHighlightedOffering: (offeringId: string | null) => void;
  getHotspotPositions: () => Array<{ id: string; worldPos: THREE.Vector3 }>;
}

export interface WorldController {
  getProgress(): number;
  setTargetProgress(p: number): void;
  goToScene(index: number): void;
  setAutoFloat(enabled: boolean): void;
  isAutoFloat(): boolean;
  spawnFloatingDiya(): number;
  getFloatingDiyaCount(): number;
  setHighlightedOffering(offeringId: string | null): void;
  onProgressChange(cb: (progress: number, activeIndex: number) => void): void;
  onOfferingHover(cb: (offeringId: string | null) => void): void;
  onOfferingSelect(cb: (offeringId: string | null) => void): void;
  onHotspotsProjected(cb: (hotspots: ProjectedHotspot[]) => void): void;
  dispose(): void;
}

export const SCENE_ANCHORS: SceneAnchor[] = [
  {
    id: 'invocation',
    index: 0,
    progress: 0.0,
    dioramaPos: [0, 0, 0],
    cameraPos: [0, 4.1, 13.5],
    lookAtPos: [0, 2.2, -12],
    atmosphere: {
      skyTop: '#1c1836',
      skyMid: '#7d3b4d',
      skyHorizon: '#f49a4c',
      sunColor: '#ffe299',
      sunGlowColor: '#ff9642',
      sunElevation: 0.16,
      sunAzimuth: 0.0,
      sunScale: 1.15,
      fogColor: '#c96f4b',
      fogDensity: 0.0085,
      waterDeep: '#1d1c38',
      waterShallow: '#8a463c',
      waterSpecular: '#ffcf78',
      ambientColor: '#ffb57a',
      ambientIntensity: 0.7,
      sunLightIntensity: 2.1,
      starOpacity: 0.25,
      particleColor: '#ffd97d',
    },
  },
  {
    id: 'nahay-khay',
    index: 1,
    progress: 1 / 6,
    dioramaPos: [-6.5, 0, -28],
    cameraPos: [-1.5, 3.7, -15.5],
    lookAtPos: [-6.2, 1.7, -28],
    atmosphere: {
      skyTop: '#245d8f',
      skyMid: '#7ab1cc',
      skyHorizon: '#f9d8a7',
      sunColor: '#fff4cf',
      sunGlowColor: '#ffd384',
      sunElevation: 0.34,
      sunAzimuth: -0.14,
      sunScale: 0.9,
      fogColor: '#d9c6a9',
      fogDensity: 0.0072,
      waterDeep: '#164d66',
      waterShallow: '#398899',
      waterSpecular: '#fff0c2',
      ambientColor: '#d7ebff',
      ambientIntensity: 0.95,
      sunLightIntensity: 2.4,
      starOpacity: 0.0,
      particleColor: '#fff2be',
    },
  },
  {
    id: 'kharna',
    index: 2,
    progress: 2 / 6,
    dioramaPos: [6.5, 0, -56],
    cameraPos: [1.2, 3.4, -44],
    lookAtPos: [6.2, 1.8, -56],
    atmosphere: {
      skyTop: '#261a3b',
      skyMid: '#7a3548',
      skyHorizon: '#e87e41',
      sunColor: '#ffb464',
      sunGlowColor: '#e65c2e',
      sunElevation: 0.09,
      sunAzimuth: 0.16,
      sunScale: 1.05,
      fogColor: '#8f4739',
      fogDensity: 0.009,
      waterDeep: '#21152e',
      waterShallow: '#7a372f',
      waterSpecular: '#ffaa59',
      ambientColor: '#ff9c66',
      ambientIntensity: 0.65,
      sunLightIntensity: 1.85,
      starOpacity: 0.3,
      particleColor: '#ffad5c',
    },
  },
  {
    id: 'offerings',
    index: 3,
    progress: 3 / 6,
    dioramaPos: [0, 1.35, -84],
    cameraPos: [0, 3.1, -74.2],
    lookAtPos: [0, 1.85, -84],
    atmosphere: {
      skyTop: '#2b2247',
      skyMid: '#8c4450',
      skyHorizon: '#f2a452',
      sunColor: '#ffd885',
      sunGlowColor: '#f58438',
      sunElevation: 0.19,
      sunAzimuth: 0.04,
      sunScale: 1.0,
      fogColor: '#a86048',
      fogDensity: 0.0082,
      waterDeep: '#241b3b',
      waterShallow: '#87453a',
      waterSpecular: '#ffcf70',
      ambientColor: '#ffbe82',
      ambientIntensity: 0.85,
      sunLightIntensity: 2.15,
      starOpacity: 0.15,
      particleColor: '#ffe08a',
    },
  },
  {
    id: 'sandhya-arghya',
    index: 4,
    progress: 4 / 6,
    dioramaPos: [-5.0, 0, -114],
    cameraPos: [1.4, 3.1, -100.5],
    lookAtPos: [-4.6, 1.8, -114],
    atmosphere: {
      skyTop: '#1f102e',
      skyMid: '#962839',
      skyHorizon: '#ff6e2b',
      sunColor: '#ffbf5e',
      sunGlowColor: '#ff4b1f',
      sunElevation: 0.055,
      sunAzimuth: -0.05,
      sunScale: 1.45,
      fogColor: '#9c3b2e',
      fogDensity: 0.008,
      waterDeep: '#240f24',
      waterShallow: '#a33322',
      waterSpecular: '#ff8f38',
      ambientColor: '#ff824d',
      ambientIntensity: 0.62,
      sunLightIntensity: 2.35,
      starOpacity: 0.22,
      particleColor: '#ff9e42',
    },
  },
  {
    id: 'kosi-bharna',
    index: 5,
    progress: 5 / 6,
    dioramaPos: [5.5, 0, -142],
    cameraPos: [0.4, 3.5, -129.5],
    lookAtPos: [5.2, 2.0, -142],
    atmosphere: {
      skyTop: '#070b1c',
      skyMid: '#121d3b',
      skyHorizon: '#2a2f57',
      sunColor: '#d9dfff',
      sunGlowColor: '#6978b8',
      sunElevation: -0.08,
      sunAzimuth: 0.1,
      sunScale: 0.55,
      fogColor: '#131a33',
      fogDensity: 0.0105,
      waterDeep: '#060a17',
      waterShallow: '#182547',
      waterSpecular: '#ffbe66',
      ambientColor: '#6c82ba',
      ambientIntensity: 0.42,
      sunLightIntensity: 0.45,
      starOpacity: 1.0,
      particleColor: '#ffd470',
    },
  },
  {
    id: 'usha-arghya',
    index: 6,
    progress: 1.0,
    dioramaPos: [0, 0, -172],
    cameraPos: [0, 4.9, -156],
    lookAtPos: [0, 2.5, -176],
    atmosphere: {
      skyTop: '#2a3769',
      skyMid: '#c45b68',
      skyHorizon: '#ffbe63',
      sunColor: '#fff1b8',
      sunGlowColor: '#ff9d3b',
      sunElevation: 0.13,
      sunAzimuth: 0.0,
      sunScale: 1.38,
      fogColor: '#d6825c',
      fogDensity: 0.0074,
      waterDeep: '#20284d',
      waterShallow: '#b85c49',
      waterSpecular: '#ffe085',
      ambientColor: '#ffd094',
      ambientIntensity: 0.88,
      sunLightIntensity: 2.65,
      starOpacity: 0.12,
      particleColor: '#ffe79e',
    },
  },
];
