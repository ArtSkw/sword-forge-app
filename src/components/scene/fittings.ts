import { useEffect, useSyncExternalStore } from 'react';
import { Mesh, RepeatWrapping, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingCap, wearsModelledLongBar } from '../../lib/hilt';
import { falchionFiles, falchionStore } from './falchionLoad';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';

export { falchionFiles };
const files = {
  ...falchionFiles,
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  cross: 'arming-cross', wheel: 'arming-wheel', grip: 'arming-grip',
  bar: 'viking-bar', pyramid: 'viking-pyramid', lobed5: 'pommel-lobed5', binding: 'viking-binding',
};
export type Fitting = keyof typeof files;
export const tooling = Object.fromEntries(Object.keys(files).map((part) => [part, { value: null }])) as Record<Fitting, { value: Texture | null }>;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export const incisions: Partial<Record<Fitting, Texture>> = {};

async function load(part: Fitting) {
  const path = `${import.meta.env.BASE_URL}models/${files[part]}${LOW_TIER ? '-low' : ''}`;
  const [{ scene }, relief, cuts] = await Promise.all([
    new GLTFLoader().loadAsync(`${path}.glb`),
    new TextureLoader().loadAsync(`${path}.webp`),
    ['conyers', 'arms', 'beasts'].includes(part) ? new TextureLoader().loadAsync(`${path}-cuts.webp`) : null,
  ]);
  if (cuts) { cuts.anisotropy = 4; incisions[part] = cuts; }
  relief.anisotropy = 4;
  if (part === 'wire' || part === 'cord') relief.wrapS = relief.wrapT = RepeatWrapping;
  const mesh = scene.children[0];
  if (!(mesh instanceof Mesh) || !['uv', 'normal', 'tangent', '_wire'].every(k => mesh.geometry.hasAttribute(k))) throw Error('Incomplete fitting');
  tooling[part].value = relief;
  const geo: BufferGeometry = mesh.geometry;
  geo.computeBoundingBox();
  if (part === 'pierced' || part === 'messer' || part === 'normanBar' || part === 'imperialBar' || part === 'cross' || part === 'bar' || part === 'quillons') {
    const pos = geo.getAttribute('position');
    const chart = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
    for (let i = 0; i < pos.count; i++) chart.setXY(i, pos.getX(i), pos.getY(i));
    geo.setAttribute('engraveUv', chart);
  }
  return geo;
}

// Resize the mouth independently of the span. Preserve both terminals.
export function fitMouth(cross: BufferGeometry, halfWidth: number) {
  if (halfWidth === 0.028) return cross;
  const geo = cross.clone();
  const pos = geo.getAttribute('position');
  const end = Math.min(0.062, cross.boundingBox!.max.x - 0.005);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const scale = 1 + (halfWidth / 0.028 - 1) * (1 - MathUtils.smoothstep(Math.abs(x), 0.028, end));
    pos.setX(i, x * scale);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Swap the seats and the binding together. A failed transfer leaves the original assembly intact, and the next request
// tries again.
function assembly<T extends Fitting>(...parts: T[]) {
  let ready: Record<T, BufferGeometry> | undefined;
  let pending: Promise<void> | undefined;
  function request() {
    return pending ??= Promise.all(parts.map(load)).then(meshes => {
      ready = Object.fromEntries(parts.map((part, i) => [part, meshes[i]])) as Record<T, BufferGeometry>;
      listeners.forEach(notify => notify());
    }).catch(() => { pending = undefined; });
  }
  return { request, read: () => ready };
}

const falchion = falchionStore(load, subscribe, () => listeners.forEach(notify => notify()));
export const useFalchion = falchion.useFalchion;

const arming = assembly('cross', 'wheel', 'grip');
const norman = assembly('normanBar', 'normanCap');
const imperial = assembly('imperialBar', 'imperialCap');
const viking = assembly('bar', 'pyramid', 'binding');
const lobes = assembly('lobed5');
const swiss = assembly('quillons', 'writhen', 'waist');
const setOf = (type: ArchetypeKey) => type === 'armingSword' ? arming : type === 'vikingSword' ? viking : type === 'bastardSword' ? swiss : undefined;

export function useFittings(type: ArchetypeKey) {
  const set = setOf(type);
  useEffect(() => { set?.request(); }, [set]);
  return useSyncExternalStore(subscribe, () => set?.read());
}

function earlySets(config: SwordConfig) {
  const cap = armingCap(config);
  const bar = config.guard.style === 'longBar' && wearsModelledLongBar(config);
  return [
    cap === 'normanCap' || bar === 'normanBar' ? norman : undefined,
    cap === 'imperialCap' || bar === 'imperialBar' ? imperial : undefined,
  ] as const;
}

// A shared sword may need either assembly before the other Forms are warmed.
export function useEarlyHilts(config: SwordConfig) {
  const [first, second] = earlySets(config);
  useEffect(() => { first?.request(); second?.request(); }, [first, second]);
  const iron = useSyncExternalStore(subscribe, () => first?.read());
  const gilt = useSyncExternalStore(subscribe, () => second?.read());
  return { ...iron, ...gilt };
}

/** Warm the other Arming Sword Forms only after the first sword has appeared. */
export function prepareEarlyHilts(gl: WebGLRenderer, type: ArchetypeKey) {
  for (const set of type === 'falchion' ? falchion.forms : [norman, imperial]) {
    set.request().then(() => {
      if (gl.getContext().isContextLost()) return;
      for (const part of Object.keys(set.read() ?? {}) as Fitting[]) {
        const map = tooling[part].value;
        if (map) gl.initTexture(map);
        const cuts = incisions[part];
        if (cuts) gl.initTexture(cuts);
      }
    });
  }
}

/** The five-lobe cap comes on its own: few Viking swords are made with it. `wanted`: this sword wears it. */
export function useLobes(wanted: boolean) {
  useEffect(() => { if (wanted) lobes.request(); }, [wanted]);
  return useSyncExternalStore(subscribe, () => lobes.read()?.lobed5);
}

/** Fetches the five-lobe cap and hands its map to the GPU before it is chosen (the Pommel station is open). */
export function prepareLobes(gl: WebGLRenderer) {
  lobes.request().then(() => { const map = tooling.lobed5.value; if (map && !gl.getContext().isContextLost()) gl.initTexture(map); });
}

/** Settles when this sword's fittings are in, or could not be had: an export must not change parts halfway. */
export function fittingsSettled(config: SwordConfig, most = 8000): Promise<unknown> {
  const five = config.archetype === 'vikingSword' && config.pommel.style === 'lobed5';
  const ready = Promise.all([setOf(config.archetype)?.request(), five && lobes.request(), falchion.settle(config), ...earlySets(config).map(set => set?.request())]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
