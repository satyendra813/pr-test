import './styles/main.css';
import { createAllScenes } from './scenes/index';
import { createChhathWorld } from './engine/createWorld';
import { SacredAudioEngine } from './audio/sacredAudio';
import { createHud, type HudController } from './ui/hud';
import type { WorldController } from './types';

interface ChhathGlobalHandle {
  world: WorldController;
  audio: SacredAudioEngine;
  hud: HudController;
  goToScene: (index: number) => void;
  setProgress: (progress: number) => void;
  spawnDiya: () => number;
}

declare global {
  interface Window {
    __CHHATH_WORLD__?: ChhathGlobalHandle;
  }
}

function bootstrap(): void {
  const canvasContainer = document.getElementById('canvas-container');
  const uiRoot = document.getElementById('ui-root');

  if (!canvasContainer || !uiRoot) {
    throw new Error('Missing #canvas-container or #ui-root mount points in index.html');
  }

  const scenesBundle = createAllScenes();

  const world = createChhathWorld({
    container: canvasContainer,
    scenes: scenesBundle.scenes,
    onSpawnDiya: scenesBundle.spawnFloatingDiya,
    getDiyaCount: scenesBundle.getFloatingDiyaCount,
    onHighlightOffering: scenesBundle.setHighlightedOffering,
    getHotspotPositions: scenesBundle.getHotspotPositions,
  });

  const audio = new SacredAudioEngine();

  const hud = createHud({
    root: uiRoot,
    world,
    audio,
  });

  window.__CHHATH_WORLD__ = {
    world,
    audio,
    hud,
    goToScene: (index: number) => world.goToScene(index),
    setProgress: (progress: number) => world.setTargetProgress(progress),
    spawnDiya: () => {
      const count = world.spawnFloatingDiya();
      audio.playDiyaChime();
      return count;
    },
  };

  // Lift the preloader curtain smoothly after the first WebGL frame paints
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      hud.markReady();
    });
  });

  const cleanup = (): void => {
    hud.dispose();
    audio.dispose();
    world.dispose();
  };

  window.addEventListener('beforeunload', cleanup, { once: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
