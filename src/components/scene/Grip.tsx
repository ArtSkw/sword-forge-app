import { estocGrip } from './estocGrip';
import { estocGrips } from '../../lib/estoc';
import { hornGrip } from './longsword';
import { greatCore, shapeBinding } from './greatGrip';
import { dressBinding } from './vikingFittings';
import { vikingGrip } from './vikingGrip';
import { shaveTimber } from './falchionBar';
import { GREAT_GRIP, type GreatGrip } from '../../lib/greatsword';
import { BASTARD_BINDING } from '../../lib/bastardHilt';
import * as THREE from 'three';
import { useLayoutEffect, useMemo } from 'react';
import type { ArchetypeKey, GripMaterial, GripShape } from '../../store/configStore';
import { getGripDetailRecipe } from '../../presets/archetypeDetails';
import { GRIP_MOULDING, GRIP_MOULDING_T, GRIP_RADIUS_BOT, GRIP_RADIUS_TOP, SEAM, SEAM_ANGLE, SEAM_STITCH, WRAPS, shapeAt } from './gripForm';
import { fittingUniforms, setFittingUniforms, surface } from './surface';
import { woodTexture } from './gripTextures';
import { LOW_TIER } from '../../lib/tier';
import { useCachedGeometry } from './geoCache';

// The grip, built as one solid whose surface is the wrap itself, so each material reads by its shape:
// - wood: two halves around the tang, planed and oiled (grain texture, a fine seam on each edge);
// - leather: a strip wound in a spiral, each turn overlapping the last (a stepped edge running round);
// - cord: tight turns of cord, every turn a rounded ridge;
// - wire: twisted wire in tight turns, in the fittings' metal or silver on a gilt arming sword.
// The profile (straight, swelling, waisted or two-stage) is shared by all of them.

export const GRIP_FLATTEN = 0.86;
const ROWS_PER_TURN = LOW_TIER ? 4 : 6, STRIP_ROWS = LOW_TIER ? 14 : 24;

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

function gripGeometry(len: number, rBot: number, rTop: number, material: GripMaterial, shape: GripShape, archetype: ArchetypeKey, narrowSeat: boolean, silver: boolean, slenderCore: boolean, smallNeck: boolean, roundSeat: boolean, slimNeck = false, wheelSeat = false, tailSeat = false, raised = false, straightFoot = false): THREE.BufferGeometry {
  const w = WRAPS[material];
  const arming = archetype === 'armingSword';
  const hero = (archetype === 'longsword' || archetype === 'bastardSword' || arming) && material === 'cord';
  // Only a fitted cap takes the slender silver core. The ferrule and wheel take the regular oval.
  const slender = slenderCore && narrowSeat;
  // On the long bindings keep the axial detail of each turn and sample the oval more sparsely.
  const longWire = (archetype === 'longsword' || archetype === 'bastardSword') && material === 'wire';
  const half = archetype === 'bastardSword';
  const long = archetype === 'longsword' || half;
  const fitted = long && (narrowSeat || roundSeat);
  const wound = long && hero;
  const lightCord = half && wound && LOW_TIER;
  const drawn = long && longWire;
  const hideWrap = long && material === 'leather';
  const timber = long && material === 'wood';
  const plainWire = arming && material === 'wire' && !silver;
  const around = arming && hero ? (LOW_TIER ? 36 : 52) : arming && !silver ? (LOW_TIER ? 44 : 76) : silver ? (LOW_TIER ? 44 : 80)
    : lightCord ? 24 : hero ? (LOW_TIER ? 20 : 26) : drawn ? 22 : long ? (LOW_TIER ? 40 : 56) : LOW_TIER || longWire ? 72 : 112;
  const density = w.kind === 'strip' ? STRIP_ROWS : LOW_TIER ? ROWS_PER_TURN : hero ? 8 : longWire ? 5 : ROWS_PER_TURN;
  // Two extra turns stand proud of the close silver winding. Sample their shoulders
  // explicitly. The individual twisted strands are resolved at screen scale.
  const turns = silver ? [len * .665, len - .0025] : [];
  const stations: number[] = [];
  if (silver) {
    const steps = LOW_TIER ? 45 : 85;
    for (let i = 0; i <= steps; i++) {
      const h = len * i / steps;
      if (turns.every(at => Math.abs(h - at) > .00155)) stations.push(h);
    }
    for (const at of turns) for (const d of [-1.5, -1.28, -1.09, -.9, -.68, -.35, 0, .35, .68, .9, 1.09, 1.28, 1.5]) stations.push(at + d / 1000);
    stations.sort((a, b) => a - b);
  }
  // Two level turns bind the long winding. Measure from the visible end,
  // allowing for how far the core enters each socket or rolled collar.
  const foot = raised ? .0039 : narrowSeat ? (wheelSeat ? .0022 : .0016) : .004875;
  const head = half ? .00115 : roundSeat ? .00162 : .004875;
  const radius = .00124;
  // The light core follows the swell and the two binding turns.
  // Its UVs carry the full helix for the filtered cord relief.
  const span = len - foot - head - 4 * radius;
  const cords = wound ? Math.max(1, Math.min(115, Math.round(span / w.pitch))) : 0;
  if (wound) {
    const count = lightCord ? 30 : cords * 4;
    stations.push(0);
    for (const k of [0, .08, .24, .52, 1, 1.48, 1.76, 1.92]) stations.push(foot + radius * k);
    for (let i = 0; i <= count; i++) stations.push(foot + 2 * radius + span * i / count);
    for (const k of [1.92, 1.76, 1.48, 1, .52, .24, .08, 0]) stations.push(len - head - radius * k);
    stations.push(len);
  }
  const turnsRows = silver || wound ? stations.length - 1 : arming ? (hero ? Math.min(232, Math.ceil(len / w.pitch * 4.25)) : LOW_TIER ? 64 : 120)
    : Math.max(140, Math.ceil(w.pitch ? (len / w.pitch) * density : 140));
  // Register the wire with its 1.3 mm pitch, keeping the winding
  // round at the mouth even on the longest two-handed grips.
  const rows = drawn ? Math.min(566, Math.ceil(3 * len / w.pitch)) : long && !wound ? Math.min(turnsRows, 220) : turnsRows;
  // A dense wrap is a few hundred thousand vertices, rebuilt on every grip choice: typed arrays filled in place, and
  // whatever depends only on the column (the angle round the grip) or only on the row computed once.
  const closed = (arming && !silver) || wound || drawn || timber || hideWrap;
  const cols = around + 1, sideCount = (rows + 1) * cols, count = sideCount + (closed ? 2 * cols : 0);
  const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2), crown = new Float32Array(count);
  const recess = hero || arming || hideWrap || timber ? new Float32Array(count) : null;
  const indices = (rows + (closed ? 1 : 0)) * around * 6;
  const index = count > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const cosA = new Float64Array(cols), sinA = new Float64Array(cols), bead = new Float64Array(cols), seamAng = new Float64Array(cols), woodSeam = new Float64Array(cols);
  for (let j = 0; j <= around; j++) {
    const a = (j / around) * Math.PI * 2;
    cosA[j] = Math.cos(a); sinA[j] = Math.sin(a);
    bead[j] = 0.5 + 0.5 * Math.cos(a * (LOW_TIER ? 18 : 28));   // the wire's twist of the strands, a whole number per turn (no seam)
    seamAng[j] = Math.atan2(Math.sin(a - SEAM_ANGLE), Math.cos(a - SEAM_ANGLE));   // angle from the leather's seam
    woodSeam[j] = Math.exp(-((Math.cos(a) - 1) ** 2) / 0.0004) + Math.exp(-((Math.cos(a) + 1) ** 2) / 0.0004);
  }
  // The shape's crowns (the swell, the waist's rims, the stages and the moulding), 0–1 by how far the profile stands
  // above its lowest point: where an old grip is burnished by the hand (surface.ts reads it as surfEdge).
  const prof = (t: number) => shapeAt(shape, t) + (shape === 'twoStage' ? (GRIP_MOULDING.height / rBot) * Math.exp(-((((t - GRIP_MOULDING_T) * len) / GRIP_MOULDING.width) ** 2)) : 0);
  let pMin = Infinity, pMax = -Infinity;
  for (let i = 0; i <= 200; i++) { const v = prof(i / 200); pMin = Math.min(pMin, v); pMax = Math.max(pMax, v); }
  let p = 0;
  for (let i = 0; i <= rows; i++) {
    let t = silver || wound ? stations[i] / len : i / rows;
    if (hideWrap) {
      // Allocate sixteen stations to the first eight millimetres at each end.
      const row = Math.min(i, rows - i);
      const h = row < 16 ? .008 * row / 16 : .008 + (len - .016) * (row - 16) / (rows - 32);
      t = i <= rows / 2 ? h / len : 1 - h / len;
    }
    const y = -len / 2 + t * len;
    let base = (rBot + (rTop - rBot) * t) * shapeAt(shape, t);
    if (half) {
      // The Met binding has a low central swell over the two wood scales.
      const h = 208 * t;
      if (raised) base = .001 * (10.16 + 3.06 * smooth(0, 100, h) + 1.55 * Math.exp(-(((h - 101) / 14) ** 2))
        - 1.46 * smooth(114, 185, h) + .81 * smooth(183, 204, h));
      else {
        base = .0135 * shapeAt(shape, t);
        const heel = wheelSeat ? .00855 : slimNeck ? .0089 : .0099;
        if (narrowSeat) base = THREE.MathUtils.lerp(heel, base, straightFoot ? smooth(.09, .49, t) : smooth(0, .19, t));
        if (roundSeat) base = THREE.MathUtils.lerp(base, .01335, smooth(.81, 1, t));
      }
    }
    if (slender) {
      // The wooden core has a slender neck and a long swell towards the guard.
      base = (.0091 + .0044 * smooth(.02, .93, t)) * (shape === 'swell' ? 1 + .036 * Math.sin(Math.PI * t) : shapeAt(shape, t));
    }
    // The wrap fades out over the last 3 mm at each end, under the ferrules, and at a two-stage moulding.
    let wrapOn = smooth(0, 0.003, t * len) * smooth(0, 0.003, (1 - t) * len);
    if (shape === 'twoStage') {
      const d = Math.abs(t - GRIP_MOULDING_T) * len;
      base += GRIP_MOULDING.height * (fitted && !hero ? .66 : 1) * Math.exp(-((d / GRIP_MOULDING.width) ** 2));
      wrapOn *= smooth(0.0035, 0.007, d);
    }
    const end = Math.min(t, 1 - t) * len;
    let binding = 0, tarnish = 0;
    if (silver) {
      const d = Math.min(...turns.map(at => Math.abs(t * len - at))) * 1000;
      binding = d;
      tarnish = Math.max(1 - smooth(.001, .019, end), .85 * (1 - smooth(1, 5, d)));
      base += .00069 * (1 - smooth(0, 1.28, d));
      wrapOn = 0;
    }
    if (wound) {
      const distance = Math.min(t * len - foot, (1 - t) * len - head);
      const d = Math.abs(distance - radius) / radius;
      binding = Math.abs(distance - radius) * 1000;
      // A low oval binding, a compressed valley and the first free turn.
      base += .00096 * Math.sqrt(Math.max(0, 1 - d * d))
        - .00032 * (1 - smooth(-.0004, .00048, distance));
      wrapOn *= smooth(1.95 * radius, 2.48 * radius, distance);
      if (shape === 'swell' && narrowSeat && !tailSeat) base *= 1 - .124 * (1 - smooth(.04, .64, t));
    }
    if (hideWrap) {
      // Return the hide into the socket. A compressed roll sits just outside
      // the metal, with the spiral and the stitched seam tucked underneath.
      const d = Math.min(t * len - foot, (1 - t) * len - head);
      base += .00053 * Math.exp(-(((d - .001) / .00094) ** 2))
        - .00094 * (1 - smooth(-.00175, .00052, d));
      wrapOn *= smooth(.001, .0036, d);
      binding = 1 - smooth(-.0004, .0014, d);
    }
    if (plainWire) wrapOn = 0;
    if (arming && !silver && material !== 'leather') {
      // Round the core into its sockets. A last level turn binds the cut end
      // of the helix, with the loose end tucked under the fitting.
      const distance = Math.min(t * len - .0047, (1 - t) * len - .0025);
      base -= .00094 * (1 - smooth(-.0029, .0006, distance));
      if (plainWire || hero) {
        const d = Math.abs(distance) * 1000;
        binding = plainWire && distance < 0 ? Math.min(.84, d) : d;
        base += (hero ? .00048 : .00035) * (1 - smooth(.15, 1.24, d));
        wrapOn *= smooth(.0009, .002, distance);
      }
    }
    // The core runs into the narrow neck of the fitted pommel.
    if (narrowSeat && archetype === 'estoc') base *= .693 + .307 * smooth(0, .034, t * len);
    if (narrowSeat && archetype === 'longsword') {
      const neck = slimNeck ? .642 : .75;
      base *= tailSeat ? .665 + .335 * smooth(0, 1 / 3, t) : neck + (1 - neck) * smooth(0, .036, t * len);
    }
    if (!slender && narrowSeat && arming) {
      const taper = smallNeck ? .35 : .21;
      base *= 1 - taper * (1 - smooth(0, .028, t * len));
    }
    // The shallow rolled rim takes a flatter binding than the middle of the grip.
    const flatten = half ? raised ? .768 : .76 - .12 * smooth(.84, 1, t) - (wheelSeat ? .16 * (1 - (straightFoot ? smooth(.09, .49, t) : smooth(0, .18, t))) : 0)
      : wheelSeat && t * len < .025 ? .625 + .235 * smooth(0, .025, t * len)
      : roundSeat ? .51 + .35 * smooth(0, .029, (1 - t) * len)
      : slender ? .74 : GRIP_FLATTEN;
    const rowCrown = pMax - pMin > 0.01 ? ((prof(t) - pMin) / (pMax - pMin)) ** 1.5 : 0;
    // Keep the full turns registered between the two level bindings.
    const tension = cords ? .064 * Math.sin(537 * y) + .038 * Math.sin(873 * y + .54) : 0;
    const lay = cords ? (t * len - foot - 2 * radius) * (w.pitch * cords / span) + tension * .00068 : hero ? y + .00036 * Math.sin(229 * y) + .00014 * Math.sin(537 * y)
      + .00012 * Math.sin(782 * y + .42) : hideWrap ? t * len : y;
    const stitch = 0.65 + 0.35 * Math.cos((y / SEAM_STITCH) * Math.PI * 2);
    for (let j = 0; j <= around; j++, p++) {
      const u = j / around;
      let r = base;
      // Move samples towards the bottom of the groove. Both UV charts
      // meet at exactly the same height, even between two tight turns.
      const shift = long && hero && !lightCord ? -.000115 * wrapOn * Math.sin(2 * Math.PI * (lay / w.pitch + u)) : 0;
      if (w.kind !== 'none' && wrapOn > 0) {
        // Phase along the helix: one full turn per pitch.
        const phase = (lay + shift) / w.pitch + u, f = phase - Math.floor(phase);
        if (w.kind === 'cord') {
          const crown = lightCord ? .78 : Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
          r += w.height * wrapOn * crown * (long ? 1.23 + tension : 1);
          if (arming && hero) r += wrapOn * crown * (.000075 * Math.cos(2 * Math.PI * (19 * u + .84 * f)) + .000091 * Math.sin(438 * y + 1.34));
        }
        if (w.kind === 'wire') r += w.height * wrapOn * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) * (0.72 + 0.28 * bead[j]);
        // Leather strip: thickest at its overlapping edge, then a rounded step down onto the next turn.
        if (w.kind === 'strip') {
          // The lip rolls down to the next lap at the seam in the grain map.
          const strip = long ? smooth(0, .9, f) * (1 - smooth(.884, 1, f))
            : f < .92 ? .35 + .65 * (f / .92) : 1 - smooth(.92, 1, f);
          r += (fitted ? .63 : 1) * w.height * wrapOn * strip;
        }
      }
      // Leather: the cover's stitched seam runs straight down the back (away from the default view): a ridge
      // 0.25 mm high and 1.2 mm wide, its stitches every 4 mm.
      if (material === 'leather' && wrapOn > 0) {
        const da = seamAng[j] * base;   // arc distance from the seam (m)
        r += SEAM.height * wrapOn * stitch * Math.exp(-((da / (SEAM.width / 2)) ** 2));
      }
      // Wood: a fine seam where the two halves meet, on each edge of the grip.
      if (material === 'wood') r -= 0.00018 * woodSeam[j];
      if ((arming || long) && material === 'wood') {
        // Follow the grain through the swelling of the two scales.
        r += .000125 * Math.sin(6.283185 * (5 * u + .18 * Math.sin(58 * y)));
        r -= .00023 * (1 - smooth(0, .0028, end));
      }
      positions[p * 3] = cosA[j] * r; positions[p * 3 + 1] = y + shift; positions[p * 3 + 2] = sinA[j] * r * flatten;
      uvs[p * 2] = arming && material === 'wood' ? u + .012 * Math.sin(54 * y + 6.283185 * u) * Math.sin(Math.PI * u) : u; uvs[p * 2 + 1] = hero ? lay + shift : t * len;
      if (timber) {
        // Follow the grain through the entire length of one pair of scales.
        uvs[p * 2] += (.017 * Math.sin(39 * y + 6.283185 * u) + .006 * Math.sin(96 * y)) * Math.sin(Math.PI * u);
        uvs[p * 2 + 1] = .087 * t;
      }
      if (recess) {
        if (arming) recess[p] = silver || plainWire ? binding : .82 * (1 - smooth(.002, material === 'wood' ? .019 : .008, end));
        else recess[p] = timber ? half ? -2 : -1 : binding;
      }
      crown[p] = silver ? tarnish : hero ? 1 - smooth(.65, 1.5, binding) : rowCrown;
    }
  }
  let k = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
  }
  // Close the core beneath each fitting, keeping the end grain off the side normals.
  if (closed) for (const end of [0, 1]) {
    const centre = sideCount + end * cols, row = end * rows * cols;
    positions[centre * 3 + 1] = positions[row * 3 + 1];
    for (let j = 0; j < around; j++) {
      const a = centre + 1 + j, b = centre + 1 + (j + 1) % around;
      for (let h = 0; h < 3; h++) positions[a * 3 + h] = positions[(row + j) * 3 + h];
      index[k++] = centre; index[k++] = end ? b : a; index[k++] = end ? a : b;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('surfEdge', new THREE.BufferAttribute(crown, 1));
  if (recess) geo.setAttribute('surfRecess', new THREE.BufferAttribute(recess, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  if (long) {
    geo.computeVertexNormals();
    if (!fitted && !wound && !drawn && !timber && !hideWrap) return geo;
    const normals = geo.getAttribute('normal'), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i <= rows; i++) {
      const j = i * cols;
      a.fromBufferAttribute(normals, j).add(b.fromBufferAttribute(normals, j + around)).normalize();
      normals.setXYZ(j, a.x, a.y, a.z);
      normals.setXYZ(j + around, a.x, a.y, a.z);
    }
  }
  return geo;
}

type GripProps = {
  ash?: boolean;
  shaved?: number;
  slimBar: boolean;
  footScale: number;
  capInset: number;
  smallNeck: boolean;
  slender: boolean;
  narrowSeat: boolean;
  roundSeat: boolean;
  rolled?: boolean;
  horn: boolean;
  slimNeck?: boolean;
  wheelSeat?: boolean;
  tailSeat?: boolean;
  straightFoot?: boolean;
  hide?: THREE.BufferGeometry;
  binding?: keyof typeof BASTARD_BINDING;
  raisedCord?: boolean;
  estocWrap?: keyof typeof estocGrips;
  greatGrip?: GreatGrip;
  archetype: ArchetypeKey;
  length: number;          // m
  shape: GripShape;
  material: GripMaterial;
  color: string;           // the dyed leather or cord, or the wood's tint
  roughness: number;
  metal: { silver: boolean; color: string; roughness: number; tone: 'iron' | 'copper' };
  position: [number, number, number];
};

export function Grip({ ash, shaved, hide, binding, raisedCord, estocWrap, greatGrip, roundSeat, rolled, horn, slimNeck, wheelSeat, tailSeat, straightFoot, slimBar, footScale, capInset, smallNeck, slender, narrowSeat, archetype, length, shape, material, color, roughness, metal, position }: GripProps) {
  const len = length;
  const recipe = getGripDetailRecipe(archetype);
  const rTop = recipe.coreRadiusTop ?? GRIP_RADIUS_TOP, rBot = recipe.coreRadiusBottom ?? GRIP_RADIUS_BOT;
  const arming = archetype === 'armingSword';
  const bastard = archetype === 'bastardSword', great = archetype === 'greatsword', north = archetype === 'vikingSword';
  const stock = great && narrowSeat && !hide && (material === 'leather' || material === 'wood');
  const core = estocWrap === 'core' && hide;
  const hero = (archetype === 'longsword' || bastard || arming || north || !!core) && material === 'cord';
  const { silver } = metal;
  const geoKey = `grip|${hide?.uuid ?? 'proc'}|${ash ? 1 : 0}|${shaved ?? ''}|${stock ? 1 : 0}|${core ? 1 : 0}|${horn ? 1 : 0}|${roundSeat ? 1 : 0}|${slimNeck ? 1 : 0}|${wheelSeat ? 1 : 0}|${tailSeat ? 1 : 0}|${straightFoot ? 1 : 0}|${raisedCord ? 1 : 0}|${len.toFixed(5)}|${rBot}|${rTop}|${material}|${shape}|${archetype}|${narrowSeat ? 1 : 0}|${silver ? 1 : 0}|${slender ? 1 : 0}|${slimBar ? 1 : 0}|${footScale}|${capInset}|${smallNeck ? 1 : 0}|${greatGrip ?? ''}|${rolled ? 1 : 0}`;
  const geo = useCachedGeometry(geoKey, () => {
    if (horn) return hornGrip(len, shape, narrowSeat, roundSeat, slimNeck);
    if (core) return estocGrip(core, len, material, shape);
    if (stock) return gripGeometry(len, rBot, rTop, material, shape, 'bastardSword', true, false, false, false, true, false, wheelSeat);
    if (great) return greatGrip && hide ? shapeBinding(hide, shape, greatGrip, !!wheelSeat) : greatCore(len, rBot, rTop, material, shape, narrowSeat, !!wheelSeat);
    if (north) return hide ? dressBinding(hide, roundSeat, footScale, rolled)
      : vikingGrip(len, rBot, rTop, material, shape, narrowSeat, roundSeat, GRIP_FLATTEN, footScale, capInset);
    if (hide && !slimBar && footScale === 1) return hide;
    const shaped = hide?.clone() ?? gripGeometry(len, rBot, rTop, material, shape, archetype, narrowSeat, silver, slender, smallNeck, roundSeat, slimNeck, wheelSeat, tailSeat, raisedCord, straightFoot);
    if (ash) {
      const p = shaped.attributes.position;
      const wire = new THREE.Float32BufferAttribute(new Float32Array(p.count * 4), 4);
      for (let i = 0; i < p.count; i++) wire.setY(i, .5 + p.getY(i) / len);
      shaped.setAttribute('_wire', wire);
      shaped.computeTangents();
      if (shaved) return shaveTimber(shaped, shaved);
    }
    if (archetype === 'longsword' || archetype === 'bastardSword') return shaped;
    if (slimBar || footScale < 1) {
      // The shallow bars take an oval tenon. Plane the last third of the core
      // down gradually, keeping the binding and the palm at full depth.
      const pos = shaped.getAttribute('position');
      const normal = shaped.getAttribute('normal'), tangent = shaped.getAttribute('tangent');
      const v = new THREE.Vector3();
      const height = hide ? .105 : len;
      const scale = hide ? .70 : silver ? .60 : .68;
      for (let i = 0; i < pos.count; i++) {
        const t = pos.getY(i) / height + .5;
        const foot = t < .32;
        if (foot ? footScale === 1 : !slimBar || t <= .63) continue;
        const z = pos.getZ(i), f = foot ? footScale + (1 - footScale) * smooth(0, .32, t) : 1 - (1 - scale) * smooth(.63, .99, t);
        pos.setZ(i, z * f);
        if (hide) {
          // z' = z f(y). Carry the authored tangent by the Jacobian and the normal by
          // its inverse transpose, keeping the two sides of the UV seam together.
          const u = foot ? Math.max(0, t / .32) : Math.min(1, (t - .63) / .36);
          const shear = z * (foot ? (1 - footScale) / .32 : (scale - 1) / .36) * 6 * u * (1 - u) / height;
          v.fromBufferAttribute(normal, i);
          v.z /= f;
          v.y -= shear * v.z;
          v.normalize();
          normal.setXYZ(i, v.x, v.y, v.z);
          v.fromBufferAttribute(tangent, i);
          v.z = f * v.z + shear * v.y;
          v.normalize();
          tangent.setXYZ(i, v.x, v.y, v.z);
        }
      }
    }
    if (!hide) {
      shaped.computeVertexNormals();
      if (arming && !silver) {
        const normals = shaped.getAttribute('normal'), uv = shaped.getAttribute('uv');
        const joined = new THREE.Vector3(), other = new THREE.Vector3();
        for (let i = 0, start = 0; i < uv.count; i++) {
          if (uv.getX(i) === 0) start = i;
          if (uv.getX(i) !== 1) continue;
          joined.fromBufferAttribute(normals, start).add(other.fromBufferAttribute(normals, i)).normalize();
          for (const j of [start, i]) normals.setXYZ(j, joined.x, joined.y, joined.z);
        }
      }
    }
    return shaped;
  }, hide);
  // Each wrap reads its helix from the grip's uv (u around, v along in metres): strip, cord or wire.
  const gripBag = useMemo(() => fittingUniforms(), []);
  const fitting = core && material !== 'leather' ? undefined : hide && (greatGrip ?? binding ?? estocWrap ?? (archetype === 'vikingSword' ? 'binding' : bastard ? 'waist' : 'grip'));
  const activeFitting = material === 'wood' ? (ash ? 'ash' : undefined) : material === 'wire' ? (fitting === 'sleeve' ? 'sleeve' : undefined) : fitting;
  useLayoutEffect(() => {
    setFittingUniforms(gripBag, material === 'wire' ? metal.tone : 'leather', {
      fitting: activeFitting,
      wearId: material === 'wood' && ash ? 'timber' : undefined,
      bastard: bastard || stock,
      north,
    });
  }, [gripBag, material, metal.tone, activeFitting, ash, bastard, stock, north]);
  const leather = surface('leather', undefined, undefined, { hero, fitting, estoc: !!core, bastard: bastard || stock, north, wrap: fitting ? undefined : material === 'cord' ? 'cord' : 'strip', fittingBag: gripBag });
  const wire = surface(metal.tone, undefined, undefined, fitting === 'sleeve' ? { fitting, fittingBag: gripBag } : { wrap: 'wire', estoc: !!core, bastard, great, north }), wood = ash
    ? surface('leather', undefined, undefined, { fitting: 'ash', wearId: 'timber', fittingBag: gripBag })
    : surface('wood', undefined, undefined, { estoc: !!core, bastard: bastard || great, north });
  return (
    <group position={position}>
      <mesh geometry={geo} scale={horn ? 1 : hide && !core ? [1, len / (greatGrip ? GREAT_GRIP[greatGrip] : binding ? BASTARD_BINDING[binding] : estocWrap ? estocGrips[estocWrap] : fitting === 'binding' ? 0.095 : fitting === 'waist' ? 0.21 : 0.105), 1] : [recipe.sectionX ?? 1, 1, 1]}>
        {material === 'wire' && <meshStandardMaterial key={wire.key} {...wire.props} color={silver ? '#bbb9b6' : metal.color} metalness={1} roughness={silver ? .39 : metal.roughness} />}
        {material === 'wood' && <meshStandardMaterial key={wood.key} {...wood.props} map={ash ? null : woodTexture()} color={core ? new THREE.Color(color).multiplyScalar(.42) : color} metalness={0} roughness={Math.max(0.38, roughness - 0.3)} />}
        {(material === 'leather' || material === 'cord') && <meshStandardMaterial key={leather.key} {...leather.props} color={color} metalness={0} roughness={roughness} />}
      </mesh>
    </group>
  );
}
