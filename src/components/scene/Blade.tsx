import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import type { SteelFinish } from '../../store/configStore';
import { sectionAtHilt, sectionCreases, takesFuller } from '../../presets/bladeSections';
import type { ProfilePoint } from '../../presets/bladeProfiles';
import { RICASSO, flameOffset, halfWidths, type BladeSpec } from '../../lib/bladeSpec';
import { greatStations, hookCentre, spurSection } from '../../lib/greatBlade';
import { surface } from './surface';
import { BLUNT, LENS_BEVEL, LONG_BEVEL, TIP_THICK_T, bladeHalfThickness, bladeSection, fullerBlend, hiltBlend, withHilt } from './bladeFace';
import { steelMaterial, updateSteel } from './steel';

// The blade is built ring by ring along its length from a cross-section perimeter (presets/bladeSections.ts)
// and the outline in lib/bladeSpec.ts. Ridges and edges keep hard normals, so each facet catches its own
// light; ricasso, parrying hooks and the leather wrap are added as separate meshes.


// Sections with a ridge down the middle, whose faces were each ground in their own pass.
const RIDGED = new Set(['diamond', 'hexagonal', 'hollow', 'square', 'triangular']);

const EDGE_NICK_POSITIONS = [0.23, 0.36, 0.51, 0.67, 0.82];
const SPINE_NICK_POSITIONS = [0.31, 0.58, 0.76];
// Nicks appear once the sword has been carried and deepen with age (share of the half-width, up to NICK_REACH: a nick is
// at most a couple of millimetres deep however broad the blade; as a share of a falchion's 8 cm belly they read as
// regular scallops along the edge).
const nickDepth = (age: number) => (age <= 1 / 3 ? 0 : age <= 2 / 3 ? (age - 1 / 3) * 3 * 0.026 : 0.026 + (age - 2 / 3) * 3 * 0.016);
const NICK_REACH = 0.03;
// How far to either side an estoc's facets run together where they are too thin for the screen (share of the half-width).
const BROAD = 0.2;

function edgeWear(t: number, side: 'edge' | 'spine', depth: number): number {
  if (depth <= 0 || t < 0.13 || t > 0.94) return 0;
  const positions = side === 'edge' ? EDGE_NICK_POSITIONS : SPINE_NICK_POSITIONS;
  const sideDepth = side === 'edge' ? depth : depth * 0.55;
  return positions.reduce((wear, center, index) => {
    const d = Math.abs(t - center) / (0.010 + index * 0.0015);
    return d >= 1 ? wear : wear + sideDepth * (0.5 + Math.cos(d * Math.PI) * 0.5);
  }, 0);
}


// The section tables have 28 points; curved faces would shade in bands. Each run between hard points is
// resampled with a Catmull-Rom curve that stops at the hard points, so faces round smoothly and ridges stay sharp.
function refine(per: ProfilePoint[], hard: Set<number>, steps = 4): { pts: ProfilePoint[]; crease: boolean[] } {
  const n = per.length, pts: ProfilePoint[] = [], crease: boolean[] = [];
  for (let j = 0; j < n; j++) {
    const p1 = per[j], p2 = per[(j + 1) % n];
    const p0 = hard.has(j) ? p1 : per[(j - 1 + n) % n], p3 = hard.has((j + 1) % n) ? p2 : per[(j + 2) % n];
    for (let k = 0; k < steps; k++) {
      const u = k / steps, u2 = u * u, u3 = u2 * u;
      const at = (i: 0 | 1) => 0.5 * (2 * p1[i] + (p2[i] - p0[i]) * u + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * u2 + (3 * p1[i] - p0[i] - 3 * p2[i] + p3[i]) * u3);
      pts.push([at(0), at(1)]);
      crease.push(k === 0 && hard.has(j));
    }
  }
  return { pts, crease };
}

// The falchion's broad wedge faces are flat planes: each mirrors one patch of the room evenly, so the face read as
// flat paint and its finish marks as blotches on it. They are shaded as a convex grind instead: across the face
// (from the edge bevel's line to the back's shoulder) the normals lean out toward the edge and toward the back, up to
// CROWN at either side, so the face catches a smooth highlight gradient. Shading only: the outline, the thickness and
// everything fitted to the blade (the cross, the écusson) stay as they are.
// The Conyers blade (a groove placed by measure) follows its description instead: "a slight hollow on both sides" between
// the groove and the edge (Hodges 1892), so there the lean is reversed (a shallow concave face) and the band from the
// groove to the back stays flat.
const CROWN = Math.tan(THREE.MathUtils.degToRad(8)), FACE_FROM = -0.88, FACE_TO = 0.975;
const crownLean = (x: number, hollowTo?: number) => {
  if (hollowTo !== undefined) return x > FACE_FROM && x < hollowTo ? -CROWN * (2 * (x - FACE_FROM) / (hollowTo - FACE_FROM) - 1) : 0;
  return x > FACE_FROM && x < FACE_TO ? CROWN * (2 * (x - FACE_FROM) / (FACE_TO - FACE_FROM) - 1) : 0;
};

// Rings at t: evenly spaced along the outline rather than along the blade, so where the edge sweeps fast
// (the point, the clip) there are more of them and the curve stays smooth. Along the straight body the
// spacing is the base one (length / base).
function ringStations(s: BladeSpec, base: number, nicks: number): number[] {
  if (s.archetype === 'greatsword') return greatStations(s);
  const addChips = (ts: number[]) => {
    for (const centre of [.081, .296]) {
      for (const offset of [-.0012, -.00042, 0, .00035, .00086]) ts.push(centre + offset / s.length);
    }
    return ts.sort((a, b) => a - b);
  };
  if (s.longRunout) {
    // The flats taper linearly. Spend the rings on the point, run-out and individual chips.
    const ts = Array.from({ length: 34 }, (_, i) => i / 35);
    for (let i = 16; i >= 0; i--) ts.push(1 - .06 * (i / 16) ** 2);
    for (let i = 0; i < 10; i++) ts.push(s.fullerEnd - .019 * i);
    if (nicks) for (const positions of [EDGE_NICK_POSITIONS, SPINE_NICK_POSITIONS]) {
      positions.forEach((centre, i) => {
        for (const offset of [-1, -.5, 0, .5, 1]) ts.push(centre + offset * (.010 + i * .0015));
      });
    }
    return addChips(ts).filter((t, i) => !i || t - ts[i - 1] > .00003);
  }
  const F = 4000, arc = [0];
  // Space the rings against the original taper so grinding the XII point
  // does not move the stations along the fuller or the inlay.
  const guide = s.typeXII ? { ...s, typeXII: false } : s;
  let prev = halfWidths(guide, 0);
  for (let k = 1; k <= F; k++) {
    const w = halfWidths(guide, k / F);
    // The back and the edge as drawn (a back-pointed blade moves its section across: shift).
    arc.push(arc[k - 1] + Math.hypot(s.length / F, w.shift + w.spine - prev.shift - prev.spine, w.shift - w.edge - prev.shift + prev.edge));
    prev = w;
  }
  const n = Math.ceil(base * arc[F] / s.length), ts: number[] = [];
  for (let i = 0, k = 0; i <= n; i++) {
    const target = (i / n) * arc[F];
    while (k < F - 1 && arc[k + 1] < target) k++;
    ts.push(i === n ? 1 : (k + (target - arc[k]) / Math.max(1e-12, arc[k + 1] - arc[k])) / F);
  }
  if (s.typeXX) {
    // The XX has two straight tapers. Keep the full sampling of the
    // shoulder, the lifts of the stone and the ends of the cutting land.
    const chips = nicks ? [...EDGE_NICK_POSITIONS, ...SPINE_NICK_POSITIONS] : [];
    return ts.filter((t, i) => i % 9 === 0 || t > .98 || Math.abs(t - s.taperEnd) < .037
      || Math.abs(t - s.fullerStart - .025) < .033 || Math.abs(t - s.fullerEnd + .025) < .033
      || chips.some(c => Math.abs(t - c) < .016));
  }
  if (s.acutePoint) {
    // Spend rings on the changing section, the nicks and the last bevel.
    const chips = nicks ? [...EDGE_NICK_POSITIONS, ...SPINE_NICK_POSITIONS] : [];
    return ts.filter((t, i) => i % 7 === 0 || t >= .94 || (t > .68 && i % 2 === 0)
      || (s.fuller !== 'none' && (Math.abs(t - s.fullerStart - .025) < .029 || Math.abs(t - s.fullerEnd + .062) < .059))
      || chips.some(c => Math.abs(t - c) < .016));
  }
  // Along the straight section of the broad blades the width and thickness
  // both taper linearly. Keep the dense rings at the fuller runout, point and nicks.
  if (s.archetype === 'vikingSword' && s.shoulder > 0 && s.section === 'lenticular'
      && s.fuller === 'single' && !s.ricasso && !s.flame) {
    const end = Math.min(s.fullerEnd - 0.1, s.taperEnd - s.shoulder * 0.5 - 0.01);
    const chips = nicks ? [...EDGE_NICK_POSITIONS, ...SPINE_NICK_POSITIONS] : [];
    return ts.filter((t, i) => i % 8 === 0 || t >= end || chips.some((centre) => Math.abs(t - centre) < 0.026));
  }
  if (s.archetype === 'bastardSword') {
    // Reserve close stations for the fuller runout, chips and the last few mm of the point.
    const chips = nicks ? [...EDGE_NICK_POSITIONS, ...SPINE_NICK_POSITIONS] : [];
    const body = ts.filter((t, i) => t < .965 && (i % 8 === 0
      || (i % 2 === 0 && (s.swiss ? (t > .45 && t < .58) || t > .8 : t > .72))
      || chips.some(c => Math.abs(c - t) < .014)));
    for (let i = 15; i >= 0; i--) body.push(1 - .035 * (i / 15) ** 2);
    return body;
  }
  if (s.archetype === 'armingSword') {
    if (s.typeXII) {
      // Crowd rings towards the point as the section closes to zero.
      ts.splice(ts.findIndex(t => t > .96));
      for (let i = 32; i >= 0; i--) ts.push(1 - .04 * (i / 32) ** 2);
    }
    addChips(ts);
  }
  return ts;
}

function buildBladeGeometry(s: BladeSpec, nicks: number): THREE.BufferGeometry {
  const estoc = s.archetype === 'estoc', great = s.archetype === 'greatsword';
  const stations = ringStations(s, estoc ? 84 : s.flame ? 360 : 240, nicks), segments = stations.length - 1;
  const hard = sectionCreases(s.section, takesFuller(s.section) ? s.fuller : 'none', s.grooveAt);
  if (estoc && s.section === 'square') for (const j of [6, 8, 20, 22]) hard.add(j);
  if (estoc && s.section === 'triangular') for (const j of [3, 5, 9, 11]) hard.add(j);
  if (s.longRunout && (s.fuller === 'double' || s.typeXI || s.typeXIV)) { hard.add(7); hard.add(21); }
  const spur = spurSection(s), edgePath = spur?.edge;
  const hookStart = spur ? stations.findIndex(t => Math.abs(t*s.length-spur.at-spur.edge[0].y) < 1e-6) : -1;
  const hookEnd = hookStart + (edgePath?.length ?? 0) - 1;
  const steps = great ? s.flame ? 1 : 2 : s.acutePoint ? 3 : 4;
  const plainR = refine(bladeSection(s, false), hard, steps), fullerR = refine(bladeSection(s, true), hard, steps);
  const acute = s.archetype === 'bastardSword';
  const pointed = s.acutePoint || s.typeXX || acute;
  const collapsedTip = pointed || s.longRunout || estoc;
  const plain = plainR.pts, fullered = fullerR.pts, crease = plainR.crease;
  const hiltPer = sectionAtHilt(s.section), hilt = hiltPer ? refine(hiltPer, hard, steps).pts : null;
  const N = plain.length;

  const rings: THREE.Vector3[][] = [];
  // Facets ground in their own pass: only sections with a ridge, and not where a fuller replaces the ridge.
  const ridged = RIDGED.has(s.section), fullerAt: number[] = [];
  const convex = s.archetype === 'falchion' && s.section === 'wedge', hollowTo = s.grooveAt === undefined ? undefined : s.grooveAt - 0.065;
  // For the age shader: how near each point is to a cutting edge, and how deep it sits in a fuller.
  const arming = s.archetype === 'armingSword';
  const bevel = estoc ? .918 : s.acutePoint ? LONG_BEVEL : s.section === 'lenticular' && (s.longRunout || s.fuller === 'single' || s.fuller === 'none') ? LENS_BEVEL : 0.951;
  const narrowLand = estoc || s.acutePoint || acute || arming || (s.archetype === 'vikingSword' && s.fuller === 'single' && s.section === 'lenticular');
  const ground = (great || s.archetype === 'longsword') && s.section === 'diamond';
  const edgeness = plain.map(([px]) => (s.singleEdged && px > 0 ? 0 : Math.min(1, Math.max(0, (Math.abs(px) - 0.8) / 0.17))));
  const recesses: number[][] = [];
  for (let i = 0; i <= segments; i++) {
    const t = stations[i], y = (t - 0.5) * s.length;
    const { spine, edge, ricasso, shift } = halfWidths(s, t);
    // No nicks on the ricasso: it is unsharpened, and it is where the second hand goes.
    const unworn = 1 - ricasso;
    const chip = (centre: number) => Math.max(0, 1 - Math.abs(t - centre) * s.length / 0.00093);
    const nick = arming ? 0.00016 * (chip(0.081) - 0.65 * chip(0.296)) : 0;
    const spineW = spine - edgeWear(t, 'spine', nicks) * unworn * Math.min(spine, NICK_REACH), edgeW = edge - edgeWear(t, 'edge', nicks) * unworn * Math.min(edge, NICK_REACH);
    const hook = edgePath?.[i-hookStart];
    const gothic = great && s.roundPoint && !s.montante;
    const thick = great ? s.halfThick * (gothic ? 1-.95*t**1.67 : 1-t*(1-TIP_THICK_T)) * Math.min(1, Math.sqrt(Math.max(0, (1-t)/(gothic ? .012 : .03))))
      : bladeHalfThickness(s, t), off = flameOffset(s, t);
    const blend = fullerBlend(t, s);
    // At a shallow run-out the lips stop screening the room well before
    // the floor rises all the way to the face.
    const shelter = s.longRunout ? 1 / (1 + 3 * (1 - blend)) : 1;
    fullerAt.push(blend);
    const recess: number[] = [];
    recesses.push(recess);
    rings.push(withHilt(plain, hilt, hiltBlend(t, s)).map(([px, pz], j) => {
      const ft = s.acutePoint ? fullerBlend(t, s, px) : blend;
      const nx = ft > 0 ? px + (fullered[j][0] - px) * ft : px;
      let nz = ft > 0 ? pz + (fullered[j][1] - pz) * ft : pz;
      if (s.typeXI || s.typeXIV) {
        // Fade the lenticular grind into a stiff midrib as the groove lifts.
        const ridge = THREE.MathUtils.smoothstep(t, s.typeXI ? .8 : .53, s.typeXI ? .94 : .8);
        nz = THREE.MathUtils.lerp(nz, Math.sign(nz) * (1 - Math.abs(nx)), .82 * ridge * (1 - ft));
      }
      const groove = estoc && s.section === 'triangular' && j <= 14 * steps;
      recess.push(groove ? 1 - THREE.MathUtils.smoothstep(Math.abs(Math.abs(px) - .485), .017, .062)
        : shelter * Math.min(1, Math.max(0, ((Math.abs(pz) - Math.abs(nz)) / Math.max(Math.abs(pz), 0.05)) * 1.5)));
      if (ricasso > 0 && nz !== 0) nz += ricasso * Math.sign(nz) * Math.max(0, BLUNT - Math.abs(nz));
      // Keep the small chips inside the cutting bevel.
      const cut = nick && nx * nick > 0 ? nick * Math.max(0, (Math.abs(nx) - 0.965) / 0.035) : 0;
      if (pointed && i === segments) return new THREE.Vector3(0, y, 0);
      // A narrow chamfer breaks the blunt arris before the cutting bevel begins.
      if (great && ricasso && nz) {
        nz -= Math.sign(nz) * ricasso * .119 * THREE.MathUtils.smoothstep(Math.abs(nx), .927, .97);
      }
      if (hook && spur && Math.abs(px) >= .879) {
        const reach = s.ricasso?.hooks === 'crescent' ? .054 : .023;
        const land = THREE.MathUtils.smoothstep(hook.x, 0, .003);
        const narrow = THREE.MathUtils.smoothstep(hook.x, reach*.71, reach);
        const bevel = (1-Math.abs(px))*spine * (1-.69*narrow);
        const h = spur.at+hook.y-hook.dy*bevel;
        const x = Math.sign(px)*(spine+hook.x-hook.dx*bevel);
        const shoulder = THREE.MathUtils.smoothstep(Math.abs(px),.88,.97);
        const gauge = Math.sign(nz)*(.69-.29*shoulder-.09*narrow);
        const taper = gothic ? 1-.95*(h/s.length)**1.67 : 1-h/s.length*(1-TIP_THICK_T);
        return new THREE.Vector3(x,h-s.length/2,THREE.MathUtils.lerp(nz,gauge,land)*s.halfThick*taper);
      }
      return new THREE.Vector3(shift - cut + nx * (nx >= 0 ? spineW : edgeW) + (great ? off : off * nx * nx * nx * nx), y, nz * thick);
    }));
  }

  // The estoc's section with its facets run together (surface.ts, THIN_FACETS). At each point, before or after it on the
  // perimeter: the stretch of its face within BROAD to either side, and its narrowest facet. A face ends at the arrises.
  const arrises = [0, 7, 14, ...(s.section === 'triangular' ? [] : [21]), 28].map((j) => j * steps);
  const px = (q: number) => plain[q % N][0];
  const stretch = (q: number, end: number) => {
    const dir = Math.sign(end - q);
    for (let k = q; k !== end; k += dir) {
      const near = Math.abs(px(k) - px(q)), far = Math.abs(px(k + dir) - px(q));
      if (far > BROAD) return k + dir * (BROAD - near) / (far - near);
    }
    return end;
  };
  const broadAt = (j: number, after: boolean) => {
    const q = j || after ? j : N, k = arrises.findIndex((end) => (after ? end > q : end >= q));
    const from = stretch(q, arrises[k - 1]), to = stretch(q, arrises[k]);
    let width = 1;
    for (let m = Math.floor(from / steps) * steps; m < to; m += steps) width = Math.min(width, Math.abs(px(m + steps) - px(m)));
    return { from, to, width };
  };
  const broad = estoc ? plain.map((_, j) => [broadAt(j, false), broadAt(j, true)]) : [];
  const chord = new THREE.Vector3(), point = (ring: THREE.Vector3[], q: number) => ring[Math.floor(q) % N].clone().lerp(ring[Math.ceil(q) % N], q % 1);
  const broadAttr: number[] = [];

  // Each crease point gets two vertices: one for the face before it, one for the face after it.
  const slotA: number[] = [], slotB: number[] = [];
  let M = 0;
  for (let j = 0; j < N; j++) { slotA[j] = M; slotB[j] = crease[j] ? M + 1 : M; M += crease[j] ? 2 : 1; }

  const planes = s.acutePoint && (s.section === 'hexagonal' || s.sweptPoint && s.section === 'diamond');
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], index: number[] = [], edgeAttr: number[] = [], recessAttr: number[] = [], zoneAttr: number[] = [];
  const around = new THREE.Vector3(), along = new THREE.Vector3(), n = new THREE.Vector3(), out = new THREE.Vector3();
  // The perimeter winds consistently, so the cross product already points outward; only a degenerate
  // case (the collapsed point ring) falls back to the direction from the ring's centre.
  const facing = (a: THREE.Vector3, v: THREE.Vector3, cx: number, cz: number) => {
    n.crossVectors(a, along);
    if (n.lengthSq() > (acute ? 1e-32 : narrowLand || great || s.typeXX ? 1e-22 : 1e-14)) return n.normalize();
    out.set(v.x - cx, 0, v.z - cz);
    return out.lengthSq() > 1e-14 ? n.copy(out).normalize() : n.set(0, 1, 0);
  };
  for (let i = 0; i <= segments; i++) {
    const ring = rings[i];
    const flat = great ? halfWidths(s, stations[i]).ricasso : 0;
    const crowned = great ? 1-flat : 0;
    // Carry each facet's tangent through the apex, where the perimeter is zero.
    const perimeter = pointed && i === segments ? rings[i - 1] : ring;
    let cx = 0, cz = 0;
    for (const v of ring) { cx += v.x; cz += v.z; }
    cx /= N; cz /= N;
    for (let j = 0; j < N; j++) {
      const v = ring[j], prev = perimeter[(j - 1 + N) % N], next = perimeter[(j + 1) % N];
      along.subVectors(rings[Math.min(segments, i + 1)][j], rings[Math.max(0, i - 1)][j]);
      // The finish's zones: across the section (the back of a single edge at +1), along the blade, and which
      // side of the ridge a face lies on (+1 = the faces that sit in shade in the default view, 0 = no ridge).
      // `x`: where across the section the face this normal belongs to lies (a crease's two faces lie either side of it).
      const push = (nrm: THREE.Vector3, x: number, after = true) => {
        const table = planes && s.section === 'hexagonal' && Math.abs(x) < .253;
        if (planes && Math.abs(x) < LONG_BEVEL) {
          // A shallow crown on the central flat. The two broad planes
          // take a slightly different cant with each pass of the stone.
          const t = stations[i], side = Math.sign(x);
          const lean = table ? .42 * x : .098 * (x - .54 * side);
          const drift = .061 * Math.sin(7.5 * t + (table ? .3 : side)) + .014 * Math.sin(17 * t);
          nrm.setX(nrm.x + (lean + drift) * (1 - fullerAt[i])).normalize();
        }
        if (convex) nrm.setX(nrm.x + crownLean(x, hollowTo)).normalize();
        // The flats next to the central ridge run straight out onto the lugs.
        // Derive their normals from the distal taper, independent of the widening quads.
        if (great && flat && Math.abs(x) > (s.section === 'hexagonal' ? .56 : .44) && Math.abs(x) < .924) {
          nrm.lerp(out.set(0, BLUNT*s.halfThick*(1-TIP_THICK_T)/s.length, Math.sign(plain[j][1])), flat).normalize();
        }
        if (great && flat && flat < 1 && Math.abs(nrm.z) > .42) {
          nrm.setY(.61 * nrm.y).normalize();
        }
        if (crowned && Math.abs(x) < .93 && Math.abs(nrm.z) > .71) {
          const slope = crowned * (s.roundPoint && !s.montante ? .031 : .062) * Math.sign(x) * (Math.abs(x) / .465 - 1);
          nrm.setX(nrm.x + slope).normalize();
        }
        // At the needle point the whole ring collapses. Continue each face's
        // normal from the last open ring so the arrises run right to the point.
        if (estoc && i === segments) nrm.fromArray(normals, normals.length - M * 3);
        const back = estoc && s.section === 'triangular' && nrm.z < 0;
        const side = great && ground ? Math.sign(x*v.z) * (1-fullerAt[i]) * (crowned+.28*flat)
          : !back && ridged && !table && Math.abs(nrm.x) > 0.02 ? Math.sign(nrm.x) * Math.sign(nrm.z) * (1 - fullerAt[i]) : 0;
        // Project the two-hander's grind in blade space so the anisotropy follows the steel
        // straight across the root of each spur, even as the perimeter doubles.
        const u = great ? .5 + (Math.abs(x) > .97 && s.ricasso ? v.z + .08 * v.x : v.x) / .08 : j / N;
        const cross = flat ? THREE.MathUtils.lerp(plain[j][0], v.x / s.halfWidth, flat) : plain[j][0];
        const station = spur ? v.y / s.length + .5 : stations[i];
        positions.push(v.x, v.y, v.z); normals.push(nrm.x, nrm.y, nrm.z); uvs.push(u, station);
        const edge = narrowLand ? +(Math.abs(x) > bevel) : ground ? +(Math.abs(x) > 0.93) : edgeness[j];
        edgeAttr.push(flat ? THREE.MathUtils.lerp(edge, +(Math.abs(x) > .91), flat) : edge);
        recessAttr.push(recesses[i][j]); zoneAttr.push(cross, station, side);
        if (!estoc) return;
        const { from, to, width } = broad[j][+after];
        let depth = 0, across = 0;
        for (let k = Math.floor(from); k < to; k++) { const dx = Math.abs(px(k + 1) - px(k)); depth += dx * recesses[i][k % N]; across += dx; }
        if (i === segments) broadAttr.push(...broadAttr.slice(-M * 4, -M * 4 + 4));
        else { facing(chord.subVectors(point(perimeter, to), point(perimeter, from)), v, cx, cz); broadAttr.push(n.x, n.z, 1 / width, depth / across); }
      };
      if (crease[j]) {
        push(facing(around.subVectors(perimeter[j], prev), v, cx, cz), (plain[(j - 1 + N) % N][0] + plain[j][0]) / 2, false);
        push(facing(around.subVectors(next, perimeter[j]), v, cx, cz), (plain[j][0] + plain[(j + 1) % N][0]) / 2);
      } else push(facing(around.subVectors(next, prev), v, cx, cz), plain[j][0]);
    }
  }
  for (let i = 0; i < segments; i++) {
    const r0 = i * M, r1 = (i + 1) * M;
    for (let j = 0; j < N; j++) {
      const j1 = (j + 1) % N;
      const a = r0 + slotB[j], b = r0 + slotA[j1], c = r1 + slotB[j], d = r1 + slotA[j1];
      if (edgePath && i>=hookStart && i<hookEnd && (Math.abs(plain[j][0])>=.879) !== (Math.abs(plain[j1][0])>=.879)) {
        // The hook doubles back. Triangulate its flat once, including the
        // inside radius, rather than folding a strip of quads over itself.
        if (i===hookStart) {
          const face = edgePath.map((_,k) => a+k*M).concat(edgePath.map((_,k) => b+(hookEnd-i-k)*M));
          const outline = face.map(idx => new THREE.Vector2(positions[3*idx],positions[3*idx+1]));
          const front = positions[3*a+2]>0;
          for (const [u,v,w] of THREE.ShapeUtils.triangulateShape(outline,[]))
            index.push(face[u],face[front ? v : w],face[front ? w : v]);
        }
        continue;
      }
      index.push(a, b, c);
      if (!collapsedTip || i + 1 < segments) index.push(b, d, c);
    }
  }
  // Caps at the base (inside the guard) and the point.
  const base = positions.length / 3;
  positions.push(0, -s.length / 2, 0); normals.push(0, -1, 0); uvs.push(0.5, 0); edgeAttr.push(0); recessAttr.push(0); zoneAttr.push(0, 0, 0);
  const tip = base + 1;
  positions.push(0, s.length / 2, 0); normals.push(0, 1, 0); uvs.push(0.5, 1); edgeAttr.push(1); recessAttr.push(0); zoneAttr.push(0, 1, 0);
  for (let j = 0; j < N; j++) {
    index.push(base, slotA[(j + 1) % N], slotA[j]);
    if (!collapsedTip) index.push(tip, segments * M + slotA[j], segments * M + slotA[(j + 1) % N]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('surfEdge', new THREE.Float32BufferAttribute(edgeAttr, 1));
  geo.setAttribute('surfRecess', new THREE.Float32BufferAttribute(recessAttr, 1));
  geo.setAttribute('surfZone', new THREE.Float32BufferAttribute(zoneAttr, 3));
  if (estoc) geo.setAttribute('surfBroad', new THREE.Float32BufferAttribute([...broadAttr, 0, 0, 0, 0, 0, 0, 0, 0], 4));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  return geo;
}

// Parrying hooks at the end of the ricasso: small lugs (montante) or crescents curving toward the hilt
// (Landsknecht). Drawn outward from the blade's right side; the left one is the same, turned round.
// How far each hook's root reaches below the ricasso's end (its outline's lowest point at the blade, before the
// bevel grows it): a leather wrap must stop short of it.
const HOOK_ROOT = { crescent: 0.009, lugs: 0.007 };
const hookBevel = (depth: number) => Math.min(0.0016, depth * 0.3);
function buildHookGeometry(kind: 'lugs' | 'crescent', depth: number): THREE.BufferGeometry {
  const sh = new THREE.Shape();
  if (kind === 'crescent') {
    sh.moveTo(-0.002, 0.011);
    sh.bezierCurveTo(0.03, 0.013, 0.05, 0.002, 0.057, -0.026);
    sh.quadraticCurveTo(0.03, -0.006, -0.002, -0.009);
  } else {
    sh.moveTo(-0.002, 0.007);
    sh.quadraticCurveTo(0.018, 0.006, 0.027, -0.007);
    sh.quadraticCurveTo(0.012, -0.004, -0.002, -0.007);
  }
  sh.closePath();
  const bevel = hookBevel(depth);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 18 });
  geo.translate(0, 0, -(depth - bevel * 2) / 2);
  // The blade's surface shader reads these; hooks are neither an edge nor a fuller, and sit at the forte.
  const n = geo.getAttribute('position').count;
  geo.setAttribute('surfEdge', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  geo.setAttribute('surfRecess', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  geo.setAttribute('surfZone', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
  return geo;
}

// Leather over the ricasso: a rounded box around the blade's narrow forte, with a binding at each end.
function roundedBox(halfW: number, halfT: number, len: number): THREE.BufferGeometry {
  const r = halfT * 0.92, sh = new THREE.Shape();
  sh.moveTo(-halfW + r, -halfT);
  sh.lineTo(halfW - r, -halfT); sh.quadraticCurveTo(halfW, -halfT, halfW, -halfT + r);
  sh.lineTo(halfW, halfT - r); sh.quadraticCurveTo(halfW, halfT, halfW - r, halfT);
  sh.lineTo(-halfW + r, halfT); sh.quadraticCurveTo(-halfW, halfT, -halfW, halfT - r);
  sh.lineTo(-halfW, -halfT + r); sh.quadraticCurveTo(-halfW, -halfT, -halfW + r, -halfT);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

type BladeProps = { sleeve?: THREE.BufferGeometry; spec: BladeSpec; color: string; steelFinish: SteelFinish; age: number; ecusson?: boolean };

function useSteel(color: string, steelFinish: SteelFinish, age: number, archetype: BladeSpec['archetype'], swiss = false) {
  useLayoutEffect(() => updateSteel(steelFinish, color, age, archetype, swiss), [color, steelFinish, age, archetype, swiss]);
  return steelMaterial(steelFinish, archetype, swiss);
}

const LEATHER = { color: '#3a2416', band: '#24160d', pad: 0.0024 };

// An écusson covers the top of the ricasso, so a leather wrap starts below it (it measures 30 mm).
const ECUSSON_CLEAR = 0.03;
// The wrap ends this far below the ricasso's end, or below the hooks' roots with 0.5 mm to spare; the binding
// at each end stands 0.5 mm past the wrap, so no two faces lie flush.
const WRAP_END = 0.009, BAND = 0.006, BAND_PAST = 0.0005;

export function Blade({ sleeve, spec, color, steelFinish, age, ecusson = false }: BladeProps) {
  // The spec is rebuilt on every config change; rebuild the geometry only when it really differs.
  const key = JSON.stringify(spec);
  // Nicks are geometry: rebuilt only when their depth changes by a step, so scrubbing the age stays smooth
  // (and a sword younger than Carried never rebuilds at all).
  const nicks = spec.archetype === 'estoc' ? 0 : Math.round(nickDepth(age) * 500) / 500;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => buildBladeGeometry(spec, nicks), [key, nicks]);
  useEffect(() => () => geo.dispose(), [geo]);

  const ric = spec.ricasso, hooks = ric?.hooks, cover = ric?.cover;
  const hookGeo = useMemo(() => (hooks && spec.archetype !== 'greatsword' ? buildHookGeometry(hooks, spec.halfThick * 1.7) : null), [hooks, spec.halfThick, spec.archetype]);
  useEffect(() => () => hookGeo?.dispose(), [hookGeo]);
  const rHalfW = spec.halfWidth * (spec.montante ? RICASSO.toledo : RICASSO.width), ricassoLen = ric ? ric.t * spec.length : 0;
  const centre = hookCentre(spec);
  const sleeveStart = ecusson ? .034 : .002;
  const sleeveEnd = spec.montante ? .079 : centre ? centre-.020 : ricassoLen-.033;
  const wrap = useMemo(() => {
    if (sleeve || cover !== 'leather') return null;
    const start = 0.003 + (ecusson ? ECUSSON_CLEAR : 0);
    const end = spec.archetype === 'greatsword' ? sleeveEnd : ricassoLen - (hooks ? Math.max(WRAP_END, HOOK_ROOT[hooks] + hookBevel(spec.halfThick * 1.7) * 0.8 + 0.0005 + BAND_PAST) : WRAP_END);
    const len = end - start, hw = rHalfW + LEATHER.pad, ht = spec.halfThick + LEATHER.pad;
    return { body: roundedBox(hw, ht, len), band: roundedBox(hw + 0.0012, ht + 0.0012, BAND), len, start };
  }, [sleeve, sleeveEnd, cover, hooks, ricassoLen, rHalfW, spec.halfThick, spec.archetype, ecusson]);
  useEffect(() => () => { wrap?.body.dispose(); wrap?.band.dispose(); }, [wrap]);

  const steel = useSteel(color, steelFinish, age, spec.archetype, spec.swiss);
  const grain = surface('leather', undefined, undefined, { fitting: sleeve ? 'cover' : undefined });
  const baseY = -spec.length / 2, hookY = baseY + ricassoLen;
  return (
    <group>
      <mesh geometry={geo} material={steel} dispose={null} />
      {hookGeo && (
        <>
          <mesh geometry={hookGeo} material={steel} dispose={null} position={[rHalfW, hookY, 0]} />
          <mesh geometry={hookGeo} material={steel} dispose={null} position={[-rHalfW, hookY, 0]} rotation={[0, Math.PI, 0]} />
        </>
      )}
      {sleeve && cover === 'leather' && (
        <mesh geometry={sleeve} position={[0,baseY+(sleeveStart+sleeveEnd)/2,0]}
          scale={[(rHalfW+.003)/.021,(sleeveEnd-sleeveStart)/.25,(spec.halfThick+.003)/.00882]}>
          <meshStandardMaterial key={grain.key} {...grain.props} color="#4b3020" roughness={.475} metalness={0} />
        </mesh>
      )}
      {wrap && (
        <>
          <mesh geometry={wrap.body} position={[0, baseY + wrap.start, 0]}><meshStandardMaterial key={grain.key} {...grain.props} color={LEATHER.color} roughness={0.7} metalness={0} /></mesh>
          <mesh geometry={wrap.band} position={[0, baseY + wrap.start - 0.001, 0]}><meshStandardMaterial color={LEATHER.band} roughness={0.6} metalness={0} /></mesh>
          <mesh geometry={wrap.band} position={[0, baseY + wrap.start + wrap.len + BAND_PAST - BAND, 0]}><meshStandardMaterial color={LEATHER.band} roughness={0.6} metalness={0} /></mesh>
        </>
      )}
    </group>
  );
}
