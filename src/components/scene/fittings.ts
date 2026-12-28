import { useEffect, useState, useSyncExternalStore } from 'react';
import { Mesh, TextureLoader, MathUtils, type Texture, Float32BufferAttribute, type BufferGeometry, type WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { armingBar, armingCap, fittedCap, longswordBar } from '../../lib/hilt';
import { bastardParts } from '../../lib/bastardHilt';
import { greatCaps, greatFiles, greatParts } from '../../lib/greatsword';
import { falchionCaps, falchionFiles, falchionParts } from '../../lib/falchion';
import { VIKING_HALF, vikingBinding, vikingCap, vikingFiles, vikingGuard } from '../../lib/vikingHilt';
import { LOW_TIER } from '../../lib/tier';
import { interaction } from '../../lib/anchors';
import { applyForm, formsOf } from '../../lib/forms';
import { SWORD_TYPE_ORDER } from '../../presets/swordTypes';
import { typeConfig, type ArchetypeKey, type SwordConfig } from '../../store/configStore';
import { estocBraid, smoothCasting } from './estocForge';
import { estocChoice, estocCounters, estocFiles, type EstocPart } from '../../lib/estoc';

// One shared loader per asset kind instead of allocating a new loader per file.
// MeshoptDecoder decodes EXT_meshopt_compression GLBs losslessly in WASM (~0.5 ms per fitting).
const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);
const textureLoader = new TextureLoader();

// Paced GPU texture upload: at most one relief/cuts texture uploaded per idle frame, never during camera glides
// or drags, so a burst of prefetched parts never causes a frame hitch.
const uploadedByRenderer = new WeakMap<WebGLRenderer, WeakSet<Texture>>();
const uploadQueue: { gl: WebGLRenderer; tex: Texture }[] = [];
let uploadRaf = 0;

function flushTextureQueue() {
  uploadRaf = 0;
  if (uploadQueue.length === 0) return;
  if (interaction.gliding || interaction.dragging) {
    uploadRaf = requestAnimationFrame(flushTextureQueue);
    return;
  }
  while (uploadQueue.length > 0) {
    const next = uploadQueue.shift()!;
    if (next.gl.getContext().isContextLost()) continue;
    let seen = uploadedByRenderer.get(next.gl);
    if (!seen) { seen = new WeakSet(); uploadedByRenderer.set(next.gl, seen); }
    if (seen.has(next.tex)) continue;
    seen.add(next.tex);
    next.gl.initTexture(next.tex);
    break;
  }
  if (uploadQueue.length > 0) uploadRaf = requestAnimationFrame(flushTextureQueue);
}

function queueTextureUpload(gl: WebGLRenderer, tex: Texture) {
  if (gl.getContext().isContextLost()) return;
  const seen = uploadedByRenderer.get(gl);
  if (seen?.has(tex)) return;
  uploadQueue.push({ gl, tex });
  if (!uploadRaf) uploadRaf = requestAnimationFrame(flushTextureQueue);
}

const armFiles = { halfRing: 'half-ring', halfLeaf: 'half-leaf' };
const capFiles = {
  nutCap: 'half-nut', threeCap: 'half-three', ornateCap: 'half-ornate',
  fiveCap: 'half-five', stopperCap: 'half-stopper',
};
const handFiles = {
  quillons: 'swiss-cross', writhen: 'swiss-writhen', waist: 'swiss-grip',
  bluedCross: 'blued-cross', bluedCap: 'blued-cap', bluedGrip: 'blued-grip',
  raisedCross: 'raised-cross', raisedCap: 'raised-cap',
  hookedCross: 'hooked-cross', hookedCap: 'hooked-cap', hookedGrip: 'hooked-grip',
};
const customFiles = { ...armFiles, ...capFiles, ...handFiles };
const longBars = { longBar: 'longsword-bar', longArc: 'longsword-arc', longReverse: 'longsword-reverse' };
const files = {
  ...estocFiles,
  ...customFiles,
  ...greatFiles,
  ...falchionFiles,
  ...vikingFiles,
  ...longBars,
  longWheel: 'longsword-wheel', longDisc: 'longsword-disc', longOrnate: 'longsword-ornate',
  longNut: 'longsword-nut', longSpiral: 'longsword-spiral',
  longTrefoil: 'longsword-trefoil',
  castillonBar: 'castillon-cross', castillonTail: 'castillon-tail', milaneseBar: 'milanese-cross', milaneseTail: 'milanese-tail',
  normanBar: 'norman-cross', normanCap: 'norman-cap', imperialBar: 'imperial-cross', imperialCap: 'imperial-cap',
  armingPyramid: 'arming-pyramid', disc: 'arming-disc', ornate: 'arming-ornate', scentStopper: 'arming-stopper', fishtail: 'arming-fish', lobed3: 'arming-trefoil',
  bowBlank: 'arming-bow', barBlank: 'arming-blank',
  cross: 'arming-cross', wheel: 'arming-wheel', grip: 'arming-grip',
  bar: 'viking-bar', binding: 'viking-binding', pyramid: 'viking-pyramid', lobed5: 'pommel-lobed5',
};
export type Fitting = keyof typeof files;
export const isEstocFitting = (part: Fitting) => files[part].startsWith('estoc-');
export const isGreatFitting = (part: Fitting) => files[part].startsWith('great-');
export const isFalchionFitting = (part: Fitting) => files[part].startsWith('falchion-');
export const tooling = Object.fromEntries(Object.keys(files).map((part) => [part, { value: null }])) as Record<Fitting, { value: Texture | null }>;
// The fine graver's lines of the Conyers and Thorpe fittings, drawn at their own scale.
export const incisions: Partial<Record<Fitting, Texture>> = {};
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
  const [{ scene }, relief, cuts] = await Promise.all([
    gltfLoader.loadAsync(`${path}.glb`),
    textureLoader.loadAsync(`${path}.webp`),
    ['conyers', 'arms', 'beasts'].includes(part) ? textureLoader.loadAsync(`${path}-cuts.webp`) : null,
  ]);
  if (cuts) { cuts.anisotropy = 4; incisions[part] = cuts; }
  relief.anisotropy = 4;
  const mesh = scene.children[0];
  if (!(mesh instanceof Mesh) || !['uv', 'normal', 'tangent', '_wire'].every(k => mesh.geometry.hasAttribute(k))) throw Error('Incomplete fitting');
  tooling[part].value = relief;
  const geo: BufferGeometry = mesh.geometry;
  if (LOW_TIER && (part === 'three' || part === 'five' || part === 'threeCap' || part === 'fiveCap' || part === 'vikingLobes' || part === 'tail' || part === 'ring')) smoothCasting(geo);
  if (part === 'estocOrnate') estocBraid(geo, LOW_TIER);
  geo.computeBoundingBox();
  if (part in VIKING_HALF || part === 'pierced' || part === 'messer' || part.endsWith('Cross') || part.endsWith('Bar') || part in longBars || part === 'hooks' || part === 'square' || part === 'dragons' || part === 'cross' || part === 'bar' || part === 'quillons' || part === 'piercing') {
    const pos = geo.getAttribute('position');
    const chart = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
    const wire = geo.getAttribute('_wire');
    for (let i = 0; i < pos.count; i++) {
      // On a bent Viking cross the chase follows the bend. Its ordinate is measured from the middle of the bar.
      chart.setXY(i, pos.getX(i), part in VIKING_HALF ? .016 - .056 * wire.getY(i) : pos.getY(i));
    }
    geo.setAttribute('engraveUv', chart);
  }
  return geo;
}

// Resize the mouth independently of the span. Preserve both terminals.
export function fitMouth(cross: BufferGeometry, halfWidth: number, swept = false) {
  if (halfWidth === 0.028) return cross;
  const geo = cross.clone();
  const pos = geo.getAttribute('position');
  const end = Math.min(0.062, cross.boundingBox!.max.x - 0.005);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const scale = 1 + (halfWidth / 0.028 - 1) * (1 - MathUtils.smoothstep(Math.abs(x), 0.028, end));
    // Resize just the recess on a bent cross. Stretching a length of arm
    // would change the curvature both at the shoulder and at the end.
    const socket = swept ? MathUtils.smoothstep(pos.getY(i), .001, .004) * (1 - MathUtils.smoothstep(Math.abs(pos.getZ(i)), .004, .007)) : 1;
    pos.setX(i, x * (1 + (scale - 1) * socket));
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

type Assembly = { request(retry?: boolean): Promise<void>; read(): Partial<Record<Fitting, BufferGeometry>> | undefined };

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
const bars = { longBar: assembly('longBar'), longArc: assembly('longArc'), longReverse: assembly('longReverse') };
const castillon = assembly('castillonBar', 'castillonTail');
const milanese = assembly('milaneseBar', 'milaneseTail');
const norman = assembly('normanBar', 'normanCap');
const imperial = assembly('imperialBar', 'imperialCap');
const lobes = assembly('lobed5');
const caps = {
  longWheel: assembly('longWheel'), longDisc: assembly('longDisc'), longOrnate: assembly('longOrnate'),
  longTrefoil: assembly('longTrefoil'), longNut: assembly('longNut'),
  pyramid: assembly('pyramid'), lobed5: lobes, longSpiral: assembly('longSpiral'),
};
const swiss = assembly('quillons', 'writhen', 'waist');
const extraCaps = {
  disc: assembly('disc'), ornate: assembly('ornate'), scentStopper: assembly('scentStopper'),
  fishtail: assembly('fishtail'), lobed3: assembly('lobed3'), pyramid: assembly('armingPyramid'),
  lobed5: lobes, writhen: assembly('writhen'),
};
const blued = assembly('bluedCross', 'bluedCap', 'bluedGrip');
const raised = assembly('raisedCross', 'raisedCap');
const hooked = assembly('hookedCross', 'hookedCap', 'hookedGrip');
type Choice = EstocPart | keyof typeof customFiles | keyof typeof greatFiles | keyof typeof falchionFiles;
const choices = Object.fromEntries((Object.keys({ ...estocFiles, ...customFiles, ...greatFiles, ...falchionFiles }) as Choice[]).map(id => [id, assembly(id)])) as Record<Choice, ReturnType<typeof assembly<Choice>>>;
const laterCaps = {
  vikingWheel: assembly('vikingWheel'), vikingOrnate: assembly('vikingOrnate'), vikingDisc: assembly('vikingDisc'),
  vikingLobes: assembly('vikingLobes'), longSpiral: caps.longSpiral, nutCap: choices.nutCap,
  stopperCap: choices.stopperCap, tail: choices.tail,
};
const northern = {
  ...laterCaps, bar: assembly('bar'), binding: assembly('binding'), pyramid: caps.pyramid,
  vikingKent: assembly('vikingKent'), vikingThree: assembly('vikingThree'), vikingFrankish: assembly('vikingFrankish'),
  vikingGicelin: assembly('vikingGicelin'), vikingCurved: assembly('vikingCurved'), vikingLong: assembly('vikingLong'),
};
const foils = assembly('quatrefoilBar', 'piercing');
const knife = assembly('scales', 'nagel');
const knifeWood = assembly('tang', 'stud');
function setOf(config: SwordConfig) {
  const type = config.archetype;
  if (type === 'armingSword') return arming;
}

function selection({ form, guard, pommel, grip, finish }: SwordConfig) {
  return `${form}|${guard.style}|${guard.terminal}|${guard.ecusson}|${guard.rings}|${guard.cm}|${grip.cm}|${grip.length}|${pommel.style}|${grip.shape}|${grip.hilt}|${grip.cap}|${finish.gripMaterial}|${finish.hardwareTone}`;
}

export function useFittings(config: SwordConfig) {
  const set = setOf(config);
  useSelection(set, selection(config));
  return useSyncExternalStore(subscribe, () => set?.read());
}

function earlySets(config: SwordConfig): (Assembly | undefined)[] {
  if (config.archetype === 'vikingSword') {
    const bar = vikingGuard(config), cap = vikingCap(config), wrap = vikingBinding(config);
    return [bar && northern[bar], cap && northern[cap], wrap && northern[wrap]];
  }
  if (config.archetype === 'bastardSword') {
    const { whole, bar, stock, cap, wrap } = bastardParts(config);
    if (whole) return [whole === 'swiss' ? swiss : whole === 'blued' ? blued : whole === 'raisedWheel' ? raised : hooked];
    return [
      stock ? choices[stock] : bar && bar !== 'longBar' ? choices[bar] : undefined,
      cap === 'longSpiral' ? caps.longSpiral : cap && choices[cap],
      wrap && wrap !== 'raisedCord' ? choices[wrap] : undefined,
      config.guard.rings ? choices.halfRing : undefined, config.guard.ecusson ? choices.halfLeaf : undefined,
    ];
  }
  if (config.archetype === 'estoc') {
    const { bar, stock, cap, counter, wrap, ring, leaf } = estocChoice(config);
    return [bar ?? stock, cap ?? counter, wrap, ring, leaf].map(part => part && choices[part]);
  }
  const great = greatParts(config);
  if (great) {
    return [
      great.foil ? foils : choices[great.bar], choices[great.cap], great.hide && choices[great.hide],
      great.cover ? choices.cover : undefined, great.bow ? choices.bow : undefined,
    ];
  }
  if (config.archetype === 'falchion') {
    const { cross, disc, handle, knife: messer } = falchionParts(config), wrap = config.finish.gripMaterial;
    const grip = messer ? (handle || wrap === 'wood' ? knife : choices.nagel) : handle && choices[handle];
    return [
      cross && choices[cross], disc && choices[disc], grip,
      messer ? choices[config.grip.cap ?? 'beak'] : undefined,
      messer && wrap === 'wood' ? knifeWood : undefined,
    ];
  }
  if (config.archetype === 'longsword') {
    const cap = fittedCap(config);
    const round = longswordBar(config);
    return [
      cap === 'castillonTail' || round === 'castillonBar' ? castillon : undefined,
      cap === 'milaneseTail' || round === 'milaneseBar' ? milanese : undefined,
      round && round !== 'castillonBar' && round !== 'milaneseBar' ? bars[round] : undefined,
      cap && cap !== 'castillonTail' && cap !== 'milaneseTail' && cap !== 'imperialCap' && cap !== 'normanCap' ? caps[cap] : undefined,
    ];
  }
  const cap = armingCap(config);
  const bar = armingBar(config);
  const style = config.pommel.style;
  return [
    cap === 'normanCap' || bar === 'normanBar' ? norman : undefined,
    cap === 'imperialCap' || bar === 'imperialBar' ? imperial : undefined,
    bar === 'bowBlank' || bar === 'barBlank' ? blanks[bar] : undefined,
    bar && style !== 'wheel' && style !== 'brazilNut' ? extraCaps[style] : undefined,
  ];
}

// Retry a failed transfer on a new hilt choice. Scrubbing age keeps the current request.
function useSelection(set: Assembly | undefined, choice: string) {
  useEffect(() => { set?.request(true); }, [set, choice]);
}

// Hold a complete sword briefly on a cold switch. An edit within the same
// selection applies immediately, even while the stand-ins are in use.
export function useEarlyHilts(wanted: SwordConfig) {
  const [{ target, config }, show] = useState({ target: wanted, config: wanted });
  const sets = earlySets(wanted);
  const [a, b, c, d, e] = sets;
  const choice = selection(wanted);
  useSelection(a, choice);
  useSelection(b, choice);
  useSelection(c, choice);
  useSelection(d, choice);
  useSelection(e, choice);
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
    Promise.all([a?.request(), b?.request(), c?.request(), d?.request(), e?.request()]).then(reveal);
    return () => { active = false; clearTimeout(timer); };
  }, [a, b, c, d, e, config, wanted]);
  const [first, second, stock, pommel, extra] = earlySets(config);
  const iron = useSyncExternalStore(subscribe, () => first?.read());
  const gilt = useSyncExternalStore(subscribe, () => second?.read());
  const blank = useSyncExternalStore(subscribe, () => stock?.read());
  const cap = useSyncExternalStore(subscribe, () => pommel?.read());
  const furniture = useSyncExternalStore(subscribe, () => extra?.read());
  return { config, early: { ...iron, ...gilt, ...blank, ...cap, ...furniture } };
}

/** The Greatsword's hilt, once every part of it is in. Until then all of its stand-ins keep their own seats. */
export function greatHilt(config: SwordConfig, early: Partial<Record<Fitting, BufferGeometry>>) {
  const parts = greatParts(config);
  if (!parts) return;
  const { bar, cap, hide, cover, bow, foil } = parts;
  if (![bar, cap, hide, cover && 'cover', bow && 'bow', foil && 'piercing'].every(part => !part || early[part as Fitting])) return;
  return {
    ...parts, cross: early[bar]!, pommel: early[cap]!, binding: hide && early[hide],
    sleeve: cover ? early.cover : undefined, ring: bow ? early.bow : undefined, piercing: foil ? early.piercing : undefined,
  };
}

/** The Falchion's hilt, once every part of it is in. Until then the built-in hilt stands in as a whole. */
export function falchionHilt(config: SwordConfig, early: Partial<Record<Fitting, BufferGeometry>>) {
  if (config.archetype === 'falchion' && earlySets(config).every(set => !set || set.read())) return early;
}

/** Warm both pairs when the Form list or a station offering them opens. */
export function prepareEarlyHilts(gl: WebGLRenderer, guard: boolean) {
  warmSets(gl, [norman, imperial, ...(guard ? Object.values(blanks) : [])]);
}

export function prepareLongParts(gl: WebGLRenderer, station?: 'guard' | 'pommel') {
  warmSets(gl, station === 'guard' ? Object.values(bars) : station === 'pommel' ? Object.values(caps) : [castillon, milanese]);
}

/** The other hand-and-a-half Forms, once the first sword has appeared. */
export function prepareBastardHilts(gl: WebGLRenderer) {
  warmSets(gl, [swiss, blued, raised, hooked]);
}

/** The hilts of the Greatsword's Forms, once the first sword has appeared. */
export function prepareGreatHilts(gl: WebGLRenderer, station?: string | null) {
  if (station === 'guard') return warmSets(gl, [
    choices.plain, choices.knob, choices.finial, choices.flared, choices.hooked,
    choices.plainBar, choices.knobBar, choices.finialBar, choices.flaredBar, choices.hookedBar, foils, choices.bow,
  ]);
  if (station === 'pommel') return warmSets(gl, Object.values(greatCaps).map(part => choices[part]));
  if (station === 'grip') return warmSets(gl, [choices.plainCord]);
  if (station === 'blade') return warmSets(gl, [choices.cover]);
  if (station) return;
  const parts = ['toledoBar', 'toledoCap', 'toledoHide', 'bow', 'gothicBar', 'gothicCap', 'gothicCord', 'englishBar', 'englishCap', 'englishHide'] as const;
  warmSets(gl, parts.map(part => choices[part]));
}

/** The hilts of the Falchion's Forms, once the first sword has appeared. */
export function prepareFalchion(gl: WebGLRenderer, station?: string) {
  if (station === 'guard') return warmSets(gl, [choices.plain, choices.knob, choices.finial, choices.flared, choices.hooked]);
  if (station === 'pommel') return warmSets(gl, [...Object.values(falchionCaps).map(part => choices[part]), choices.beak, choices.cylinder]);
  if (station === 'grip') return warmSets(gl, [knife, knifeWood, choices.beak, choices.estocDisc]);
  if (station) return;
  const parts = ['conyers', 'arms', 'ash', 'pierced', 'beasts', 'hide', 'messer', 'cylinder'] as const;
  warmSets(gl, [...parts.map(part => choices[part]), knife]);
}

/** The parts a station offers on the hand-and-a-half sword, when it opens. */
export function prepareHandFittings(gl: WebGLRenderer, station: string | null) {
  const set = station === 'guard' ? armFiles : station === 'pommel' ? capFiles : undefined;
  if (set) warmSets(gl, [
    ...Object.keys(set).map(k => choices[k as Choice]),
    ...(station === 'guard' ? [choices.plain, choices.knob, choices.finial, choices.flared, choices.hooked, choices.quatrefoil]
      : [choices.estocDisc, choices.estocWheel, choices.estocPyramid, choices.tail, caps.longSpiral]),
  ]);
}

/** The hilts of the estoc's Forms once the first sword has appeared, and the parts a station offers when it opens. */
export function prepareEstoc(gl: WebGLRenderer, station?: 'guard' | 'pommel' | 'grip') {
  const parts: EstocPart[] = station === 'guard' ? ['plain', 'flared', 'hooked', 'knob', 'finial', 'quatrefoil', 'ring', 'leaf']
    : station === 'pommel' ? Object.values(estocCounters) : station === 'grip' ? ['core']
    : ['hooks', 'trumpet', 'saddleHide', 'square', 'cone', 'gothicHide', 'dragons', 'pear', 'sleeve'];
  warmSets(gl, parts.map(part => choices[part]));
}

function warmSets(gl: WebGLRenderer | null, sets: Assembly[]) {
  for (const set of sets) {
    set.request().then(() => {
      if (!gl || gl.getContext().isContextLost()) return;
      for (const part of Object.keys(set.read() ?? {}) as Fitting[]) {
        const map = tooling[part].value, cuts = incisions[part];
        if (map) queueTextureUpload(gl, map);
        if (cuts) queueTextureUpload(gl, cuts);
      }
    });
  }
}

/** Starts loading the startup sword's fittings as soon as the scene chunk arrives (during the entry screen). */
export function prefetchStartupSword(config: SwordConfig) {
  const first = fittingSets(config);
  warmSets(null, first);
  // Once the opening sword's 3-4 files are requested, immediately queue the remaining 6 opening Forms
  // (~2.5 MB desktop / ~0.9 MB mobile total) during EntryScreen so switching types on first entry never stalls.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  Promise.all(first.map((s) => s.request())).then(() => {
    for (const key of SWORD_TYPE_ORDER) {
      if (key !== config.archetype) warmSets(null, fittingSets(typeConfig(key)));
    }
  });
}

/** Warms the initial Form of a sword type (hover/focus on its card, or background idle prefetch). */
export function prepareArchetype(gl: WebGLRenderer | null, key: ArchetypeKey) {
  warmSets(gl, fittingSets(typeConfig(key)));
}

/** Warms a specific Form's fittings for the active sword type (hover/focus in FormSwitcher). */
export function prepareForm(gl: WebGLRenderer | null, config: SwordConfig, formId: string) {
  const form = formsOf(config).find((f) => f.id === formId);
  if (form) warmSets(gl, fittingSets(applyForm(config, form)));
}

const prefetchedRenderers = new WeakSet<WebGLRenderer>();

/** Ensures the opening Form of all 7 sword types is fetched and its relief/cut maps are uploaded to the GPU (1 per frame). */
export async function prepareAllArchetypesIdle(gl: WebGLRenderer, current: ArchetypeKey) {
  if (prefetchedRenderers.has(gl)) return;
  prefetchedRenderers.add(gl);
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const order = conn?.saveData ? [current] : [current, ...SWORD_TYPE_ORDER.filter((k) => k !== current)];
  // Fetch in small parallel batches of 2 types so all 19 opening files finish during EntryScreen
  // while textures stream onto the GPU at 1 per idle frame via queueTextureUpload.
  for (let i = 0; i < order.length; i += 2) {
    const batch = order.slice(i, i + 2);
    const sets = batch.flatMap((key) => fittingSets(typeConfig(key)));
    await Promise.all(sets.map((s) => s.request()));
    if (gl.getContext().isContextLost()) return;
    for (const set of sets) {
      for (const part of Object.keys(set.read() ?? {}) as Fitting[]) {
        const map = tooling[part].value, cuts = incisions[part];
        if (map) queueTextureUpload(gl, map);
        if (cuts) queueTextureUpload(gl, cuts);
      }
    }
  }
}

/** The other hilts of the Viking Sword's Forms, once the first sword has appeared. */
export function prepareNorthernHilts(gl: WebGLRenderer) {
  warmSets(gl, [northern.bar, northern.pyramid, northern.binding, northern.vikingFrankish, northern.vikingKent,
    northern.vikingThree, northern.vikingGicelin, northern.vikingDisc, northern.vikingCurved, northern.vikingLong]);
}

/** Fetches the caps no Form wears and hands their maps to the GPU before one is chosen (the Pommel station is open). */
export function prepareLobes(gl: WebGLRenderer) {
  warmSets(gl, Object.values(laterCaps));
}

function fittingSets(config: SwordConfig) {
  return [setOf(config), ...earlySets(config)].filter(set => set !== undefined);
}

export function fittingsReady(config: SwordConfig) {
  return fittingSets(config).every(set => set.read());
}

/** Subscribes to whether the current sword's modelled fittings have all arrived. */
export function useFittingsReady(config: SwordConfig) {
  return useSyncExternalStore(subscribe, () => fittingsReady(config));
}

/** Share the live sword's requests, with one retry for each failed set and one deadline for the whole sword. */
export function fittingsSettled(config: SwordConfig, most = 8000, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  const sets = fittingSets(config);
  return new Promise(resolve => {
    let waiting = true;
    const stop = () => finish(false);
    const timer = setTimeout(stop, most);
    function finish(ready: boolean) {
      if (!waiting) return;
      waiting = false;
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      resolve(ready);
    }
    signal?.addEventListener('abort', stop);
    Promise.all(sets.map(async set => {
      await set.request();
      if (waiting && !set.read()) await set.request(true);
    })).then(() => finish(sets.every(set => set.read())), stop);
  });
}
