import { VIKING_HALF, vikingCap, vikingGuard } from '../../lib/vikingHilt';
import { roundLobes } from './vikingFittings';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingCap, wearsModelledLongBar } from '../../lib/hilt';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';

const files = {
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  cross: 'arming-cross', wheel: 'arming-wheel', grip: 'arming-grip',
  kent: 'viking-kent', lobed3: 'viking-three', gicelin: 'viking-gicelin', disc: 'viking-disc',
  northernWheel: 'viking-wheel', ornate: 'viking-ornate', pear: 'viking-pear',
  scentStopper: 'viking-stopper', fishtail: 'viking-tail',
  curved: 'viking-curved', long: 'viking-long', brazilNut: 'viking-nut',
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
  if (part in VIKING_HALF || part === 'normanBar' || part === 'imperialBar' || part === 'cross' || part === 'bar' || part === 'quillons') {
    const pos = geo.getAttribute('position');
    const chart = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
    const wire = geo.getAttribute('_wire');
    for (let i = 0; i < pos.count; i++) {
      // The chase follows the bend. Its ordinate is measured from the middle of the bar.
      chart.setXY(i, pos.getX(i), part in VIKING_HALF ? .016 - .056 * wire.getY(i) : pos.getY(i));
    }
    geo.setAttribute('engraveUv', chart);
  }
  return geo;
}

// Resize the mouth independently of the span. Preserve both terminals.
export function fitMouth(cross: BufferGeometry, halfWidth: number, span?: number, swept = false) {
  if (!span && halfWidth === 0.028) return cross;
  const geo = cross.clone();
  const pos = geo.getAttribute('position');
  const end = Math.min(0.062, cross.boundingBox!.max.x - 0.005);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const scale = 1 + (halfWidth / 0.028 - 1) * (1 - MathUtils.smoothstep(Math.abs(x), 0.028, end));
    // Resize just the recess on a bent cross. Stretching a length of arm
    // would change the curvature both at the shoulder and at the end.
    const socket = swept ? MathUtils.smoothstep(pos.getY(i), .001, .004) * (1 - MathUtils.smoothstep(Math.abs(pos.getZ(i)), .004, .007)) : 1;
    const arm = span && swept ? x * (span / cross.boundingBox!.max.x - 1) : span ? (span - cross.boundingBox!.max.x) * MathUtils.smoothstep(Math.abs(x), .029, .078) * Math.sign(x) : 0;
    pos.setX(i, x * (1 + (scale - 1) * socket) + arm);
    if (span) geo.getAttribute('engraveUv').setX(i, x + arm);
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

const arming = assembly('cross', 'wheel', 'grip');
const norman = assembly('normanBar', 'normanCap');
const imperial = assembly('imperialBar', 'imperialCap');
const viking = assembly('bar', 'pyramid', 'binding');
const kent = assembly('kent', 'lobed3');
const late = assembly('gicelin', 'disc');
const curved = assembly('curved');
const long = assembly('long');
const nut = assembly('brazilNut');
const laterCaps = {
  northernWheel: assembly('northernWheel'), ornate: assembly('ornate'), pear: assembly('pear'),
  scentStopper: assembly('scentStopper'), fishtail: assembly('fishtail'),
};
const northern = { ...laterCaps, kent, lobed3: kent, gicelin: late, disc: late, curved, long, brazilNut: nut };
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

function northernSets(config: SwordConfig) {
  const bar = vikingGuard(config), cap = vikingCap(config);
  return [bar && northern[bar], cap && northern[cap]] as const;
}

export function useNorthernHilts(config: SwordConfig) {
  const [first, second] = northernSets(config);
  useEffect(() => { first?.request(); second?.request(); }, [first, second]);
  const guard = useSyncExternalStore(subscribe, () => first?.read());
  const cap = useSyncExternalStore(subscribe, () => second?.read());
  return { ...guard, ...cap } as Partial<Record<keyof typeof northern, BufferGeometry>>;
}

export function prepareNorthernHilts(gl: WebGLRenderer) {
  prepare(gl, [kent, late, curved, long, nut, lobes]);
}

function prepare(gl: WebGLRenderer, sets: { request(): Promise<void>; read(): object | undefined }[]) {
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

/** Warm the other Arming Sword Forms only after the first sword has appeared. */
export function prepareEarlyHilts(gl: WebGLRenderer) {
  prepare(gl, [norman, imperial]);
}

/** The five-lobe cap comes on its own: few Viking swords are made with it. `wanted`: this sword wears it. */
export function useLobes(wanted: boolean, rounded: boolean) {
  useEffect(() => { if (wanted) lobes.request(); }, [wanted]);
  const die = useSyncExternalStore(subscribe, () => lobes.read()?.lobed5);
  const cap = useMemo(() => wanted && rounded && die ? roundLobes(die) : die, [wanted, rounded, die]);
  useEffect(() => () => { if (cap !== die) cap?.dispose(); }, [cap, die]);
  return cap;
}

/** Later alternatives are only likely once the Pommel station opens. */
export function prepareLobes(gl: WebGLRenderer) {
  prepare(gl, [lobes, ...Object.values(laterCaps)]);
}

/** Settles when this sword's fittings are in, or could not be had: an export must not change parts halfway. */
export function fittingsSettled(config: SwordConfig, most = 8000): Promise<unknown> {
  const five = config.archetype === 'vikingSword' && config.pommel.style === 'lobed5';
  const ready = Promise.all([setOf(config.archetype)?.request(), five && lobes.request(), ...[...earlySets(config), ...northernSets(config)].map(set => set?.request())]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
