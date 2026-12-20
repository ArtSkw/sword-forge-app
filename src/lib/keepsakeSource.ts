import type * as THREE from 'three';

// Lightweight bridge between the mounted R3F scene (Scene.tsx, ForgeLighting.tsx)
// and the keepsake renderer (lib/keepsakeRenderer.ts) and the Claim flow (lib/claimCamera.ts).

/** How the forge light is set for a keepsake: Close Study, the two Wallpaper compositions, the Armory Card. */
export type KeepsakeMood = 'study' | 'wallpaper' | 'phone' | 'card';

export type KeepsakeSceneHandle = {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  getSwordGroup: () => THREE.Group | null;
  getShadowGroup: () => THREE.Object3D | null;
  /** The canvas as R3F has it now (CSS px and pixel ratio), which a resize may change mid-export. */
  getView: () => { width: number; height: number; dpr: number };
};

let sceneHandle: KeepsakeSceneHandle | null = null;
let lightingSync: ((cam: THREE.Camera, mood: KeepsakeMood) => void) | null = null;
let liveMood: KeepsakeMood | null = null;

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

/** While Claim shows a shot through the live scene, the live light is the keepsake's (null: the forge's own). */
export function setLiveKeepsakeMood(mood: KeepsakeMood | null) {
  liveMood = mood;
}

export function getLiveKeepsakeMood(): KeepsakeMood | null {
  return liveMood;
}
