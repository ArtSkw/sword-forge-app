import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingCap, wearsModelledLongBar } from '../../lib/hilt';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';
import { estocBraid, smoothCasting } from './estocForge';
import { estocChoice, estocCounters, estocFiles, type EstocPart } from '../../lib/estoc';

const files = {
  ...estocFiles,
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  cross: 'arming-cross', wheel: 'arming-wheel', grip: 'arming-grip',
  bar: 'viking-bar', pyramid: 'viking-pyramid', lobed5: 'pommel-lobed5', binding: 'viking-binding',
};
export type Fitting = keyof typeof files;
export const isEstocFitting = (part: Fitting) => files[part].startsWith('estoc-');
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
  if (LOW_TIER && (part === 'three' || part === 'five' || part === 'tail' || part === 'ring')) smoothCasting(geo);
  if (part === 'estocOrnate') estocBraid(geo, LOW_TIER);
  geo.computeBoundingBox();
  if (part === 'hooks' || part === 'square' || part === 'dragons' || part === 'normanBar' || part === 'imperialBar' || part === 'cross' || part === 'bar' || part === 'quillons') {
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

// Keep successful parts independent. A missing map leaves just that fitting
// on its procedural substitute for this session, even on repeated edits.
const requests = new Map<EstocPart, Promise<void>>();
const settled = new Map<EstocPart, BufferGeometry | undefined>();
function requestEstoc(part: EstocPart) {
  if (!requests.has(part)) {
    requests.set(part, load(part).catch(() => undefined).then(geo => {
      settled.set(part, geo);
      listeners.forEach(notify => notify());
    }));
  }
  return requests.get(part)!;
}

export function useEstoc(wanted: SwordConfig, claiming: boolean) {
  const key = estocChoice(wanted).parts.join(',');
  const parts = useMemo(() => key ? key.split(',') as EstocPart[] : [], [key]);
  const ready = useSyncExternalStore(subscribe, () => parts.every(part => settled.has(part)));
  const current = wanted.archetype === 'estoc' ? wanted : undefined;
  const [shown, show] = useState(current);
  const [expired, expire] = useState('');
  useEffect(() => {
    if (ready) return;
    parts.forEach(requestEstoc);
    const timer = setTimeout(() => expire(key), 950);
    return () => clearTimeout(timer);
  }, [ready, key, parts]);

  // A different set may take a moment. Finishes and changes on the same
  // stock are immediate. Claim always uses the current sword.
  const hold = !ready && !claiming && expired !== key && shown !== undefined
    && estocChoice(shown).parts.join(',') !== key;
  if (!hold && shown !== current) show(current);
  const config = hold ? shown : wanted;
  const { bar, cap, wrap, stock, leaf, ring, counter } = estocChoice(config);
  const mesh = (part?: EstocPart) => part ? settled.get(part) : undefined;
  return { config, bar, cap, wrap, cross: mesh(bar ?? stock), pommel: mesh(cap ?? counter), grip: mesh(wrap),
    ring: mesh(ring), leaf: mesh(leaf), counter };
}

export function prepareEstoc(gl: WebGLRenderer, station?: string | null) {
  const parts: EstocPart[] = station === 'guard' ? ['plain','flared','hooked','knob','finial','quatrefoil','ring','leaf']
    : station === 'pommel' ? Object.values(estocCounters) : station === 'grip' ? ['core']
    : ['hooks','trumpet','saddleHide','square','cone','gothicHide','dragons','pear','sleeve'];
  for (const part of parts) requestEstoc(part).then(() => {
    const map = tooling[part].value;
    if (map && !gl.getContext().isContextLost()) gl.initTexture(map);
  });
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

/** Warm the remaining fittings for this type only after the first sword has appeared. */
export function prepareEarlyHilts(gl: WebGLRenderer, type: ArchetypeKey) {
  if (type === 'estoc') return prepareEstoc(gl);
  const sets = type === 'armingSword' ? [norman, imperial] : [];
  for (const set of sets) {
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
  const ready = Promise.all([...estocChoice(config).parts.map(requestEstoc), setOf(config.archetype)?.request(), five && lobes.request(), ...earlySets(config).map(set => set?.request())]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
