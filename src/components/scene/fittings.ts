import { useEffect, useState, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingBar, armingCap } from '../../lib/hilt';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';

const files = {
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  armingPyramid: 'arming-pyramid', disc: 'arming-disc', ornate: 'arming-ornate', scentStopper: 'arming-stopper', fishtail: 'arming-fish', lobed3: 'arming-trefoil',
  bowBlank: 'arming-bow', barBlank: 'arming-blank',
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

// Several swords can wear the same cap. Keep one map and one mesh per part.
const loaded = new Map<Fitting, Promise<BufferGeometry>>();
function load(part: Fitting) {
  const prior = loaded.get(part);
  if (prior) return prior;
  const promise = readPart(part).catch(error => { loaded.delete(part); throw error; });
  loaded.set(part, promise);
  return promise;
}

async function readPart(part: Fitting) {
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
  if (part === 'normanBar' || part === 'imperialBar' || part === 'cross' || part === 'bar' || part === 'quillons') {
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

// Swap the seats and the binding together. A failed transfer leaves the original assembly intact, until the part is chosen again.
function assembly<T extends Fitting>(...parts: T[]) {
  let ready: Record<T, BufferGeometry> | undefined;
  let pending: Promise<void> | undefined;
  let failed = false;
  function request(retry = false) {
    if (failed && retry) { pending = undefined; failed = false; }
    return pending ??= Promise.all(parts.map(load)).then(meshes => {
      ready = Object.fromEntries(parts.map((part, i) => [part, meshes[i]])) as Record<T, BufferGeometry>;
      listeners.forEach(notify => notify());
    }).catch(() => { failed = true; });
  }
  return { request, read: () => ready };
}

const arming = assembly('cross', 'wheel', 'grip');
const blanks = { bowBlank: assembly('bowBlank'), barBlank: assembly('barBlank') };
const norman = assembly('normanBar', 'normanCap');
const imperial = assembly('imperialBar', 'imperialCap');
const viking = assembly('bar', 'pyramid', 'binding');
const lobes = assembly('lobed5');
const swiss = assembly('quillons', 'writhen', 'waist');
const extraCaps = {
  disc: assembly('disc'), ornate: assembly('ornate'), scentStopper: assembly('scentStopper'),
  fishtail: assembly('fishtail'), lobed3: assembly('lobed3'), pyramid: assembly('armingPyramid'),
  lobed5: lobes, writhen: assembly('writhen'),
};
const setOf = (type: ArchetypeKey) => type === 'armingSword' ? arming : type === 'vikingSword' ? viking : type === 'bastardSword' ? swiss : undefined;

export function useFittings({ archetype, guard, pommel, form }: SwordConfig) {
  const set = setOf(archetype);
  useSelection(set, `${form}|${guard.style}|${pommel.style}`);
  return useSyncExternalStore(subscribe, () => set?.read());
}

function earlySets(config: SwordConfig) {
  const cap = armingCap(config);
  const bar = armingBar(config);
  const style = config.pommel.style;
  return [
    cap === 'normanCap' || bar === 'normanBar' ? norman : undefined,
    cap === 'imperialCap' || bar === 'imperialBar' ? imperial : undefined,
    bar === 'bowBlank' || bar === 'barBlank' ? blanks[bar] : undefined,
    bar && style !== 'wheel' && style !== 'brazilNut' ? extraCaps[style] : undefined,
  ] as const;
}

// Retry a failed transfer only when the Form, the cross or the pommel is chosen again, not on every edit.
function useSelection(set: { request: (retry?: boolean) => unknown } | undefined, choice: string) {
  useEffect(() => { set?.request(true); }, [set, choice]);
}

// Hold a complete sword briefly on a cold switch. An edit within the same
// selection applies immediately, even while the stand-ins are in use.
export function useEarlyHilts(wanted: SwordConfig) {
  const [{ target, config }, show] = useState({ target: wanted, config: wanted });
  const sets = earlySets(wanted);
  const [a, b, c, d] = sets;
  const choice = `${wanted.form}|${wanted.guard.style}|${wanted.pommel.style}`;
  useSelection(a, choice);
  useSelection(b, choice);
  useSelection(c, choice);
  useSelection(d, choice);
  if (target !== wanted) {
    const previous = earlySets(target);
    const cold = sets.some((set, i) => set && set !== previous[i] && !set.read());
    show({ target: wanted, config: cold ? config : wanted });
  }
  useEffect(() => {
    if (config === wanted) return;
    let active = true;
    const reveal = () => { if (active) show({ target: wanted, config: wanted }); };
    const timer = setTimeout(reveal, 1800);
    Promise.all([a?.request(), b?.request(), c?.request(), d?.request()]).then(reveal);
    return () => { active = false; clearTimeout(timer); };
  }, [a, b, c, d, config, wanted]);
  const [first, second, stock, pommel] = earlySets(config);
  const iron = useSyncExternalStore(subscribe, () => first?.read());
  const gilt = useSyncExternalStore(subscribe, () => second?.read());
  const blank = useSyncExternalStore<Partial<Record<Fitting, BufferGeometry>> | undefined>(subscribe, () => stock?.read());
  const cap = useSyncExternalStore<Partial<Record<Fitting, BufferGeometry>> | undefined>(subscribe, () => pommel?.read());
  return { config, early: { ...iron, ...gilt, ...blank, ...cap } };
}

/** Warm both pairs when the Form list or a station offering them opens. */
export function prepareEarlyHilts(gl: WebGLRenderer, guard: boolean) {
  for (const set of [norman, imperial, ...(guard ? Object.values(blanks) : [])]) {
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
  useEffect(() => { if (wanted) lobes.request(true); }, [wanted]);
  return useSyncExternalStore(subscribe, () => lobes.read()?.lobed5);
}

/** Fetches the five-lobe cap and hands its map to the GPU before it is chosen (the Pommel station is open). */
export function prepareLobes(gl: WebGLRenderer) {
  lobes.request().then(() => { const map = tooling.lobed5.value; if (map && !gl.getContext().isContextLost()) gl.initTexture(map); });
}

/** Settles when this sword's fittings are in, or could not be had: an export must not change parts halfway. */
export function fittingsSettled(config: SwordConfig, most = 8000): Promise<unknown> {
  const five = config.archetype === 'vikingSword' && config.pommel.style === 'lobed5';
  const ready = Promise.all([setOf(config.archetype)?.request(true), five && lobes.request(true), ...earlySets(config).map(set => set?.request(true))]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
