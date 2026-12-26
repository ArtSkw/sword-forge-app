import { useEffect, useState, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingCap, wearsModelledLongBar } from '../../lib/hilt';
import { greatFiles, greatParts } from '../../lib/greatsword';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';

const files = {
  ...greatFiles,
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

async function load(part: Fitting) {
  const path = `${import.meta.env.BASE_URL}models/${files[part]}${LOW_TIER ? '-low' : ''}`;
  const [{ scene }, relief] = await Promise.all([
    new GLTFLoader().loadAsync(`${path}.glb`),
    new TextureLoader().loadAsync(`${path}.webp`),
  ]);
  relief.anisotropy = 4;
  const mesh = scene.children[0];
  if (!(mesh instanceof Mesh) || !['uv', 'normal', 'tangent', '_wire'].every(k => mesh.geometry.hasAttribute(k))) throw Error('Incomplete fitting');
  tooling[part].value = relief;
  const geo: BufferGeometry = mesh.geometry;
  geo.computeBoundingBox();
  if (part.endsWith('Bar') || part === 'cross' || part === 'bar' || part === 'quillons') {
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

type GreatFile = keyof typeof greatFiles;
const greatModels = new Map<GreatFile, BufferGeometry | null>();
const transfers = new Map<GreatFile, Promise<void>>();

function requestGreat(part: GreatFile) {
  let task = transfers.get(part);
  if (!task) {
    task = load(part).catch(() => null).then(mesh => {
      greatModels.set(part, mesh);
      listeners.forEach(notify => notify());
    });
    transfers.set(part, task);
  }
  return task;
}

function required(config: SwordConfig): GreatFile[] {
  const p = greatParts(config);
  if (!p) return [];
  const files: GreatFile[] = [p.bar];
  files.push(p.cap);
  if (p.cover) files.push('cover');
  if (p.hide) files.push(p.hide);
  if (p.bow) files.push('bow');
  if (p.foil) files.push('piercing');
  return files;
}

function readGreat(config: SwordConfig) {
  const parts = greatParts(config);
  if (!parts || !required(config).every(name => greatModels.get(name))) return;
  return {
    ...parts, cross: greatModels.get(parts.bar)!,
    pommel: greatModels.get(parts.cap)!, sleeve: parts.cover ? greatModels.get('cover')! : undefined, binding: parts.hide && greatModels.get(parts.hide)!,
    ring: parts.bow ? greatModels.get('bow')! : undefined, piercing: parts.foil ? greatModels.get('piercing')! : undefined,
  };
}

// A cold switch briefly retains the complete previous hilt. Changes to
// finish or dimensions don't start or extend the wait. Failures are cached.
export function useGreatHilts(choice: SwordConfig, exporting: boolean) {
  const names = required(choice);
  const key = names.join(',');
  const pending = useSyncExternalStore(subscribe, () => names.some(name => !greatModels.has(name)));
  const [shown, setShown] = useState(key ? choice : undefined);
  const [expired, setExpired] = useState('');
  useEffect(() => {
    if (!pending) return;
    key.split(',').forEach(name => requestGreat(name as GreatFile));
    const timer = setTimeout(() => setExpired(key), 420);
    return () => clearTimeout(timer);
  }, [key, pending]);
  const hold = shown && !exporting && pending && key !== expired && required(shown).join(',') !== key && !!readGreat(shown);
  const config = hold && shown ? shown : choice;
  const last = key ? config : undefined;
  if (shown !== last) setShown(last);
  return { config, great: readGreat(config) };
}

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

/** Warm the other Forms only after the first sword has appeared. */
export function prepareEarlyHilts(gl: WebGLRenderer, type: ArchetypeKey) {
  if (type === 'greatsword') {
    for (const part of ['toledoBar','toledoCap','toledoHide','bow','gothicBar','gothicCap','gothicCord','englishBar','englishCap','englishHide'] as const) {
      requestGreat(part).then(() => {
        const map = tooling[part].value;
        if (map && !gl.getContext().isContextLost()) gl.initTexture(map);
      });
    }
    return;
  }
  for (const set of [norman, imperial]) {
    set.request().then(() => {
      if (gl.getContext().isContextLost()) return;
      for (const part of Object.keys(set.read() ?? {}) as Fitting[]) {
        const map = tooling[part].value;
        if (map) gl.initTexture(map);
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
  const ready = Promise.all([setOf(config.archetype)?.request(), five && lobes.request(), ...earlySets(config).map(set => set?.request()), ...required(config).map(requestGreat)]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
