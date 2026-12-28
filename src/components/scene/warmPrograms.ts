import * as THREE from 'three';
import { markWarmedPrograms, surface } from './surface';
import { openingSteel, unmadeSteels } from './steel';
import { emberMaterials } from './ember';
import { interaction } from '../../lib/anchors';
import { SWORD_TYPE_ORDER } from '../../presets/swordTypes';
import { useConfigStore, type ArchetypeKey } from '../../store/configStore';

// Every shader program the sword can ask for, built ahead of use.
// Priority tier (the ~20 programs worn by the opening Form of all 7 sword types) compiles first during
// EntryScreen so switching between any sword type on a cold load never stalls on GLSL compilation.
// Remaining edit-mode variants compile gently in idle afterwards, and stay alive in KEEP for the session.

const GEO = new THREE.BufferGeometry();
GEO.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.001, 0, 0, 0, 0.001, 0], 3));
GEO.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
GEO.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
// The wood grip's program only needs to know it has a map; the grain itself loads when wood is chosen.
const MAP_STAND_IN = new THREE.Texture();

function standard(s: ReturnType<typeof surface> | null, params: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial(params);
  if (s) { m.onBeforeCompile = s.props.onBeforeCompile; m.customProgramCacheKey = s.props.customProgramCacheKey; }
  return m;
}

// Kept for the session: their programs stay referenced, so swapping parts never drops one.
const KEEP: THREE.Material[] = [];

/** The exact fitting & grip shaders worn by each sword type's opening Form. */
function openingFittings(type: ArchetypeKey): THREE.Material[] {
  switch (type) {
    case 'armingSword':
      return [standard(surface('iron', undefined, undefined, { fitting: 'cross' })), standard(surface('leather', undefined, undefined, { fitting: 'grip' }))];
    case 'longsword':
      return [standard(surface('iron', undefined, undefined, { hero: true })), standard(surface('leather', undefined, undefined, { wrap: 'cord', hero: true }))];
    case 'bastardSword':
      return [standard(surface('iron', undefined, undefined, { fitting: 'quillons', bastard: true })), standard(surface('leather', undefined, undefined, { fitting: 'waist', bastard: true }))];
    case 'vikingSword':
      return [
        standard(surface('iron', undefined, 'guard', { fitting: 'bar', north: true })),
        standard(surface('iron', undefined, 'pommel', { fitting: 'pyramid', north: true })),
        standard(surface('leather', undefined, undefined, { fitting: 'binding', north: true })),
      ];
    case 'falchion':
      return [standard(surface('copper', undefined, undefined, { fitting: 'conyers' })), standard(surface('leather', undefined, undefined, { fitting: 'ash' }))];
    case 'estoc':
      return [standard(surface('iron', undefined, undefined, { fitting: 'hooks' })), standard(surface('leather', undefined, undefined, { fitting: 'saddleHide' }))];
    case 'greatsword':
      return [standard(surface('iron', undefined, undefined, { fitting: 'toledoBar' })), standard(surface('leather', undefined, undefined, { fitting: 'toledoHide' }))];
  }
}

function materials(first: ArchetypeKey): { priority: THREE.Material[]; rest: THREE.Material[] } {
  const order = [first, ...SWORD_TYPE_ORDER.filter((k) => k !== first)];
  const priorityRaw: THREE.Material[] = [
    ...order.flatMap((t) => [openingSteel(t), ...openingFittings(t)]),
    ...emberMaterials(),
  ];

  const long = () => [
    standard(surface('iron', undefined, undefined, { hero: true })), standard(surface('copper', undefined, undefined, { hero: true })),
    standard(surface('leather', undefined, undefined, { wrap: 'cord', hero: true })),
  ];
  const fitted = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'cross' })), standard(surface('copper', undefined, undefined, { fitting: 'cross' })),
    standard(surface('leather', undefined, undefined, { fitting: 'grip' })),
  ];
  const viking = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'bar', north: true })), standard(surface('copper', undefined, undefined, { fitting: 'bar', north: true })),
    standard(surface('leather', undefined, undefined, { fitting: 'binding', north: true })),
    standard(surface('iron', undefined, 'guard', { fitting: 'bar', north: true })), standard(surface('iron', undefined, 'pommel', { fitting: 'pyramid', north: true })),
    standard(surface('leather', undefined, undefined, { wrap: 'cord', hero: true, north: true })),
    standard(surface('wood', undefined, undefined, { north: true }), { map: MAP_STAND_IN }),
    standard(surface('iron', undefined, undefined, { wrap: 'wire', north: true })), standard(surface('copper', undefined, undefined, { wrap: 'wire', north: true })),
  ];
  const estoc = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'hooks' })), standard(surface('copper', undefined, undefined, { fitting: 'hooks' })),
    standard(surface('leather', undefined, undefined, { fitting: 'saddleHide' })),
    standard(surface('leather', undefined, undefined, { wrap: 'cord', hero: true, estoc: true })),
    standard(surface('wood', undefined, undefined, { estoc: true }), { map: MAP_STAND_IN }),
    standard(surface('iron', undefined, undefined, { wrap: 'wire', estoc: true })), standard(surface('copper', undefined, undefined, { wrap: 'wire', estoc: true })),
  ];
  const bastard = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'longBar', bastard: true })), standard(surface('copper', undefined, undefined, { fitting: 'longBar', bastard: true })),
    standard(surface('leather', undefined, undefined, { fitting: 'waist', bastard: true })),
    standard(surface('iron', undefined, undefined, { hero: true, bastard: true })), standard(surface('copper', undefined, undefined, { hero: true, bastard: true })),
    standard(surface('leather', undefined, undefined, { wrap: 'cord', hero: true, bastard: true })), standard(surface('leather', undefined, undefined, { wrap: 'strip', bastard: true })),
    standard(surface('wood', undefined, undefined, { bastard: true }), { map: MAP_STAND_IN }),
    standard(surface('iron', undefined, undefined, { wrap: 'wire', bastard: true })), standard(surface('copper', undefined, undefined, { wrap: 'wire', bastard: true })),
  ];
  const great = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'plain', bastard: true, great: true })),
    standard(surface('iron', undefined, undefined, { fitting: 'toledoBar' })), standard(surface('copper', undefined, undefined, { fitting: 'toledoBar' })),
    standard(surface('leather', undefined, undefined, { fitting: 'toledoHide' })),
    standard(surface('iron', undefined, undefined, { hero: true, great: true })), standard(surface('copper', undefined, undefined, { hero: true, great: true })),
    standard(surface('wood', undefined, undefined, { bastard: true }), { map: MAP_STAND_IN }),
    standard(surface('iron', undefined, undefined, { wrap: 'wire', great: true })), standard(surface('copper', undefined, undefined, { wrap: 'wire', great: true })),
  ];
  const falchion = () => [
    standard(surface('iron', undefined, undefined, { fitting: 'conyers' })), standard(surface('copper', undefined, undefined, { fitting: 'conyers' })),
    standard(surface('leather', undefined, undefined, { fitting: 'ash' })),
  ];
  const own = first === 'longsword' ? long : first === 'vikingSword' ? viking : first === 'estoc' ? estoc : first === 'bastardSword' ? bastard : first === 'greatsword' ? great : first === 'falchion' ? falchion : fitted;
  const restRaw: THREE.Material[] = [
    ...own(),
    standard(surface('iron')), standard(surface('copper')),
    standard(surface('iron', undefined, undefined, { quiet: true })), standard(surface('copper', undefined, undefined, { quiet: true })),
    ...unmadeSteels(first), ...[long, fitted, viking, estoc, bastard, great, falchion].filter((set) => set !== own).flatMap((set) => set()),
    // The five lobes of the Longsword and the Arming Sword.
    standard(surface('iron', undefined, undefined, { fitting: 'lobed5' })), standard(surface('copper', undefined, undefined, { fitting: 'lobed5' })),
    standard(surface('leather', undefined, undefined, { wrap: 'strip' })), standard(surface('leather', undefined, undefined, { wrap: 'cord' })),
    standard(surface('wood'), { map: MAP_STAND_IN }),
    standard(surface('iron', undefined, undefined, { wrap: 'wire' })), standard(surface('copper', undefined, undefined, { wrap: 'wire' })),
    standard(surface('leather')), standard(null),
    standard(surface('iron', undefined, 'guard')), standard(surface('iron', undefined, 'pommel')),
  ];

  // Deduplicate by program cache key so priority programs are never compiled a second time.
  const seen = new Set<string>();
  const dedup = (list: THREE.Material[]) => list.filter((m) => {
    const k = m.customProgramCacheKey?.();
    if (!k) return true;
    const tag = `${m.type}|${k}|${'clearcoat' in m ? (m as THREE.MeshPhysicalMaterial).clearcoat > 0 : 0}|${'map' in m ? !!(m as THREE.MeshStandardMaterial).map : 0}`;
    if (seen.has(tag)) return false;
    seen.add(tag);
    return true;
  });
  return { priority: dedup(priorityRaw), rest: dedup(restRaw) };
}

// Fast single-frame yield while behind EntryScreen (CSS animations run on the compositor, so the 20 opening
// shaders finish in ~1 s without blocking clicks), then gentle idle pacing once the user is in the live forge.
const pace = (urgent: boolean) => new Promise<void>((resolve) => {
  const step = () => {
    const s = useConfigStore.getState();
    const busy = s.entered && (interaction.gliding || interaction.dragging || s.reading);
    if (busy) { setTimeout(step, 160); return; }
    if (urgent && !s.entered) { requestAnimationFrame(() => resolve()); return; }
    if ('requestIdleCallback' in window) requestIdleCallback(() => resolve(), { timeout: 400 });
    else setTimeout(resolve, 60);
  };
  step();
});

const warmed = new WeakSet<THREE.WebGLRenderer>();

/** Compiles every program in the background, once per renderer. `scene` lends its lights and environment; `first`: the sword on screen. */
export async function warmPrograms(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, first: ArchetypeKey) {
  if (warmed.has(gl)) return;
  warmed.add(gl);
  const { priority, rest } = materials(first);
  if (import.meta.env.DEV) {
    markWarmedPrograms([...priority, ...rest].map((m) => m.customProgramCacheKey?.()).filter((k): k is string => !!k));
  }
  const mesh = new THREE.Mesh(GEO);
  for (const m of priority) {
    await pace(true);
    if (gl.getContext().isContextLost()) return;
    KEEP.push(m);
    mesh.material = m;
    await gl.compileAsync(mesh, camera, scene);
  }
  for (const m of rest) {
    await pace(false);
    if (gl.getContext().isContextLost()) return;
    KEEP.push(m);
    mesh.material = m;
    await gl.compileAsync(mesh, camera, scene);
  }
}
