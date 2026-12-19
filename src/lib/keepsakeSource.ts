import type * as THREE from 'three';

// Lightweight bridge between the mounted R3F scene (Scene.tsx, ForgeLighting.tsx)
// and the on-demand 4K keepsake renderer (lib/keepsakeRenderer.ts).

export type KeepsakeMood = 'forge' | 'cinema' | 'hilt' | 'card';

export type KeepsakeSceneHandle = {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  getSwordGroup: () => THREE.Group | null;
  getShadowGroup: () => THREE.Object3D | null;
};

let sceneHandle: KeepsakeSceneHandle | null = null;
let lightingSync: ((cam: THREE.Camera, mood: KeepsakeMood) => void) | null = null;

export function setKeepsakeScene(handle: KeepsakeSceneHandle | null) {
  sceneHandle = handle;
}

export function getKeepsakeScene(): KeepsakeSceneHandle | null {
  return sceneHandle;
}

export function setKeepsakeLightingSync(fn: ((cam: THREE.Camera, mood: KeepsakeMood) => void) | null) {
  lightingSync = fn;
}

export function syncKeepsakeLighting(cam: THREE.Camera, mood: KeepsakeMood) {
  lightingSync?.(cam, mood);
}
