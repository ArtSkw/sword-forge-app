import { useRef, useState, useCallback, useEffect, useMemo, type ComponentRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Sword } from './Sword';
import { prebuildOpeningBlades } from './bladeGeometry';
import { bastardParts } from '../../lib/bastardHilt';
import {
  prefetchStartupSword as prefetchStartup,
  prepareAllArchetypesIdle,
  prepareArchetype,
  prepareBastardHilts,
  prepareEarlyHilts,
  prepareEstoc,
  prepareFalchion,
  prepareForm,
  prepareGreatHilts,
  prepareHandFittings,
  prepareLobes,
  prepareLongParts,
  prepareNorthernHilts,
  useFittingsReady,
} from './fittings';
import { warmPrograms } from './warmPrograms';
import { useContextRestored } from './useContextRestored';
import { setScreenshotSource } from '../../lib/screenshot';
import { setKeepsakeScene } from '../../lib/keepsakeSource';
import { prefetchScrollArt, setArchetypePrefetcher, setFormPrefetcher } from '../../lib/prefetch';
import { claimCamera } from '../../lib/claimCamera';
import { createGovernor, resolutionLadder } from '../../lib/quality';
import { getSwordLayout } from './swordLayout';
import { ForgeLighting } from './ForgeLighting';
import { useConfigStore } from '../../store/configStore';
import { useViewportSize } from '../../hooks/useViewportSize';
import { anchors, hasAnchorListeners, interaction, publishAnchors } from '../../lib/anchors';
import { STATIONS, type StationId } from '../../presets/forge';
import { HILT_OPTIONS } from '../../lib/hilt';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';

// Start fetching the opening sword's fittings as soon as the scene chunk arrives (while the entry screen plays).
if (typeof window !== 'undefined') prefetchStartup(useConfigStore.getState().config);

// R3F (9.8 included) still makes a THREE.Clock for every <Canvas>, which three r183+ reports as deprecated on each
// load. That one notice is not ours to fix; every other three.js message still reaches the console.
THREE.setConsoleFunction((type: 'log' | 'warn' | 'error', message: string, ...params: unknown[]) => {
  if (type === 'warn' && message.startsWith('THREE.Clock:')) return;
  console[type](message, ...params);
});

// Camera sits at ~65° polar (above + side) for a presentation-angle view.
const CAMERA_POSITION: [number, number, number] = [1.32, 1.1, 2.2];
const OVERVIEW_DISTANCE = Math.hypot(...CAMERA_POSITION);

const MIN_POLAR = Math.PI * 0.10;
const MAX_POLAR = Math.PI * 0.85;
const AUTO_ROTATE_RESUME_MS = 10000;
const SWORD_INTRO_DELAY = 2.6;
const SWORD_INTRO_DURATION = 1.2;
// The sword stays still under its contact shadow: two frames catch any updated matrices after a silhouette change
// or fitting arrival, instead of re-rendering the shadow every frame for seconds.
const SHADOW_FRAMES = 2;
const SHADOW_RESOLUTION = 256;

function shadowSilhouetteKey(c: SwordConfig) {
  return `${c.archetype}|${c.blade.length}|${c.blade.width}|${c.blade.profile ?? ''}|${c.blade.shape ?? ''}|${c.blade.ricasso ?? ''}|${c.blade.flame ? 1 : 0}|${c.guard.style}|${c.guard.terminal ?? ''}|${c.guard.cm ?? ''}|${c.guard.rings ?? 0}|${c.guard.ecusson ? 1 : 0}|${c.grip.length}|${c.grip.hilt ?? ''}|${c.grip.cap ?? ''}|${c.grip.cm ?? ''}|${c.pommel.style}`;
}
// Render resolution: at most 2× (a phone's 3× costs more than it shows), stepping down when the frame rate cannot
// hold 60 fps and back up when it can (lib/quality.ts). The first seconds (loading, the sword's fade-in) do not count.
const LADDER = resolutionLadder(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
const GOVERN_AFTER_MS = 5000;
const SWORD_ROTATION: [number, number, number] = [0.08, 0, -0.80];

// Edit mode: how close the camera comes to each hilt part (Blade and Finish are fitted, see below),
// and the radius each close-up must keep in view, so narrow screens back off instead of cropping.
const FOCUS_DISTANCE: Record<'guard' | 'grip' | 'pommel', number> = { guard: 0.85, grip: 0.8, pommel: 0.6 };
const FOCUS_RADIUS: Record<'guard' | 'grip' | 'pommel', number> = { guard: 0.15, grip: 0.12, pommel: 0.09 };
// Finish frames the whole sword; Blade frames the blade with the guard. Both fit the free area, never past its edges.
// A portrait phone's free area is about square, so with the sword on its diagonal the blade can only be shown ~1.2×
// larger than the whole sword: there Blade frames the blade alone, and Finish keeps some air, so the step between
// them reads as a close-up.
const FIT_FILL_FINISH = 1.0, FIT_FILL_FINISH_PHONE = 0.88, FIT_FILL_BLADE = 0.94, FIT_FILL_BLADE_PHONE = 0.96;
// Blade's shot reaches this far below the guard's centre, as a share of the way to the grip's centre (0–1): on wide
// screens the top of the grip. On phones, parts centred above this point join the blade's box: the guard, not the grip.
const BLADE_HILT = 0.7, BLADE_HILT_PHONE = 0.5;
// Overview: the whole sword must fit at any turn of the orbit, between the title and the sword types.
const OVERVIEW_FILL = 0.92;
// The overview's distance counts as the user's own zoom once it is this far (a share) from the fitted one.
const ZOOM_KEPT = 0.01;
const SPRING_FOCUS = 9.0;        // critically damped spring natural frequency (rad/s) for edit station focus
const SPRING_OVERVIEW = 8.2;     // …for returning to overview or shifting for the scroll
const SPRING_REFIT = 10.5;       // …for length / phone-sheet refits
const FINISH_DROP = 36;          // px: Finish sits this much below the free area's centre
const BLADE_NUDGE = { x: 96, y: 12 };   // px: Blade sits this much right of and above the centre (beside the inspector)
// Screen space taken by the edit panels: inspector on the right, variant row + nav at the bottom.
const PANEL_RIGHT = 320, PANEL_BOTTOM = 220, MARGIN_TOP = 56;
type Panels = { top: number; bottom: number; right: number };
// Must match forge.css: on phones (≤ 700 px) the type row is smaller, and in edit mode a sheet at the bottom
// holds the choices (see PhoneSheet). A phone on its side (≤ 500 px tall, landscape) also edits in the sheet, docked
// to the right (as wide as SIDE_SHEET), with the sword framed on the left.
const PHONE = 700;
const sideSheet = (w: number, h: number) => h <= 500 && w > h;
const SIDE_SHEET = (w: number) => Math.min(w * 0.46, 380) + 16;   // forge.css: min(46vw, 380px) + its 8 px margins
// The bottom inset clears the row of type cards (100 px tall; 0.9× on phones).
const overviewPanels = (w: number): Panels => ({ top: 110, bottom: w <= PHONE ? 136 : 148, right: 0 });
// The phone sheet's height (set from the store before each framing; the bar with Done sits below it).
let phoneSheetPx = 200;
const editPanels = (w: number, h: number): Panels => (sideSheet(w, h) ? { top: 12, bottom: 12, right: SIDE_SHEET(w) }
  : w <= PHONE ? { top: Math.round(h * 0.03), bottom: phoneSheetPx + 80, right: 0 } : { top: MARGIN_TOP, bottom: PANEL_BOTTOM, right: PANEL_RIGHT });
// Hilt parts stand at the centre of the screen. On narrower windows, where the inspector would cover the rest of the
// hilt, they move over by degrees to the middle of the free area; and they always keep PART_GAP px clear of the panels.
const PART_GAP = 16, PART_CENTRED = 1440, PART_BESIDE = 1024;   // px: window widths
const POMMEL_DROP = 0.04;             // the pommel stands this share of the height below the centre
const FOV = 35;
const READING_SHIFT = -0.17;   // sword moves right while the historical account is open
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Analytical critically damped spring: starts moving immediately with zero overshoot, preserves momentum
// across rapid station steps, and behaves identically at 60 Hz, 120 Hz and 240 Hz.
function springStep(x: number, v: number, target: number, omega: number, dt: number): [number, number] {
  const dx = x - target;
  const e = Math.exp(-omega * dt);
  return [target + (dx + (v + omega * dx) * dt) * e, (v - omega * (v + omega * dx) * dt) * e];
}
// The current frame's time: the same for every callback in a frame and paced by the display (the document timeline
// advances once per frame). performance.now() read inside a callback drifts by however long the work before it took.
const frameTime = () => { const t = document.timeline?.currentTime; return typeof t === 'number' ? t : performance.now(); };

function useShadowY() {
  const config = useConfigStore((s) => s.config);
  return -(getSwordLayout(config).total / 2) - 0.05;
}

// Local Y of each station's anchor on the sword (sword space, before the presentation tilt).
function anchorY(id: StationId, layout: ReturnType<typeof getSwordLayout>) {
  switch (id) {
    case 'blade': return layout.tipY - layout.bladeLen * 0.42;
    case 'guard': return layout.guardY;
    case 'grip': return layout.gripY;
    case 'pommel': return layout.pommelY;
    case 'finish': return layout.tipY - layout.bladeLen * 0.16;
  }
}

// Edit mode looks straight at the blade's flat (its local +Z), so the sword lies flat in the screen
// at its usual diagonal, with no twist.
const FLAT_NORMAL = new THREE.Vector3(0, 0, 1), SWORD_AXIS = new THREE.Vector3(0, 1, 0);
// Where a station's choices differ only in depth (a second side ring right behind the first, the estoc's three- or
// four-sided blade), that station's shot on the types that offer them turns about the sword's own axis by this
// much, so the far side shows. Set per station and type, so picking an option never moves the camera.
const DEPTH_TURN = THREE.MathUtils.degToRad(40);
const stationTurn = (station: StationId | null, archetype: ArchetypeKey) =>
  (station === 'guard' && HILT_OPTIONS[archetype].rings) || (station === 'blade' && archetype === 'estoc') ? DEPTH_TURN : 0;
const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Distance at which the whole sword fits the free area of the screen, seen from `viewDir`
// (unit vector from the target to the camera): the sword's axis is projected onto the screen axes.
function fitDistance(axis: THREE.Vector3, viewDir: THREE.Vector3, w: number, h: number, fill: number, panels: Panels = editPanels(w, h)) {
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const right = new THREE.Vector3().crossVectors(WORLD_UP, viewDir).normalize();
  const up = new THREE.Vector3().crossVectors(viewDir, right);
  const pad = 0.06;   // guard width and pommel
  const ex = Math.abs(axis.dot(right)) + pad, ey = Math.abs(axis.dot(up)) + pad;
  const freeH = Math.max(0.3, (h - panels.bottom - panels.top) / h), freeW = Math.max(0.3, (w - panels.right) / w);
  return Math.max(ey / (2 * tan * freeH * fill), ex / (2 * tan * (w / h) * freeW * fill));
}

// The phone's Blade shot: the blade and its guard as drawn (every mesh centred above `fromY`), boxed in the
// sword's own space. Its centre is the shot's target; the distance fits its corners as seen from `viewDir`. Measured
// rather than taken from the layout, so a long, curved or ringed guard stays inside the frame on every type.
const _box = new THREE.Box3(), _all = new THREE.Box3(), _toLocal = new THREE.Matrix4(), _m = new THREE.Matrix4(), _p = new THREE.Vector3();
function bladeShot(group: THREE.Object3D, fromY: number, viewDir: THREE.Vector3, w: number, h: number, fill: number) {
  _toLocal.copy(group.matrixWorld).invert(); _all.makeEmpty();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    _box.copy(mesh.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(_toLocal, mesh.matrixWorld));
    if ((_box.min.y + _box.max.y) / 2 > fromY) _all.union(_box);
  });
  const target = _all.getCenter(new THREE.Vector3()).applyMatrix4(group.matrixWorld);
  const right = new THREE.Vector3().crossVectors(WORLD_UP, viewDir).normalize(), up = new THREE.Vector3().crossVectors(viewDir, right);
  let hx = 0, hy = 0;
  for (let i = 0; i < 8; i++) {
    _p.set(i & 1 ? _all.max.x : _all.min.x, i & 2 ? _all.max.y : _all.min.y, i & 4 ? _all.max.z : _all.min.z).applyMatrix4(group.matrixWorld).sub(target);
    hx = Math.max(hx, Math.abs(_p.dot(right))); hy = Math.max(hy, Math.abs(_p.dot(up)));
  }
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2)), p = editPanels(w, h);
  const freeH = Math.max(0.3, (h - p.bottom - p.top) / h), freeW = Math.max(0.3, (w - p.right) / w);
  return { target, dist: Math.max(hy / (tan * freeH * fill), hx / (tan * (w / h) * freeW * fill)) };
}

// Overview: the largest fit over a full turn of the orbit at the camera's current elevation.
function overviewFit(axis: THREE.Vector3, phi: number, w: number, h: number) {
  const sph = new THREE.Spherical(1, phi, 0), v = new THREE.Vector3();
  let d = 0;
  for (let k = 0; k < 16; k++) { sph.theta = (k / 16) * Math.PI * 2; d = Math.max(d, fitDistance(axis, v.setFromSpherical(sph), w, h, OVERVIEW_FILL, overviewPanels(w))); }
  return d;
}

// Hilt close-ups: no closer than keeps the part's radius inside the free area.
function partFit(radius: number, w: number, h: number) {
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const p = editPanels(w, h), freeH = Math.max(0.3, (h - p.bottom - p.top) / h), freeW = Math.max(0.3, (w - p.right) / w);
  return radius / (tan * Math.min(freeH, freeW * (w / h)));
}

/**
 * Claim looks through a keepsake's shot: the orbit controls yield, the camera takes the shot's pose, and the
 * projection is offset so the shot's frame fills the viewfinder's rectangle of the screen (lib/claimCamera).
 * When Claim lets go, the camera is back where it was and the controls take it again. Returns whether Claim holds it.
 */
function claimFrame(
  gl: THREE.WebGLRenderer,
  cam: THREE.PerspectiveCamera,
  controls: { enabled: boolean; target: THREE.Vector3 } | null,
  shadow: THREE.Group | null,
  size: { width: number; height: number; top: number; left: number },
  shift: { shift: number; shiftY: number },
  held: boolean,
): boolean {
  if (!claimCamera.isActive()) {
    if (!held) return false;
    const back = claimCamera.takeRelease();
    if (back) {
      cam.position.copy(back.position);
      cam.quaternion.copy(back.quaternion);
    }
    cam.fov = FOV;
    cam.aspect = size.width / size.height;
    cam.clearViewOffset();
    gl.setScissorTest(false);
    if (controls) controls.enabled = true;
    if (shadow) shadow.visible = true;
    return false;
  }
  if (controls) controls.enabled = false;
  if (shadow) shadow.visible = false;
  if (!claimCamera.getHome()) {
    claimCamera.setHome({
      position: cam.position.clone(),
      quaternion: cam.quaternion.clone(),
      fov: cam.fov,
      rect: { x: size.left - shift.shift * size.width, y: size.top - shift.shiftY * size.height, w: size.width, h: size.height },
      target: controls ? controls.target.clone() : new THREE.Vector3(),
    });
  }
  const p = claimCamera.frame(frameTime());
  if (!p) return true;
  cam.position.copy(p.position);
  cam.quaternion.copy(p.quaternion);
  cam.fov = p.fov;
  cam.aspect = p.rect.w / p.rect.h;
  cam.setViewOffset(p.rect.w, p.rect.h, size.left - p.rect.x, size.top - p.rect.y, size.width, size.height);
  cam.updateMatrixWorld();
  // Only the frame shows the sword; around it the forge stays empty, as in a viewfinder. The flight home widens the
  // frame to the whole screen. Cleared whole first, so nothing of an earlier frame lingers outside it.
  gl.setScissorTest(false);
  gl.clear();
  gl.setScissor(p.rect.x - size.left, size.height - (p.rect.y - size.top) - p.rect.h, Math.max(0, p.rect.w), Math.max(0, p.rect.h));
  gl.setScissorTest(true);
  return true;
}

function SceneContents() {
  const [autoRotate, setAutoRotate] = useState(true);
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orbitRef  = useRef<ComponentRef<typeof OrbitControls>>(null);
  const shadowY   = useShadowY();
  const config = useConfigStore((s) => s.config);
  const viewResetTick = useConfigStore((s) => s.viewResetTick);
  const station = useConfigStore((s) => s.station);
  const formsOpen = useConfigStore((s) => s.formsOpen);
  const reading = useConfigStore((s) => s.reading);
  const claiming = useConfigStore((s) => s.claiming);
  const entered = useConfigStore((s) => s.entered);
  const { camera, size, gl, scene } = useThree();
  const getThree = useThree((s) => s.get);
  const swordGroupRef = useRef<THREE.Group>(null);
  const shadowGroupRef = useRef<THREE.Group>(null);
  const introRef = useRef({ done: false, startAt: -1, prewarmed: false });
  const [introRevealed, setIntroRevealed] = useState(false);

  useEffect(() => {
    setKeepsakeScene({
      gl,
      scene,
      camera: camera as THREE.PerspectiveCamera,
      getSwordGroup: () => swordGroupRef.current,
      getShadowGroup: () => shadowGroupRef.current,
      getView: () => { const { size: sz, viewport } = getThree(); return { width: sz.width, height: sz.height, dpr: viewport.dpr }; },
    });
    setArchetypePrefetcher((key) => prepareArchetype(gl, key));
    setFormPrefetcher((cfg, id) => prepareForm(gl, cfg, id));
    return () => {
      setKeepsakeScene(null);
      setArchetypePrefetcher(null);
      setFormPrefetcher(null);
    };
  }, [gl, scene, camera, getThree]);

  // Camera spring state: target, distance, spherical turn and view shift, stepped analytically in useFrame.
  const move = useRef({
    curTarget: new THREE.Vector3(), velTarget: new THREE.Vector3(), toTarget: new THREE.Vector3(),
    curDist: OVERVIEW_DISTANCE, velDist: 0, toDist: OVERVIEW_DISTANCE,
    shift: 0, velShift: 0, toShift: 0,
    shiftY: 0, velShiftY: 0, toShiftY: 0,
    curPhi: 0, velPhi: 0, toPhi: 0,
    curTheta: 0, velTheta: 0, toTheta: 0,
    omega: SPRING_FOCUS, snap: false, turn: false, active: false,
  });

  // Framing follows the screen size and the sword's length: a longer blade or a smaller screen re-fits.
  const sheetPx = useConfigStore((s) => s.sheetPx);
  const sizeKey = `${size.width}x${size.height}x${size.width <= PHONE && !sideSheet(size.width, size.height) ? sheetPx : 0}`;
  const fitLayout = getSwordLayout(config);
  const geoKey = `${fitLayout.total.toFixed(3)}|${fitLayout.bladeLen.toFixed(3)}`;
  const dir = useRef(new THREE.Vector3());
  const motionReduced = useRef(reducedMotion());
  const turn = stationTurn(station, config.archetype);
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)'), on = () => { motionReduced.current = mq.matches; };
    mq.addEventListener('change', on); return () => mq.removeEventListener('change', on);
  }, []);
  const autoRotateOn = useRef(false);
  useEffect(() => { autoRotateOn.current = entered && autoRotate && station === null && !reading && !claiming && !motionReduced.current; });
  const lastFramed = useRef<{ station: StationId | null; reading: boolean; reframe: number; geo: string; sheet: number } | null>(null);
  const fittedDist = useRef(OVERVIEW_DISTANCE);   // the overview's distance as last set by the fit, not by the user
  const zoomKept = useRef(false);
  // Edit mode can be turned by hand; a double-click glides back to the part's shot.
  const [reframe, setReframe] = useState(0);
  // Re-frame triggers: double-click (edit mode) or Reset view. In the overview the reset effect below runs
  // first (it is declared first), then the framing effect makes sure the reset view still fits.
  const again = reframe + viewResetTick;
  useEffect(() => {
    const el = gl.domElement, onDouble = () => { if (useConfigStore.getState().station) setReframe((n) => n + 1); };
    el.addEventListener('dblclick', onDouble);
    return () => el.removeEventListener('dblclick', onDouble);
  }, [gl]);

  // Reset view: in edit mode, back to the part's shot; otherwise the orbit camera returns to the presentation angle.
  useEffect(() => {
    if (!orbitRef.current) return;
    if (useConfigStore.getState().station) return;   // edit mode: the framing effect below re-frames
    orbitRef.current.reset();
    move.current.active = false; move.current.shift = 0; move.current.shiftY = 0;
    if (timerRef.current) clearTimeout(timerRef.current);
    const frame = requestAnimationFrame(() => setAutoRotate(true));
    return () => cancelAnimationFrame(frame);
  }, [viewResetTick]);

  // Restart auto-rotate when archetype changes
  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const frame = requestAnimationFrame(() => setAutoRotate(true));
    return () => cancelAnimationFrame(frame);
  }, [config.archetype]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handForm = bastardParts(config).whole;
  useEffect(() => { if (introRef.current.done && handForm) prepareBastardHilts(gl); }, [handForm, gl]);
  useEffect(() => { if (config.archetype === 'bastardSword') prepareHandFittings(gl, station); }, [station, config.archetype, gl]);
  useEffect(() => { if (introRef.current.done && config.archetype === 'estoc') prepareEstoc(gl); }, [config.archetype, gl]);
  useEffect(() => {
    if (config.archetype === 'estoc' && (station === 'guard' || station === 'pommel' || station === 'grip')) prepareEstoc(gl, station);
  }, [station, config.archetype, gl]);
  useEffect(() => {
    if (config.archetype === 'armingSword' && (formsOpen || station === 'guard' || station === 'pommel')) prepareEarlyHilts(gl, station === 'guard');
  }, [formsOpen, station, config.archetype, gl]);
  useEffect(() => {
    if (station && config.archetype === 'greatsword') prepareGreatHilts(gl, station);
  }, [station, config.archetype, gl]);
  useEffect(() => { if (introRef.current.done && config.archetype === 'greatsword') prepareGreatHilts(gl); }, [config.archetype, gl]);
  useEffect(() => { if (station && config.archetype === 'falchion') prepareFalchion(gl, station); }, [station, config.archetype, gl]);
  useEffect(() => { if (introRef.current.done && config.archetype === 'falchion') prepareFalchion(gl); }, [config.archetype, gl]);
  useEffect(() => { if (introRef.current.done && config.archetype === 'longsword') prepareLongParts(gl); }, [config.archetype, gl]);
  useEffect(() => {
    if (config.archetype === 'longsword' && (station === 'guard' || station === 'pommel')) prepareLongParts(gl, station);
  }, [station, config.archetype, gl]);
  useEffect(() => { if (introRef.current.done && config.archetype === 'vikingSword') prepareNorthernHilts(gl); }, [config.archetype, gl]);
  useEffect(() => { if (station === 'pommel' && config.archetype === 'vikingSword') prepareLobes(gl); }, [station, config.archetype, gl]);

  // Glide to the chosen part (or back to the whole sword) whenever the station or reading changes.
  // Inside the same view, a change of size or of the sword's length re-fits it: target and distance
  // settle, the direction the user is looking from is kept. The overview only backs off to fit, unless the
  // screen itself changed (a phone turned on its side and back) and the user has not zoomed: then it fits afresh.
  useEffect(() => {
    const controls = orbitRef.current, group = swordGroupRef.current;
    if (!controls || !group) return;
    group.updateWorldMatrix(true, false);
    phoneSheetPx = sheetPx;
    const m = move.current, w = size.width, h = size.height;
    // Below 1180 px History & use covers the screen and the sword fades out behind it, so opening or closing
    // it does not move the camera: the sword fades back exactly where it was.
    const readingView = reading && w >= 1180;
    const last = lastFramed.current;
    const refit = last?.station === station && last?.reading === readingView && last?.reframe === again;
    // A change of the phone sheet's height glides like a refit; only a resize of the screen snaps.
    const resizeOnly = refit && last?.geo === geoKey && last?.sheet === sheetPx;
    lastFramed.current = { station, reading: readingView, reframe: again, geo: geoKey, sheet: sheetPx };
    const wasActive = m.active;
    const curDistNow = camera.position.distanceTo(controls.target);
    if (!wasActive) {
      m.curTarget.copy(controls.target);
      m.velTarget.set(0, 0, 0);
      m.curDist = curDistNow;
      m.velDist = 0;
      m.velShift = 0;
      m.velShiftY = 0;
    }
    // Turn to face the blade's flat by azimuth (shorter way round) and elevation, never through the pole.
    // Leaving edit mode, or re-fitting, keeps the current direction.
    const nextTurn = station !== null && !refit;
    const liveSph = new THREE.Spherical().setFromVector3(dir.current.subVectors(camera.position, controls.target));
    if (!wasActive || !m.turn) {
      m.curPhi = liveSph.phi; m.curTheta = liveSph.theta;
      m.velPhi = 0; m.velTheta = 0;
    }
    m.turn = nextTurn;
    const faceDir = new THREE.Vector3().copy(FLAT_NORMAL).applyAxisAngle(SWORD_AXIS, turn).transformDirection(group.matrixWorld);
    const destSph = new THREE.Spherical().setFromVector3(faceDir);
    m.toPhi = destSph.phi;
    m.toTheta = m.curTheta + Math.atan2(Math.sin(destSph.theta - m.curTheta), Math.cos(destSph.theta - m.curTheta));
    const layout = getSwordLayout(config);
    const axisOf = (len: number) => new THREE.Vector3(0, 1, 0).transformDirection(group.matrixWorld).multiplyScalar(len);
    if (station) {
      const panels = editPanels(w, h);
      m.toShift = (panels.right / 2) / w;
      if (station === 'blade' || station === 'finish') {
        // Blade frames the blade with the guard (and on wide screens the top of the grip), so the shot shows where the
        // blade springs from and the guard never sits on the screen's edge.
        // Phones, upright or on their side, have little room: their own fills, and no drop or nudge on the side sheet.
        const side = sideSheet(w, h), phone = w <= PHONE || side;
        const blade = station === 'blade', bladeLo = layout.guardY - (layout.guardY - layout.gripY) * BLADE_HILT;
        const len = blade ? layout.tipY - bladeLo : layout.total;
        m.toTarget.set(0, blade ? (layout.tipY + bladeLo) / 2 : 0, 0).applyMatrix4(group.matrixWorld);
        // Always fitted as seen in the part's own shot (the blade's flat), even when the user has turned the
        // sword: fitting the turned view would zoom right in whenever the blade points at the camera.
        m.toDist = fitDistance(axisOf(len), faceDir, w, h, blade ? FIT_FILL_BLADE : phone ? FIT_FILL_FINISH_PHONE : FIT_FILL_FINISH);
        if (blade && phone) {
          const shot = bladeShot(group, layout.guardY - (layout.guardY - layout.gripY) * BLADE_HILT_PHONE, faceDir, w, h, FIT_FILL_BLADE_PHONE);
          m.toTarget.copy(shot.target); m.toDist = shot.dist;
        }
        // Centred in the free area; Finish sits a little lower than that.
        m.toShiftY = ((panels.bottom - panels.top) / 2 + (side ? 0 : blade ? BLADE_NUDGE.y : -FINISH_DROP)) / h;
        if (blade && panels.right && !side) m.toShift -= BLADE_NUDGE.x / w;
      } else {
        const part = station as keyof typeof FOCUS_DISTANCE;
        m.toTarget.set(0, anchorY(station, layout), 0).applyMatrix4(group.matrixWorld);
        m.toDist = Math.max(FOCUS_DISTANCE[part], partFit(FOCUS_RADIUS[part], w, h));
        if (w <= PHONE || sideSheet(w, h)) m.toShiftY = (panels.bottom - panels.top) / 2 / h;
        else {
          // The sword lies on the diagonal, so a part's radius shows at about 0.72 across and down.
          const r = (0.72 * FOCUS_RADIUS[part] * (h / 2)) / (m.toDist * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
          const clear = (panel: number, half: number, most: number) => Math.min(most, Math.max(0, r + PART_GAP + panel - half));
          const drop = part === 'pommel' ? POMMEL_DROP * h : 0;
          const beside = THREE.MathUtils.clamp((PART_CENTRED - w) / (PART_CENTRED - PART_BESIDE), 0, 1);
          m.toShift = Math.max(clear(panels.right, w / 2, panels.right / 2), beside * (panels.right / 2)) / w;
          m.toShiftY = (clear(panels.bottom, h / 2, (panels.bottom - panels.top) / 2) - Math.min(drop, Math.max(0, h / 2 - panels.bottom - r - PART_GAP))) / h;
        }
      }
    } else {
      m.toTarget.set(0, 0, 0);
      const fit = overviewFit(axisOf(layout.total), liveSph.phi, w, h);
      // A move still waiting for its frames (the scene is stopped behind History & use) keeps what was found when it began.
      const zoomed = wasActive ? zoomKept.current : Math.abs(curDistNow / fittedDist.current - 1) > ZOOM_KEPT;
      zoomKept.current = refit && zoomed;
      m.toDist = refit && (zoomed || !resizeOnly) ? Math.max(curDistNow, fit) : Math.max(OVERVIEW_DISTANCE, fit);
      if (!refit || !zoomed) fittedDist.current = m.toDist;
      m.toShift = readingView ? READING_SHIFT : 0; m.toShiftY = 0;
    }
    // Zoom is free in every view, within a sensible range around the shot (close enough to inspect, far
    // enough to see the whole sword). A refit keeps a user's zoom only when the length did not change.
    controls.minDistance = station ? Math.max(0.18, m.toDist * 0.35) : Math.min(1.5, m.toDist * 0.8);
    controls.maxDistance = station ? Math.max(m.toDist * 2.2, 1.6) : Math.max(6, m.toDist * 1.1);
    m.snap = motionReduced.current || resizeOnly;
    m.omega = refit ? SPRING_REFIT : station ? SPRING_FOCUS : SPRING_OVERVIEW;
    m.active = true;
    // The config is read through geoKey: only a change of the sword's length re-fits, not every part swap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [station, reading, camera, sizeKey, again, geoKey, sheetPx, turn]);

  const handleStart = useCallback(() => {
    interaction.dragging = true; interaction.touchUntil = 0;
    // A drag during a glide keeps the user's direction (target and distance still settle).
    move.current.turn = false;
    move.current.velPhi = 0;
    move.current.velTheta = 0;
    setAutoRotate(false);
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleEnd = useCallback(() => {
    interaction.dragging = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setAutoRotate(true), AUTO_ROTATE_RESUME_MS);
  }, []);

  // Camera spring glide + view offset
  const sph = useRef(new THREE.Spherical());
  useFrame((_, delta) => {
    const m = move.current, controls = orbitRef.current, cam = camera as THREE.PerspectiveCamera;
    if (claimCamera.isActive()) return;   // Claim holds the camera (below)
    interaction.gliding = m.active;
    if (m.active && controls) {
      if (m.snap) {
        m.curTarget.copy(m.toTarget); m.velTarget.set(0, 0, 0);
        m.curDist = m.toDist; m.velDist = 0;
        m.shift = m.toShift; m.velShift = 0;
        m.shiftY = m.toShiftY; m.velShiftY = 0;
        if (m.turn) { m.curPhi = m.toPhi; m.curTheta = m.toTheta; m.velPhi = 0; m.velTheta = 0; }
        m.active = false;
      } else {
        const dt = Math.min(0.05, Math.max(0.001, delta)), w = m.omega;
        [m.curTarget.x, m.velTarget.x] = springStep(m.curTarget.x, m.velTarget.x, m.toTarget.x, w, dt);
        [m.curTarget.y, m.velTarget.y] = springStep(m.curTarget.y, m.velTarget.y, m.toTarget.y, w, dt);
        [m.curTarget.z, m.velTarget.z] = springStep(m.curTarget.z, m.velTarget.z, m.toTarget.z, w, dt);
        [m.curDist, m.velDist] = springStep(m.curDist, m.velDist, m.toDist, w, dt);
        [m.shift, m.velShift] = springStep(m.shift, m.velShift, m.toShift, w, dt);
        [m.shiftY, m.velShiftY] = springStep(m.shiftY, m.velShiftY, m.toShiftY, w, dt);
        if (m.turn) {
          [m.curPhi, m.velPhi] = springStep(m.curPhi, m.velPhi, m.toPhi, w, dt);
          [m.curTheta, m.velTheta] = springStep(m.curTheta, m.velTheta, m.toTheta, w, dt);
        }
        const posDone = m.curTarget.distanceTo(m.toTarget) < 1e-4 && m.velTarget.length() < 1e-3;
        const distDone = Math.abs(m.curDist - m.toDist) < 1e-4 && Math.abs(m.velDist) < 1e-3;
        const shiftDone = Math.abs(m.shift - m.toShift) < 1e-4 && Math.abs(m.shiftY - m.toShiftY) < 1e-4
          && Math.abs(m.velShift) < 1e-3 && Math.abs(m.velShiftY) < 1e-3;
        const turnDone = !m.turn || (Math.abs(m.curPhi - m.toPhi) < 1e-4 && Math.abs(m.curTheta - m.toTheta) < 1e-4
          && Math.abs(m.velPhi) < 1e-3 && Math.abs(m.velTheta) < 1e-3);
        if (posDone && distDone && shiftDone && turnDone) {
          m.curTarget.copy(m.toTarget); m.velTarget.set(0, 0, 0);
          m.curDist = m.toDist; m.velDist = 0;
          m.shift = m.toShift; m.velShift = 0;
          m.shiftY = m.toShiftY; m.velShiftY = 0;
          if (m.turn) { m.curPhi = m.toPhi; m.curTheta = m.toTheta; m.velPhi = 0; m.velTheta = 0; }
          m.active = false;
        }
      }
      if (m.turn) {
        sph.current.set(1, m.curPhi, m.curTheta);
        dir.current.setFromSpherical(sph.current);
      } else dir.current.subVectors(cam.position, controls.target).normalize();
      controls.target.copy(m.curTarget);
      cam.position.copy(controls.target).addScaledVector(dir.current, m.curDist);
      // Aim from where the camera is now. The orbit controls aim it at the start of each frame, from the last frame's
      // place: left to them, the view trails the glide by a frame, which shows as a wobble while it turns.
      cam.lookAt(controls.target);
    }
    // Auto-rotation pauses while the rings are shown, so the part under the pointer stays put.
    if (controls) controls.autoRotate = autoRotateOn.current && !interaction.rings;
    if (Math.abs(m.shift) > 1e-4 || Math.abs(m.shiftY) > 1e-4) cam.setViewOffset(size.width, size.height, m.shift * size.width, m.shiftY * size.height, size.width, size.height);
    else if (cam.view?.enabled) cam.clearViewOffset();
  });

  // Claim looks through a keepsake's shot (see claimFrame).
  const claimHeld = useRef(false);
  useFrame(() => {
    claimHeld.current = claimFrame(gl, camera as THREE.PerspectiveCamera, orbitRef.current, shadowGroupRef.current, size, move.current, claimHeld.current);
  });

  // Project each part to screen for the DOM overlay (only when hotspots are listening in overview).
  const v = useRef(new THREE.Vector3());
  const layout = useMemo(() => getSwordLayout(config), [config]);
  useFrame(() => {
    const group = swordGroupRef.current;
    if (!group || !introRef.current.done || !hasAnchorListeners() || claimCamera.isActive()) return;
    for (const { id } of STATIONS) {
      v.current.set(0, anchorY(id, layout), 0).applyMatrix4(group.matrixWorld).project(camera);
      const a = anchors[id];
      a.x = (v.current.x + 1) / 2 * size.width;
      a.y = (1 - v.current.y) / 2 * size.height;
      a.visible = v.current.z < 1;
    }
    publishAnchors();
  });

  useFrame(({ clock, gl, scene, camera }) => {
    // Once the PMREM environment is live (behind EntryScreen), immediately warm the 20 priority shaders
    // for all 7 opening sword types, fetch & upload all 7 opening Forms, and prebuild the 7 opening blades.
    if (!introRef.current.prewarmed && scene.environment) {
      introRef.current.prewarmed = true;
      const arch = useConfigStore.getState().config.archetype;
      warmPrograms(gl, scene, camera, arch);
      prepareAllArchetypesIdle(gl, arch);
      prebuildOpeningBlades(arch);
      prefetchScrollArt();
    }
    if (introRef.current.done || !swordGroupRef.current) return;
    if (!useConfigStore.getState().entered) {
      swordGroupRef.current.visible = false;
      return;
    }
    const elapsed = clock.elapsedTime;
    if (introRef.current.startAt < 0) introRef.current.startAt = elapsed;
    const progress = Math.min(1, Math.max(0, (elapsed - introRef.current.startAt - SWORD_INTRO_DELAY) / SWORD_INTRO_DURATION));
    if (progress <= 0) {
      swordGroupRef.current.visible = false;
      return;
    }
    if (!swordGroupRef.current.visible) {
      swordGroupRef.current.visible = true;
      setIntroRevealed(true);
    }
    swordGroupRef.current.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        mat.transparent = progress < 1;
        mat.opacity = progress;
      }
    });
    if (progress >= 1) {
      introRef.current.done = true;
      if (handForm) prepareBastardHilts(gl);
      if (config.archetype === 'estoc') prepareEstoc(gl);
      if (config.archetype === 'longsword') prepareLongParts(gl);
      if (config.archetype === 'greatsword') prepareGreatHilts(gl);
      if (config.archetype === 'falchion') prepareFalchion(gl);
      if (config.archetype === 'vikingSword') prepareNorthernHilts(gl);
    }
  });

  // The sword reads the store itself: a station change, a drag or a glide re-renders this component, never the sword.
  const sword = useMemo(() => <Sword />, []);
  // The sword never moves under its shadow (only the camera does), so re-bake for just two frames when the silhouette
  // changes or modelled fittings finish arriving — never on colour, age, steel finish or engraving edits.
  const restored = useContextRestored();
  const shadowKey = shadowSilhouetteKey(config);
  const ready = useFittingsReady(config);
  const shadow = useMemo(() => <ContactShadows key={restored} position={[0, shadowY, 0]} resolution={SHADOW_RESOLUTION} blur={2} opacity={0.4} far={4} frames={SHADOW_FRAMES} />,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shadowY, shadowKey, ready, introRevealed, restored]);
  return (
    <>
      <OrbitControls
        ref={orbitRef}
        enableDamping
        dampingFactor={0.12}
        enablePan={false}
        enableZoom
        rotateSpeed={station ? 0.7 : 1}
        minPolarAngle={MIN_POLAR}
        maxPolarAngle={MAX_POLAR}
        minDistance={1.5}
        maxDistance={6}
        autoRotateSpeed={1.5}
        onStart={handleStart}
        onEnd={handleEnd}
      />
      {/* The forge in the background plate lights the sword (see ForgeLighting) */}
      <ForgeLighting inspect={station !== null} />
      <group ref={shadowGroupRef}>{introRevealed && shadow}</group>
      {/* Presentation tilt: ~23° lean so blade reads as diagonal, not vertical */}
      <group ref={swordGroupRef} visible={introRevealed} rotation={SWORD_ROTATION}>
        {sword}
      </group>
    </>
  );
}

// Feeds each frame's interval to the governor and applies its resolution.
// A change waits while the camera glides or Claim holds the viewport: resizing the canvas mid-move would show as a hitch,
// and pausing the frameloop during 4K export or Claim's finished set must not register as a dropped-frame spike.
function AdaptiveResolution({ onChange }: { onChange: (dpr: number) => void }) {
  const governor = useMemo(() => createGovernor(LADDER.length, GOVERN_AFTER_MS), []);
  const last = useRef(0), pending = useRef<number | null>(null);
  useFrame(() => {
    const s = useConfigStore.getState();
    if (!s.entered || claimCamera.isActive() || s.exporting || s.covered) { last.current = 0; return; }
    const now = performance.now(), dt = last.current ? now - last.current : 0;
    last.current = now;
    const level = dt ? governor.frame(dt, now) : null;
    if (level !== null) pending.current = level;
    if (pending.current !== null && !interaction.gliding) { onChange(LADDER[pending.current]); pending.current = null; }
  });
  return null;
}

export function Scene() {
  const [dpr, setDpr] = useState(LADDER[0]);
  // Tablets and phones: History & use takes the whole stage, so the sword fades out behind it.
  const reading = useConfigStore((s) => s.reading);
  const exporting = useConfigStore((s) => s.exporting);
  // Under Claim's finished set, which covers the whole screen, the scene does not render (Claim resumes it on close).
  const covered = useConfigStore((s) => s.covered);
  const { width } = useViewportSize();
  const hidden = reading && width < 1180;
  // Hidden behind the scroll, the scene stops rendering once its fade-out ends, and resumes as soon as it
  // is shown again (before the fade-in). While exporting a 4K keepsake, the keepsake renderer drives gl.render directly.
  const [faded, setFaded] = useState(false);
  return (
    <Canvas
      dpr={dpr}
      frameloop={(hidden && faded) || exporting || covered ? 'never' : 'always'}
      onTransitionEnd={(e) => { if (e.propertyName === 'opacity' && e.target === e.currentTarget) setFaded(hidden); }}
      // The drawing buffer is not preserved (that costs a full-screen copy every frame): a screenshot renders the
      // frame again right before it reads the canvas (lib/screenshot.ts).
      gl={{ alpha: true, antialias: true, preserveDrawingBuffer: false }}
      camera={{ position: CAMERA_POSITION, fov: FOV }}
      onCreated={({ gl, scene, camera }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.03;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        setScreenshotSource(() => gl.render(scene, camera));
      }}
      // While a keepsake renders, the canvas holds frames at the keepsake's size: it is hidden at once (Claim shows the
      // render's own preview where the sword stood).
      style={{ background: 'transparent', opacity: hidden || exporting ? 0 : 1, transition: exporting ? 'none' : `opacity ${hidden ? 260 : 420}ms cubic-bezier(.2, 0, 0, 1)` }}
    >
      <AdaptiveResolution onChange={setDpr} />
      <SceneContents />
    </Canvas>
  );
}
