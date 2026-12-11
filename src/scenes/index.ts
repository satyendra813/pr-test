import { SceneModule, ScenesBundle, SceneUpdateContext } from '../types';
import { updateSharedSceneShaders } from './sharedMaterials';
import { createScene0Invocation } from './scene0Invocation';
import { createScene1NahayKhay } from './scene1NahayKhay';
import { createScene2Kharna } from './scene2Kharna';
import { createScene3Offerings } from './scene3Offerings';
import { createScene4SandhyaArghya } from './scene4SandhyaArghya';
import { createScene5KosiBharna } from './scene5KosiBharna';
import { createScene6UshaParana } from './scene6UshaParana';

/**
 * Instantiates all 7 connected procedural 3D Chhath Puja dioramas,
 * wires the shared animated diya flame shader clock, interactive Scene 3
 * offering inspector, and global Deepdaan floating diya spawner.
 */
export function createAllScenes(): ScenesBundle {
  const scene0Raw = createScene0Invocation();
  const scene1 = createScene1NahayKhay();
  const scene2 = createScene2Kharna();
  const scene3 = createScene3Offerings();
  const scene4 = createScene4SandhyaArghya();
  const scene5 = createScene5KosiBharna();
  const scene6 = createScene6UshaParana();

  // Drive the shared GLSL diya flame shader uniform once per frame via Scene 0's update hook
  const scene0: SceneModule = {
    ...scene0Raw,
    update(ctx: SceneUpdateContext) {
      updateSharedSceneShaders(ctx.elapsed);
      scene0Raw.update(ctx);
    },
  };

  const scenes: SceneModule[] = [
    scene0,
    scene1,
    scene2,
    scene3,
    scene4,
    scene5,
    scene6,
  ];

  return {
    scenes,
    spawnFloatingDiya: scene6.spawnFloatingDiya,
    getFloatingDiyaCount: scene6.getFloatingDiyaCount,
    setHighlightedOffering: scene3.setHighlightedOffering,
    getHotspotPositions: scene3.getHotspotPositions,
  };
}
