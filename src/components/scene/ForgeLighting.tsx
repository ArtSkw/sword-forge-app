import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { LOW_TIER } from '../../lib/tier';
import { fireOnScreen, readFire } from '../../lib/forgeFire';
import { useContextRestored } from './useContextRestored';
import { snoise } from '../../lib/noise';
import { getLiveKeepsakeMood, setKeepsakeLightingSync, type KeepsakeMood } from '../../lib/keepsakeSource';
import { claimCamera } from '../../lib/claimCamera';
import { useConfigStore, type ArchetypeKey } from '../../store/configStore';

// The light of the room in the background plate: the hearth low on the left, cool lancet windows high up,
// a dark wet floor, the right side without a source. Polished steel is mostly a mirror of its surroundings,
// so the room itself is the main light: a soft environment built from a gradient and a few bright cards,
// with direct lights for the fire's warmth and the windows' chill.
//
// The plate is fixed to the screen, so the whole rig is too: it is built in view space (x right, y up,
// −z into the room) and turned with the camera every frame. However the sword is orbited, the fire stays
// where it is on screen, and the highlights travel over the steel as if it were turned before the hearth.

const ENV_INTENSITY = 1.15;  // steady: the windows and the daylight do not flicker with the fire
const KEY = 2.6;          // the hearth
const BOUNCE = 0.8;       // fire-lit wall and floor, from low on the left: the broad warmth the hilt takes
const WINDOW = 1.1;       // window light off the right-hand walls: neutral, so that side reads without a source
// Edit mode: the forge gives way to a neutral workshop light (see Workshop), with a light from the camera,
// so every part reads as what it is; a trace of the fire stays. The drama returns when the editor closes.
// Eased over ~0.8 s.
const INSPECT = 2.6, INSPECT_ENV = 0.3, INSPECT_WARM_CUT = 0.92;
const WORKSHOP_COVER = 0.92;   // how much of the forge the workshop hides at full edit mode

const FIRE = { base: new THREE.Color('#ffa257'), deep: new THREE.Color('#ff8040'), pale: new THREE.Color('#ffc27a') };
// The fire living on the steel. The measured curve swings the hearth only ~±7 % (σ 0.073), and the steel shows the
// fire mostly as reflections of the room it lights, captured once: so the light read static. Now the fire-lit part
// of the room (SplitEnvironment) follows the fire with a gain on the video's swing and the flame's own quick flutter
// on top. Its reflections lie on the side of the sword nearer the fire (the left in the overview), so that side
// takes most of the life, as under a real hearth. The key follows too, more calmly, and turns a little with the
// flame's sway, so its glints slide over the steel; the bounce off the floor (which lights the far side most)
// keeps its old, gentle swing. Windows and daylight stay steady; edit mode cuts the fire to a trace with the rest
// of the warmth; reduced motion holds it still. Swings pass through a soft limit (tanh), so no flare clips.
const LIVE = {
  room: 6,                   // gain on the swing: the fire-lit part of the room
  tint: 0.2,                 // its blue (and half its green) shift with the fire's warmth (−1…1)
  key: 3,                    // the key (and KEY_FLUTTER of the flutter)
  bounce: 0.4,               // the floor bounce, as before
  flutter: 0.06,             // the flame's quick flicker over the 24 fps curve: value noise, two octaves
  flutterHz: [5.3, 8.9],
  limit: 0.7,                // soft limit: the multiplier stays within 1 ± this
  sway: [0.07, 0.05],        // m, view x and y, at SWAY_AT: the flame leans and lifts (~2.5° from the sword)
  swayHz: 0.7,
  rise: 0.3,                 // m per unit of swing: a flare stands taller
  breath: [0.1, 0.04],       // low tier (no video): a synthetic swing, slow and quick octaves
  edit: 0.06,                // edit mode: the whole room's light breathes this much with the fire's swing, so it never stills
};
const KEY_FLUTTER = 0.5;
const SWAY_AT = 1.6;         // m: the key's direction is taken toward a flame this far away, so the sway turns it
const reducedMotion = typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The keepsake-only lights stay at zero in the live scene unless Claim is looking through a shot. */
function darken(lights: (THREE.Light | null)[]) {
  for (const l of lights) if (l) l.intensity = 0;
}

// The forge's own light for this frame, kept while a keepsake's is laid over it, so the two can be mixed.
const held = { q: new THREE.Quaternion(), env: 1, lights: Array.from({ length: 8 }, () => ({ i: 0, c: new THREE.Color(), p: new THREE.Vector3() })) };
const heldQ = new THREE.Quaternion();
/** The shot's view, for the keepsake's light while the camera flies to or from it. */
const shotView = new THREE.Object3D();
function hold(scene: THREE.Scene, lights: (THREE.Light | null)[]) {
  held.q.setFromEuler(scene.environmentRotation);
  held.env = scene.environmentIntensity;
  lights.forEach((l, i) => { if (l) { held.lights[i].i = l.intensity; held.lights[i].c.copy(l.color); held.lights[i].p.copy(l.position); } });
}
/** Back toward the held forge light by `t` (1: all the forge's). */
function blendBack(scene: THREE.Scene, lights: (THREE.Light | null)[], t: number) {
  scene.environmentRotation.setFromQuaternion(heldQ.setFromEuler(scene.environmentRotation).slerp(held.q, t));
  scene.environmentIntensity += (held.env - scene.environmentIntensity) * t;
  lights.forEach((l, i) => {
    if (!l) return;
    const h = held.lights[i];
    l.intensity += (h.i - l.intensity) * t;
    l.color.lerp(h.c, t);
    l.position.lerp(h.p, t);
  });
}

/** View-space direction from the sword toward the hearth, for a fire at `ndc` on screen. */
function hearthDirection(ndc: { x: number; y: number }, aspect: number, fov: number) {
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  // The fire stands deep in the room behind the sword; the light is pulled round toward the side so it
  // rakes across the left of the blade instead of only rimming it.
  return new THREE.Vector3(ndc.x * tan * aspect - 0.9, ndc.y * tan + 0.12, -0.6).normalize();
}

// The room as a gradient on a sphere around the sword (view space): fire-lit to the left, cool from above,
// a dim warm hall behind the viewer, dark floor. Never black, so no face of the blade mirrors a void.
// In two parts (see SplitEnvironment): what the fire lights, and the rest.
function Room({ hearth, part }: { hearth: THREE.Vector3; part: 'fire' | 'steady' }) {
  const geo = useMemo(() => {
    const g = new THREE.SphereGeometry(20, 48, 24), pos = g.getAttribute('position'), col: number[] = [];
    const d = new THREE.Vector3(), c = new THREE.Color();
    const warm = new THREE.Color('#d8946a'), cool = new THREE.Color('#9fb4d0'), hall = new THREE.Color('#7d746a'), floor = new THREE.Color('#3a2414'), side = new THREE.Color('#8a8e94');
    for (let i = 0; i < pos.count; i++) {
      d.fromBufferAttribute(pos, i).normalize();
      const fire = Math.max(0, d.dot(hearth)), up = Math.max(0, d.y), back = Math.max(0, d.z);
      // Where the fire-lit wall meets the dark floor: a fairly crisp line, so a flat of the blade that mirrors
      // it shades from light to dark along its length instead of reading as one flat tone.
      const wall = THREE.MathUtils.smoothstep(d.y, -0.62, -0.4);
      const lit = warm.clone().multiplyScalar(1.25 * fire ** 1.4 * (1 - up * 0.6) * wall);
      if (part === 'fire') { col.push(lit.r, lit.g, lit.b); continue; }
      c.setRGB(0.03, 0.025, 0.021)
        // The right-hand walls, lit only by the windows: a neutral grey, so that side of the sword is in shade, not lost
        .add(side.clone().multiplyScalar(0.75 * Math.max(0, d.x) ** 1.3 * wall))
        .add(cool.clone().multiplyScalar(1.0 * up ** 2 * (0.6 + 0.4 * Math.max(0, d.x))))
        .add(hall.clone().multiplyScalar(0.4 * back ** 1.4 * (0.6 + 0.4 * Math.max(0, d.y + 0.3))))
        .add(floor.clone().multiplyScalar(0.35 * Math.max(0, -d.y) * (1 + 1.5 * back)));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [hearth, part]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo}><meshBasicMaterial vertexColors side={THREE.BackSide} toneMapped={false} /></mesh>;
}

// A card facing the sword from view-space direction `dir` at distance `at`.
function card(dir: THREE.Vector3, at = 6) {
  const position = dir.clone().normalize().multiplyScalar(at), o = new THREE.Object3D();
  o.position.copy(position); o.lookAt(0, 0, 0);
  return { position, rotation: o.rotation.clone() };
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();
const BOUNCE_DIR = v(-0.8, -0.45, 0.4);
const WINDOW_DIR = v(0.8, 0.75, -0.25);
// Keepsakes: the hearth as a rim, low left and about 35° behind the image plane.
const HEARTH_RIM_DIR = v(-0.78, -0.25, -0.57);
// Close Study and Wallpaper: the room's level in each.
const KEEPSAKE_ENV: Record<Exclude<KeepsakeMood, 'card'>, number> = { study: 1.05, wallpaper: 1.12, phone: 1.12 };
/**
 * The keepsakes' steel, from clean silver (0: the room turned so the blade's flats mirror the cool windows, the key
 * a rim from behind, a strong window) to firelit copper (1: the room as the live view sees it, so the
 * flats mirror the hearth; the key from the fire, deeper; the window dimmer). Between, the blade takes on the room:
 * the hearth on one side, the windows on the other, a dimmer base. The Armory Card has its own light (CARD).
 * 0.25: from 0.5 up the flats take an even copper wash and the steel stops reading as steel.
 * STEEL_EXPOSURE dims the room the steel reflects (and so the steel), so it does not read as flat bright silver.
 */
const STEEL_WARMTH = 0.25;
const STEEL_EXPOSURE = 0.85;
// Per type. The Viking blade takes more of the hearth at the same warmth (blade r/b 1.70 against Swiss 1.35): its
// satin steel is tinted warm (0.95, 0.94, 0.92 against the bastard sword's cool 1.00, 1.01, 1.02), and its broad,
// shallow fuller mirrors a wider arc of the room, the hearth with it.
const STEEL_WARMTH_BY_TYPE: Partial<Record<ArchetypeKey, number>> = { vikingSword: 0.1 };
// The Armory Card: near the silver end, the room turned a little toward the hearth (yaw) and dimmed, so one facet of
// the blade stays cool silver and the other takes the fire's warmth; a share of each cinematic light (CINE) gives the
// hilt and the edges a warm rim and a cool one. Quieter than the other keepsakes: a plate, not a scene.
const CARD = { yaw: 204, env: 0.98, key: 0.9, bounce: 1.3, window: 2.2, fill: 0.4, cine: [0.42, 0.26, 0.7] };
const SILVER = { yaw: 220, key: 0.9, bounce: 1.1, window: 2.2 };
const COPPER: Record<'study' | 'wallpaper', { yaw: number; key: number; bounce: number; window: number; keyDeep: number }> = {
  study: { yaw: 0, key: 1.38, bounce: 1.25, window: 1.15, keyDeep: 0.55 },
  wallpaper: { yaw: 0, key: 1.14, bounce: 1.08, window: 1.08, keyDeep: 0 },
};
const Y_AXIS = new THREE.Vector3(0, 1, 0);
// The keepsakes' cinematic lights, in view space: the firelight's rim from behind on the right, its kick from
// below on the left, a cool edge from above. Portrait frames take less of the warm two.
const CINE = [
  { color: '#ff9a52', intensity: 2.95, dir: v(0.62, 0.38, -0.69), portrait: 0.42 },
  { color: '#ffb45e', intensity: 1.5, dir: v(-0.55, -0.62, 0.56), portrait: 0.3 },
  { color: '#a9c0e6', intensity: 0.9, dir: v(-0.5, 0.75, -0.43), portrait: 1 },
];

// Edit mode's light: a neutral workshop inside the forge room — a soft grey dome, bright overhead, and broad
// softboxes on both sides and behind the viewer (which the flats mirror when the editor faces them). It is a
// shell nearer the sword than the forge cards, faded in over the forge: polished steel is a mirror and
// ignores lamps, so only a neutral room around it makes it read neutral.
const WORKSHOP_BOXES: { dir: THREE.Vector3; scale: [number, number, number]; color: string; intensity: number }[] = [
  { dir: v(0, 1, 0.35), scale: [3.6, 2, 1], color: '#eef0f2', intensity: 2.6 },        // overhead
  { dir: v(1, 0.25, 0.25), scale: [0.9, 3.4, 1], color: '#e8ecf0', intensity: 2.4 },   // right strip
  { dir: v(-1, 0.25, 0.25), scale: [0.9, 3.4, 1], color: '#f2e8de', intensity: 1.9 },  // left strip, a trace of the fire
  { dir: v(0.15, 0.2, 1), scale: [2.6, 3.2, 1], color: '#eceef0', intensity: 1.6 },    // behind the viewer
  { dir: v(0, -0.6, 0.8), scale: [3, 1.4, 1], color: '#e4e4e4', intensity: 1.0 },      // the floor before the viewer
];
// One workshop for the app's lifetime (there is one scene); its opacities are driven every frame.
let workshopShared: ReturnType<typeof makeWorkshop> | null = null;
const getWorkshop = () => (workshopShared ??= makeWorkshop());
function makeWorkshop() {
  const g = new THREE.SphereGeometry(5.5, 32, 16), pos = g.getAttribute('position'), col: number[] = [], d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    d.fromBufferAttribute(pos, i).normalize();
    const k = 0.14 + 0.36 * Math.max(0, d.y) ** 1.2 + 0.12 * Math.max(0, d.z) - 0.06 * Math.max(0, -d.y);
    col.push(k, k * 1.005, k * 1.015);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const fade = { transparent: true, opacity: 0, depthWrite: false, toneMapped: false };
  const dome = new THREE.MeshBasicMaterial({ ...fade, vertexColors: true, side: THREE.BackSide });
  const boxes = WORKSHOP_BOXES.map((b) => new THREE.MeshBasicMaterial({ ...fade, side: THREE.DoubleSide, color: new THREE.Color(b.color).multiplyScalar(b.intensity) }));
  return { geo: g, dome, boxes };
}
// Shows the workshop at k (0–1) in the steady part of the room, for its captures.
function setWorkshopCover(k: number) {
  const w = getWorkshop();
  w.dome.opacity = k * WORKSHOP_COVER;
  w.boxes.forEach((m) => { m.opacity = k; });
}
function Workshop({ w }: { w: ReturnType<typeof makeWorkshop> }) {
  // Drawn after the forge (renderOrder): the dome first, the softboxes inside it on top.
  return (
    <>
      <mesh geometry={w.geo} material={w.dome} renderOrder={1} />
      {WORKSHOP_BOXES.map((b, i) => (
        <mesh key={i} material={w.boxes[i]} scale={b.scale} renderOrder={2} {...card(b.dir, 4.5)}><planeGeometry /></mesh>
      ))}
    </>
  );
}

// The environment in two parts, captured apart and summed every frame: the room as the fire lights it (the hearth,
// its glow on the wall, the warm pool on the floor, the fire-lit side of the room) and the rest (windows, daylight,
// the hall, the workshop). Polished steel is mostly a mirror of the room, so the fire lives on it through these
// reflections, not through lamps: the fire part is scaled by the fire's level before the sum, so the fire-lit
// reflections breathe with the video while the windows hold steady. The steady part is captured twice, once without
// the workshop and once with it, and the sum crossfades the two as the workshop fades in or out: a capture is a cube
// render plus a PMREM pass (some 80 draws and 20 blur passes), far too much to repeat in every frame of a camera glide.
// The crossfade matches the fade itself (PMREM is linear), except where a softbox lies over the dome, where mid-fade
// differs by a few percent. The sum is one full-screen pass over the PMREM atlas, nothing is read back.

// One PMREM generator per renderer, kept for its lifetime (a recreated canvas gets its own, never a dead context's).
const pmremByRenderer = new WeakMap<THREE.WebGLRenderer, THREE.PMREMGenerator>();
const getPmrem = (gl: THREE.WebGLRenderer) => {
  let p = pmremByRenderer.get(gl);
  if (!p) { p = new THREE.PMREMGenerator(gl); pmremByRenderer.set(gl, p); }
  return p;
};
const SUM = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { steady: { value: null }, workshop: { value: null }, fire: { value: null }, gain: { value: new THREE.Color(1, 1, 1) }, cover: { value: 0 } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D steady, workshop, fire; uniform vec3 gain; uniform float cover;
    void main() { ivec2 p = ivec2(gl_FragCoord.xy); gl_FragColor = mix(texelFetch(steady, p, 0), texelFetch(workshop, p, 0), cover) + vec4(gain, 1.0) * texelFetch(fire, p, 0); }`,
  depthTest: false, depthWrite: false,
}));
SUM.frustumCulled = false;
const SUM_CAMERA = new THREE.Camera();

function SplitEnvironment({ fire, steady, resolution, gain, cover, setWorkshop, captureKey }: {
  fire: ReactNode; steady: ReactNode; resolution: number;
  gain: RefObject<THREE.Color>;       // the fire part's scale per channel, set every frame by ForgeLighting
  cover: RefObject<number>;           // how far the workshop has faded in (0–1), set every frame by ForgeLighting
  setWorkshop: (k: number) => void;   // shows the workshop in the steady part at k, for its two captures
  captureKey: string;                 // a change recaptures every part
}) {
  const get = useThree((s) => s.get);
  // Per part (fire, steady): a virtual scene and a cube camera. Atlases (PMREM): fire, steady, steady with the workshop.
  const parts = useMemo(() => [0, 1].map(() => {
    const cube = new THREE.WebGLCubeRenderTarget(resolution, { type: THREE.HalfFloatType });
    return { scene: new THREE.Scene(), cube, camera: new THREE.CubeCamera(0.1, 1000, cube) };
  }), [resolution]);
  const atlas = useRef<(THREE.WebGLRenderTarget | null)[]>([null, null, null]);
  const sum = useRef<THREE.WebGLRenderTarget | null>(null);
  const dirty = useRef({ fire: true, steady: true, workshop: true, gain: new THREE.Color(-1, -1, -1), cover: -1, lastSum: 0 });
  useLayoutEffect(() => { const d = dirty.current; d.fire = d.steady = d.workshop = true; }, [captureKey, parts]);
  useEffect(() => () => {
    parts.forEach((p) => p.cube.dispose());
    atlas.current.forEach((a) => a?.dispose()); atlas.current = [null, null, null];
    const sc = get().scene;
    if (sc.environment === sum.current?.texture) sc.environment = null;
    sum.current?.dispose(); sum.current = null;
  }, [parts, get]);

  useFrame(({ gl, scene }) => {
    const d = dirty.current, k = gain.current, c = cover.current;
    const capture = (i: number, slot: number) => {
      const p = parts[i], autoClear = gl.autoClear;
      gl.autoClear = true;
      p.camera.update(gl, p.scene);
      gl.autoClear = autoClear;
      atlas.current[slot] = getPmrem(gl).fromCubemap(p.cube.texture, atlas.current[slot]);
    };
    // The room the sword shows first is captured at once; the workshop's version a frame later (until then the steady
    // atlas stands in for it), so no single frame carries all three captures.
    let captured = false;
    if (d.fire || d.steady) {
      if (d.fire) { capture(0, 0); d.fire = false; }
      if (d.steady) { setWorkshop(0); capture(1, 1); d.steady = false; }
      captured = true;
    } else if (d.workshop) {
      setWorkshop(1); capture(1, 2); setWorkshop(0); d.workshop = false;
      captured = true;
    }
    const [fireAtlas, steadyAtlas, workshopAtlas] = atlas.current;
    if (!fireAtlas || !steadyAtlas) return;
    if (!sum.current || sum.current.width !== steadyAtlas.width || sum.current.height !== steadyAtlas.height) {
      sum.current?.dispose();
      sum.current = new THREE.WebGLRenderTarget(steadyAtlas.width, steadyAtlas.height, { depthBuffer: false, generateMipmaps: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
      sum.current.texture.mapping = THREE.CubeUVReflectionMapping;
      sum.current.texture.name = 'forge.sum';
      d.gain.setRGB(-1, -1, -1);
    }
    // While behind EntryScreen, once the initial environment atlas is live, skip steady-state firelight sums.
    if (!captured && !useConfigStore.getState().entered && scene.environment === sum.current.texture) return;
    // Pace steady-state firelight PMREM summing to ~30 Hz (and skip negligible changes) while still updating
    // immediately whenever the environment recaptures or the workshop crossfade moves.
    const now = performance.now();
    const coverChanged = Math.abs(d.cover - c) > 0.002 || ((c === 0 || c === 1) && d.cover !== c);
    const dr = d.gain.r - k.r, dg = d.gain.g - k.g, db = d.gain.b - k.b;
    const gainChanged = (dr * dr + dg * dg + db * db) > 9e-6 && (now - d.lastSum >= 32);
    if (!captured && !coverChanged && !gainChanged) return;
    d.gain.copy(k); d.cover = c; d.lastSum = now;
    const m = SUM.material as THREE.ShaderMaterial;
    m.uniforms.steady.value = steadyAtlas.texture; m.uniforms.fire.value = fireAtlas.texture; m.uniforms.gain.value.copy(k);
    m.uniforms.workshop.value = (workshopAtlas ?? steadyAtlas).texture; m.uniforms.cover.value = c;
    const target = gl.getRenderTarget();
    gl.setRenderTarget(sum.current);
    gl.render(SUM, SUM_CAMERA);
    gl.setRenderTarget(target);
    scene.environment = sum.current.texture;
  });

  return <>{createPortal(fire, parts[0].scene)}{createPortal(steady, parts[1].scene)}</>;
}

export function ForgeLighting({ inspect = false }: { inspect?: boolean }) {
  const { size, camera } = useThree();
  const restored = useContextRestored();
  const fov = (camera as THREE.PerspectiveCamera).fov;
  // The fire's place on screen, in steps (a resize re-renders the environment only when it moves visibly).
  const ndc = fireOnScreen(size.width, size.height);
  const fx = Math.round(ndc.x * 20) / 20, fy = Math.round(ndc.y * 20) / 20;
  const hearth = useMemo(() => hearthDirection({ x: fx, y: fy }, size.width / size.height, fov), [fx, fy, size.width, size.height, fov]);
  const fireRay = useMemo(() => v(fx * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * (size.width / size.height), fy * 0.3 - 0.1, -1), [fx, fy, fov, size.width, size.height]);

  const keyRef = useRef<THREE.DirectionalLight>(null), bounceRef = useRef<THREE.DirectionalLight>(null);
  const windowRef = useRef<THREE.DirectionalLight>(null), inspectRef = useRef<THREE.DirectionalLight>(null);
  const state = useRef({ mix: 0, level: 1, warmth: 0 });
  const fireGain = useRef(new THREE.Color(1, 1, 1));
  const tmp = useMemo(() => ({ dir: new THREE.Vector3(), lift: new THREE.Vector3(), sway: new THREE.Vector3(), at: new THREE.Vector3(), key: new THREE.Vector3(), q: new THREE.Quaternion(), yaw: new THREE.Quaternion(), color: new THREE.Color() }), []);
  const workshop = getWorkshop();
  // The workshop's share of the room: the environment crossfades its two captures by it (see SplitEnvironment).
  const cover = useRef(0);
  const getThree = useThree((s) => s.get);

  // The keepsakes' light (also shown live while Claim looks through a shot). Polished steel is a mirror, so its colour
  // is the room it reflects: STEEL_WARMTH sets how far the room is turned from the windows toward the hearth, and the
  // key, bounce and window go with it. Three more lights (CINE) add the firelight's rim and kick and a cool edge
  // from above, as in the keepsakes' cinematic pass. `live` carries the fire's life when shown live; `warmth` scales
  // STEEL_WARMTH on the way into a shot.
  const cineRefs = useRef<(THREE.DirectionalLight | null)[]>([]);
  const applyKeepsake = useMemo(() => (cam: THREE.Object3D, mood: KeepsakeMood, scene: THREE.Scene, live = 1, warmth = 1) => {
    const card = mood === 'card' ? CARD : null;
    const w = warmth * (card ? 0 : STEEL_WARMTH_BY_TYPE[useConfigStore.getState().config.archetype] ?? STEEL_WARMTH);
    const to = COPPER[mood === 'study' ? 'study' : 'wallpaper'];
    const at = (a: number, b: number) => a + (b - a) * w;
    tmp.q.copy(cam.quaternion).multiply(tmp.yaw.setFromAxisAngle(Y_AXIS, THREE.MathUtils.degToRad(card ? card.yaw : at(SILVER.yaw, to.yaw))));
    scene.environmentRotation.setFromQuaternion(tmp.q);
    scene.environmentIntensity = ENV_INTENSITY * (mood === 'card' ? CARD.env : KEEPSAKE_ENV[mood] * STEEL_EXPOSURE);
    const place = (light: THREE.DirectionalLight | null, dir: THREE.Vector3) => {
      if (light) light.position.copy(tmp.dir.copy(dir).normalize().applyQuaternion(cam.quaternion).multiplyScalar(5));
    };
    if (keyRef.current) {
      place(keyRef.current, tmp.key.copy(HEARTH_RIM_DIR).lerp(hearth, w));
      keyRef.current.intensity = KEY * (card ? card.key : at(SILVER.key, to.key)) * live;
      keyRef.current.color.copy(FIRE.base).lerp(tmp.color.copy(FIRE.base).lerp(FIRE.deep, to.keyDeep), w);
    }
    if (bounceRef.current) {
      place(bounceRef.current, BOUNCE_DIR);
      bounceRef.current.intensity = BOUNCE * (card ? card.bounce : at(SILVER.bounce, to.bounce)) * live;
    }
    if (windowRef.current) {
      place(windowRef.current, WINDOW_DIR);
      windowRef.current.intensity = WINDOW * (card ? card.window : at(SILVER.window, to.window));
    }
    if (inspectRef.current) {
      // A soft fill from the lens, so a dark grip or blued iron still reads
      inspectRef.current.intensity = card ? card.fill : 0.14;
      inspectRef.current.position.copy(cam.position).add(tmp.lift.copy(cam.up).multiplyScalar(0.55));
    }
    const portrait = mood === 'phone';
    CINE.forEach((c, i) => {
      const light = cineRefs.current[i];
      if (!light) return;
      place(light, c.dir);
      light.intensity = c.intensity * (card ? card.cine[i] : portrait ? c.portrait : 1) * (i < 2 ? live : 1);
    });
  }, [tmp, hearth]);

  // Lets the keepsake renderer orient the light rig to any export camera without touching live state.
  useEffect(() => {
    setKeepsakeLightingSync((cam, mood) => applyKeepsake(cam, mood, getThree().scene));
    return () => setKeepsakeLightingSync(null);
  }, [getThree, applyKeepsake]);

  useFrame(({ clock, scene, camera }, delta) => {
    const s = state.current, t = clock.elapsedTime;
    const target = inspect ? 1 : 0;
    s.mix += (target - s.mix) * Math.min(1, delta * 4);
    if (Math.abs(target - s.mix) < 0.004) s.mix = target;
    cover.current = s.mix;
    // The fire: read from the video, eased so its 24 fps samples flow; a synthetic breath where there is no
    // video (paler as it swells), steady when motion is reduced.
    let level = 1, warmth = 0;
    if (!reducedMotion) {
      if (LOW_TIER) {
        level = 1 + LIVE.breath[0] * snoise(t * 0.9) + LIVE.breath[1] * snoise(t * 3.1 + 40);
        warmth = THREE.MathUtils.clamp((1 - level) * 4, -1, 1);
      } else ({ level, warmth } = readFire());
    }
    const ease = Math.min(1, delta * 12);
    s.level += (level - s.level) * ease; s.warmth += (warmth - s.warmth) * ease;
    // Its life: the swing about the mean with a gain per light, the flutter on top, and the flame's sway.
    const swing = s.level - 1, live = reducedMotion ? 0 : 1;
    const flutter = live * LIVE.flutter * (0.65 * snoise(t * LIVE.flutterHz[0]) + 0.35 * snoise(t * LIVE.flutterHz[1] + 17));
    const gained = (gain: number, f = 1) => 1 + LIVE.limit * Math.tanh((gain * swing + f * flutter) / LIVE.limit);
    tmp.sway.set(live * LIVE.sway[0] * snoise(t * LIVE.swayHz + 5), live * LIVE.sway[1] * snoise(t * LIVE.swayHz * 1.3 + 91) + LIVE.rise * swing, 0);
    // The fire-lit room's part of the environment; the workshop's dome covers it in edit mode.
    // Its colour follows the fire's: paler and yellower as it flares, deeper and redder as it sinks.
    const lit = gained(LIVE.room);
    const room = lit * (1 - WORKSHOP_COVER * s.mix), tint = s.warmth * LIVE.tint;
    fireGain.current.setRGB(room, room * (1 - tint * 0.5), room * (1 - tint));

    // Pin the room to the view.
    scene.environmentRotation.setFromQuaternion(camera.quaternion);
    // In edit mode the workshop hides the fire-lit room, so the room as a whole keeps a little of the fire's life.
    scene.environmentIntensity = (ENV_INTENSITY + INSPECT_ENV * s.mix) * (1 + LIVE.edit * s.mix * (lit - 1));
    const place = (light: THREE.DirectionalLight | null, dir: THREE.Vector3) => {
      if (light) light.position.copy(tmp.dir.copy(dir).normalize().applyQuaternion(camera.quaternion).multiplyScalar(5));
    };
    const warm = 1 - INSPECT_WARM_CUT * s.mix;
    if (keyRef.current) {
      place(keyRef.current, tmp.at.copy(hearth).multiplyScalar(SWAY_AT).add(tmp.sway));   // turns with the flame
      keyRef.current.intensity = KEY * gained(LIVE.key, KEY_FLUTTER) * warm;
      keyRef.current.color.copy(FIRE.base).lerp(s.warmth > 0 ? FIRE.deep : FIRE.pale, Math.abs(s.warmth) * 0.6);
    }
    if (bounceRef.current) {
      place(bounceRef.current, BOUNCE_DIR);
      bounceRef.current.intensity = BOUNCE * gained(LIVE.bounce, 0) * warm;
    }
    place(windowRef.current, WINDOW_DIR);
    // Every value applyKeepsake sets is set back here each frame, so the forge's own light returns after Claim.
    if (windowRef.current) windowRef.current.intensity = WINDOW;
    const light = inspectRef.current;
    if (light) {
      light.intensity = INSPECT * s.mix;
      light.position.copy(camera.position).add(tmp.lift.copy(camera.up).multiplyScalar(0.6));
    }
    darken(cineRefs.current);
    // Claim is looking through a keepsake's shot: show its light, with the fire's life in the warm lights.
    // On the flights between the forge's view and a shot the two lights are mixed, and the keepsake's is set for the
    // shot's view rather than the moving camera's (set for the forge's view it mirrors the fire: an orange flash).
    const mood = getLiveKeepsakeMood(), share = mood ? claimCamera.lightMix() : 0;
    if (mood && share > 0) {
      const rig = share < 1 ? [keyRef.current, bounceRef.current, windowRef.current, inspectRef.current, ...cineRefs.current] : null;
      if (rig) hold(scene, rig);
      const view = claimCamera.lightView();
      if (view) { shotView.position.copy(view.position); shotView.quaternion.copy(view.quaternion); }
      // The hearth comes into the steel only as the camera lands (cubed): turned toward it any earlier, the room sweeps
      // the fire across the flats on the way, a gold flash.
      applyKeepsake(view ? shotView : camera, mood, scene, gained(LIVE.key, KEY_FLUTTER), view ? share ** 3 : 1);
      if (rig) blendBack(scene, rig, 1 - share);
    }
  });

  return (
    <>
      {/* Captured once (again after a resize moves the fire); summed every frame with the fire's level and the
          workshop's share; turned with the view above. */}
      <SplitEnvironment
        resolution={LOW_TIER ? 128 : 256} gain={fireGain} cover={cover} setWorkshop={setWorkshopCover} captureKey={`${fx}|${fy}|${restored}`}
        fire={<>
          <Room hearth={hearth} part="fire" />
          {/* The hearth itself, deep in the room where it shows on screen */}
          <Lightformer form="rect" color="#ffb27a" intensity={5} scale={[2.2, 1.4, 1]} {...card(fireRay)} />
          {/* Its glow on the wall and the hood above */}
          <Lightformer form="rect" color="#9a6a4c" intensity={1.7} scale={[7, 5, 1]} {...card(v(-1, 0.25, -0.2))} />
          {/* The wet floor between the viewer and the sword, which the flats mirror in the usual view (the camera
              looks down on the sword): firelight pooled on the left (and daylight on the right, in the steady part),
              so the steel shades from warm to cool along its length */}
          <Lightformer form="rect" color="#d39a6c" intensity={2.4} scale={[2.6, 1.8, 1]} {...card(v(-0.35, -0.7, 0.62))} />
        </>}
        steady={<>
          <Room hearth={hearth} part="steady" />
          <Workshop w={workshop} />
          <Lightformer form="rect" color="#a9b6c6" intensity={1.8} scale={[2.2, 1.6, 1]} {...card(v(0.4, -0.68, 0.62))} />
          {/* The window-lit wall on the right: a broad, soft, neutral fill */}
          <Lightformer form="rect" color="#c8ccd2" intensity={2} scale={[4, 5, 1]} {...card(v(1, 0.15, -0.1))} />
          {/* Lancet windows high in the walls: thin cool slivers, the crispest highlights on the steel */}
          <Lightformer form="rect" color="#c4d2e6" intensity={12} scale={[0.3, 1.8, 1]} {...card(v(-0.35, 1.1, -0.8))} />
          <Lightformer form="rect" color="#b8c8e0" intensity={8} scale={[0.26, 1.4, 1]} {...card(v(0.6, 0.9, -0.9))} />
          {/* A high window behind the viewer, up to the right: the neutral counterpart of the warm floor pool, so a
              satin blade, whose reflection is drawn out along its length, takes in both and reads as steel */}
          <Lightformer form="rect" color="#d4dae2" intensity={3.2} scale={[1.8, 2.8, 1]} {...card(v(0.4, 0.6, 0.7))} />
          {/* Daylight from a doorway behind the viewer, to the right: a blade turned to the camera mirrors this
              band, and as the sword turns it travels along the steel */}
          <Lightformer form="rect" color="#d6dce4" intensity={3} scale={[1.6, 4, 1]} {...card(v(0.55, -0.1, 0.8))} />
        </>}
      />
      <directionalLight ref={keyRef} intensity={KEY} color={FIRE.base} />
      <directionalLight ref={bounceRef} intensity={BOUNCE} color="#c0602a" />
      <directionalLight ref={windowRef} intensity={WINDOW} color="#cdd5de" />
      {/* Always present (intensity 0 when idle): a change in the light count would recompile every shader */}
      <directionalLight ref={inspectRef} intensity={0} color="#f4f1ec" />
      {CINE.map((c, i) => <directionalLight key={c.color} ref={(l) => { cineRefs.current[i] = l; }} intensity={0} color={c.color} />)}
    </>
  );
}
