import * as THREE from 'three';
import { markWarmedPrograms, surface } from './surface';
import { unmadeSteels } from './steel';
import { emberMaterials } from './ember';
import { interaction } from '../../lib/anchors';
import { useConfigStore, type ArchetypeKey } from '../../store/configStore';

// Every shader program the sword can ask for, built ahead of use. A part's material is made when the part first
// shows (a knob, a wire grip, pattern-welded steel) and disposed when the part is swapped out, its program with it;
// each time, the program was compiled on the main thread as it appeared (up to 230 ms on a fast laptop, 680 ms
// with a cold shader cache): a visible hitch on the click. Once the sword has faded in, these stand-in materials
// compile every program in the background (KHR_parallel_shader_compile), one at a time while the browser is idle,
// and stay alive for the session, so no program is ever dropped and no choice compiles again.
// The sword's own first materials compiled during its fade-in, while they were transparent: the programs here are
// the opaque ones that every later material asks for.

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

function materials(first: ArchetypeKey): THREE.Material[] {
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
  // The sword on screen first (its modelled fittings may still be on their way), then roughly in the order people
  // reach the rest: tones and finishes, then grips, then the rarer parts.
  return [
    ...own(), ...emberMaterials(),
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
}

// Wait until the browser is idle and the user is not mid-glide, dragging, or opening the scroll,
// so background shader compilation never steals a frame on browsers without parallel compile.
const idle = () => new Promise<void>((resolve) => {
  const step = () => {
    const busy = interaction.gliding || interaction.dragging || useConfigStore.getState().reading;
    if (busy) { setTimeout(step, 160); return; }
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
  const list = materials(first);
  if (import.meta.env.DEV) {
    markWarmedPrograms(list.map((m) => m.customProgramCacheKey?.()).filter((k): k is string => !!k));
  }
  const mesh = new THREE.Mesh(GEO);
  for (const m of list) {
    await idle();
    if (gl.getContext().isContextLost()) return;
    KEEP.push(m);
    mesh.material = m;
    await gl.compileAsync(mesh, camera, scene);
  }
}
