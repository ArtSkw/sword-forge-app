import { HOT_METAL, heatOf } from './ember';
import { ESTOC_CORD, ESTOC_WIRE, ESTOC_WOOD, ESTOC_GILT } from './estocFinish';
import { LONG_FILE, LONG_CORD, FISHTAIL_METAL, HIDE_LAP, HORN, HORN_GLOSS, LILY, PEEN_FLATS, longswordCuts } from './longswordFinish';
import { chaseTools, chasing } from './armingChase';
import { BLUING, OXIDE_REFLECTION } from './bluing';
import { BLADE_REFLECTION, FILING, HANDLED_HIDE, STOCK_METAL } from './bastardSteel';
import { bladeScratches } from './bladeScratches';
import { northernBronze, northernInlay, northernLight, northernMark, northernMetal, northernWeld } from './vikingMetal';
import { northernCord, northernWire } from './vikingWinding';
import { greatBinding, greatBounce, greatPolish, greatTraces, greatWire, markSeed } from './greatSurface';
import { falchionBrush, falchionNormal, falchionCuts, falchionDragon, falchionGlass, falchionGrip, falchionLight, falchionMetal, falchionPolish, falchionSatin, falchionStone } from './falchionFinish';
import { isEstocFitting, isFalchionFitting, isGreatFitting, tooling, type Fitting } from './fittings';
import * as THREE from 'three';
import { longGrind, silverWire } from '../../lib/hilt';
import { LOW_TIER } from '../../lib/tier';
import { paleBronze } from '../../lib/vikingHilt';
import type { ArchetypeKey, SwordConfig } from '../../store/configStore';
import { isNaturalGrip } from '../../presets/materialRecipes';
import { bladeFinish, gripFinish, hiltFinish } from '../../presets/finishCharacter';
import { guardDef } from '../../presets/guardShapes';
import { POMMEL_FORM } from '../../presets/pommelProfiles';
import { vikingInlayFrame } from './pommelGeometry';

// Surface detail for the sword's materials, from tileable height maps (Codex ImageGen), packed into one
// RGBA texture (public/textures/surface.webp): R scratches, G corrosion, B forged metal, A leather grain.
// Wear uses local positions in metres. The directional finish follows the tool along each facet's UVs.
// Height becomes relief through screen-space derivatives, as three's
// bump map does, and fades out where its detail would be finer than a pixel. The sword's condition decides
// how much wear and corrosion shows (its age, see AGE). Until the texture has loaded every layer stays off.

const BASE = import.meta.env.BASE_URL;
const ANISO = LOW_TIER ? 4 : 8;
const EARLY_SPAN: Partial<Record<Fitting, number>> = {
  normanBar: .0695, imperialBar: .095, normanCap: 1, imperialCap: 1,
};
const READY = { value: 0 };
const MAP = new THREE.TextureLoader().load(`${BASE}textures/surface${LOW_TIER ? '-512' : ''}.webp`, () => { READY.value = 1; }, undefined, () => { READY.value = 0; });
MAP.wrapS = MAP.wrapT = THREE.RepeatWrapping;
MAP.colorSpace = THREE.NoColorSpace;
MAP.premultiplyAlpha = false;
MAP.anisotropy = ANISO;
const TEX_SIZE = LOW_TIER ? 512 : 1024;
// Tarnish: soft mottled oxidation, smudges and water spots (white = clean). Age darkens steel through it.
const TARNISH = new THREE.TextureLoader().load(`${BASE}textures/tarnish${LOW_TIER ? '-512' : ''}.webp`);
TARNISH.wrapS = TARNISH.wrapT = THREE.RepeatWrapping;
TARNISH.colorSpace = THREE.NoColorSpace;
TARNISH.anisotropy = ANISO;
// The blade's finish (the maker's marks, under the age layers): R lengthwise
// grind, G transverse stone and wheel marks, B polish cloud, A forge skin (stored as 64 + A·191/255 so the
// browser never premultiplies RGB away; read back as (a − 0.251) / 0.749). Tileable, horizontal = along the
// blade. Fades in over 0.4 s once loaded, so the finish never pops.
const FIN_READY = { value: 0 };
const FIN_MAP = new THREE.TextureLoader().load(`${BASE}textures/finish-blade${LOW_TIER ? '-512' : ''}.webp`, () => {
  const t0 = performance.now();
  const step = (now: number) => { FIN_READY.value = Math.min(1, Math.max(0, (now - t0) / 400)); if (FIN_READY.value < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
});
FIN_MAP.wrapS = FIN_MAP.wrapT = THREE.RepeatWrapping;
FIN_MAP.colorSpace = THREE.NoColorSpace;
FIN_MAP.premultiplyAlpha = false;
FIN_MAP.anisotropy = ANISO;
// The fittings' and grips' finish (§3): R filed steel, G forge-black iron (light = rubbed high spots, dark = scale),
// B cast copper alloy (dark pinholes), A organic mottle (leather dye, cord), alpha stored as the blade map's.
const HILT_READY = { value: 0 };
const HILT_MAP = new THREE.TextureLoader().load(`${BASE}textures/finish-hilt${LOW_TIER ? '-512' : ''}.webp`, () => {
  const t0 = performance.now();
  const step = (now: number) => { HILT_READY.value = Math.min(1, Math.max(0, (now - t0) / 400)); if (HILT_READY.value < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
});
HILT_MAP.wrapS = HILT_MAP.wrapT = THREE.RepeatWrapping;
HILT_MAP.colorSpace = THREE.NoColorSpace;
HILT_MAP.premultiplyAlpha = false;
HILT_MAP.anisotropy = ANISO;
// Tool marks along the part (R), pinholes in sheltered metal (G), shallow planishing (B).
const HERO_READY = { value: 0 };
const HERO_MAP = { value: null as THREE.Texture | null };
function requestToolMarks() {
  if (HERO_MAP.value) return;
  const map = new THREE.TextureLoader().load(`${BASE}textures/hero-metal${LOW_TIER ? '-512' : ''}.webp`, () => { HERO_READY.value = 1; });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = ANISO;
  HERO_MAP.value = map;
}
export type Wrap = 'strip' | 'cord' | 'wire';
// The helix pitch of each wrap (m per turn), as built in Grip.tsx.
const WRAP: Record<Wrap, { index: number; pitch: number }> = { strip: { index: 1, pitch: 0.017 }, cord: { index: 2, pitch: 0.0021 }, wire: { index: 3, pitch: 0.0013 } };
// Engravings: the guard's motifs (one atlas, presets/engravings.ts) and the pommel face's medallion (R the cut, G the
// field that takes enamel), kept as the distance to their edge (.5 on it, more inside). Each loads on first use.
// Whether a part is engraved, with what and where are uniforms of its own material (engraveUniforms), so no choice in the Engraving or Face rows
// ever builds a program: every fitting's program carries the code, behind a uniform branch.
// Enamel as glass over a dark metal cell: deep and saturated (linear).
const ENAMEL_RGB = { azure: [0.0008, 0.005, 0.075], gules: [0.17, 0.004, 0.003] } as const;
type EngraveMap = 'guard' | 'medallion';
const ENGRAVE_MAPS: Record<EngraveMap, { map: THREE.Texture | null; ready: { value: number } }> = { guard: { map: null, ready: { value: 0 } }, medallion: { map: null, ready: { value: 0 } } };
function engraveMap(name: EngraveMap) {
  const e = ENGRAVE_MAPS[name];
  if (!e.map) {
    e.map = new THREE.TextureLoader().load(`${BASE}textures/engrave-${name === 'guard' ? 'motifs' : 'face'}${LOW_TIER ? '-512' : ''}.webp`, () => { e.ready.value = 1; });
    e.map.wrapS = e.map.wrapT = THREE.ClampToEdgeWrapping;
    e.map.colorSpace = THREE.NoColorSpace;
    e.map.anisotropy = ANISO;
  }
  return e.map;
}
/** A fitting's own engraving uniforms (one set per material; set them with setGuardEngraving / setFaceEngraving). */
export function engraveUniforms(part: 'guard' | 'face') {
  return {
    uCap: { value: part === 'face' },
    uEngOn: { value: new THREE.Vector4() },      // kind (0 none, 1 guard motif, 2 face medallion), bright cuts (dark iron), style (+1 lettering, +2 relief), atlas rows
    uEngA: { value: new THREE.Vector4() },       // guard: the viewer's left arm: atlas row, box centre and length along the arm, box height (m). Face: radius (m), enamel on
    uEngB: { value: new THREE.Vector4() },       // guard: the viewer's right arm, the same. Face: the enamel's colour (linear)
    uEngMap: { value: null as THREE.Texture | null },
    uEngReady: ENGRAVE_MAPS[part === 'guard' ? 'guard' : 'medallion'].ready,
  };
}
export type EngraveUniforms = ReturnType<typeof engraveUniforms>;
// Every other fitting: no engraving (its program has the uniforms all the same).
const ENGRAVE_OFF: EngraveUniforms = engraveUniforms('guard');
ENGRAVE_OFF.uEngReady = { value: 0 };
type ArmBox = { row: number; centre: number; length: number; height: number };
/**
 * The guard's motif on each arm (null = plain). `bright`: cut bright into dark iron instead of filled dark. `relief`:
 * the motif is chiselled and stands proud (its ground cut away and dark), instead of cut in and filled.
 */
export function setGuardEngraving(u: EngraveUniforms, motif: { left: ArmBox; right: ArmBox; text: boolean; relief: boolean; rows: number } | null, bright: boolean) {
  if (!motif) { u.uEngOn.value.setX(0); return; }
  u.uEngMap.value = engraveMap('guard');
  u.uEngOn.value.set(1, +bright, +motif.text + 2 * +motif.relief, motif.rows);
  u.uEngA.value.set(motif.left.row, motif.left.centre, motif.left.length, motif.left.height);
  u.uEngB.value.set(motif.right.row, motif.right.centre, motif.right.length, motif.right.height);
}
/** The pommel face's medallion (radius m; null = plain), its field enamelled or not. */
export function setFaceEngraving(u: EngraveUniforms, radius: number | null, enamel: 'azure' | 'gules' | undefined, bright: boolean) {
  if (radius === null) { u.uEngOn.value.setX(0); return; }
  u.uEngMap.value = engraveMap('medallion');
  u.uEngOn.value.set(2, +bright, 0, 1);
  u.uEngA.value.set(radius, enamel ? 1 : 0, 0, 0);
  const c = enamel ? ENAMEL_RGB[enamel] : [0, 0, 0];
  u.uEngB.value.set(c[0], c[1], c[2], 0);
}

// The sword's age (0 = from the forge, 1 = excavated), shared by every surface material and set by Sword
// before each render, so scrubbing the age never rebuilds a material or blade geometry.
const AGE = { value: 0 };
const BLADE_NICKS = { value: 0 };
const nickDepth = (age: number) => (age <= 1 / 3 ? 0 : age <= 2 / 3 ? (age - 1 / 3) * 3 * 0.026 : 0.026 + (age - 2 / 3) * 3 * 0.016);
export const setSurfaceAge = (age: number) => {
  AGE.value = age;
  BLADE_NICKS.value = nickDepth(age);
};

// The blade finish of the sword on screen, as uniforms (set per sword, never compiled in, so switching the
// type or the finish never builds a new program). Rows in presets/finishCharacter.ts.
const LONG = { value: false };
const FIN_BLADE = {
  uLongsword: LONG,
  uLily: { value: null as THREE.Texture | null },
  uLongGrind: { value: false },
  uFineGrind: { value: false },
  uTypeXX: { value: false },
  uLilyOn: { value: false },
  uFinA: { value: new THREE.Vector4() },   // tileA, tileB, roughAmp, pattern (pattern-welded core strength, 0 = none)
  uFinB: { value: new THREE.Vector4() },   // grind, cross, cloud, skin
  uFinC: { value: new THREE.Vector4() },   // fuller, bevel, facet, calm (1 = no mid-scale cloud in the age layers: tarnish drawn out along the blade, haze even)
  uFinD: { value: new THREE.Vector4() },   // skin zone weights (fuller, back, forte), finish kind (0 satin, 1 polished, 0.5 pattern-welded)
  uFinE: { value: new THREE.Vector4() },   // zone tone (the skin zone left duller from the coarse stone), honing (0 = no edge to hone), core half-width (share of the blade's), forte end
  uScratchDepth: { value: .0009 },
  uArmingX: { value: false },
  uFinLen: { value: 1 },                   // blade length (m): "under the guard" is measured from its base
};
// The fittings' and grip's finish of the sword on screen (rows in finishCharacter: tone × type, material × type).
const ESTOC_SHAPED_BAR = { value: false };
const FIN_HILT = {
  uLongsword: LONG,
  uNorthernGilt: { value: false },
  uLongGrip: { value: false },
  uSilver: { value: false },
  uArmingGrip: { value: false },
  uHiltA: { value: new THREE.Vector4() },     // tile (m), amp, roughAmp, gilt
  uHiltMix: { value: new THREE.Vector4() },   // filed, forge-black, cast weights; fire-scale coverage
  uGripA: { value: new THREE.Vector4() },     // tile (m), mottle, turn-to-turn variation, overlap darkening
  uHiltB: { value: new THREE.Vector4() },     // hammer-facet depth (0 filed … 1 hammered), edge rub, undyed leather, 0
};
// The Viking Sword's own switches: bright fittings (the Kent hilt then wears its silver sheet), the worn hide of the two late Forms.
const NORTHERN = { uSheet: { value: false }, uLateHide: { value: false }, uPaleBronze: { value: false } };
// Viking wire inlay: silver bars and twisted cords drawn in the shader, on the modelled fittings and the built ones alike.
const INLAY = {
  uInlayGuard: { value: new THREE.Vector2() },   // the guard's straight half-length and its half height (m)
  uInlayLook: { value: 0 },                      // 0 = bars in offset courses (stripes), 1 = lozenges in a silver skin
  uInlayUpper: { value: new THREE.Vector3() },   // upper guard half width, half height and centre y
  uInlayCrown: { value: new THREE.Vector2() },   // top and kind (0 pyramid, 1 lobed)
};
function setInlay(config: SwordConfig) {
  if (config.archetype !== 'vikingSword') return;
  const guard = guardDef(config.guard.style, config.archetype, config.guard.cm);
  INLAY.uInlayGuard.value.set(guard.width / 2, guard.secY);
  INLAY.uInlayLook.value = config.guard.wire === 'lozenge' ? 1 : 0;
  const style = config.pommel.style;
  if (POMMEL_FORM[style].axis === 'viking') {
    const fr = vikingInlayFrame(style as 'pyramid' | 'lobed3' | 'lobed5');
    INLAY.uInlayUpper.value.set(...fr.upper);
    INLAY.uInlayCrown.value.set(...fr.crown);
  }
}

export function setSurfaceFinish(config: SwordConfig, bladeLength: number, longRunout = false) {
  requestToolMarks();
  setInlay(config);
  const h = hiltFinish(config.archetype, config.finish.hardwareTone), g = gripFinish(config.archetype, config.finish.gripMaterial);
  ESTOC_SHAPED_BAR.value = config.archetype === 'estoc' && config.guard.style !== 'longBar';
  LONG.value = config.archetype === 'longsword';
  FIN_BLADE.uLongGrind.value = longGrind(config);
  FIN_BLADE.uFineGrind.value = config.archetype === 'longsword' && config.blade.profile === 'xviiia';
  FIN_BLADE.uTypeXX.value = config.archetype === 'longsword' && config.blade.profile === 'xx';
  FIN_HILT.uLongGrip.value = config.archetype === 'longsword';
  FIN_HILT.uSilver.value = silverWire(config);
  FIN_HILT.uArmingGrip.value = config.archetype === 'armingSword';
  FIN_HILT.uNorthernGilt.value = config.archetype === 'vikingSword' && config.finish.hardwareTone === 'gilt';
  NORTHERN.uSheet.value = config.finish.hardwareTone === 'steel';
  NORTHERN.uLateHide.value = config.archetype === 'vikingSword' && (config.form === 'jarlThree' || config.form === 'gicelin');
  NORTHERN.uPaleBronze.value = paleBronze(config);
  FIN_HILT.uHiltA.value.set(h.tile, h.amp, h.roughAmp, h.gilt);
  FIN_HILT.uHiltMix.value.set(h.filed, h.forgeBlack, h.cast, h.scale);
  FIN_HILT.uGripA.value.set(g.tile, g.mottle, g.turnVar, g.overlap);
  const swiss = config.archetype === 'bastardSword';
  const undyed = (swiss || config.archetype === 'vikingSword' || config.archetype === 'estoc') && config.finish.gripMaterial === 'leather'
    && isNaturalGrip(config.archetype, config.finish.gripColor);
  FIN_HILT.uHiltB.value.set(h.hammer, h.edge, undyed ? 1 : 0, swiss ? 1 : 0);
  const steel = config.finish.steelFinish, f = bladeFinish(config.archetype, steel);
  FIN_BLADE.uFinA.value.set(f.tileA, f.tileB, f.roughAmp, f.pattern);
  FIN_BLADE.uFinB.value.set(f.grind, f.cross, f.cloud, f.skin);
  FIN_BLADE.uFinC.value.set(f.fuller, f.bevel, f.facet, f.calm);
  FIN_BLADE.uFinD.value.set(+(f.skinZone === 'fuller'), +(f.skinZone === 'back'), +(f.skinZone === 'forte'), steel === 'polished' ? 1 : steel === 'patternWelded' ? 0.5 : 0);
  const { fuller, profile } = config.blade;
  const core = config.archetype !== 'armingSword' ? Math.max(.05, f.core)
    : fuller === 'double' ? .5 : profile === 'x' ? .53 : profile === 'xi' ? .235 : .392;
  FIN_BLADE.uFinE.value.set(f.zoneTone, f.honed, core, f.forteEnd);
  // A coarse scratch map needs only microns of relief on a ground face.
  FIN_BLADE.uScratchDepth.value = longRunout || steel === 'patternWelded' ? .000014 : .0009;
  FIN_BLADE.uArmingX.value = config.archetype === 'armingSword' && profile === 'x';
  FIN_BLADE.uFinLen.value = bladeLength;
  FIN_BLADE.uLilyOn.value = config.archetype === 'longsword' && config.form === 'castillon' && config.blade.profile === 'xviiia';
  if (FIN_BLADE.uLilyOn.value) FIN_BLADE.uLily.value = longswordCuts();
}

type Recipe = {
  hero?: boolean;
  arming?: boolean;
  swiss?: boolean;
  viking?: boolean;
  estoc?: boolean;     // the estoc's modelled parts: its branches compile only here, the other types' only elsewhere
  bastard?: boolean;   // the hand-and-a-half sword, in the same way
  great?: boolean;     // the greatsword, in the same way
  falchion?: boolean;  // the falchion, in the same way
  north?: boolean;     // the Viking Sword's fittings and windings, in the same way (its blade is `viking`)
  fitting?: Fitting;
  barSpan?: number;
  mapping: 'blade' | 'triplanar';
  pattern?: boolean;   // blade only: the pattern-welded core (its own program)
  quiet?: boolean;     // fittings: turned parts (ferrules, guard block) take the tone's marks at × 0.9
  wrap?: Wrap;         // grips: the helix of a wound strip, cord or wire (from the grip's own uv)
  kind: 'blade' | 'iron' | 'copper' | 'leather' | 'wood';
  inlay?: 'guard' | 'pommel';   // Viking wire inlay on the guard, or on the pommel's upper guard and cap
};

const GLSL_VERTEX = /* glsl */ `varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying float vSurfEdge;     // cutting bevel, burnished arris or grip crown
varying float vSurfRecess;   // fuller depth on a blade, contact or cavity elsewhere
varying vec3 vSurfZone;      // fittings: x marks the steel peen. Blade: x across the section (−1…1, +1 = the back of a single edge), y along (0 base … 1 point), z facet side
#if defined(SURF_HERO) || defined(SURF_LENS) || defined(SURF_WIRE)
varying vec3 vSurfAxis;
#endif
#ifdef SURF_BAKED
attribute vec4 tangent;
attribute vec4 _wire;
varying vec4 vBarTangent;
varying vec4 vWire;
#endif
attribute float surfEdge;
attribute float surfRecess;
attribute vec3 surfZone;
#ifdef SURF_BLADE
attribute float surfNick;
uniform float uBladeNicks;
#endif
#if defined(SURF_ESTOC) && defined(SURF_BLADE)
attribute vec4 surfBroad;
centroid varying vec4 vBroad;   // the section with its facets run together: its normal's x and z, the narrowest facets nearby to the half-width, the mean recess
#endif
#ifdef SURF_THIN_LAND
attribute vec4 surfFace;
centroid varying vec4 vFace;    // the face beside the honed land: its normal's x and z, 1 / the land's share of the half-width, the face's chart (length along per width across)
varying float vAcross;   // vSurfZone.x at the pixel's centre: at the outline a centroid jumps, and its derivative with it
#endif
attribute vec2 engraveUv;
varying vec2 vEngraveUv;
varying vec2 vSurfUv;        // grips: u around (0–1), v along (m)`;
// surfTarnish on the blade: on Satin the tarnish follows the grind, its blotches drawn out twice as long along the
// blade. A calm finish (the falchion's broad flat) takes it as the surviving original's patina instead: a fine, faint
// mottle (the map at 4× its scale, not drawn out), never a mid-scale blotch.
const GLSL_FRAGMENT = /* glsl */ `varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying float vSurfEdge;
varying float vSurfRecess;
varying vec3 vSurfZone;
#if defined(SURF_HERO) || defined(SURF_LENS) || defined(SURF_WIRE)
varying vec3 vSurfAxis;
#endif
#if defined(SURF_LENS) || (defined(SURF_BLADE) && defined(SURF_HERO))
uniform sampler2D uBladeScratches;
#endif
#if defined(SURF_HERO) || defined(SURF_BAKED) || defined(SURF_LENS)
uniform sampler2D uHeroMap;
uniform float uHeroReady;
#endif
#ifdef SURF_BAKED
uniform sampler2D uRelief;
#ifdef SURF_ESTOC
const float uEarly = 0.;
uniform float uEstoc;
uniform bool uEstocBurnish;
uniform float uEstocFileStart;
#elif defined(SURF_GREAT) || defined(SURF_FALCHION) || defined(SURF_NORTH)
const float uEarly = 0., uEstoc = 0., uEstocFileStart = -1.;
const bool uEstocBurnish = false;
#else
uniform float uEarly;   // early bar half-span in metres, 1 for the domed caps, −2 for the split tail, −.75 for the solid leaf and domed tail, −1 for other longsword fittings, 0 otherwise
const float uEstoc = 0., uEstocFileStart = -1.;
const bool uEstocBurnish = false;
#endif
#ifdef SURF_BASTARD
uniform bool uBlued, uRaised, uChased, uTurned;
uniform float uHandStock;
#elif defined(SURF_FALCHION)
uniform float uHandStock;
uniform bool uTurned;
const bool uBlued = false, uRaised = false, uChased = false;
#else
const float uHandStock = 0.;
const bool uBlued = false, uRaised = false, uChased = false, uTurned = false;
#endif
#ifdef SURF_FALCHION
uniform float uFalchion;   // the grip: 1 leather, 2 ash
#endif
#ifdef SURF_NORTH
uniform int uNorse;        // the Viking part (northernMark), 0 for the earlier iron finish
uniform bool uSheet, uLateHide;
#endif
varying vec4 vBarTangent;
varying vec4 vWire;
#endif
#if defined(SURF_ESTOC) && defined(SURF_BLADE)
centroid varying vec4 vBroad;
#endif
#if (defined(SURF_ESTOC) && defined(SURF_BLADE)) || defined(SURF_THIN_LAND)
uniform mat3 normalMatrix;
#endif
#ifdef SURF_THIN_LAND
centroid varying vec4 vFace;
varying float vAcross;
#endif
uniform sampler2D uSurfMap;
uniform sampler2D uSurfTarnish;
uniform float uSurfReady;
uniform float uSurfAge;
// The switches between the types. A type's own program knows them in advance and leaves the others' work out.
#if defined(SURF_ESTOC)
const bool uEstocType = true, uBastardType = false, uGreat = false, uArmingGrip = false, uLongsword = false;
#elif defined(SURF_BASTARD)
const bool uEstocType = false, uBastardType = true, uGreat = false, uArmingGrip = false, uLongsword = false;
#elif defined(SURF_GREAT)
const bool uEstocType = false, uBastardType = false, uGreat = true, uArmingGrip = false, uLongsword = false;
#elif defined(SURF_FALCHION) || defined(SURF_NORTH) || defined(SURF_VIKING)
const bool uEstocType = false, uBastardType = false, uGreat = false, uArmingGrip = false, uLongsword = false;
#else
const bool uEstocType = false, uBastardType = false, uGreat = false;
uniform bool uArmingGrip, uLongsword;
#endif
${ESTOC_GILT}
// One warm gilding for every part of a longsword: deep on the faces, pale where rubbed, red-brown in the cuts.
vec3 longGilt(float rubbed, float dirt, float worn) {
  vec3 gold = mix(vec3(.56, .301, .092), vec3(.88, .61, .236), clamp(rubbed, 0., 1.));
  return mix(mix(gold, vec3(.159, .054, .009), .72 * dirt), vec3(.2, .13, .075), .85 * worn);
}

varying vec2 vEngraveUv;
varying vec2 vSurfUv;
#ifdef SURF_ENGRAVE
uniform bool uCap;
uniform sampler2D uEngMap;
uniform float uEngReady;
uniform vec4 uEngOn, uEngA, uEngB;
#endif
#ifdef SURF_BLADE
uniform sampler2D uFinMap;
uniform float uFinReady;
uniform vec4 uFinA, uFinB, uFinC, uFinD, uFinE;
uniform float uFinLen, uScratchDepth;
uniform sampler2D uLily;
#if defined(SURF_ESTOC) || defined(SURF_BASTARD) || defined(SURF_GREAT) || defined(SURF_FALCHION) || defined(SURF_VIKING)
const bool uArmingX = false, uLilyOn = false, uLongGrind = false, uFineGrind = false, uTypeXX = false;
#else
uniform bool uArmingX, uLilyOn, uLongGrind, uFineGrind, uTypeXX;
#endif
#endif
#ifdef SURF_HILT
uniform sampler2D uHiltMap;
uniform float uHiltReady;
uniform bool uSilver, uNorthernGilt;
#if defined(SURF_ESTOC) || defined(SURF_GREAT) || defined(SURF_FALCHION) || defined(SURF_NORTH)
const bool uLongGrip = false;
#elif defined(SURF_BASTARD)
const bool uLongGrip = true;
#else
uniform bool uLongGrip;
#endif
uniform vec4 uHiltA, uHiltMix, uGripA, uHiltB;
// The fittings' finish map, triplanar like the wear map (low tier: the dominant face only, one fetch).
vec4 hiltSample(float tile) {
  vec3 w = abs(vSurfNormal); vec3 p = vSurfPos / tile;
  #ifdef SURF_LOW
    return w.x > max(w.y, w.z) ? texture2D(uHiltMap, p.yz) : w.y > w.z ? texture2D(uHiltMap, p.xz + 0.37) : texture2D(uHiltMap, p.xy + 0.71);
  #else
    w = w * w * w; w /= max(w.x + w.y + w.z, 1e-5);
    return texture2D(uHiltMap, p.yz) * w.x + texture2D(uHiltMap, p.xz + 0.37) * w.y + texture2D(uHiltMap, p.xy + 0.71) * w.z;
  #endif
}
#endif
#ifdef SURF_INLAY
uniform vec2 uInlayGuard;
uniform vec3 uInlayUpper;
uniform vec2 uInlayCrown;
uniform float uInlayLook;
#endif
${chaseTools}
float surfTarnish(float tile) {
#ifdef SURF_BLADE
  return texture2D(uSurfTarnish, vSurfPos.yx * mix(vec2(uFinD.w > 0.25 ? 1.0 : 0.5, 1.0), vec2(4.0), uFinC.w) / tile).r;
#else
  vec3 w = abs(vSurfNormal); vec3 p = vSurfPos / tile;
  #ifdef SURF_LOW
    return w.x > max(w.y, w.z) ? texture2D(uSurfTarnish, p.yz).r : w.y > w.z ? texture2D(uSurfTarnish, p.xz + 0.37).r : texture2D(uSurfTarnish, p.xy + 0.71).r;
  #else
    w = w * w * w; w /= max(w.x + w.y + w.z, 1e-5);
    return texture2D(uSurfTarnish, p.yz).r * w.x + texture2D(uSurfTarnish, p.xz + 0.37).r * w.y + texture2D(uSurfTarnish, p.xy + 0.71).r * w.z;
  #endif
#endif
}
vec4 surfSample(float tile) {
#ifdef SURF_BLADE
  return texture2D(uSurfMap, vSurfPos.yx / tile);
#else
  vec3 w = abs(vSurfNormal); vec3 p = vSurfPos / tile;
  #ifdef SURF_LOW
    return w.x > max(w.y, w.z) ? texture2D(uSurfMap, p.yz) : w.y > w.z ? texture2D(uSurfMap, p.xz + 0.37) : texture2D(uSurfMap, p.xy + 0.71);
  #else
    w = w * w * w; w /= max(w.x + w.y + w.z, 1e-5);
    return texture2D(uSurfMap, p.yz) * w.x + texture2D(uSurfMap, p.xz + 0.37) * w.y + texture2D(uSurfMap, p.xy + 0.71) * w.z;
  #endif
#endif
}
// 1 where a texel covers several pixels, 0 where it is finer than one: relief there would only shimmer.
#if defined(SURF_NORTH) && defined(SURF_NORSE) && defined(SURF_LOW)
float surfFade(float tile) {
  // Keep the same physical cutoff for scratches on the smaller metal maps.
  float footprint = length(fwidth(vSurfPos / tile)) * SURF_TEX;
  footprint *= 2.;
  return 1.0 - smoothstep(0.6, 1.6, footprint);
}
#else
float surfFade(float tile) { return 1.0 - smoothstep(0.6, 1.6, length(fwidth(vSurfPos / tile)) * SURF_TEX); }
#endif
float surfNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  vec4 a = fract(sin(vec4(n, n + 1.0, n + 57.0, n + 58.0)) * 43758.5453);
  vec4 b = fract(sin(vec4(n + 113.0, n + 114.0, n + 170.0, n + 171.0)) * 43758.5453);
  vec4 m = mix(a, b, f.z);
  return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y);
}
vec3 surfBump(vec3 n, float h, float scale) {
  #ifdef SURF_WIRE
    // Drawn wire is smoother than forged stock. Leave the relief to the strands.
    if (uArmingGrip && !uSilver) scale *= .055;
    ${LOW_TIER ? 'if (uLongsword || uBastardType) scale *= .06;' : ''}
  #endif
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - grad * scale);
}
#ifdef SURF_NORTH
vec3 surfSlope(vec3 n, vec2 slope, float scale) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 grad = sign(det) * (slope.x * r1 + slope.y * r2);
  return normalize(abs(det) * n - grad * scale);
}
#endif`;

// Per kind: [scratch tile, detail channel or none, detail tile, detail bump, detail roughness].
const DETAIL: Record<Recipe['kind'], { ch?: 'b' | 'a'; tile: number; bump: number; rough: number; wearTile: number; rustTile: number }> = {
  blade: { tile: 0, bump: 0, rough: 0, wearTile: 0.14, rustTile: 0.14 },
  iron: { ch: 'b', tile: 0.07, bump: 0.0005, rough: 0.07, wearTile: 0.07, rustTile: 0.08 },
  copper: { ch: 'b', tile: 0.07, bump: 0.0005, rough: 0.07, wearTile: 0.07, rustTile: 0.08 },
  leather: { ch: 'a', tile: 0.035, bump: 0.0014, rough: 0.2, wearTile: 0.05, rustTile: 0.06 },
  wood: { tile: 0, bump: 0, rough: 0, wearTile: 0.05, rustTile: 0.05 },
};
const f = (x: number) => x.toFixed(5);

// Seen whole on an ordinary (1x) screen the estoc's blade is six to ten pixels wide, its lands and lips a third of one.
// The four samples of a pixel hit or miss them, each with its own tilt and brightness, and the lines broke into dots.
// Where the narrowest facet nearby falls below 0.67 px, the facets ease into their face as one (surfBroad) and the land
// gives up its brightness, fully at 0.53 px; the marks across the blade are averaged over the pixel. Closer up nothing
// changes. The varyings' names are taken over, so everything after this reads the eased values.
const THIN_FACETS = /* glsl */ `
    float span = length(vec2(dFdx(vSurfZone.x), dFdy(vSurfZone.x)));   // the share of the half-width one pixel covers
    float thin = smoothstep(1.5, 1.9, span * vBroad.z);   // a mesh without the attribute has none
    float reach = min(.5, .65 * span);
    float to = min(1., abs(vSurfZone.x) + reach), from = max(0., min(abs(vSurfZone.x), 1.) - reach);
    float easedEdge = vSurfEdge * (1. - thin);
    float easedRecess = mix(vSurfRecess, 1.5 * vBroad.w, thin);   // its dark floor weighs more once the bright lips clip
    vec3 easedNormal = mix(vSurfNormal, vec3(vBroad.x, vSurfNormal.y, vBroad.y), thin);
    #define vSurfEdge easedEdge
    #define vSurfRecess easedRecess
    #define vSurfNormal easedNormal`;
const THIN_NORMAL = /* glsl */ `
    if (thin > 0.) {
      normal = normalize(normalMatrix * vSurfNormal);
      nonPerturbedNormal = normal;
      #ifdef USE_ANISOTROPY
        // Each facet stretched its reflection by a frame from its own chart, so the brushed light jumped between them.
        vec3 along = normalize(vSurfAxis - normal * dot(normal, vSurfAxis));
        tbn[0] = mix(tbn[0], cross(along, normal), thin);
        tbn[1] = mix(tbn[1], .04 * along, thin);   // as short as the charts make it
      #endif
    }`;

// The other blades' honed land, and the falchion's back. Below 0.67 px it takes the slope and the brushing of the face beside it.
const THIN_LAND = /* glsl */ `
    float easing = smoothstep(1.5, 1.9, length(vec2(dFdx(vAcross), dFdy(vAcross))) * vFace.z);   // 0 off the land
    vec3 beside = vec3(vFace.x, vSurfNormal.y, vFace.y);
    #ifdef SURF_FALCHION
      // Both halves of the back follow the face that is turned to the eye, and neither when the back itself is.
      beside.z = abs(beside.z) * sign(dot(normalMatrix[2], vViewPosition));
      easing *= smoothstep(.12, .35, dot(normalMatrix * beside, normalize(vViewPosition)));
    #endif
    float easedEdge = vSurfEdge * (1. - easing);
    vec3 easedNormal = mix(vSurfNormal, beside, easing);
    #define vSurfEdge easedEdge
    #define vSurfNormal easedNormal`;
const THIN_LAND_NORMAL = /* glsl */ `
    if (easing > 0.) {
      normal = normalize(normalMatrix * vSurfNormal);
      nonPerturbedNormal = normal;
      #ifdef USE_ANISOTROPY
        // The land's own chart is several times narrower and would stretch the brushed light further than the face does.
        vec3 along = normalize(vSurfAxis - normal * dot(normal, vSurfAxis));
        tbn[0] = mix(tbn[0], cross(along, normal), easing);
        tbn[1] = mix(tbn[1], vFace.w * along, easing);
      #endif
    }`;
// The falchion's edge sweeps across its columns and shears the cells, and each triangle brushed the light its own way.
// falchionBlade.ts measures the grind's run instead (surfFace, off the back's strips).
const FALCHION_BRUSHING = /* glsl */ `
    #ifdef USE_ANISOTROPY
    {
      vec2 run = vFace.z > 0. ? vec2(0., .06) : vFace.xy;
      vec3 along = normalize(vSurfAxis - normal * dot(normal, vSurfAxis));
      tbn[0] = normalize(cross(along, normal) - run.x * along);
      tbn[1] = run.y * along;
    }
    #endif`;

// The blade's finish layer, composed before the age layers run. Tone: the grind, stone
// and cloud marks around 1, then the zones (a darker fuller, a brighter edge bevel, facets each in their
// own tone), then forge skin left in its zone. Age rubs the maker's finish off the flats (finKeep) but
// it survives in the fuller and the first centimetres under the guard.
// Polished with use (fHaze): a haze, rougher where the polish cloud is dull, so the mirror goes soft in patches. Only
// in the cloud's dull patches: an even haze widened the softbox's highlight into a clipped band; the milky look comes
// from the cloud's albedo growing with use.
const finishBlade = (falchion = false) => /* glsl */ `
    vec2 fp = vSurfPos.yx;
    #if defined(SURF_LENS)
${falchion ? falchionSatin : `      // Stagger the strokes and break their length at each pass of the stone.
      float across = vSurfZone.x;
      float station = vSurfPos.y + uFinLen * 0.5;
      vec4 fT2 = texture2D(uFinMap, vec2(fp.x / .193, fp.y / .079 + .32 * station));
      float drift = .00022 * (fT2.b - .5) + .00021 * sin(39.0 * fp.x + across * 4.0);
      vec2 stone = vec2(fp.x, fp.y + drift);
      vec3 tool = texture2D(uHeroMap, stone / vec2(.105, .042)).rgb;
      vec4 fT = texture2D(uFinMap, (fp - vec2(.026, .62 * drift)) / vec2(.083, .064));
      fT.r = mix(fT.r, tool.r, uHeroReady * smoothstep(.19, .74, tool.b));
      fT.r = mix(.5, fT.r, .27 + .65 * fT2.b);
      fT2.a = mix(1.0, fT2.a, .97);`}
    #elif defined(SURF_HERO)
      vec4 fT2 = texture2D(uFinMap, fp / vec2(.185, .071));
      vec2 stone = fp + vec2(.018, .00029 * (fT2.b - .5));
      vec3 tool = texture2D(uHeroMap, stone / (uFineGrind ? vec2(.126, .019) : vec2(.126, .056))).rgb;
      float pressure = smoothstep(.16, .79, .55 * fT2.b + .45 * tool.b);
      vec4 fT = vec4(.5 + (tool.r - .5) * (.19 + .92 * pressure) * uHeroReady, .5, .5, 1.);
      if (uBastardType) {
        float stroke = texture2D(uHeroMap, fp / vec2(.062,.029)).r;
        fT.r = .5 + (.66 * (stroke - .5) + .43 * (tool.r - .5)) * (.19 + pressure) * uHeroReady;
      }
    #elif defined(SURF_LOW)
      vec4 fT = texture2D(uFinMap, fp / (uFinA.y * 0.7)), fT2 = fT;
    #else
      vec4 fT = texture2D(uFinMap, fp / uFinA.x);                          // R grind, G stone and wheel
      vec4 fT2 = texture2D(uFinMap, fp / uFinA.y + vec2(0.37, 0.61));     // B cloud, A forge skin
    #endif
    // ±1 at the maps' 2nd and 98th percentiles (they span 0.17–0.83), so a row's amplitude is its peak share.
    // The grind is steepened past that, so its strokes end in harder edges and read as lines, not haze.
    float fGrind = clamp((fT.r - 0.5) * 4.5, -1.0, 1.0), fCross = (fT.g - 0.5) * 3.0, fCloud = (fT2.b - 0.5) * 3.0;
    if (uFineGrind) fGrind *= .29 + .32 * smoothstep(.06, .36, vSurfZone.y);
    float fScale = 1.0 - clamp((fT2.a - 0.251) / 0.749, 0.0, 1.0);        // 1 where fire scale was left
    float fShelter = max(vSurfRecess, 1.0 - smoothstep(0.04, 0.07, vSurfPos.y + 0.5 * uFinLen));
    float finKeep = mix(1.0 - 0.4 * aPatina - 0.45 * aRust, 1.0 - 0.45 * aRust, fShelter) * uFinReady;
    float fCloudAmp = uFinB.z * (1.0 + uFinD.w * 1.2 * aWear);           // Polished: the haze spreads with use
    float fMarks = uFinB.x * fGrind + uFinB.y * fCross + fCloudAmp * fCloud;
    // Bright steel sits on the shoulder of the tone curve, where a lift barely shows and a dip reads: the
    // marks lean dark (−1.6×) and lift only a little (+0.6×).
    float fTex = fMarks < 0.0 ? 1.6 * fMarks : 0.6 * fMarks;
    // Facets: the faces already in shade in the default view are ground a step darker, so the ridge reads
    // harder (a lift on the lit faces would only clip). 0 on sections without a ridge and over a fuller.
    float fFacet = clamp(vSurfZone.z, 0.0, 1.0);
    #ifdef SURF_HERO
      if (uBastardType) fFacet *= .47 * smoothstep(.01,.56,abs(vSurfZone.x));
    #endif
    // The skin's zone (falchion back, greatsword and estoc forte) is also left a step duller and darker from the
    // coarse stone, so the zone reads as tone even where the skin map has no island.
    float fZone = max(uFinD.y * smoothstep(-0.25, -0.12, vSurfZone.x), uFinD.z * (1.0 - smoothstep(uFinE.w - 0.18, uFinE.w, vSurfZone.y)));
    // Skin thins out over the zone, not as fast as the zone's tone: islands reach well down the forte.
    float fCov = uFinB.w * max(uFinD.x * vSurfRecess, sqrt(fZone));
    float fSkinRaw = smoothstep(1.0 - fCov, 1.15 - fCov, fScale) * uFinReady;
    float fSkin = fSkinRaw * max(finKeep, 0.5 * uFinReady);
    float fTone = (1.0 + fTex) * (1.0 - uFinC.x * vSurfRecess) * (1.0 + uFinC.y * vSurfEdge) * (1.0 - uFinC.z * fFacet) * (1.0 - uFinE.x * fZone);
    diffuseColor.rgb *= mix(1.0, fTone, finKeep);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.047, 0.055), fSkin);
    #if defined(SURF_LENS)
      float floorMask = smoothstep(0.01, 0.27, vSurfRecess);
${falchion ? falchionStone : `      #ifdef SURF_SWISS
      // The stone left a cleaner groove and a bloom of grey towards the rounded point.
      float pressure = texture2D(uSurfMap, stone / vec2(.097, .058)).b - .5;
      float scuff = texture2D(uBladeScratches, vec2(station / .508, .5 + fp.y / .064)).r;
      float bloom = smoothstep(.49, .9, vSurfZone.y) * smoothstep(-.92, .63, fCloud);
      float fRough = (.032 + .053 * bloom + .084 * pressure - .046 * fGrind + .17 * scuff - .023 * floorMask) * finKeep + .11 * uFinD.w;
      diffuseColor.rgb *= (.64 - .12 * vSurfEdge + .16 * scuff + .32 * pressure - .12 * bloom) * (1. - .27 * floorMask);
      #else
      #ifdef SURF_VIKING
      // Three shallow welds only change how the stone's polish takes.
      float rod = smoothstep(-.19, -.105, across) + smoothstep(.105, .19, across);
      float draw = surfNoise(vec3(station * 18.6, across * 1.2, rod)) - .5;
      vec2 grain = vec2(station * 1.78 + .075 * across, across * 1.37 + .10 * draw + .04 * rod);
      #else
      // The two rods take the polish differently. Draw their grain out lengthwise,
      // with a separate drift on each side and a soft join down the middle.
      float rod = smoothstep(-.065, .065, across);
      float draw = surfNoise(vec3(station * 17.7, across * 2.5, rod)) - .5;
      vec2 grain = vec2(station * 1.87 + across * .14, across * 1.16 + .235 * draw + .04 * rod);
      #endif
      float fold = texture2D(uHeroMap, grain).b;
      float layer = smoothstep(.26, .38, fold) - smoothstep(.4, .55, fold) + smoothstep(.67, .82, fold);
      float figure = (layer - .45) * floorMask * uHeroReady
                   * (1.0 - smoothstep(.007, .026, fwidth(across)));
      float mirror = step(0.75, uFinD.w);
      float scuff = texture2D(uBladeScratches, vec2(station / 0.508, 0.5 + fp.y / 0.064)).r;
      float pressure = texture2D(uSurfMap, stone / vec2(.077, .042)).b - 0.5;
      #ifndef SURF_VIKING
        // Vary the angle and spacing of individual passes on the broad X.
        if (uArmingX) {
          vec2 stroke = vec2(fp.x + .013 * sin(21. * station) + fp.y * sin(station * 32.), fp.y + .004 * draw);
          pressure = texture2D(uSurfMap, stroke / vec2(.092, .04)).b - .5;
          scuff = texture2D(uBladeScratches, vec2((station + .05 * draw) / .508, .5 + stroke.y / .064)).r;
        }
      #endif
      float fRough = (0.066 * figure - 0.054 * fGrind + 0.006 * floorMask + 0.18 * scuff + 0.09 * pressure) * finKeep;
      #ifdef SURF_VIKING
        float haze = floorMask * smoothstep(-.46, .56, fCloud + .61 * pressure);
        float rub = vSurfEdge * smoothstep(.13, .52, pressure - .29 * fGrind);
        diffuseColor.rgb *= 1. - vec3(.09, .12, .16) * haze + .21 * rub;
        fRough = (.064 * haze - .083 * rub + .024 * figure - .043 * fGrind - .018 * floorMask + .201 * scuff + .04 * pressure) * finKeep + .11 * mirror;
        diffuseColor.rgb *= (.91 - .21 * vSurfEdge + .12 * scuff + .12 * pressure) * (1.0 - .11 * vSurfRecess);
        if (vSurfZone.z < -.5) {
          float wall = smoothstep(.015,.31,vSurfRecess);
          float land = 1. - wall;
          diffuseColor.rgb *= 1. - .31 * wall + .16 * vSurfEdge;
          fRough += .042 * wall - .038 * land - .034 * vSurfEdge;
        }
      #else
      fRough += mix(-0.009, 0.101, mirror);
      #ifdef SURF_FALCHION
        fRough += (.014 * fGrind - .04 * pressure + .061 * scuff) * finKeep;
      #endif
      diffuseColor.rgb *= (0.835 - 0.207 * vSurfEdge + 0.16 * scuff + 0.26 * pressure) * (1.0 - 0.24 * floorMask);
      #endif
      #endif`}
    #elif defined(SURF_HERO)
      float file = 0., scuff = 0.;
      if (uLongsword) {
        float station = fp.x + uFinLen * .5;
        vec2 pass = vec2(station, fp.y + .00019 * sin(39. * fp.x + 3. * vSurfZone.x));
        vec3 strokes = texture2D(uHeroMap, pass / vec2(.094, .032)).rgb;
        file = uTypeXX ? 0. : (.62 * strokes.r + .38 * tool.r - .5) * uHeroReady;
        // Blades of another length wear their scuffs elsewhere.
        float worn = sin(97. * uFinLen);
        vec2 mark = vec2(station / .54 + .06 * worn, (vSurfPos.z > 0. ? .25 : .75) + fp.y * (worn > 0. ? 1. : -1.) / .13);
        scuff = texture2D(uBladeScratches, mark).r;
      }
      float ridge = (1.0 - smoothstep(0.0, max(0.014, 1.2 * fwidth(vSurfZone.x)), abs(vSurfZone.x))) * (1.0 - vSurfRecess);
      #ifdef SURF_ESTOC
      {
        // The hollow back has two arrises but no ridge of its own.
        float span = max(.001, fwidth(vSurfZone.x));
        ridge *= smoothstep(.1, .5, abs(vSurfZone.z)) * min(1., .048 / span);
        // Each mark averaged over the pixel, from four places in it.
        vec4 x = mix(vec4(from), vec4(to), vec4(.125, .375, .625, .875)), part = vec4(.25);
        float land = dot(smoothstep(.83, .96, x), part);
        float lip = 1. - dot(smoothstep(.014, .197, abs(abs(x - .485) - .105)), part);
        float hollow = dot(smoothstep(.12, .53, x) * (1. - smoothstep(.71, .91, x)), part);
        float depth = smoothstep(.31, .78, abs(vSurfNormal.x));
        diffuseColor.rgb *= (1. + lip * (.48 + .72 * depth) - .14 * depth * hollow - .13 * fFacet) * (1. - .61 * vSurfRecess);
        diffuseColor.rgb *= .82 + .43 * ridge + .56 * land * (1. - thin) - .14 * fFacet;
      }
      #endif
      diffuseColor.rgb *= 1.0 + 0.16 * ridge - 0.16 * vSurfRecess;
      // The polished bevel catches a narrower, brighter band than the rest of the grind.
      diffuseColor.rgb *= 1.0 + 0.32 * vSurfEdge * (1.0 - aPatina);
      float fRough = (-uFinA.z * fGrind - 0.04 * ridge + 0.16 * uFinC.x * vSurfRecess) * finKeep;
      if (uBastardType) {
        diffuseColor.rgb *= (.68 - .095 * vSurfEdge + .021 * fGrind) * (1. - .17 * vSurfRecess);
        fRough += .032 + .066 * uFinD.w + .084 * (pressure - .5) - .035 * ridge;
      }
      if (uGreat) {
        ${greatPolish}
      }
      if (uLongsword) {
        diffuseColor.rgb *= 1. + (.31 * file + .16 * scuff) * finKeep;
        fRough += (.143 * scuff - .137 * file) * finKeep;
      }
      if (uFineGrind) {
        // The shoulder reflects the room. Only the sheltered wall
        // retains scale as the channel runs out towards the point.
        float shade = smoothstep(-.105, .135, vSurfNormal.x * sign(vSurfNormal.z));
        float groove = smoothstep(.01, .30, vSurfRecess);
        diffuseColor.rgb *= (1. - .20 * fFacet + .034 * fGrind) * (1. - .56 * groove * shade);
        fRough += .075 * groove * shade + .06 * vSurfEdge;
      } else if (uLongGrind) {
        // The channel's two walls catch different parts of the room.
        float flank = vSurfNormal.x * sign(vSurfNormal.z);
        float shadow = smoothstep(-.145, .145, flank);
        float groove = smoothstep(.012, .285, vSurfRecess);
        diffuseColor.rgb *= (1. - .58 * vSurfEdge) * (1. - groove * (.11 + .69 * shadow));
        diffuseColor.rgb *= 1. - .23 * fFacet + .09 * fGrind;
        fRough += vSurfEdge * (.13 + .038 * fCloud) + groove * (.108 + .077 * shadow);
      }
    #else
    float fRough = (-uFinA.z * clamp(fMarks / max(uFinB.x + uFinB.y + fCloudAmp, 1e-3), -1.0, 1.0) + 0.3 * uFinC.x * vSurfRecess + 0.6 * uFinE.x * fZone) * finKeep;
    #endif
    // Tarnish settles first where the finish is dull: in the darker grind lines and the cloud's dull patches.
    // Where the wheel left transverse bands (bastard sword, greatsword), tarnish catches in them too: faintly barred.
    float fTarnishBias = (0.25 * (0.5 - fT.r) + 0.2 * (0.5 - fT2.b) * (1.0 - uFinC.w) + 0.25 * (0.5 - fT.g) * min(1.0, uFinB.y * 8.0)) * uFinReady;
    // Pattern-welded: the twisted core shows grey on grey (lightly etched), iron bright and smooth, steel dark;
    // it is the steel itself, so cleaning never takes it off, and tarnish takes the steel layers first, so the
    // pattern deepens with age (±14 % → ±22 % by Heirloom). Plain edge steel either side; it stops before the point.
    float fPat = 0.0;
    #ifdef SURF_PATTERN
    {
      #if defined(SURF_LENS) && !defined(SURF_VIKING) && !defined(SURF_SWISS) && !defined(SURF_FALCHION)
      // Alternate straight stock with turns of two counter-wound rods.
      // Integrate the twist rate so each layer continues into the straight.
      float xRod = across / uFinE.z;
      float rim = abs(xRod);
      float aa = max(.005, .65 * fwidth(xRod));
      float bed = smoothstep(.012, .15, vSurfRecess);
      float expose = (1. - smoothstep(.86 - aa, .9 + aa, rim)) * bed;
      float run = 1000. * station / 88. + .023 * sin(21. * station) + .038 * rod;
      float t = fract(run);
      // Constant pitch through the turn with a short, tangent run-in and run-out.
      float q = clamp((t - .13) / .74, 0., 1.);
      float start = min(q, 1. - q);
      float lead = start < .12 ? start * start / .24 : start - .06;
      float turn = q < .5 ? lead / .88 : 1. - lead / .88;
      float shift = floor(run) + turn;
      float phase = 3.27 * rim + 12. * shift + .25 * draw + .12 * rod;
      float angle = 6.2831853 * phase;
      float filterWidth = fwidth(phase);
      float stripe = sin(angle + .23 * sin(.5 * angle));
      float layers = mix(smoothstep(-.54, .54, stripe) * 2. - 1., stripe, smoothstep(.04, .18, filterWidth))
                   * (1. - smoothstep(.18, .45, filterWidth));
      float grainLine = sin(2. * angle) * (1. - smoothstep(.065, .22, filterWidth));
      float join = 1. - smoothstep(.019, .067 + aa, rim);
      float weld = 1. - smoothstep(.009, .029 + aa, abs(rim - .868));
      fPat = ((.85 * layers + .15 * grainLine) * (1. - join)
             - (.51 * join + .54 * weld) * min(1., .037 / aa)) * expose;
      diffuseColor.rgb *= 1. - .18 * expose + .205 * fPat;
      fRough = mix(fRough, .119 + .012 * pressure, expose)
             + .119 * smoothstep(.71, .94, rim) * (1. - smoothstep(1., 1.3, rim)) * bed;
      #else
      ${northernWeld}
      #endif
      fTarnishBias -= 0.06 * fPat;
    }
    #endif
    float fHaze = uFinD.w * aWear * 0.06 * mix(smoothstep(0.1, 0.9, 0.5 - 0.5 * fCloud), 0.5, uFinC.w);`;

// The fittings' finish (fittings may carry sparse mm-scale detail
// driven by the part's shape), under the age layers: file strokes, forge-black scale over hammer facets, or a cast
// skin with pinholes, by tone; the edges and rims rubbed brighter; gilt burnished and frosted, thinning on the high
// points and wearing through on the edges and bosses with age.
// The finish map spans ±1 at the 2nd and 98th percentiles. Bright strokes sit
// on the shoulder of the tone curve. Bias the dark file marks a little more.
// The part axes locate rubbed corners. The bake adds blue for raised edges and
// subtracts it for sheltered valleys. The Kent graver map occupies its upper half.
// On the pyramid, close the chart at the summit and file along the ridge.
// The file follows the bar on the two flats. The palm faces opposite ways on
// the upper and lower bars. Exclude the crown and the turned pommels.
//
// Forge-black scale wears through to graphite at the shoulders. The hollows
// keep a brown-black oxide. hBlackK controls how much survives at each age.
// Cast pinholes are a shade darker than the alloy. On gilt metal, the file
// leaves pale frost beyond the burnisher's reach. High spots thin to red,
// then broad patches of base metal appear. The valleys retain their gold.
const finishHilt = (traces: boolean, falchion?: boolean) => /* glsl */ `
    #if defined(SURF_GREAT) || defined(SURF_FALCHION)
      vec3 stock = diffuseColor.rgb;
    #endif
    vec4 hT = hiltSample(uHiltA.x);
    vec3 hAn = abs(normalize(vSurfNormal));
    float hEdge = smoothstep(0.05, 0.26, 1.0 - max(hAn.x, max(hAn.y, hAn.z)));
    #ifdef SURF_BAKED
      #if defined(SURF_NORTH) && defined(SURF_NORSE)
        vec2 reliefUV = vSurfUv, sheetSlope = vec2(0.);
        if (uNorse == 1 || uNorse == 2) reliefUV.y *= .5;
        vec3 relief = texture2D(uRelief, reliefUV).rgb;
      #else
      vec3 relief = texture2D(uRelief, vSurfUv).rgb;
      #endif
      #ifdef SURF_FITTED
        if (uEarly < -.5 && uBastardType) relief = mix(vec3(.5), relief, .14 + .18 * vWire.w);
        if (uEarly < -.5 && vWire.w < .5) relief = mix(relief, vec3(.5), vWire.z);
        // Ease the last few millimetres of the radial chart into the central ridge.
        if (uFishtail) relief = mix(vec3(.5), relief, smoothstep(.001, .006, length(vSurfPos.xy)));
        // The chased border on the blank stops where a turned end begins.
        if (uEarly > 0. && uEarly < .5 && vSurfZone.z <= .5)
          relief = mix(relief, vec3(.5), 2. * vSurfZone.z);
        // A stoned central field inside the turned rim.
        if (uGreat && abs(vWire.w-.53)<.005) relief = mix(vec3(.5),relief,smoothstep(.008,.0105,length(vSurfPos.xy)));
      #endif
      #ifdef SURF_NORSE
        #ifdef SURF_NORTH
        if (uNorse == 0) relief = mix(vec3(.5), relief, smoothstep(-.014, -.010, vSurfPos.y));
        #else
        relief = mix(vec3(.5, .5, .71), relief, smoothstep(-.02345, -.021, vSurfPos.y));
        #endif
      #endif
      #if defined(SURF_ENGRAVE) && defined(SURF_FITTED)
        // Optional chasing occupies the reserve in place of its sprig.
        if (uChased && uEngOn.x > .5) {
          float reserve = uEngOn.x > 1.5 ? length(vSurfPos.xy) / .0116
            : max(abs(abs(vSurfPos.x) - uEngA.y) / (.57 * uEngA.z), abs(vSurfPos.y) / .006);
          relief = mix(vec3(.5), relief, smoothstep(.91,1.,reserve));
        }
      #endif
      float cavity = smoothstep(0.0, 0.52, 0.5 - relief.b);
      #ifdef SURF_NORSE
        cavity *= .66;
        vec2 plane = vSurfPos.xy + vSurfPos.z * vec2(.37, -.42);
        #ifdef SURF_NORTH
          bool pyramid = uNorse == 0 && vWire.y * 56. + 1000. * vSurfPos.y > 20.;
          if (pyramid) plane = vec2(vSurfPos.x, .68 * vSurfPos.z + .16 * vSurfPos.y);
          bool lowerBar = !pyramid && (uNorse < 2 || (uNorse >= 4 && uNorse <= 6));
          bool upperBar = (pyramid || uNorse == 2 || uNorse >= 13) && vSurfPos.y > .017;
          float barFlat = lowerBar || upperBar ? smoothstep(.91, .988, hAn.y) : 0.;
          plane = mix(plane, vec2(vSurfPos.x, 1.68 * vSurfPos.z + .032 * vSurfPos.x), barFlat);
          if (uNorse == 13) cavity *= .43 + .57 * smoothstep(.001, .0026, vSurfPos.y);
        #endif
        vec3 tool = texture2D(uHeroMap, plane / vec2(.038, .049)).rgb;
        float filing = (tool.r - .5) * uHeroReady;
        float bruise = (tool.b - .5) * uHeroReady;
        float pits = tool.g * uHeroReady * (.33 + .51 * cavity);
        #ifdef SURF_NORTH
          if (uNorse > 0) {
            filing *= .065;
            bruise *= .34;
          }
        #endif
      #endif
      hEdge = max(0.46 * hEdge, smoothstep(0.0, 0.35, relief.b - 0.5));
    #endif
    float hFiled = clamp((hT.r - 0.5) * 4.0, -1.0, 1.0), hBlack = clamp((hT.g - 0.5) * 3.0, -1.0, 1.0), hCast = clamp((hT.b - 0.5) * 3.0, -1.0, 1.0);
    #ifdef SURF_HERO
      float cavity = vSurfRecess;
      vec4 vWire = vec4(vSurfRecess * .59, 0., vSurfZone.x, 0.);
      hEdge = vSurfEdge;
    #endif
    float hKeep = (1.0 - 0.3 * aPatina - 0.5 * aRust) * uHiltReady;
    float hMarks = (uHiltMix.x * hFiled + uHiltMix.y * hBlack + uHiltMix.z * hCast) / max(uHiltMix.x + uHiltMix.y + uHiltMix.z, 1e-3);
    #if defined(SURF_NORTH) && defined(SURF_NORSE)
      if (uNorse > 0) hMarks *= .29;
    #endif
    #if defined(SURF_FITTED) || defined(SURF_HERO)
      // On these bars the third channel closes the plate socket.
      // Only a pommel has exposed tang metal there.
      float rivet = vWire.z;
      #ifdef SURF_FITTED
        if (uEarly < -.5 && vWire.w < .5) rivet = 0.;
      #endif
      // A file pass along the cross, angled across the disc and through the rim.
      vec2 dressed = mix(vSurfPos.xy, mat2(.87, .49, -.49, .87) * vSurfPos.xy, vWire.w);
      #ifdef SURF_FITTED
        if (uEstoc > 1.5) dressed = vEngraveUv;${traces ? `
        if (uGreatPart.y > .5) dressed = vEngraveUv - vSurfPos.z * vec2(.51, .32);` : ''}
      #endif
      vec3 tool = texture2D(uHeroMap, (dressed + vSurfPos.z * vec2(.51, .32)) / vec2(.032, .046)).rgb;
      float pits = tool.g * uHeroReady * (0.32 + 0.46 * cavity);
      #ifdef SURF_FITTED
        if (uEstocBurnish) pits *= .06;
      #endif
      float shortCut = texture2D(uHiltMap, (dressed + vSurfPos.z * vec2(-.64, .48)) / vec2(.024, .031)).r;
      float dish = vWire.w * (1.0 - smoothstep(.011, .015, length(vSurfPos.xy)));
      float filing = (mix(shortCut, tool.r, .46 * smoothstep(.26, .76, tool.b)) - .5) * (1.0 - .29 * dish);
      float pressure = (tool.b - .5) * uHeroReady;
      hMarks = mix(hMarks, filing * 1.74 + .28 * hCast, .77 * uHeroReady);
      #ifdef SURF_FITTED
        ${FILING}
        // A projected file stroke spreads into rings where the surface
        // turns parallel to its rows. Let the finer relief take over there.
        float fileWeight = 1.;
        if (uEstocFileStart >= 0.) {
          float across = abs(dot(normalize(vSurfNormal), vec3(0., .958, .287)));
          float rim = smoothstep(uEstocFileStart, uEstocFileStart + .003, length(vSurfPos.xy));
          fileWeight -= rim * smoothstep(.34, .87, across);
        }
        #ifdef SURF_FALCHION
        if (uHandStock < .5)
        #endif
        if (!uBastardType) {
          // On the wheel and long bar the last pass of the stone runs
          // uninterrupted across the older, overlapping file cuts.
          vec2 stroke = dressed + vSurfPos.z * vec2(.51, .32);
          vec3 grain = texture2D(uHeroMap, stroke / vec2(.039, .023) + .37).rgb;
          filing = (.43 * tool.r + .57 * grain.r - .5) * uHeroReady
                 * (.55 - .10 * dish - 1.65 * rivet + .33 * pressure);
          pressure = .23 * pressure + .14 * (grain.b - .5) * uHeroReady;
          filing *= fileWeight;
          hMarks = 1.65 * filing + .21 * hCast;
        }
      #endif
    #endif
    float hTex = (hMarks < 0.0 ? 1.2 : 0.9) * hMarks * uHiltA.y * SURF_HILT_K;
    diffuseColor.rgb *= 1.0 + hTex * hKeep;
    float hBlackK = clamp((uHiltMix.y - 0.3) / 0.7, 0.0, 1.0);
    diffuseColor.rgb *= 1.0 + uHiltB.y * hEdge * (1.0 + 0.8 * aWear + 0.6 * aPatina * hBlackK) * uHiltReady;
    float hScale = smoothstep(0.92 - uHiltMix.w, 1.2 - uHiltMix.w, 1.0 - hT.g + 0.25 * uHiltMix.y) * (1.0 - 0.85 * hEdge) * uHiltReady * (1.0 - 0.3 * aWear - 0.25 * aPatina * hBlackK);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.53, 0.64), hScale);
    float hPin = smoothstep(0.15, 0.07, hT.b) * min(1.0, uHiltMix.z * 1.4) * (1.0 - uHiltA.w) * uHiltReady;
    #ifdef SURF_BAKED
      hPin *= cavity;
    #endif
    diffuseColor.rgb *= 1.0 - 0.35 * hPin;
    float hWorn = 0.0, hFrost = 0.0;
    if (uHiltA.w > 0.5) {
      hFrost = smoothstep(-0.1, 0.7, hCast) * (1.0 - hEdge) * uHiltReady;
      float gLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb * vec3(1.0, 0.9, 0.7), mix(diffuseColor.rgb, vec3(gLum), 0.18) * 0.98, 0.6 * hFrost);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.8, 0.66), aWear * hEdge * (0.6 + 0.4 * hT.g));
      float wa = 0.9 * aPatina + 0.6 * aRust;
      hWorn = smoothstep(1.1 - 0.6 * wa, 1.35 - 0.6 * wa, 0.75 * hEdge + 0.5 * hT.g) * step(0.01, wa) * uHiltReady;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.075), 0.85 * hWorn);
    }
    float hRough = (-uHiltA.z * hMarks) * hKeep + 0.15 * hScale + 0.2 * hPin + 0.3 * hWorn + 0.14 * hFrost - 0.05 * hEdge;
    #ifdef SURF_HERO
      hRough += .047 + .025 * (1. - hEdge);
    #endif
    #ifdef SURF_NORSE
      float rub = hBlackK * (1.0 - cavity) * (1.0 - 0.6 * aPatina);
      diffuseColor.rgb *= (.68 + .32 * filing + .15 * bruise + .23 * hEdge + rub * (.55 + .72 * hEdge))
                         * (1.0 - .52 * cavity - .47 * pits);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.72, .591, .481), hBlackK * (1. - .47 * hEdge) * (1. - aRust));
      if (uNorthernGilt || ((uLongsword || uBastardType) && uHiltA.w > .5)) {
        diffuseColor.rgb = longGilt(.2 + .62 * hEdge * (1. - cavity), cavity, hWorn) * (.96 + .16 * filing - .2 * pits);
        hRough -= .1 * hFrost;
      }
      hRough += .046 + .11 * cavity + .16 * pits - .021 * hEdge - .099 * filing - .079 * bruise - rub * (.112 + .11 * hScale);
      #ifdef SURF_NORTH
      ${northernMetal}
      #endif
    #endif
    #if defined(SURF_FITTED) || defined(SURF_HERO)
      // The two seats trap oxide. A bare rivet shows through even on gilt.
      float shoulder = 1.0 - hEdge;
      float seat = max(vWire.x, 0.73 * vWire.y);
      #ifdef SURF_FITTED
        if (uEarly < -.5 && vWire.w > .5) {
          float radius = length(vSurfPos.xz / vec2(.00367, .00328));
          float contact = smoothstep(.935, .99, radius) * (1. - smoothstep(1., 1.09, radius)) * step(vSurfPos.y, -.020);
          // The tang seat on the dark tail has its own metal below the rim.
          // The domed plate bears directly against the peen, without a socket.
          if (uEarly > -.9) seat = vWire.x;
          else seat = uEarly < -1.5 && vSurfPos.y < -.030 && rivet < .1 ? 0. : max(vWire.x, contact * (1. - step(.1, rivet)));
        } else if (!uBastardType && vWire.w > .5) {
          // The rivet's footprint is smaller than the spacing of the rim rings.
          float radius = length((vSurfPos.xz * 1000. - vec2(.12, -.08)) / vec2(1., .88));
          seat = max(vWire.x, .50 * vWire.y * (1. - smoothstep(3.69, 4.20, radius)));
        }
      #endif
      cavity = max(cavity, seat);
      float stain = smoothstep(0.44, 0.78, hT.g) * shoulder * (0.07 + 0.93 * cavity);
      float sheen = hEdge * (1.0 - cavity);
      float rub = hBlackK * (1.0 - 0.6 * aPatina);
      diffuseColor.rgb *= (0.51 + 0.115 * filing + 0.062 * pressure - 0.48 * pits + 0.093 * sheen + 0.5 * rub - 0.12 * stain) * (1.0 - 0.75 * seat);
      #ifdef SURF_FALCHION
      if (uHiltA.w > .5) {
      #else
      if ((uLongsword || uBastardType || uGreat) && uHiltA.w > .5) {
      #endif
        diffuseColor.rgb = longGilt(.2 + .62 * sheen + .24 * pressure, max(seat, .6 * stain), hWorn) * (.96 + .16 * filing - .2 * pits);
        hRough -= .1 * hFrost;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.33, 0.34), rivet);
      hRough += 0.021 - 0.067 * pressure + 0.18 * pits + 0.13 * stain - 0.045 * sheen + 0.14 * cavity - 0.089 * filing - rub * 0.14;
      #ifdef SURF_HERO
        // The flat chisel removed the forged skin inside the shields.
        diffuseColor.rgb = mix(diffuseColor.rgb, ((uLongsword || uBastardType) && uHiltA.w > .5 ? vec3(1.1, .61, .19) : diffuse) * (.36 + .10 * filing + .054 * pressure), vSurfZone.y);
        hRough = mix(hRough, .115 - .05 * filing, vSurfZone.y);
        hScale *= 1. - vSurfZone.y;
        #ifdef SURF_GREAT
          if (uHiltA.w < .5) {
            diffuseColor.rgb = mix(.55 * stock, vec3(.052 + .116 * hEdge), hBlackK) * (1. - .68 * cavity);
            hRough = -.1 * hBlackK - .07 * hEdge + .08 * cavity;
          }
        #endif
      #endif
      #ifdef SURF_FITTED
        // Darkened steel, stoned back at the high points of the twist and the quillons.
        float oxide = uHiltB.w * rub;
        diffuseColor.rgb *= 1. - oxide * (.51 - .51 * sheen - .27 * pressure - .29 * (1. - vWire.w));
        hRough -= oxide * (.068 + .04 * sheen + .052 * pressure - .048 * (1. - vWire.w));
        ${STOCK_METAL}
        ${BLUING}
        if (uChased) {
          // A narrow shaded floor between two polished bevels. Leave the
          // bevels reflective so the lit side swaps as the hilt turns.
          float depth = .5 - relief.b;
          float floorMask = smoothstep(.205, .388, depth) * (1. - .48 * aRust);
          float bevel = smoothstep(.048, .175, depth) * (1. - floorMask);
          diffuseColor.rgb *= 1. + .17 * bevel - .49 * floorMask;
          cavity = max(.52 * cavity, .69 * floorMask);
          hRough += .08 * floorMask - .105 * bevel;
        }
        #ifdef SURF_GREAT
        if (uHiltA.w < .5) {
          // A dressed plane reflects a long strip of the room. Keep file passes
          // in the polish, and the remaining black scale in the hollows.
          float ridge = smoothstep(.049, .27, 1. - max(hAn.x, max(hAn.y, hAn.z)));
          float bevel = max(.81 * ridge, .39 * smoothstep(.68, .92, relief.b)) * (.89 + .18 * hBlack + .63 * pressure);
          float high = clamp(.10 + bevel + .021 * hBlack + .18 * pressure, 0., 1.);
          vec3 graphite = mix(vec3(.041, .04, .039), vec3(.159, .155, .152), high);
          vec3 steel = stock * (.43 + .26 * high + .044 * hCast);
          diffuseColor.rgb = mix(steel, graphite, hBlackK) * (1. - .68 * cavity) * (1. - .08 * pits);
          // A474's cheeks are polished even on the blackened hilt. Only
          // the small cap above the cleft retains the dark surface.
          float cheeks = step(.9, vWire.w);
          float flutes = step(.7, vWire.w) * (1. - cheeks);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .306, .326) * (1. + .37 * high - .58 * cavity), cheeks * hBlackK);
          diffuseColor.rgb *= mix(vec3(1.), vec3(.45, .49, .56), flutes * (1. - hBlackK) * (1. - uHiltA.w) * (1. - uHiltMix.z));
          float rivet = mix(vWire.z, smoothstep(.34,.66,vWire.z), cheeks);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.113), vec3(.046), cheeks), rivet);
          hScale *= cavity;
          hRough = .021 - .049 * high - .217 * filing - .082 * pressure + .128 * cavity
                 + .053 * pits - (.144 + .037 * cheeks) * hBlackK + .074 * uHiltA.w;
        }
        #endif
        // Filed wheel and bar. The blade mouth and tang seat hold darker oxide.
        #ifdef SURF_FALCHION
        if (uHandStock < .5 && uHiltA.w < .5)
        #endif
        if (!uBastardType && !uGreat) {
          float corner = smoothstep(.34, .94, hEdge) * (1. - seat) * (1. - 2.8 * rivet);
          float shadow = max(seat, .62 * cavity);
          float burnish = smoothstep(-.19, .27, pressure + .14 * filing);
          diffuseColor.rgb *= (.68 + .27 * burnish + .18 * filing + .61 * corner)
                            * (1. - shadow * vec3(.53, .59, .66));
          hRough += .066 - .098 * burnish - .064 * corner + .071 * shadow + .16 * rivet;
          #ifdef SURF_FALCHION
${falchionMetal(falchion)}
          #endif
          ${FISHTAIL_METAL}
          if (uEstoc > .5) {
            // Oxide at the seat, stone polish broken by the last few hammer blows.
            float high = smoothstep(.56, .86, relief.b + .13 * pressure + .024 * hBlack);
            float polish = clamp(.21 + .51 * high + .21 * hEdge + .028 * hBlack + .13 * pressure, 0., 1.);
            vec2 filePlane = uEstoc > 1.5 ? vEngraveUv : vSurfPos.xy + vec2(.18, .27) * vSurfPos.z;
            filing = (texture2D(uHeroMap, filePlane / vec2(.084, .019)).r - .5) * uHeroReady * fileWeight;
            if (hBlackK > .5) {
              diffuseColor.rgb = mix(vec3(.058, .053, .049), vec3(.231, .224, .217), polish);
              hRough = -.15 - .111 * polish - .13 * filing + .06 * pits;
            }
            if (uHiltA.w > .5) {
              // Fire-gilt silver wears through on the high ribbons first.
              float thin = .55 * high + .18 * hCast + .83 * pressure + .17 * hBlack + .27 * corner;
              hWorn = smoothstep(.71, 1.17, thin + .21 * aWear + .43 * aPatina) * (1. - cavity);
              float shade = max(shadow, 1. - smoothstep(.17, .53, relief.b));
              diffuseColor.rgb = estocGilt(polish, shade, hWorn);
              hRough = .162 - .073 * polish + .13 * cavity - .071 * filing;
            }
            float scuff = smoothstep(.13, .32, filing) * (.21 + .79 * polish);
            diffuseColor.rgb *= 1. + .24 * scuff;
            hRough -= .057 * scuff;
            if (uEstocBurnish) {
              // Short glancing marks from the stone, separate from the long file grain.
              vec3 stroke = texture2D(uHeroMap, (filePlane + vec2(.37 * vSurfPos.z, .053 * filePlane.x)) / vec2(.031, .046)).rgb;
              float scratch = smoothstep(.74, .92, stroke.r) * smoothstep(.47, .71, tool.b) * fileWeight;
              float buff = (.11 * hEdge * (.6 + .4 * stroke.b) + .64 * scratch) * (1. - cavity) * hKeep;
              diffuseColor.rgb *= 1. + buff;
              hRough -= .083 * buff;
            }
            diffuseColor.rgb *= (1. - .68 * seat) * (.94 + .082 * pressure - .31 * pits);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.104,.095,.086), vWire.z);
            hRough += .094 * seat + .14 * vWire.z;
          }
          else if (uEarly > 0.) {
            // Work along the length of the bar and around the curved crown.
            // Two slightly different passes leave occasional long scratches.
            bool cap = uEarly > .5;
            vec3 mm = vSurfPos * 1000.;
            if (!cap) mm.y = vEngraveUv.y * 1000.;
            float bend = cap ? .012 * mm.x * mm.x + .23 * mm.z : .009 * mm.x + .28 * mm.z;
            vec2 pass = vec2(mm.x + .47 * mm.z, mm.y - bend);
            float flatFace = cap ? 0. : smoothstep(.72, .98, hAn.y);
            pass = mix(pass, vec2(mm.x, 1.7 * mm.z - .012 * mm.x), flatFace);
            vec3 strokes = texture2D(uHeroMap, pass / (cap ? vec2(28., 26.) : vec2(51., 39.))).rgb;
            vec3 scuff = texture2D(uHeroMap, (pass + vec2(0., .078 * mm.x)) / vec2(32., 48.)).rgb;
            float scratch = smoothstep(.76, .93, scuff.r) * smoothstep(.47, .71, strokes.b);
            filing = (strokes.r + .34 * scuff.r - .67 - .85 * scratch) * (cap ? .46 : .84) * uHeroReady;
            pressure = (.67 * strokes.b + .33 * scuff.b - .5) * uHeroReady;
            float brushed = filing * flatFace;
            filing *= 1. - .94 * flatFace;
            pressure *= 1. - .72 * flatFace;
            float end = smoothstep(uEarly - .013, uEarly, abs(vSurfPos.x));
            float crown = smoothstep(-.012, .017, -vSurfPos.y);
            float edge = smoothstep(.035, .38, relief.b - .5);
            float recess = max(seat, smoothstep(.035, .46, .5 - relief.b));
            if (!cap) {
              // The mouth of the slot is shaded by the base of the blade.
              float lip = smoothstep(2.7, 5.2, mm.y) * (1. - smoothstep(19., 30., abs(mm.x)));
              recess = max(recess, .38 * lip);
              recess = max(recess, .48 * flatFace * (1. - smoothstep(9., 32., abs(mm.x))));
            }
            cavity = max(cavity, recess);
            hScale *= .11;
            if (hBlackK > .5) {
              // Scale clings to the low corners, to the slot and to the seat.
              float low = cap ? max(1. - crown, smoothstep(18., 31., abs(mm.x)))
                              : max(seat, .65 * smoothstep(3., 6., mm.y) * (1. - smoothstep(20., 33., abs(mm.x))));
              float sheltered = low * (.88 + .23 * hBlack + .45 * pressure);
              float ridge = cap ? smoothstep(10., 19., -mm.y) : end * .32;
              float polish = clamp(.38 + .32 * ridge + .65 * edge - .28 * sheltered + .25 * pressure, 0., 1.);
              vec3 iron = mix(vec3(.045, .036, .029), vec3(.245, .246, .247), polish);
              diffuseColor.rgb = iron * (1. + .76 * filing + .056 * hBlack + .11 * hCast - 1.15 * pits * low);
              hRough = -.131 - .15 * polish - .132 * filing + .11 * pits;
            } else if (uHiltA.w > .5) {
              // Fire gilding is rubbed through in patches where the palm or
              // scabbard passes over a corner. The last islands cling to pits.
              float touch = surfNoise(mm * vec3(.071, .164, .119) + 2.4);
              float speck = surfNoise(mm * 2.64) - .5;
              float grip = 1. - smoothstep(7., 27., abs(mm.x + 6.));
              float shoulder = cap ? smoothstep(5., 19., -mm.y + .39 * mm.x)
                                   : smoothstep(2., 5., abs(mm.y)) * grip;
              float wear = edge * (.13 + .61 * touch) + shoulder * (.31 + .52 * touch);
              if (cap) {
                wear += .37 * pressure + .14 * hBlack + .29 * speck + .19 * filing;
              } else {
                // The gilding goes first on the corner, then down each arris.
                float rim = max(edge, smoothstep(.59, .93, hEdge));
                float rub = smoothstep(3.47, 5.2, abs(mm.y) + .43 * touch);
                float bevel = smoothstep(uEarly - .0021, uEarly, abs(vSurfPos.x));
                wear = .43 * shoulder + (.22 + .24 * touch) * rim
                     + end * (.49 * rub + .32 * rim) + bevel * (.2 + .43 * rub)
                     + .046 * pressure;
                if (uBow) {
                  float tip = smoothstep(uEarly - .021, uEarly, abs(vEngraveUv.x));
                  float streak = surfNoise(vec3(.12 * mm.x, .38 * mm.y, .29 * mm.z));
                  wear = .24 * rim + tip * (.16 + .28 * rim + .43 * touch + .23 * streak)
                       + bevel * (.08 + .36 * rim) + .21 * shoulder;
                }
              }
              hWorn = smoothstep(.46, .84, wear + .19 * aWear + .31 * aPatina) * (1. - .9 * recess);
              vec3 gold = vec3(.526, .286, .073) * (.96 + .045 * hBlack + .51 * filing + .29 * pressure);
              if (uImperialBar) {
                gold = mix(vec3(.468, .268, .078), vec3(.385, .222, .066), flatFace)
                     * (.94 + .58 * filing + .28 * brushed + .26 * pressure + .14 * edge);
              }
              diffuseColor.rgb = mix(gold, vec3(.192, .173, .157) * (1. + .17 * hCast + .47 * filing), hWorn);
              hRough = (cap ? .103 : .057) + .065 * hWorn + .017 * hCast - .098 * pressure - .105 * filing;
              if (uImperialBar) hRough -= .083 + .034 * edge;
            }
            diffuseColor.rgb *= 1. - recess * vec3(.64, .75, .83);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.077, .066, .053) * (1. + .37 * filing + .23 * hCast), vWire.z);
            hRough += .094 * recess + .13 * vWire.z - .089 * brushed;
          }
        }
      #endif
    #endif
    #if defined(SURF_ENGRAVE) && (defined(SURF_HERO) || defined(SURF_BAKED))
      ${LONG_FILE}
    #endif
    // Gold barely tarnishes and never rusts: only where it has worn through does the base metal age.
    #if !defined(SURF_BAKED) && !defined(SURF_WIRE) && !defined(SURF_HERO)
      if (uNorthernGilt) {
        diffuseColor.rgb = longGilt(.2 + .62 * hEdge, 0., hWorn);
        hRough -= .12 * hFrost;
      }
    #endif
    #ifdef SURF_WIRE
      if (uNorthernGilt || ((uBastardType || uGreat) && uHiltA.w > .5)) {
        diffuseColor.rgb = longGilt(.44 + .1 * hFiled, .035, hWorn);
        hRough -= .1 * hFrost;
      }
    #endif
    float hAgeK = 1.0 - 0.7 * uHiltA.w * (1.0 - hWorn);
    // Forge-black iron is already dark: the steel's age darkening would take it to a flat black against the dark room
    // and hide its shape. It goes brown-black in patches instead, keeping its rubbed spots and edges (the share follows
    // the tone's forge-black weight).
    float hAgeDark = 1.0 - 0.9 * hBlackK;`;

// The grip's wrap, from its own uv: the phase along the helix gives each turn of a leather strip its darker
// overlapping edge, cord its twisted strands and flecks, and twisted wire its bright crowns and dark valleys. The
// per-turn detail fades out where a turn is under a pixel (overview), so the ribbing never shimmers into moiré.
const FINISH_GRIP = /* glsl */ `
    #ifdef SURF_WRAP
      float gTurn = vSurfUv.y / SURF_WRAP_PITCH + vSurfUv.x, gF = fract(gTurn);
      #if SURF_WRAP == 2 && defined(SURF_HERO) && !defined(SURF_NORTH)
        gF = mix(gF, .5, vSurfEdge);
      #endif
      float gFine = 1.0 - smoothstep(0.25, 0.6, fwidth(gTurn));
      float gHash = fract(sin(floor(gTurn) * 12.9898 + 4.1) * 43758.5453) - 0.5;
      #if SURF_WRAP == 1
        if (!uLongGrip) diffuseColor.rgb *= 1.0 - uGripA.w * smoothstep(0.7, 0.9, gF) * (1.0 - smoothstep(0.93, 1.0, gF)) * uHiltReady;
      #elif SURF_WRAP == 2
        // Each few turns pulled a little tighter or looser (groups of three, about 6 mm, read in every view)...
        float gGroup = fract(sin(floor(gTurn / 3.0) * 78.233 + 1.7) * 43758.5453) - 0.5;
        #ifdef SURF_NORTH
          ${northernCord}
        #elif defined(SURF_HERO)
          float gCrown, gPly, gResolve, gGroove;
          if (uEstocType) {
            ${ESTOC_CORD}
          } else if (uArmingGrip) {
            // The lay of the two plies follows the same helix as the silhouette.
            float gAcross = 2.0 * gF - 1.0;
            gCrown = sqrt(max(0.0, 1.0 - gAcross * gAcross));
            // Blend back to the previous turn's lay at the UV seam.
            float gJoin = smoothstep(0.5, 1.0, vSurfUv.x);
            gHash = mix(gHash, fract(sin((floor(gTurn) - 1.0) * 12.9898 + 4.1) * 43758.5453) - 0.5, gJoin);
            gGroup = mix(gGroup, fract(sin(floor((gTurn - 1.0) / 3.0) * 78.233 + 1.7) * 43758.5453) - 0.5, gJoin);
            float gFluff = surfNoise(vSurfPos * 530.0) - 0.5;
            float gLay = 19. * vSurfUv.x + .84 * gF + .29 * gFluff + .17 * gHash;
            gPly = 6.283185 * gLay;
            gResolve = 1.0 - smoothstep(0.12, 0.35, fwidth(gLay));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.22);
            diffuseColor.rgb *= mix(1.75, 2.78, gFine) * (1.0 + 2.0 * uGripA.z * (0.65 * gGroup + 0.35 * gHash * gFine));
            gGroove = smoothstep(0.66, 1.0, abs(gAcross) + 0.12 * gFluff) * gFine;
            float gFibre = surfNoise(vec3(gLay * 5.5, gTurn * 2.4, 0.75)) - 0.5;
            float gThread = 1.0 - smoothstep(0.13, 0.24, fwidth(gLay));
            diffuseColor.rgb *= 1.0 - 0.80 * gGroove;
            diffuseColor.rgb *= mix(1.0, max(0.12, 0.94 + 0.57 * cos(gPly) + 1.52 * gFibre * gThread), gResolve);
            // Short pale fibres break the highlights along the spun strands.
            float lint = surfNoise(vec3(gLay * 13., gTurn * 3., gFluff + 2.)) - .5;
            float tension = .15 * sin(438. * vSurfPos.y + 1.34) + .16 * gHash;
            diffuseColor.rgb *= .79 + tension + .53 * lint * gThread - .31 * vSurfRecess;
            diffuseColor.rgb *= mix(1., .86, vSurfEdge);
          } else {
            ${LONG_CORD}
          }
        #else
        // ...and inside a turn the twisted strands: two dark grooves per turn running across it, plus pale fibre flecks.
        float gStrand = 0.5 + 0.5 * cos(6.2832 * (2.0 * gF + 9.0 * vSurfUv.x));
        float gFleck = step(0.9, fract(sin(dot(floor(vec2(vSurfUv.x * 90.0, gTurn * 3.0)), vec2(12.9898, 78.233))) * 43758.5453));
        diffuseColor.rgb *= (1.0 + 2.0 * uGripA.z * (0.65 * gGroup + 0.35 * gHash * gFine)) * (1.0 - 0.35 * gStrand * gFine) * (1.0 + 0.9 * gFleck * gFine);
        #endif
      #else
        // Twisted wire: bright crowns, dark valleys between turns, and the twist's diagonal ridges on each turn.
        vec2 strandSlope = vec2(0.);
        #ifdef SURF_NORTH
          ${northernWire}
        #else
        if (uEstocType) {
          ${ESTOC_WIRE}
        } else if (uArmingGrip) {
          // Continuous helices on an oval core. Resolve the lay and the pitch
          // independently, blending to satin silver before either can alias.
          float u = vSurfUv.x, mm = vSurfUv.y * 1000.;
          // Distance from the centre of either raised turn, in millimetres.
          float border = clamp(.57 * fwidth(mm), .19, .85);
          float binding = 1. - smoothstep(1.05 - border, 1.05 + border, vSurfRecess);
          float turn = mm / 1.02 + u + .138 * sin(mm * .52 + 6.2832 * u) + .062 * sin(mm * 1.41);
          float press = .5 + .5 * sin(mm * .83 + 1.47 * sin(mm * 1.19 + 6.2832 * u));
          float tarnish = uSilver ? vSurfEdge * (1. - .48 * binding) : .15 * vSurfEdge;
          float twist = 39. * u + .14 * mm + turn + .43 * sin(mm * .71 + 12.5664 * u) + .32 * press;
          vec2 windingRate = vec2(dFdx(mm), dFdy(mm));
          vec2 aroundRate = vec2(dFdx(u), dFdy(u));
          float footprint = length(windingRate / 1.02 + aroundRate);
          // Filter each frequency by its projected span. Keep the pitch
          // visible after the finer, oblique twist has merged into a glint.
          vec2 twistRate = 40. * aroundRate + 1.12 * windingRate;
          float fine = exp(-3.2 * footprint * footprint) * (1. - smoothstep(.5, .76, footprint));
          float resolve = exp(-7.3 * dot(twistRate, twistRate));
          float angle = 6.283185 * turn, ply = 6.283185 * twist;
          float crest = .5 - .5 * cos(angle);
          float lay = .5 - .5 * cos(ply);
          float glint = mix(.55, mix(crest, smoothstep(.08,.69,crest), fine * fine), fine)
                      * mix(.75, .27 + .86 * smoothstep(.05,.81,lay), resolve);
          // With fewer than two pixels per turn the broader groups of
          // windings still reflect the light as narrow, parallel streaks.
          float group = .37 * mm + u + .08 * sin(.31 * mm + 6.2832 * u);
          glint -= .125 * (1. - fine) * exp(-.78 * footprint * footprint) * cos(6.283185 * group);
          float collar = 1. - smoothstep(.15, 1.12, vSurfRecess);
          glint = mix(glint, .19 + .43 * collar + .07 * hFiled, binding);
          if (!uSilver) glint = mix(.36, glint, .59);
          vec3 strand = uSilver ? vec3(.49, .478, .461) : diffuseColor.rgb * 1.83;
          diffuseColor.rgb = strand * (.061 + glint) * (1. + .083 * hBlack + .11 * hFiled);
          diffuseColor.rgb *= 1. - tarnish * vec3(.57, .62, .68);
          // Uneven winding tension survives as groups of a few turns at a distance.
          float tension = .11 * (press - .5) + .052 * sin(.94 * mm + 6.2832 * u);
          diffuseColor.rgb *= 1. + tension * (1. - binding) * (1. - smoothstep(.81, 1.62, footprint));
          hRough = .062 - .116 * glint + .025 * hBlack + .091 * tarnish + .055 * binding;
          strandSlope = (uSilver ? 1. : .54) * (1. - binding) * (.82 + .28 * press) * vec2(.24 * sin(ply) * resolve, .41 * sin(angle) * fine + .21 * sin(ply) * resolve);
        } else if (uGreat) {
          ${greatWire}
        } else {
          float gValley = 1.0 - sqrt(max(0.0, 1.0 - (2.0 * gF - 1.0) * (2.0 * gF - 1.0)));
          float gTwist = smoothstep(0.55, 1.0, 0.5 + 0.5 * cos(6.2832 * (gF + 14.0 * vSurfUv.x)));
          diffuseColor.rgb *= (1.0 + 2.0 * uGripA.z * gHash) * (1.0 - 0.5 * gValley * gFine - 0.18 * gTwist * gFine);
          if (uLongsword || uBastardType) diffuseColor.rgb *= 1. - .43 * gValley * gFine;
        }
        #endif
      #endif
    #endif`;

// Cord is fibrous: loose fibres catch the light at grazing angles (a soft rim) where leather or rubber would not.
const CORD_RIM = `
    if (uLongsword || uBastardType) {
      float sheen = .074 + .087 * (1. - smoothstep(.015, .048, abs(vSurfPos.y - .008)));
      reflectedLight.indirectSpecular *= sheen;
      reflectedLight.directSpecular *= sheen;
    }
    reflectedLight.indirectDiffuse *= 1.0 + 0.9 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);`;

/** The swords whose main fittings are modelled: their other metal parts take the same worked steel. */
export const finerMetal = (type: ArchetypeKey) => type === 'longsword' || type === 'armingSword' || type === 'bastardSword';

function isNorse(part?: Fitting, north = false) {
  return (north && !!part) || part === 'lobed5' || part === 'bar' || part === 'pyramid' || part === 'binding';
}

function toolingIsPlain(part: Fitting) {
  return part === 'raisedCross' || part === 'raisedCap' || part === 'stopperCap' ||
    part === 'halfRing' || part === 'halfLeaf' || part === 'threeCap' ||
    part === 'fiveCap' || part === 'nutCap' || part === 'ornateCap' || part === 'vikingLobes' ||
    (part.endsWith('Cross') && part !== 'bluedCross' && part !== 'hookedCross');
}

function compile(recipe: Recipe) {
  const k = recipe.kind, d = DETAIL[k];
  const defines: Record<string, string> = { SURF_TEX: TEX_SIZE.toFixed(1) };
  if (recipe.mapping === 'blade') defines.SURF_BLADE = '';
  const baked = recipe.fitting;
  if (baked) defines.SURF_BAKED = '';
  const norse = isNorse(baked, recipe.north);
  if (baked && (!norse || baked === 'binding')) defines.SURF_FITTED = '';
  if (norse && baked !== 'binding') defines.SURF_NORSE = '';
  if (baked === 'binding') defines.SURF_HIDE = '';
  const lens = recipe.arming || recipe.viking || recipe.swiss || (recipe.falchion && k === 'blade');
  if (lens) defines.SURF_LENS = '';
  const thinLand = k === 'blade' && !recipe.estoc;
  if (thinLand) defines.SURF_THIN_LAND = '';
  if (recipe.swiss) defines.SURF_SWISS = '';
  if (recipe.viking) defines.SURF_VIKING = '';
  if (recipe.hero) defines.SURF_HERO = '';
  if (recipe.estoc) defines.SURF_ESTOC = '';
  if (recipe.bastard) defines.SURF_BASTARD = '';
  if (recipe.great && !recipe.bastard) defines.SURF_GREAT = '';
  if (recipe.falchion) defines.SURF_FALCHION = '';
  if (recipe.north) defines.SURF_NORTH = '';
  if (recipe.pattern) defines.SURF_PATTERN = '';
  const hiltMetal = k === 'iron' || k === 'copper', northCopper = k === 'copper' && !!recipe.north && !!baked;
  const northernFitting = recipe.north && norse && hiltMetal;
  const traces = !!(recipe.great && baked && hiltMetal);
  if (hiltMetal || k === 'leather') defines.SURF_HILT = '';
  // Plain turned parts (ferrules, block) are a little cleaner (× 0.9; × 0.7 read as plain); wound wire × 0.4 (its turns vary).
  if (hiltMetal) defines.SURF_HILT_K = recipe.quiet ? '0.9' : recipe.wrap ? '0.4' : '1.0';
  if (recipe.wrap === 'wire') defines.SURF_WIRE = '';
  if (recipe.wrap) { defines.SURF_WRAP = String(WRAP[recipe.wrap].index); defines.SURF_WRAP_PITCH = WRAP[recipe.wrap].pitch.toFixed(5); }
  if (LOW_TIER) defines.SURF_LOW = '';
  const organic = k === 'leather' || k === 'wood', metalPart = !organic;
  // Small parts (fittings, grips) take their patches and tarnish at a finer scale than the blade, or a whole
  // pommel could fall inside one clean patch and never age.
  const pf = k === 'blade' ? [9, 23] : [30, 74], tt = k === 'blade' ? d.rustTile * 1.6 : 0.045;
  // Forged and cast fittings (not the turned ferrules, not wound wire) can carry an engraving; an inlaid part is
  // decorated by its inlay instead (Sword never engraves it), so its program leaves the engraving out.
  // The face of a modelled Viking wheel or disc remains free for a medallion inside the band of wire.
  const eg = hiltMetal && !recipe.quiet && !recipe.wrap && (!recipe.inlay || (norse && recipe.inlay === 'pommel'));
  if (eg) defines.SURF_ENGRAVE = '';
  const inlay = hiltMetal ? recipe.inlay : undefined;
  if (inlay) defines.SURF_INLAY = inlay === 'guard' ? '1' : '2';
  const inlayColor = inlay ? `
    float iRopeM = 0., iMetal = 0., iSkin = 0., iRough = 0., iSilR = .274;
    ${northernInlay}
` : '';
  // Engraving, cut into the faces that look at you, before any age: tarnish, patina, rust and pits take the cuts with the
  // metal round them. The map holds the distance to the cut's edge, so the edge is drawn a pixel soft at any size and the
  // slope of its wall comes from the drawing, not from the difference between two pixels (which stepped and sparkled).
  // On bright metal the groove holds niello, lost in places with use; on dark iron the cut goes through the black to
  // grey steel, which dulls and fills with grime. A relief motif is the reverse: the figure stands, its ground cut away
  // and dark. A face medallion's field may hold enamel (champlevé: glass in its metal cell, the device left as metal).
  const engraveCut = eg ? `
    float sCut = 0.0, sField = 0.0, eKeep = 1.0, eHalo = 0.0, eRel = 0.0, eWall = 0.0, eGloss = 0.45;
    vec2 eSlope = vec2(0.);   // the cut's slope across the screen
    ${chasing}
    ${recipe.falchion ? falchionCuts : ''}
    if (uEngOn.x > 0.5${baked && !norse ? ' && !uBow' : ''}) {
      vec3 eN = normalize(vSurfNormal);
      float eFace = smoothstep(0.18, 0.4, abs(eN.z)) * uEngReady;
      // Slow changes of tone and depth along the strokes, 2 to 4 mm across.
      float eN1 = surfNoise(vSurfPos * 520.0), eN2 = surfNoise(vSurfPos * 520.0 + 17.3), eN3 = surfNoise(vSurfPos * 240.0 + 5.1);
      // eUv: where to read the map; eQ: the same place in metres on the face; eUnit: 8 times the map's reach, in metres.
      vec2 eUv, eQ, eStep; float eIn, eUnit;
      if (uEngOn.x < 1.5) {
        // The guard: x along the arm from the centre (m, signed), y across it from its centre line (m). The arm on the
        // viewer's left takes box A; lettering reads left to right on both arms, a figure faces out to its tip.
        float eSide = sign(vEngraveUv.x) * (eN.z < 0.0 ? -1.0 : 1.0);
        vec4 eBox = eSide < 0.0 ? uEngA : uEngB;
        float eOut = (abs(vEngraveUv.x) - eBox.y) / eBox.z + 0.5;
        float eS = eSide < 0.0 && mod(uEngOn.z, 2.0) > 0.5 ? 1.0 - eOut : eOut, eT = 0.5 + vEngraveUv.y / eBox.w;
        eIn = step(0.0, eS) * step(eS, 1.0) * step(0.0, eT) * step(eT, 1.0);
        eUnit = eBox.w;
        eQ = vec2(eS * eBox.z, eT * eBox.w);
        // Rows are 4 times as wide as they are tall, counted from the atlas's top.
        eUv = vec2(eQ.x / eBox.w / 4.0, (uEngOn.w - eBox.x - 1.0 + clamp(eT, 0.0, 1.0)) / uEngOn.w);
        eStep = vec2(1.0 / 512.0, 1.0 / 128.0 / uEngOn.w);
      } else {
        eUnit = uEngA.x;
        eQ = vSurfPos.xy;
        eUv = eQ / (2.0 * uEngA.x) + 0.5;
        eStep = vec2(1.0 / 512.0);
        float r = length(eQ), edge = max(.000065, fwidth(r));
        eIn = 1. - smoothstep(uEngA.x - edge, uEngA.x + edge, r);
      }
      eIn *= eFace;
      eRel = step(1.5, uEngOn.z);
      // Metres inside the cut (x) and the enamel's field (y), and the way into the cut across the face.
      vec2 eDist = (texture2D(uEngMap, eUv).rg - .5) * .125 * eUnit;
      bool eGlassed = uEngOn.x > 1.5 && uEngA.y > .5;
      vec2 eHi = vec2(eStep.x, 0.), eUp = vec2(0., eStep.y);
      vec4 eAround = eGlassed
        ? vec4(texture2D(uEngMap, eUv + eHi).g, texture2D(uEngMap, eUv - eHi).g, texture2D(uEngMap, eUv + eUp).g, texture2D(uEngMap, eUv - eUp).g)
        : vec4(texture2D(uEngMap, eUv + eHi).r, texture2D(uEngMap, eUv - eHi).r, texture2D(uEngMap, eUv + eUp).r, texture2D(uEngMap, eUv - eUp).r);
      vec2 eWay = (eAround.xz - eAround.yw) * (uEngOn.x < 1.5 ? 8. : 16.);
      // How far one pixel reaches across the edge.
      vec2 eRun = vec2(dot(dFdx(eQ), eWay), dot(dFdy(eQ), eWay));
      float ePixel = max(length(eRun), .00001);
      // The map knows distances up to 1/16 of the motif: whatever fades beside a cut must end before that, or the whole
      // box would take the tint (a motif a few pixels tall, a relief's wide ground).
      float eFar = .055 * eUnit, eBand = min(.75 * ePixel, eFar);
      float eInk = smoothstep(-eBand, eBand, eDist.x);
      // The wall of the cut: a quarter of a millimetre, less on a small motif.
      float eWallW = clamp(.026 * eUnit, .00012, .0003) * (uEngOn.x > 1.5 ? 1. : uEstocType || uGreat ? 1.7 : 1.);
      float eSoft = max(eWallW, eBand);
      sCut = eInk * eIn;
      // A narrow band just outside the cut: the burnished lip, or a relief's cut-away ground.
      float eReach = min((eRel > .5 ? 3.5 : 1.6) * eSoft, eFar);
      eHalo = smoothstep(-eReach, -.3 * eSoft, eDist.x) * (1. - eInk) * eIn;
      float eDepth = 0.85 + 0.15 * eN1;
      // The height either side of the pixel gives the wall's slope, averaged over the pixel.
      float eA = max(.5 * ePixel, .12 * eWallW);
      vec2 eEnds = (eGlassed ? eDist.y : eDist.x) + vec2(-eA, eA);
      // (relief: the figure over its sunk ground; otherwise the raised lip, then the groove)
      vec2 eHeights = eRel > .5
        ? smoothstep(-eWallW, .6 * eWallW, eEnds) - .4 * smoothstep(-eFar, -.8 * eWallW, eEnds)
        : .2 * smoothstep(-min(1.5 * eWallW, eFar), -.2 * eWallW, eEnds) - 1.2 * smoothstep(-.2 * eWallW, eWallW, eEnds);
      eSlope = eRun * (eHeights.y - eHeights.x) / (2. * eA) * eIn * eDepth * (1. - .6 * aRust) * (eGlassed ? .4 : ${recipe.falchion ? '.6' : 'uEstocType || uGreat ? .6 : 1.'});
      // No wall leans past 45 degrees or so: one narrower than a pixel would throw back stray sparks.
      float eSteep = .00022 * length(eSlope) / ePixel;
      eSlope /= sqrt(1. + eSteep * eSteep);
      if (uEngOn.x > 1.5) {
        sField = uEngA.y * smoothstep(-eBand, eBand, eDist.y) * eIn;
        eWall = .4 * (1. - smoothstep(0., 2.5 * eSoft, eDist.y)) * sField;   // the enamel's edge against its cell wall
        if (uEngA.y > 0.5) { sCut = 0.0; eHalo = 0.; }   // enamelled: the device stays metal
      }
      if (eRel > 0.5) {
        // Chiselled relief: the figure stands bright, its top burnished (on dark iron rubbed through to steel), its
        // ground and its inner lines cut away, matt and dark.
        // (Rubbed bright from Carried on, and dulled again under corrosion.)
        vec3 eTop = mix(diffuseColor.rgb * 1.18, vec3(0.2, 0.2, 0.205) * (0.8 + 0.4 * eN2) * mix(1.0, 0.75, aTarnish), 0.6 * uEngOn.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(eTop, diffuseColor.rgb, aRust), sCut);
        diffuseColor.rgb *= 1.0 - mix(0.7, 0.5, uEngOn.y) * eHalo * (1.0 - 0.6 * aRust);
      } else {
        // Niello, kept in the groove at the Forge but for a few slips, lost in places with use; where it is lost, the
        // bare groove, shadowed. On dark iron, the cut through the black: grey steel that dulls and gathers grime.
        // The graver's strokes show in the groove's floor as fine striations (the fittings' file map, already read).
        float eStri = 1.0 + (uGreat ? .124 : .22) * clamp((hT.r - 0.5) * 3.0, -1.0, 1.0);
        float eLoss = surfNoise(vSurfPos * 380.0 + 3.7);
        // (None lost on a new sword: fresh work; losses open with use.)
        eKeep = (1.0 - smoothstep(1.15 - 0.6 * aWear - 0.25 * aPatina, 1.25 - 0.6 * aWear - 0.25 * aPatina, eLoss)) * (1.0 - uEngOn.y);
        vec3 eNiello = vec3(0.036, 0.032, 0.029) * (0.75 + 0.5 * eN2) * eStri;
        eGloss = 0.3 + 0.3 * eN3;   // the niello's gloss varies with how it was polished down
        vec3 eBare = diffuseColor.rgb * 0.42 * (1.15 - 0.3 * eDepth) * eStri;
        // The cut through the black: a clean steel floor, darker under its walls, dulled by Carried and grimed in patches
        // by Heirloom.
        vec3 eSteel = vec3(0.25, 0.25, 0.258) * (0.88 + 0.24 * eN2) * mix(.62, 1., smoothstep(0., 2.2 * eSoft, eDist.x)) * eStri * mix(1.0, 0.8, aWear) * mix(1.0, 0.85, aTarnish);
        eSteel = mix(eSteel, diffuseColor.rgb * 0.8, 0.85 * aPatina * smoothstep(0.3, 0.65, eN3));
        vec3 eCol = mix(mix(eBare, eNiello, eKeep), eSteel, uEngOn.y);
        // Buried, the groove fills with the corrosion round it: only its walls are left to read.
        eCol = mix(eCol, diffuseColor.rgb * 0.75, aRust);
        ${recipe.falchion ? falchionDragon : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, eCol, sCut);
        // The burr beside the cut, burnished by the cloth: a bright lip on bright metal, dull on dark iron.
        diffuseColor.rgb *= 1.0 + mix(0.45, 0.15, uEngOn.y) * eHalo * (1.0 - sCut);
      }
    }` : '';
  const engraveEnamel = eg ? `
    if (uEngOn.x > 1.5 && uEngA.y > 0.5) {
      // Enamel: glass in a cell cut below the metal; darker where it meets the cell's walls, crazed and dirty with
      // age, flaking out of its cell when buried.
      float eLoss = smoothstep(0.2, 0.45, 0.75 * patches + 0.25 * sPit) * aRust;
      sField *= 1.0 - eLoss;
      // Seen through the glass, the metal floor lifts the middle of each cell a little; the walls shade its edges.
      float eDeep = clamp(1.0 - 2.5 * eWall, 0.0, 1.0);
      vec3 eGlass = uEngB.rgb * mix(0.25, 1.15, eDeep) * (1.0 - 0.35 * aPatina);
      ${recipe.falchion ? '// The right half of the shield is black.\n      if (uEngOn.x > 2.5 && uEngOn.w == 1. && vSurfUv.x > .5) eGlass = vec3(.003, .002, .003);' : ''}
      eGlass = mix(eGlass, vec3(0.03, 0.021, 0.015), 0.85 * aRust);   // buried: crazed and dirtied over
      diffuseColor.rgb = mix(diffuseColor.rgb, eGlass, sField);
    }` : '';
  // Fittings read their corrosion pits from the detail sample (sDP), one triplanar sample less than a sample of its own.
  // Fittings share the detail sample for scratches and corrosion pits. Tarnish
  // darkens the iron first. Wiping keeps the edges bright and lifts early bloom
  // from the grip side of the Kent sheet. Bare iron oxidises faster than the blade.
  // Stages of age, each easing in over its own span: scratches (Carried), a honed edge (Carried–Heirloom),
  // patina in recesses and softened polish (Heirloom), pits, rust and rot (Excavated).
  const color = `${k !== 'blade' ? '' : recipe.estoc ? THIN_FACETS : thinLand ? THIN_LAND : ''}
    float aWear = smoothstep(0.08, 0.45, uSurfAge) * uSurfReady;
    float aHoned = smoothstep(0.15, 0.4, uSurfAge) * (1.0 - smoothstep(0.9, 1.0, uSurfAge));
    // Tarnish: a light bloom from Carried, a clear grey-brown mottling by Heirloom.
    float aTarnish = smoothstep(0.12, 0.72, uSurfAge) * uSurfReady;
    float aPatina = smoothstep(0.45, 0.85, uSurfAge) * uSurfReady;
    float aRust = smoothstep(0.78, 1.0, uSurfAge) * uSurfReady;
    ${metalPart ? `if (uBastardType) {
      // Keep broad tarnish off the filed planes. Age first shows at the edges.
      aTarnish *= .22;
      aPatina *= .37;
      aRust *= .18;
    }` : ''}
    ${k === 'blade' ? finishBlade(recipe.falchion) + LILY : ''}
    ${northCopper ? finishHilt(false).replace(northernMetal, (cuts) => northernBronze + cuts) : hiltMetal ? finishHilt(traces, recipe.falchion) : ''}${hiltMetal && recipe.falchion ? falchionBrush : ''}
    ${engraveCut}
    ${k === 'leather' ? `
    #ifdef SURF_FITTED
      vec3 relief = texture2D(uRelief, vSurfUv).rgb;
      #ifdef SURF_NORTH
        // One compression line at the heel. Leave the thumb end unscored.
        if (uLateHide) {
          float thumb = smoothstep(.68, .75, vWire.y) * (1. - smoothstep(.90, .95, vWire.y));
          relief = mix(relief, vec3(.5, .5, .486), thumb * .95);
        }
      #endif
      float palm = 1.0 - smoothstep(0.13, 0.49, abs(vWire.y - 0.54));
      float hem = 1.0 - smoothstep(0.009, 0.042, min(vWire.y, 1.0 - vWire.y));
      #ifdef SURF_HIDE
      // The lap casts a narrow shadow. Dry fibres catch on the exposed cut,
      // while the middle of the strip darkens and takes the palm's polish.
      float grain = (relief.b - .48) * 2.3;
      float cavity = max(hem, .88 * vWire.z);
      float crown = vWire.x;
      float press = surfNoise(vSurfPos * vec3(155., 102., 158.)) - .5;
      float hand = (.16 + palm * (.74 + .31 * press)) * (1.0 - aPatina);
      #ifdef SURF_NORTH
      if (uLateHide) hand += palm * (.39 + .56 * crown) * (1. - aPatina);
      #endif
      float hide = uHiltB.z;   // Only the undyed binding takes this finish.
      float red = 1.0 - smoothstep(.10, .33, diffuseColor.g / max(.001, diffuseColor.r));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(.61, .98, .86), red);
      diffuseColor.rgb *= (1.04 - .34 * palm + .28 * crown + .89 * grain - .16 * press) * (1.0 - .52 * cavity);
      // The dry edges of the undyed strip keep their lighter core.
      diffuseColor.rgb *= mix(vec3(1.), vec3(1.09, 1.47, 1.) * (1. - .09 * palm + .15 * crown), hide);
      diffuseColor.rgb += hide * vec3(.003, .0075, .012) * (1. - .84 * cavity);
      float cut = clamp(.31 + grain, 0.0, .66) * crown;
      diffuseColor.rgb += vec3(.053, .031, .016) * cut * (1.0 - aPatina);
      #else
      float cavity = max(hem, 1.0 - smoothstep(0.10, 0.53, relief.b));
      float crown = max(smoothstep(0.46, 0.76, relief.b), vWire.x);
      float hand = (0.39 * palm + 0.61 * crown + 0.48 * palm * crown) * (1.0 - aPatina);
      float lift = 1.0 - smoothstep(0.02, 0.16, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
      diffuseColor.rgb *= (1.0 + 1.21 * lift) * (1.0 - 0.22 * palm + 0.29 * crown - 0.48 * cavity);
      ${recipe.great ? `
      vec2 winding = vec2(0.);
      {${greatBinding}
      }` : `if (uBastardType || uEstoc > .5) {
        float grain = relief.b - .5;
        float turns = smoothstep(.72, .99, abs(vSurfNormal.x));
        float abrasion = surfNoise(vSurfPos * vec3(163., 87., 182.));
        float rub = smoothstep(.74, 1., abrasion + grain * .75 + .13 * turns) * (1. - cavity);
        hand = (vWire.x + grain * 1.4 - .34 * vWire.z + .21 * abrasion) * (1. - aPatina);
        diffuseColor.rgb *= mix(1., .27, uHiltB.z) * (.93 + 1.23 * grain);
        if (uEstoc < .5) {
          diffuseColor.rgb += vec3(.044, .014, .004) * (rub + .124 * turns) * (.32 + .68 * uHiltB.z);
        } else {
          hand += (.39 + .23 * palm) * (1. - aPatina);
          diffuseColor.rgb *= 1. + .23 * uHiltB.z;
          float buff = smoothstep(.41, 1.22, .39 * abrasion + .37 * turns + .65 * grain + .26 * palm);
          diffuseColor.rgb += vec3(.014,.012,.011) * (.46 + buff + .82 * crown) * uHiltB.z * (1. - cavity);
        }
        // Dark leather on the straight and hooked crosses. Preserve the chosen dye.
        if (uBastardType && vWire.w > .5 && uHiltB.z > .5) {
          diffuseColor.rgb = diffuseColor.rgb * vec3(.44, .68, .84) + vec3(.0019, .0021, .0031);
        }
        ${HANDLED_HIDE}
      } else {
        // The ridges flatten under the fingers and the exposed skin takes a gloss.
        hand += 1.64 * vWire.z * (1. - aPatina);
        diffuseColor.rgb *= 1. + .24 * vWire.z;
      }${recipe.falchion ? falchionGrip : ''}`}
    #endif
    #endif
    // Leather and cord: the dye takes unevenly (cloudy 1–3 cm); handling grimes it over (mottle fades with age).
    diffuseColor.rgb *= 1.0 + ${norse ? '0.13 * ' : ''}(uEstocType ? .095 : uGripA.y) * clamp(((hiltSample(uGripA.x).a - 0.251) / 0.749 - 0.5) * 3.0, -1.0, 1.0) * (1.0 - 0.5 * aPatina) * uHiltReady;` : ''}
    ${recipe.wrap ? FINISH_GRIP : ''}
    ${hiltMetal ? `vec4 sDP = surfSample(${f(d.tile)});` : ''}
    float sDetail = ${d.ch ? `mix(0.5, ${hiltMetal ? 'sDP' : `surfSample(${f(d.tile)})`}.${d.ch}, uSurfReady)` : '0.5'};
    ${traces ? 'const float sWear = 0.;' : k === 'blade' ? `
    // The second set of scratches is turned 14°, so scabbard scratches cross the grind at a slight angle.
    float sWear = aWear <= 0. ? 0. : clamp((max(surfSample(${f(d.wearTile)}).r, texture2D(uSurfMap, mat2(0.9703, 0.2419, -0.2419, 0.9703) * vSurfPos.yx / ${f(d.wearTile * 0.73)}).r * 0.85) - 0.52) * 3.0, 0.0, 1.0) * aWear;` : `
    float sWear = aWear <= 0. ? 0. : clamp((max(${northernFitting && d.wearTile === d.tile ? 'sDP' : `surfSample(${f(d.wearTile)})`}.r, surfSample(${f(d.wearTile * 0.73)}).r * 0.85) - 0.52) * 3.0, 0.0, 1.0) * aWear;`}
    ${HIDE_LAP}
    #ifdef SURF_HIDE
      // Pores stay open on the lap and compress under the thumb.
      float pores = hide * (sDetail - .5) * (1. - .42 * hand);
      diffuseColor.rgb *= 1. + .83 * pores;
    #endif
    float sPit = ${hiltMetal ? '(1.0 - sDP.g) * uSurfReady' : `(aPatina <= 0. && aRust <= 0.) ? 0. : (1.0 - surfSample(${f(d.rustTile)}).g) * uSurfReady`};
    float patches = (aPatina <= 0. && aRust <= 0.) ? 0. : smoothstep(0.32, 0.72, surfNoise(vSurfPos * ${f(pf[0])}) * 0.7 + surfNoise(vSurfPos * ${f(pf[1])}) * 0.3${k === 'blade' ? ' + 0.3 * fSkinRaw + 0.3 * fZone' : hiltMetal ? ' + 0.3 * hScale' : ''});
    float sRust = aRust <= 0. ? 0. : smoothstep(1.0 - 0.5 * aRust, 1.22 - 0.5 * aRust, sPit) * patches * aRust${hiltMetal ? ' * mix(1.0, hWorn, uHiltA.w)' : ''};
    ${inlay ? `float sTarnMap = surfTarnish(${f(tt)});` : ''}
    float sTarnish = aTarnish <= 0. ? 0. : smoothstep(0.22, 0.82, 1.0 - ${inlay ? 'sTarnMap' : `surfTarnish(${f(tt)})`}${k === 'blade' ? ' + fTarnishBias' : ''}) * aTarnish${k === 'blade' ? ' * (1.0 - 0.85 * vSurfEdge) * (1.0 - 0.75 * uFinC.w)' : hiltMetal ? ' * hAgeK' : ''};
    #if defined(SURF_NORTH) && defined(SURF_NORSE) && !defined(SURF_INLAY)
      if (uSheet && (uNorse == 1 || uNorse == 2)) {
        float bloom = uNorse == 1 ? .13 + .48 * hAn.z : .76;
        sTarnish *= mix(bloom, 1., smoothstep(.38, .69, uSurfAge));
      }
    #endif
    ${k === 'blade' ? `
    #ifdef SURF_VIKING
      sTarnish *= .26 + .74 * aPatina;
      sWear *= .35 + .65 * aPatina;
    #endif
    // A freshly honed edge reads brighter than the flats; patina gathers in the fuller.
    // (On a mirror the fresh bevel is already as bright as it gets: lifting it more only clipped a wide band.)
    diffuseColor.rgb *= 1.0 + 0.3 * aHoned * uFinE.y * vSurfEdge * (1.0 - 0.8 * step(0.75, uFinD.w));
    diffuseColor.rgb *= 1.0 - 0.6 * aPatina * vSurfRecess;
    // A calm blade (the falchion) ages the way the Conyers original looks: an even, duller grey (its tarnish mostly
    // even, only faintly mottled, above) and a scatter of small dark pits, about a millimetre, from Heirloom (the
    // corrosion map's deepest 3 %), before any rust.
    float sPitC = smoothstep(0.78, 0.84, sPit) * aPatina * uFinC.w;
    diffuseColor.rgb *= (1.0 - 0.22 * aTarnish * uFinC.w) * (1.0 - 0.6 * sPitC);` : ''}
    ${k === 'copper' ? `
    // Brass and bronze darken to brown and take a green-grey patina in patches.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.58, 0.5), aPatina);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.22, 0.27, 0.2), patches * aPatina * 0.55 + sRust * 0.6);
    // Handled brass loses its shine first: a brown film from Carried, darker in the tarnish.
    diffuseColor.rgb *= mix(1.0, 0.72, aTarnish) * (1.0 - 0.35 * sTarnish);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.17, 0.12), aRust * (0.35 + 0.4 * patches));` : ''}
    ${k === 'blade' || k === 'iron' ? `
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.36, 0.32, 0.27), clamp(sTarnish * 1.2, 0.0, 0.9)${k === 'iron' ? ' * hAgeDark' : ''});
    diffuseColor.rgb *= mix(1.0, 0.86, aPatina) * mix(1.0, 0.6, aRust);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.085, 0.045), sRust * 0.85);` : ''}
    ${k === 'iron' ? `
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.38, 0.33), min(1.0, aTarnish * 0.6 + aPatina * 0.4) * hAgeK * hAgeDark);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.036, 0.018), aRust * (0.5 + 0.45 * patches) * mix(1.0, hWorn, uHiltA.w));` : ''}
    ${k === 'leather' ? `
    // Leather darkens with handling and grime (its dye fading a little toward brown), then rots to a dull,
    // cracked black-brown. An heirloom grip keeps most of its dye, so each dye still reads as its own colour.
    float lLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    diffuseColor.rgb *= mix(1.0, 0.88, aWear);
    diffuseColor.rgb = mix(diffuseColor.rgb, lLum * vec3(0.92, 0.74, 0.55), aTarnish * 0.28);
    diffuseColor.rgb *= mix(1.0, 0.8, aPatina) * (1.0 - 0.25 * sTarnish);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.011, 0.008, 0.006), aRust * (0.65 + 0.3 * patches));` : ''}
    ${k === 'wood' ? `
    if (vSurfRecess < -1.5) {
      // Dark waxed ash. Let the early wood and late wood read through the wax.
      float grain = dot(diffuseColor.rgb, vec3(.3, .59, .11));
      #ifdef SURF_NORTH
        diffuseColor.rgb *= vec3(.42, .32, .205) * (.36 + 4.3 * grain);
      #else
        diffuseColor.rgb *= vec3(.138, .109, .073) * (.61 + 2.8 * grain);
      #endif
    }
    // (Colours here are linear: 0.01 is near black.)
    // Wood darkens with oil and hands, then dries grey and splits; buried, it rots dark.
    ${ESTOC_WOOD}
    float wLum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
    ${HORN}
    float rubbed = smoothstep(.47, .98, abs(vSurfNormal.x)) * (.64 + .36 * aWear);
    if (uArmingGrip) {
      float palm = 1. - smoothstep(.016, .052, abs(vSurfPos.y - .004));
      rubbed = .8 * palm + .2 * rubbed;
      diffuseColor.rgb *= vec3(.32, .36, .44) * (.89 + .35 * rubbed) * (1. - .82 * vSurfRecess);
      wLum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
    }
    // Oiled wood is a quieter brown than the grain map's orange: a third of its saturation off.
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(wLum), 0.33);
    diffuseColor.rgb *= mix(1.0, 0.8, aWear) * mix(1.0, 0.75, aPatina);
    diffuseColor.rgb = mix(diffuseColor.rgb, wLum * vec3(0.82, 0.78, 0.72), aPatina * 0.45);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.013, 0.009), aRust * (0.55 + 0.35 * patches) + sPit * aRust * 0.3);` : ''}
    ${inlayColor}
    // Scratches through satin are burnished brighter than it; through a mirror they read darker and duller.
    diffuseColor.rgb *= ${k === 'blade' ? '1.0 + sWear * (uFinD.w > 0.25 ? -0.08 : 0.05)' : '1.0 - sWear * 0.08'};
    ${metalPart ? `if (uBastardType) diffuseColor.rgb *= 1. + .24 * sWear;` : ''}
    ${traces ? greatTraces : ''}${engraveEnamel}`;
  const rough = `
    roughnessFactor = clamp(roughnessFactor + (sDetail - 0.5) * ${f(d.rough)} + sWear * ${k === 'blade' ? '(uFinD.w > 0.25 ? 0.03 : -0.06)' : '0.05'} + ${organic ? '0.0' : '0.1'} * sTarnish, 0.04, 1.0);
    ${hiltMetal ? 'roughnessFactor = clamp(roughnessFactor + hRough, 0.04, 1.0);' : ''}
    ${k === 'blade' ? `
    // The finish's gloss follows its tone (bright strokes are the smoother ones); forge skin is dull scale.
    // Polished loses its mirror with use and hazes toward satin.
    roughnessFactor = clamp(roughnessFactor + fRough + fHaze + uFinD.w * 0.05 * aPatina, 0.04, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.75, fSkin);` : ''}
    ${k === 'blade' ? 'roughnessFactor = clamp(roughnessFactor - 0.14 * aHoned * uFinE.y * vSurfEdge + 0.22 * aPatina * vSurfRecess + 0.3 * sPitC, 0.04, 1.0);' : ''}
    ${lens ? `
    // A honed land, a little rougher at the ends of the stone's pass.
    float hone = 0.379 + 0.048 * fCloud - 0.041 * fGrind + 0.075 * vSurfZone.y;
    roughnessFactor = mix(roughnessFactor, max(roughnessFactor, hone), vSurfEdge);` : ''}
    ${k === 'wood' ? '// Oiled wood: glossier where the grain is pale, drier in the dark late wood.\n    roughnessFactor = (uEstocType ? .34 - .079 * vSurfEdge + .052 * vSurfRecess : .44) + 0.17 * (1.0 - clamp(wLum * 3.0, 0.0, 1.0));\n    if (uArmingGrip) roughnessFactor += .12 * vSurfRecess - .19 * rubbed;\n    if (vSurfRecess < -.5) roughnessFactor = .47 - .11 * rubbed + .083 * (1. - clamp(wLum * 3., 0., 1.));\n    if (horn) roughnessFactor = .315 + .125 * joint - .044 * polish + .147 * fibre + .087 * aPatina;' : ''}
    #if defined(SURF_WRAP) && SURF_WRAP == 1
      if (uLongGrip) roughnessFactor = .63 + .12 * crease - .17 * compressed + .094 * (sDetail - .5);
    #endif
    ${recipe.wrap === 'cord' ? 'if (uLongsword || uBastardType) roughnessFactor = .88 - .13 * (1. - smoothstep(.015, .048, abs(vSurfPos.y - .008)));' : ''}
    ${recipe.wrap === 'cord' ? 'if (uArmingGrip) roughnessFactor -= .25 * (1. - smoothstep(.013, .048, abs(vSurfPos.y - .003)));' : ''}
    // The groove: niello satin, the bare floor and the cut steel rougher; a relief's ground matte. Enamel is glass.
    ${eg ? 'roughnessFactor = mix(mix(roughnessFactor, mix(mix(0.6, eGloss, eKeep), 0.36, uEngOn.y), sCut * (1.0 - eRel)) + 0.3 * eHalo * eRel - 0.08 * sCut * eRel, (' + (recipe.falchion ? 'uEngOn.x > 2.5 ? .136' : 'uEstocType ? .206') + ' : .05) + 0.3 * aPatina + 0.5 * aRust, sField);' : ''}
    ${organic ? 'roughnessFactor = mix(roughnessFactor - 0.06 * aWear * (1.0 - aPatina), 0.72, aRust);' : 'roughnessFactor = mix(roughnessFactor + 0.18 * aPatina, 0.9, max(sRust, 0.5 * aRust));'}
    ${recipe.fitting && organic ? 'roughnessFactor = clamp(roughnessFactor - 0.112 * hand + 0.14 * cavity' + (recipe.great ? ' - .101 * vWire.w' : '') + ', 0.27, 0.98);' : ''}
    ${norse && organic ? 'roughnessFactor = clamp(roughnessFactor + .103 - .056 * hand + .097 * crown - .12 * grain - .038 * press - hide * .058 * hand - .18 * pores, .39 - .04 * hide, 1.0);' : ''}
    ${recipe.north && eg ? 'roughnessFactor += .124 * sField * (1. - aRust);' : ''}
    // An old grip is burnished by the hand on its crowns (the swell, the rims, the moulding: surfEdge from Grip).
    ${k === 'leather' ? 'roughnessFactor = clamp(roughnessFactor - 0.1 * aPatina * (1.0 - aRust) * vSurfEdge, 0.04, 1.0);' : ''}
    ${inlay ? 'roughnessFactor = mix(mix(roughnessFactor, clamp(iRough, 0.04, 1.0), iMetal), iSilR, iRopeM);' : ''}
`;
  // Enamel is glass: not a metal, and glossy.
  const metal = (k === 'blade' ? 'metalnessFactor = mix(metalnessFactor, 0.35, fSkin);' : '') + (hiltMetal ? 'metalnessFactor = mix(metalnessFactor, 0.85, hScale);' : '') + (eg ? 'metalnessFactor = mix(mix(metalnessFactor, mix(mix(0.3, 1.0, 1.0 - eKeep), 0.9, uEngOn.y), sCut * (1.0 - eRel)), 0.0, sField);' : '') + (metalPart ? 'metalnessFactor = mix(metalnessFactor, 0.05, sRust);' : '') + (inlay ? 'metalnessFactor = mix(metalnessFactor, 1.0, max(iMetal, iRopeM));' : '');
  const relief = `${k !== 'blade' ? '' : recipe.estoc ? THIN_NORMAL : thinLand ? THIN_LAND_NORMAL + (recipe.falchion ? FALCHION_BRUSHING : '') : ''}
    #ifdef SURF_BAKED
      // MikkTSpace, stored with the mesh. The fine slopes use 3.25 times the usual range.
      vec3 fileAxis = normalize(vBarTangent.xyz - normal * dot(normal, vBarTangent.xyz));
      vec2 slopes = (relief.rg * 2.0 - 1.0) / 3.25;
      #ifdef SURF_FITTED
        if (uChased) slopes *= 1. + 1.32 * smoothstep(.035, .164, .5 - relief.b);
        slopes *= ${organic ? '0.84' : '0.95'};
        ${recipe.great && organic ? 'slopes += winding;' : ''}
        #ifdef SURF_ENGRAVE
          if (uRaised && vWire.w > .5) slopes *= smoothstep(.004, .011, length(vSurfPos.xy));
        #endif
        ${hiltMetal ? 'if (uHandStock > .5) slopes.x += .27 * filing;' : ''}
        if (uEstoc > .5) slopes *= .32 + .68 * smoothstep(.04, .43, abs(dot(normal, normalize(vViewPosition))));
        ${hiltMetal ? `if (uEarly < -.5) {
          if (uHiltA.w > .5) {
            // The plane on the cross is slightly crowned under the burnisher.
            slopes *= mix(.13, .50, vWire.w);
            slopes.x -= (1. - vWire.w) * smoothstep(.91, .997, hAn.z) * clamp(vEngraveUv.y, -.0085, .0085) * 35.;
          } else if (uEarly < -1.5) slopes *= .47;
          slopes.x += uBastardType ? .18 * filing : filing;
        }` : ''}
        ${hiltMetal ? `if (uEarly > 0. && uEarly < .5) {
          // Slightly varying cant of the two faces between the arrises.
          float plane = smoothstep(.96, 1., hAn.z);
          float tilt = .025 * sin(143. * vSurfPos.x + 450. * vSurfPos.z);
          float flatFace = smoothstep(.90, .995, hAn.y);
          slopes *= 1. - .66 * flatFace;
          slopes.y += (tilt - 6. * vEngraveUv.y) * plane + .044 * filing * (1. - flatFace)
                    + .135 * flatFace * vBarTangent.w * vSurfPos.x / uEarly;
          if (uImperialBar) {
            float along = vSurfPos.x / uEarly;
            slopes = .47 * (relief.rg * 2. - 1.) / 3.25;
            slopes.y += (.19 * along - .023 + .025 * filing) * plane
                      + .29 * flatFace * vBarTangent.w * along;
            slopes.x += .048 * along * plane;
          }
          if (vSurfZone.z <= .5) slopes *= 1. - 1.8 * vSurfZone.z;
        }` : ''}
      #endif
      #ifdef SURF_NORSE
        slopes *= .32 + .55 * smoothstep(.06, .42, abs(dot(normal, normalize(vViewPosition))));
      #endif
      normal = normalize(normal + fileAxis * slopes.x + cross(normal, fileAxis) * vBarTangent.w * slopes.y);
      #if defined(SURF_NORTH) && defined(SURF_NORSE)
        if (uNorse > 0) normal = surfSlope(normal, sheetSlope, .000144);
      #endif
    #endif
    ${recipe.falchion && organic ? 'if (uFalchion > 1.5) normal = surfBump(nonPerturbedNormal, woodHeight, .000017);'
      : recipe.falchion && hiltMetal ? falchionNormal : ''}${recipe.great && k === 'leather' && baked ? 'sDetail = .5 + (.31 + (vWire.w < .5 ? .52 * smoothstep(.87,.99,lift) : 0.)) * (sDetail - .5);' : ''}
    ${d.ch ? `normal = surfBump(normal, sDetail, ${f(norse && organic ? 0.000094 : baked && organic ? 0.00018 : (recipe.hero || baked) && hiltMetal ? 0.00002 : d.bump)} * ${k === 'leather' ? '(1.0 + 1.5 * aPatina - 0.8 * aRust)' : '1.0'} * surfFade(${f(d.tile)})${inlay ? ' * (1.0 - iSkin)' : ''});` : ''}
    ${norse && inlay ? `
    normal = surfSlope(normal, wireSlope, .001);` : ''}
    ${lens ? `
    vec3 widthAxis = cross(vSurfAxis, normal);
    float rock = 0.009 * sin(67.0 * station + across * 4.0) + 0.004 * sin(161.0 * station - across);
    float honing = sign(across * vSurfNormal.z) * vSurfEdge * (abs(across) - 0.982) * 2.7;
    ${recipe.falchion ? falchionPolish : ''}
    #if defined(SURF_VIKING) || defined(SURF_SWISS)
    normal = normalize(normal + widthAxis * (honing + .73 * rock + .012 * (tool.b - .5) + .009 * pressure - .03 * scuff) + vSurfAxis * (.3 * rock + .004 * fGrind));
    #else
    normal = normalize(normal + widthAxis * (honing + rock + 0.027 * figure + 0.029 * (tool.b - 0.5) + 0.019 * pressure - 0.06 * scuff) + vSurfAxis * (0.43 * rock + 0.007 * fGrind));
    #endif` : ''}
    ${recipe.hero && k === 'blade' ? `
    // The stone wandered very slightly on each side of the ridge.
    float wave = 0.006 * sin(78.0 * vSurfPos.y + 1.3 * sign(vSurfZone.x)) + 0.003 * sin(191.0 * vSurfPos.y);
    if (uBastardType) {
      float roll = .015 * sin(39. * fp.x + vSurfZone.x * 4.) + .009 * fCloud + .014 * (pressure - .5);
      normal = normalize(normal + cross(vSurfAxis, normal) * roll);
    }
    if (uGreat) {
      float wander = .013 * sin(29. * fp.x + .46 * vSurfZone.x) + .007 * sin(49. * fp.x + .9);
      normal = normalize(normal + cross(vSurfAxis, normal) * (wander + .009 * fGrind));
    }
    if (uFineGrind) {
      float rock = .036 * sin(12. * vSurfZone.y + 2. * vSurfZone.x) + .008 * fGrind;
      normal = normalize(normal + cross(vSurfAxis, normal) * rock * vSurfEdge);
    }
    if (uLongsword) {
      vec3 side = cross(vSurfAxis, normal);
      float rock = uTypeXX ? 0. : .006 * sin(67. * vSurfPos.y + 4. * vSurfZone.x);
      normal = normalize(normal + side * (.043 * file - .042 * scuff + rock));
    }
    normal = normalize(normal + vSurfAxis * wave);` : ''}
    ${k === 'wood' ? 'if (uArmingGrip || vSurfRecess < -.5) normal = surfBump(normal, wLum, .00019);\n    if (horn) normal = surfBump(normal, fibre, .000012);' : ''}
    ${recipe.hero && recipe.wrap === 'cord' ? `
    vec3 axial = normalize(vSurfAxis - normal * dot(normal, vSurfAxis));
    vec3 around = cross(normal, axial);
    #ifdef SURF_NORTH
      normal = normalize(normal + sin(gPly) * gCrown * gResolve * (.46 * around + .34 * axial));
    #else
    if (uEstocType) {
      normal = normalize(normal + sin(gPly) * gCrown * gResolve * (.46 * around + .34 * axial));
    } else if (uArmingGrip) {
      normal = normalize(normal + sin(gPly) * gCrown * gResolve * ((1. - .85 * vSurfEdge) * (0.46 * around + 0.34 * axial)));
    } else {
      float slope = -sin(6.283185 * gTurn) * gFine * (1. - vSurfEdge);
      normal = normalize(normal + ${LOW_TIER && recipe.bastard ? '.69' : '.32'} * slope * axial + sin(gPly) * gCrown * gResolve * (.23 * around + .28 * axial));
    }
    #endif` : ''}
    #if defined(SURF_WRAP) && SURF_WRAP == 1
      if (uLongGrip) normal = surfBump(normal, lip - .34 * crease + .48 * (sDetail - .5), .00018);
    #endif
    if (aWear > 0.) normal = surfBump(normal, sWear, ${baked || (recipe.hero && hiltMetal) ? '0.000028' : recipe.arming ? 'uScratchDepth' : recipe.swiss || recipe.viking || (recipe.hero && k === 'blade') ? '0.000014' : '0.0009'} * surfFade(${f(d.wearTile)}));
    #if defined(SURF_FITTED) && defined(SURF_ENGRAVE)
      if (uBow || uBandedWheel) normal = cutNormal(normal, chase);
    #endif
    ${k === 'blade' ? 'normal = surfBump(normal, fSkin, 0.0004 * surfFade(uFinA.y));' : ''}
    ${metalPart ? `if (aRust > 0.) normal = surfBump(normal, sPit * aRust, ${baked ? '0.00028' : '0.0025'} * (0.35 + sRust) * surfFade(${f(d.rustTile)})${inlay ? ' * (1.0 - iMetal)' : ''});` : ''}
    ${hiltMetal && !baked ? `// Hammer facets (8–15 mm, so they read as shading where albedo alone read as cloud): the forge-black map as a
    // shallow, even height on hammered hilts (Viking, greatsword: every iron tone; dark iron lightly everywhere).
    // The map is mip-filtered, so the fade only guards against facets smaller than a few pixels.
    normal = surfBump(normal, hT.g, 0.00035 * uHiltB.x * uHiltReady * surfFade(uHiltA.x * 25.0)${inlay ? ' * (1.0 - iSkin)' : ''});` : ''}
    ${baked && hiltMetal && !norse ? PEEN_FLATS : ''}
    ${recipe.hero && hiltMetal && eg ? 'if (uLongsword) normal = normalize(normal + filing * (uCap ? cross(vSurfAxis, normal) : vSurfAxis));' : ''}
    ${recipe.hero && hiltMetal && !LOW_TIER ? 'normal = surfBump(normal, texture2D(uHeroMap, (vSurfPos.xy + vSurfPos.z * vec2(0.64, -0.75)) / 0.11).b, 0.00011 * uHeroReady * (1. - vSurfZone.y));' : ''}
    ${inlay && !norse ? `
    normal = surfSlope(normal, wireSlope, .001);` : ''}
    #ifdef SURF_WIRE
      #ifndef SURF_NORTH
      if (uArmingGrip || uEstocType || uGreat)
      #endif
      {
        vec3 axis = normalize(vSurfAxis);
        vec3 acrossWire = normalize(cross(normal, axis));
        normal = normalize(normal + acrossWire * strandSlope.x - axis * strandSlope.y);
      }
    #endif
    // The groove's walls and lip, or the relief's.
    ${k === 'blade' ? 'if (uLilyOn) normal = surfBump(normal, -stamp, .00016);' : ''}
    ${eg ? `
    // Glass pools over the file marks. Only its meniscus reflects the cut.
    if (uEstocType && sField > .0) normal = normalize(mix(normal, nonPerturbedNormal, .89 * sField));
    ${recipe.falchion ? 'if (cutSlope) normal = cutNormal(normalize(mix(normal, nonPerturbedNormal, .94 * sField)), .00019 * eSlope); else ' : ''}if (uEngOn.x > 0.5) normal = cutNormal(normal, ${recipe.north ? '0.00014' : '0.00022'} * eSlope);` : ''}`;
  return (shader: THREE.WebGLProgramParametersWithUniforms, material: THREE.Material) => {
    shader.uniforms.uSurfMap = { value: MAP };
    shader.uniforms.uSurfTarnish = { value: TARNISH };
    shader.uniforms.uSurfReady = READY;
    shader.uniforms.uSurfAge = AGE;
    if (metalPart) shader.uniforms.uHeat = heatOf(material);
    if (lens || (recipe.hero && k === 'blade')) shader.uniforms.uBladeScratches = { value: bladeScratches(recipe.viking, recipe.hero && !recipe.great) };
    if ((recipe.hero || recipe.fitting || lens) && metalPart) Object.assign(shader.uniforms, { uHeroMap: HERO_MAP, uHeroReady: HERO_READY });
    if (hiltMetal || k === 'leather') Object.assign(shader.uniforms, FIN_HILT, { uHiltMap: { value: HILT_MAP }, uHiltReady: HILT_READY });
    if (k === 'wood') shader.uniforms.uArmingGrip = FIN_HILT.uArmingGrip;
    if (k === 'blade') Object.assign(shader.uniforms, FIN_BLADE, { uFinMap: { value: FIN_MAP }, uFinReady: FIN_READY, uBladeNicks: BLADE_NICKS });
    if (recipe.north && baked) Object.assign(shader.uniforms, NORTHERN);
    if (inlay) { Object.assign(shader.uniforms, INLAY); }
    if (eg) Object.assign(shader.uniforms, ENGRAVE_OFF);
    shader.defines = { ...shader.defines, ...defines };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${GLSL_VERTEX}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef SURF_BLADE\ntransformed.x += surfNick * uBladeNicks;\n#endif\nvSurfPos = transformed;\nvSurfNormal = normal;\nvSurfEdge = surfEdge;\nvSurfRecess = surfRecess;\nvSurfZone = surfZone;\n#ifdef SURF_THIN_LAND\nvAcross = surfZone.x;\nvFace = surfFace;\n#ifdef SURF_FALCHION\nvAcross = surfFace.w;\n#endif\n#endif\nvEngraveUv = engraveUv;\nvSurfUv = uv;\n#if defined(SURF_ESTOC) && defined(SURF_BLADE)\nvBroad = surfBroad;\n#endif\n#ifdef SURF_BAKED\nvWire = _wire;\nvBarTangent = vec4(normalMatrix * tangent.xyz, tangent.w);\n#endif\n#if defined(SURF_HERO) || defined(SURF_LENS) || defined(SURF_WIRE)\nvSurfAxis = normalize(normalMatrix * vec3(0., 1., 0.));\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${metalPart ? 'uniform float uHeat;\n' : ''}${GLSL_FRAGMENT}${traces ? '\nuniform vec2 uGreatPart;' : ''}${northCopper ? '\nuniform bool uPaleBronze;' : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${metal}${northernFitting ? 'metalnessFactor *= 1. - .31 * scatterFace' + (inlay ? ' * (1. - .48 * iSkin);' : ';') : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${relief}`)
      .replace('#include <tonemapping_fragment>', `#include <tonemapping_fragment>\n${metalPart ? HOT_METAL : ''}`)
      // Dried, grimed leather, cord and wood lose their sheen: the room's cool reflection on them fades with age,
      // so an old grip goes black-brown rather than blue-grey.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${organic ? 'reflectedLight.indirectSpecular *= mix(1.0, 0.3, max(aPatina, aRust) * (1.0 - 0.6 * vSurfEdge * (1.0 - aRust)));' : ''}${recipe.wrap === 'cord' ? CORD_RIM : ''}
      ${eg && recipe.falchion ? falchionGlass : ''}
      ${k === 'wood' ? HORN_GLOSS + `
        if (vSurfRecess < -1.5) {
          reflectedLight.indirectSpecular *= .34;
          reflectedLight.directSpecular *= .51;
        }` : ''}
      #if defined(SURF_WRAP) && SURF_WRAP == 1
        if (uLongGrip) {
          reflectedLight.indirectSpecular *= .39 + .25 * compressed;
          reflectedLight.directSpecular *= .55 + .17 * compressed;
        }
      #endif
      #ifdef SURF_HIDE
        reflectedLight.indirectSpecular *= 1. - hide * (.68 + .125 * hand);
        reflectedLight.directSpecular *= 1. - hide * .56;
      #endif
      #if defined(SURF_FITTED) && !defined(SURF_HIDE)
        ${organic ? recipe.great ? `
        float wax = mix(.36, .51, hand) + .21 * vWire.w;
        reflectedLight.indirectSpecular *= wax;
        reflectedLight.directSpecular *= wax;` : `
        ${recipe.falchion ? `if (uFalchion > 1.5) {
          reflectedLight.indirectSpecular *= vec3(.38, .31, .23);
          reflectedLight.directSpecular *= vec3(.40, .32, .23);
        } else reflectedLight.indirectSpecular *= uFalchion < .5 ? .78 : .46;` : ''}
        if (uBastardType || uEstoc > .5) {
          // Oiled hide takes a warm polish. Its fibres screen the window
          // reflection most strongly when looking along the grip.
          float facing = clamp(dot(nonPerturbedNormal, normalize(vViewPosition)), 0., 1.);
          float gloss = mix(.26, .60, smoothstep(.18, .89, facing)) * (.76 + .42 * hand);
          if (uBlued) gloss *= 1.48;
          vec3 wax = mix(vec3(1.), vec3(1., .76, .58), uHiltB.z) * gloss;
          reflectedLight.indirectSpecular *= wax;
          reflectedLight.directSpecular *= wax;
        }` : ''}
      #endif
      #ifdef SURF_BAKED
        ${northernFitting ? northernLight : ''}
        if (uEstoc > .5) {
          float glancing = smoothstep(.025, .48, abs(dot(nonPerturbedNormal, normalize(vViewPosition))));
          reflectedLight.indirectSpecular *= .31 + .69 * glancing;
          reflectedLight.directSpecular *= .47 + .53 * glancing;
        }
        reflectedLight.indirectSpecular *= 1.0 - 0.59 * cavity;
        reflectedLight.indirectDiffuse *= 1.0 - 0.59 * cavity;
        reflectedLight.directSpecular *= 1.0 - 0.36 * cavity;
        reflectedLight.directDiffuse *= 1.0 - 0.36 * cavity;
      #endif
      #if defined(SURF_HERO) || defined(SURF_LENS)
        // The narrow seats block the room's reflection before they block the key light.
        #ifdef SURF_BLADE
          #ifdef SURF_FALCHION
            float contact = .87 * (1. - smoothstep(-.0058, .009, station));
          #elif defined(SURF_LENS)
            float contact = 1.0 - smoothstep(0.00045, 0.0034, station);
          #else
            float contact = 1.0 - smoothstep(0.0009, 0.0075, vSurfPos.y + 0.5 * uFinLen);
          #endif
        #else
          float contact = vSurfRecess * (1. - .61 * vSurfZone.y);
          #ifdef SURF_WRAP
            contact = max(uLongsword || uBastardType ? 0. : contact, 0.81 * gGroove);
          #endif
        #endif
        #ifdef SURF_BLADE
          // Roll off the brightest reflection without flattening the darker face.
          vec3 spec = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
          float peak = max(spec.r, max(spec.g, spec.b));
          #ifdef SURF_SWISS
            float excess = max(0., peak - mix(.32, .62, vSurfRecess) + .11 * vSurfEdge);
            float knee = 3.65 + 1.07 * fCloud + 3.25 * bloom - 1.69 * fGrind + 1.09 * pressure;
          #elif defined(SURF_LENS)
            float excess = max(0.0, peak - mix(1.12, 0.53, vSurfEdge));
            float knee = 0.55 + vSurfEdge * (0.65 + 0.72 * vSurfZone.y + 0.31 * fCloud);
          #else
            float excess = max(0.0, peak - mix(1.16, .64, vSurfRecess));
            float knee = .60 + .86 * vSurfRecess;
            if (uEstocType) {
              excess = max(0., peak - .48);
              knee = 2.45;
            }
            if (uGreat) {
              // Keep the lengthwise grain in the brightest reflection.
              excess = max(0., peak - .28 - .19 * vSurfEdge);
              knee = 3.98 - .65 * vSurfEdge;
              contact = max(contact, .72 * (1. - smoothstep(.001, .013, fp.x + .5 * uFinLen)));
            }
            #ifdef SURF_HERO
              if (uFineGrind) {
                float t = vSurfZone.y;
                float sweep = .5 + .5 * sin(10.3 * t + 2.6 * vSurfZone.x);
                float wall = smoothstep(.014, .31, vSurfRecess);
                float shade = smoothstep(-.105, .135, vSurfNormal.x * sign(vSurfNormal.z));
                float ceiling = .21 + .51 * sweep + .03 * fCloud;
                ceiling = mix(ceiling, mix(.59, .079, shade), wall);
                float flash = .5 + .5 * sin(16.4 * t + 3.9 * vSurfZone.x + .24 * fCloud);
                // A narrow secondary bevel rolls into the edge. The light
                // from the windows spreads across its last fraction of a mm.
                float lip = smoothstep(.947, .989, abs(vSurfZone.x));
                float burnish = lip * (.24 + 1.63 * flash) * (1. - .8 * aPatina);
                reflectedLight.indirectSpecular *= 1. + burnish;
                reflectedLight.directSpecular *= 1. + burnish;
                peak *= 1. + burnish;
                excess = max(0., peak - mix(ceiling, .29 + .72 * flash, lip));
                knee = mix(2.32 - 1.13 * sweep + .67 * t, 1.72 + 6.4 * shade, wall);
                knee = mix(knee, 2.71 - 1.67 * flash, lip) * (1. + .37 * fFacet - .06 * fGrind);
                #ifdef USE_CLEARCOAT
                  float coat = (.39 + .25 * sweep) * (1. - .72 * wall) * (1. - .64 * vSurfEdge);
                  clearcoatSpecularIndirect *= coat;
                  clearcoatSpecularDirect *= coat;
                #endif
              } else if (uLongGrind) {
                float t = vSurfZone.y;
                float sweep = .5 + .5 * sin(8.7 * t + 2.8 * vSurfZone.x);
                float wall = smoothstep(.012, .285, vSurfRecess);
                float shade = smoothstep(-.145, .145, vSurfNormal.x * sign(vSurfNormal.z));
                // The lips screen the hot reflection from the sheltered
                // wall. Both die away with the depth of the grind.
                float ceiling = .102 + .244 * sweep * (1. - .58 * t) + .035 * fCloud;
                ceiling = mix(ceiling, mix(.193, .034, shade), wall);
                excess = max(0., peak - mix(ceiling, .122 + .053 * fCloud, vSurfEdge));
                knee = mix(5.35 - 2.09 * sweep + 2.74 * t, 7.4 + 8.2 * shade, wall);
                knee = mix(knee, 6.8 + 1.1 * fCloud, vSurfEdge) * (1. + .37 * fFacet - .17 * fGrind);
                #ifdef USE_CLEARCOAT
                  float coat = (.21 + .15 * sweep) * (1. - .74 * wall) * (1. - .74 * vSurfEdge);
                  clearcoatSpecularIndirect *= coat;
                  clearcoatSpecularDirect *= coat;
                #endif
              }
            #endif
          #endif
          float rolloff = (peak - excess + excess / (1.0 + knee * excess)) / max(peak, 0.00001);
          ${BLADE_REFLECTION}
          // At grazing angles the near shoulder screens reflections in the hollow.
          float view = dot(nonPerturbedNormal, normalize(vViewPosition));
          #if defined(SURF_VIKING) || defined(SURF_HERO) || defined(SURF_SWISS)
            // The reflection crosses the lip and the thin land within a pixel.
            // Ease it out continuously across the whole section as it turns away.
            float screened = 1.0 - smoothstep(0.03, 0.25, view);
          #else
            float screened = smoothstep(0.0, 0.14, vSurfRecess) * (1.0 - smoothstep(0.03, 0.24, view));
          #endif
          #ifdef SURF_SWISS
            // The broad satin faces lose some reflected light between the grind marks.
            rolloff *= .91 + .068 * fGrind + .072 * vSurfEdge - .105 * bloom - .093 * scuff;
          #endif
          ${recipe.falchion ? falchionLight : ''}
          if (uEstocType) rolloff *= (1. - .56 * vSurfRecess) * (1. - .18 * fFacet);
          ${recipe.arming && recipe.pattern ? `
          // The ground channel diffuses the coloured reflection of the forge.
          float wall = 1. - smoothstep(1.15, 1.72, abs(across / uFinE.z));
          float grey = dot(reflectedLight.indirectSpecular, vec3(.25, .65, .10));
          reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(grey), .94 * wall);
          rolloff *= 1. + .112 * fPat;` : ''}
          #ifdef SURF_HERO
            if (uLongsword) {
              // The stone still reads through the bright window reflection.
              float finish = 1. + finKeep * (.32 * file + .2 * scuff + .05 * vSurfEdge);
              if (uTypeXX) finish = 1. + finKeep * .2 * scuff;
              rolloff *= uTypeXX ? finish : finish / (1. + .34 * max(0., peak * rolloff - .46));
              #ifdef USE_CLEARCOAT
                clearcoatSpecularIndirect *= finish;
                clearcoatSpecularDirect *= finish;
              #endif
            }
          #endif
          if (uGreat) {
            float hair = smoothstep(.56, .89, texture2D(uSurfMap, fp / vec2(.147,.044)).r);
            rolloff *= (.94 + .128 * fGrind - .093 * hair + .14 * vSurfEdge) * (1. - .06 * vSurfRecess);
            #ifdef USE_CLEARCOAT
              clearcoatSpecularIndirect *= .31;
              clearcoatSpecularDirect *= .31;
            #endif
          }
          rolloff *= mix(1.0, 0.04 / (0.04 + peak), screened);
          reflectedLight.indirectSpecular *= rolloff;
          reflectedLight.directSpecular *= rolloff;
        #endif
        reflectedLight.indirectSpecular *= 1.0 - 0.75 * contact;
        reflectedLight.indirectDiffuse *= 1.0 - 0.75 * contact;
        reflectedLight.directSpecular *= 1.0 - 0.45 * contact;
        reflectedLight.directDiffuse *= 1.0 - 0.45 * contact;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= 1.0 - 0.75 * contact;
        #endif
        #endif
        ${hiltMetal && baked ? OXIDE_REFLECTION : ''}${traces ? greatBounce : ''}`);
    if (lens) {
      // On a nearly edge-on wall the pixel centre can be outside the triangle.
      // Interpolate the section and its normal at a covered sample instead.
      for (const stage of ['vertex', 'fragment'] as const) {
        const key = `${stage}Shader` as const;
        const chunk = `normal_pars_${stage}` as const;
        shader[key] = shader[key]
          .replace(`#include <${chunk}>`, THREE.ShaderChunk[chunk].replace('varying vec3 vNormal', 'centroid varying vec3 vNormal'))
          .replaceAll('varying vec3 vSurf', 'centroid varying vec3 vSurf')
          .replace('varying float vSurfRecess', 'centroid varying float vSurfRecess');
      }
    }
  };
}

const cache = new Map<string, ReturnType<typeof compile>>();
const shaderFor = (key: string, recipe: Recipe) => {
  if (!cache.has(key)) cache.set(key, compile(recipe));
  return cache.get(key)!;
};

// Dev self-check: record every program key warmed by warmPrograms.ts and warn once if a live part ever asks
// for an unwarmed surface shader variant (which would otherwise compile on the main thread during a click).
let warmedKeys: Set<string> | null = null;
const warnedUnwarmed = new Set<string>();
export function markWarmedPrograms(keys: string[]) {
  if (import.meta.env.DEV) warmedKeys = new Set(keys);
}

/** Stable per-material fitting uniform bag so switching fittings within the same shader program never remounts the material. */
export function fittingUniforms() {
  return {
    uRelief: { value: null as THREE.Texture | null },
    uGreatPart: { value: new THREE.Vector2() },
    uHandStock: { value: 0 },
    uNorse: { value: 0 },
    uFalchion: { value: 0 },
    uTurned: { value: false },
    uChased: { value: false },
    uRaised: { value: false },
    uBlued: { value: false },
    uBow: { value: false },
    uFishtail: { value: false },
    uBandedWheel: { value: false },
    uImperialBar: { value: false },
    uEarly: { value: 0 },
    uEstocFileStart: { value: -1 },
    uEstoc: { value: 0 },
    uEstocBurnish: { value: false },
  };
}
export type FittingUniforms = ReturnType<typeof fittingUniforms>;

export type FittingUniformOpts = {
  fitting?: Fitting;
  barSpan?: number;
  wearId?: string;
  bastard?: boolean;
  great?: boolean;
  falchion?: boolean;
  north?: boolean;
  shapedBar?: boolean;
};

/** Updates a material's fitting uniforms in place (call from useLayoutEffect). */
export function setFittingUniforms(
  bag: FittingUniforms,
  kind: Recipe['kind'],
  opts: FittingUniformOpts,
  engrave?: EngraveUniforms,
) {
  const part = opts.fitting;
  if (!part) return;
  const great = opts.great || !opts.bastard && isGreatFitting(part);
  const falchion = opts.falchion || isFalchionFitting(part);
  const north = !!opts.north;
  bag.uRelief.value = tooling[part].value;
  if (great && (kind === 'iron' || kind === 'copper')) {
    const block = opts.wearId === 'roundCross' && (isEstocFitting(part) || part === 'quatrefoilBar');
    const role = part === 'bow' ? 1 : block ? -2 : engrave && !engrave.uCap.value ? -1 : 0;
    bag.uGreatPart.value.set(markSeed(part + (opts.wearId ?? '')), role);
  }
  const late = part.startsWith('long') || part === 'castillonTail' || part === 'milaneseTail' || part === 'castillonBar' || part === 'milaneseBar';
  if (opts.bastard) {
    bag.uHandStock.value = great || isEstocFitting(part) || part === 'quatrefoilBar' || part === 'longSpiral'
      || part === 'nutCap' || part === 'threeCap' || part === 'fiveCap' || part === 'stopperCap' || part === 'ornateCap'
      ? engrave?.uCap.value ? 2 : 1 : 0;
  } else {
    bag.uHandStock.value = 0;
  }
  bag.uNorse.value = north ? northernMark(part) : 0;
  if (falchion) {
    const flower = opts.wearId?.endsWith('-quatrefoil');
    const role = part === 'ash' ? opts.wearId === 'timber' ? 3 : 2 : part === 'scales' ? 0
      : part === 'cylinder' ? 3 : part === 'nagel' ? 4 : opts.wearId?.startsWith('roundCross') ? flower ? 7 : 6 : flower ? 5 : 1;
    bag.uFalchion.value = role;
    bag.uHandStock.value = isFalchionFitting(part) ? 0 : engrave?.uCap.value ? 2 : 1;
  } else {
    bag.uFalchion.value = 0;
  }
  bag.uTurned.value = part === 'raisedCap' || part === 'ornateCap' || falchion && part === 'estocWheel' || (!!opts.bastard || falchion) && part === 'estocDisc';
  bag.uChased.value = part === 'hookedCap' || part === 'hookedCross' || part === 'hookedGrip';
  bag.uRaised.value = toolingIsPlain(part);
  bag.uBlued.value = part === 'bluedCap' || part === 'bluedCross' || part === 'bluedGrip';
  bag.uBow.value = part === 'bowBlank';
  bag.uFishtail.value = part === 'fishtail';
  bag.uBandedWheel.value = part === 'ornate';
  bag.uImperialBar.value = part === 'imperialBar';
  bag.uEarly.value = part === 'castillonTail' ? -2 : part === 'castillonBar' || part === 'milaneseTail' ? -.75 : late ? -1 : opts.barSpan ?? EARLY_SPAN[part] ?? 0;
  bag.uEstocFileStart.value = ['tail', 'three', 'five', 'nut'].includes(part) ? 0
    : ['estocWheel', 'estocDisc', 'estocOrnate'].includes(part) ? .018 : -1;
  bag.uEstoc.value = ['plain', 'knob', 'finial', 'flared', 'hooked', 'quatrefoil'].includes(part) ? 2 : +isEstocFitting(part);
  bag.uEstocBurnish.value = part === 'plain' || part === 'hooked'
    ? (opts.shapedBar ?? ESTOC_SHAPED_BAR.value)
    : ['knob', 'finial', 'flared', 'quatrefoil', 'tail', 'three', 'five', 'estocPyramid', 'estocDisc'].includes(part);
}

/** Props for a material that should carry surface detail (the age comes from the shared AGE uniform). */
// `engrave`: this material's own engraving uniforms (engraveUniforms), for the guard's bar or a pommel's face; they
// share the plain fitting's program. `inlay`: Viking wire inlay on this part; the pattern itself is a uniform
// (setSurfaceFinish), never part of the program. `fittingBag`: optional mutable fitting uniforms so switching fittings
// within the same shader program never remounts the material.
export function surface(
  kind: Recipe['kind'],
  engrave?: EngraveUniforms,
  inlay?: Recipe['inlay'],
  opts: Pick<Recipe, 'pattern' | 'quiet' | 'wrap' | 'hero' | 'fitting' | 'barSpan' | 'arming' | 'swiss' | 'viking' | 'estoc' | 'bastard' | 'great' | 'falchion' | 'north'> & { wearId?: string; fittingBag?: FittingUniforms } = {},
) {
  const estoc = opts.estoc || !opts.falchion && !opts.bastard && !opts.great && !opts.north && !!opts.fitting && isEstocFitting(opts.fitting);
  const great = opts.great || !opts.bastard && !!opts.fitting && isGreatFitting(opts.fitting);
  const falchion = opts.falchion || !!opts.fitting && isFalchionFitting(opts.fitting);
  // The Viking Sword's built stand-ins and its plain leather strip take the common programs.
  const north = !!inlay || !!opts.north && (!!opts.fitting || kind === 'wood' || opts.wrap === 'cord' || opts.wrap === 'wire');
  const key = `surf-${kind}${inlay ? `-inlay-${inlay}` : ''}${opts.pattern ? '-pattern' : ''}${opts.quiet ? '-quiet' : ''}${opts.wrap ? `-wrap-${opts.wrap}` : ''}${opts.hero ? '-hero' : ''}${opts.swiss ? '-swiss' : opts.arming ? '-arming' : opts.viking ? '-viking' : ''}${isNorse(opts.fitting, north) ? '-norse' : opts.fitting ? '-fitted' : ''}${estoc ? '-estoc' : opts.bastard ? great ? '-great-stock' : '-bastard' : great ? '-great' : falchion ? '-falchion' : north ? '-north' : ''}`;
  if (import.meta.env.DEV && warmedKeys && !warmedKeys.has(key) && !warnedUnwarmed.has(key)) {
    warnedUnwarmed.add(key);
    console.warn(`warmPrograms: shader variant not pre-warmed: ${key}`);
  }
  const base = shaderFor(key, { mapping: kind === 'blade' ? 'blade' : 'triplanar', kind, inlay, ...opts, estoc, great, falchion, north });
  const bag = opts.fittingBag;
  const onBeforeCompile = engrave || opts.fitting ? function (this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms) {
    base(shader, this);
    if (engrave) Object.assign(shader.uniforms, engrave);
    if (opts.fitting) {
      if (bag) {
        Object.assign(shader.uniforms, bag);
        return;
      }
      const fallback = fittingUniforms();
      setFittingUniforms(fallback, kind, { ...opts, great, falchion, north }, engrave);
      fallback.uRelief = tooling[opts.fitting];
      if (opts.fitting === 'plain' || opts.fitting === 'hooked') fallback.uEstocBurnish = ESTOC_SHAPED_BAR;
      Object.assign(shader.uniforms, fallback);
    }
  } : function (this: THREE.Material, shader: THREE.WebGLProgramParametersWithUniforms) { base(shader, this); };
  return { key, props: { onBeforeCompile, customProgramCacheKey: () => key } };
}
