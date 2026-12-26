import { useEffect, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { armingCap, wearsModelledLongBar } from '../../lib/hilt';
import { bastardBinding, bastardCap, bastardCross } from '../../lib/bastardHilt';
import { LOW_TIER } from '../../lib/tier';
import type { SwordConfig } from '../../store/configStore';

const armFiles = {
  plainCross: 'half-plain', knobCross: 'half-knob', finialCross: 'half-finial', bentCross: 'half-hooked',
  foilCross: 'half-quatrefoil', flaredCross: 'half-flared', halfRing: 'half-ring', halfLeaf: 'half-leaf',
};
const capFiles = {
  nutCap: 'half-nut', tailCap: 'half-tail', threeCap: 'half-three', discCap: 'half-disc', ornateCap: 'half-ornate',
  pyramidCap: 'half-pyramid', fiveCap: 'half-five',
};
const coreFiles = { wireGrip: 'half-wire', ashGrip: 'half-wood', hideGrip: 'half-hide' };
const customFiles = { ...armFiles, ...capFiles, ...coreFiles };
const files = {
  ...customFiles,
  bluedCross: 'blued-cross', bluedCap: 'blued-cap', bluedGrip: 'blued-grip',
  raisedCross: 'raised-cross', raisedCap: 'raised-cap', raisedGrip: 'raised-grip',
  hookedCross: 'hooked-cross', hookedCap: 'hooked-cap', hookedGrip: 'hooked-grip',
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  cross: 'arming-cross', wheel: 'arming-wheel', grip: 'arming-grip',
  bar: 'viking-bar', binding: 'viking-binding', pyramid: 'viking-pyramid', lobed5: 'pommel-lobed5',
};
export type Fitting = keyof typeof files;
export const tooling = Object.fromEntries(Object.keys(files).map((part) => [part, { value: null }])) as Record<Fitting, { value: Texture | null }>;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

async function fetchFitting(part: Fitting) {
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
  if (part.endsWith('Cross') || part === 'normanBar' || part === 'imperialBar' || part === 'cross' || part === 'bar' || part === 'quillons') {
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
    return pending ??= Promise.all(parts.map(fetchFitting)).then(meshes => {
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
const lobes = assembly('lobed5');
const blued = assembly('bluedCross', 'bluedCap', 'bluedGrip');
const raised = assembly('raisedCross', 'raisedCap', 'raisedGrip');
const hooked = assembly('hookedCross', 'hookedCap', 'hookedGrip');
const swiss = assembly('quillons', 'writhen', 'waist');
function setOf(config: SwordConfig) {
  const type = config.archetype;
  if (type === 'armingSword') return arming;
  if (type === 'vikingSword') return viking;
  if (type === 'bastardSword' && (config.pommel.style === 'writhen' || (config.guard.style === 'roundCross' && !bastardCross(config))
    || (config.finish.gripMaterial === 'leather' && !bastardBinding(config)))) return swiss;
}

export function useFittings(config: SwordConfig) {
  const set = setOf(config);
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

type Choice = keyof typeof customFiles;
const choices = Object.fromEntries((Object.keys(customFiles) as Choice[]).map(id => [id, assembly(id)])) as Record<Choice, ReturnType<typeof assembly<Choice>>>;
const choice = (part?: Fitting) => part && part in choices ? choices[part as Choice] : undefined;

function bastardSets(config: SwordConfig) {
  const cap = bastardCap(config), bar = bastardCross(config), grip = bastardBinding(config);
  const half = config.archetype === 'bastardSword';
  return [
    cap === 'bluedCap' || bar === 'bluedCross' || grip === 'bluedGrip' ? blued : undefined,
    cap === 'raisedCap' || bar === 'raisedCross' || grip === 'raisedGrip' ? raised : undefined,
    cap === 'hookedCap' || bar === 'hookedCross' || grip === 'hookedGrip' ? hooked : undefined,
    choice(bar), half && config.guard.rings ? choices.halfRing : undefined,
    half && config.guard.ecusson ? choices.halfLeaf : undefined, choice(cap), choice(grip),
  ] as const;
}

function useChoice(set: typeof choices[Choice] | undefined) {
  useEffect(() => { set?.request(); }, [set]);
  return useSyncExternalStore(subscribe, () => set?.read());
}

export function prepareHandFittings(gl: WebGLRenderer, station: string | null) {
  const set = station === 'guard' ? armFiles : station === 'pommel' ? capFiles : station === 'grip' ? coreFiles : undefined;
  if (set) warmHilts(gl, Object.keys(set).map(k => choices[k as Choice]));
}

export function useBastardHilts(config: SwordConfig) {
  const [a, b, c, bar, ring, shield, cap, grip] = bastardSets(config);
  useEffect(() => { a?.request(); b?.request(); c?.request(); }, [a, b, c]);
  const blue = useSyncExternalStore(subscribe, () => a?.read());
  const broad = useSyncExternalStore(subscribe, () => b?.read());
  const french = useSyncExternalStore(subscribe, () => c?.read());
  return { ...blue, ...broad, ...french, ...useChoice(bar), ...useChoice(ring), ...useChoice(shield), ...useChoice(cap), ...useChoice(grip) };
}

export function prepareBastardHilts(gl: WebGLRenderer) {
  warmHilts(gl, [swiss, blued, raised, hooked]);
}

/** Warm the other Arming Sword Forms only after the first sword has appeared. */
export function prepareEarlyHilts(gl: WebGLRenderer) {
  warmHilts(gl, [norman, imperial]);
}

function warmHilts(gl: WebGLRenderer, sets: { request(): Promise<void>; read(): object | undefined }[]) {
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
  const ready = Promise.all([setOf(config)?.request(), five && lobes.request(), ...[...earlySets(config), ...bastardSets(config)].map(set => set?.request())]);
  return Promise.race([ready, new Promise((r) => setTimeout(r, most))]);
}
