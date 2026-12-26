import * as THREE from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';
import { LOW_TIER } from '../../lib/tier';
import { fitRoundBar } from './longsword';

const { smoothstep: smooth, lerp } = THREE.MathUtils;

// Last 23 mm of stock, from the neck to the end. Each station gives distance,
// height and depth as multiples of the neck radii. Round over the cut face
// within the same skin, including on the flat spatula and the four lobes.
const ends: Record<GuardTerminal, number[][]> = {
  plain: [[0,1,1],[9,1,1],[16,1.04,1],[20,1.06,1],[22,1.03,.96],[22.75,.91,.84],[23,.68,.62],[23,0,0]],
  knob: [[0,1,1],[3,.87,.87],[6,.8,.8],[8,.96,.96],[10,1.35,1.35],[13,1.71,1.71],[15,1.77,1.77],[18,1.64,1.64],[20.7,1.25,1.25],[22.3,.73,.73],[22.86,.34,.34],[23,0,0]],
  finial: [[0,1,1],[1,.93,.93],[1.68,1.22,1.22],[2.46,1.24,1.24],[3.18,.92,.92],[4.3,.9,.9],[6.51,1.31,1.31],[9.2,1.61,1.61],[12,1.69,1.69],[15.2,1.53,1.53],[18,1.04,1.04],[18.82,.64,.64],[19.4,.62,.62],[20.2,.76,.76],[21.5,.65,.65],[22.68,.34,.34],[23,0,0]],
  hooked: [[0,1,1],[6,.98,.98],[12,.94,.94],[16,.96,.96],[19,.9,.9],[21.2,.72,.72],[22.5,.55,.55],[22.9,.45,.45],[23,.36,.36],[23,0,0]],
  flared: [[0,1,1],[5,1.06,.96],[11,1.29,.87],[18,1.79,.73],[21.9,2.1,.71],[22.44,2.12,.69],[22.82,2.09,.64],[23,2.01,.54],[23,0,0]],
  quatrefoil: [[0,1,1],[2,.89,.84],[4.44,1,1]],
};

// Four equal circular arcs in the plane of the blade. Keep the stalk
// narrower than the first lobe and roll the faces up to the central boss.
const petal = 4.75, boss = 23 - 2 * petal;
function quatrefoil(t: number) {
  const phase = 16 * t, halfTurn = Math.PI / 2;
  if (phase <= 2) return endSection('quatrefoil', phase / 2);
  if (phase < 5) {
    const a = Math.acos(2 / petal) * (phase - 5) / 3;
    return [boss - petal + petal * Math.sin(a), petal * Math.cos(a) / 2, 1];
  }
  if (phase <= 11) {
    const a = (phase - 8) * halfTurn / 3;
    return [boss + petal * Math.sin(a), petal * (1 + Math.cos(a)) / 2, 1];
  }
  const a = (phase - 11) * halfTurn / 5;
  return [boss + petal + petal * Math.sin(a), petal * Math.cos(a) / 2, Math.sqrt(Math.min(1, (16 - phase) * 1.12))];
}

// Interpolate each dimension without overshooting a shoulder or rolling
// back on a flat end. The knots coincide with the rings of the blank.
function endSection(terminal: GuardTerminal, t: number) {
  const values = ends[terminal], s = t * (values.length - 1), i = Math.min(values.length - 2, Math.floor(s));
  const u = s - i, a = values[i], b = values[i + 1];
  const slope = (x: number, y: number) => x * y > 0 ? 2 * x * y / (x + y) : 0;
  return a.map((v, j) => {
    const d = b[j] - v, l = i ? slope(v - values[i - 1][j], d) : j ? 0 : d;
    const r = i + 2 < values.length ? slope(d, values[i + 2][j] - b[j]) : j ? d : 0;
    return v + d * u * u * (3 - 2 * u) + u * (1 - u) * (l * (1 - u) - r * u);
  });
}

// Bend about the neutral axis, keeping the cross section normal to it.
// Positive Y faces the blade. The reverse curve runs in XZ, through
// the centre with a horizontal tangent, and changes hand across it.
export function fitLongBar(bar: THREE.BufferGeometry, style: GuardStyle, d: GuardDef, end: GuardTerminal,
  leaf: false | Array<(y: number) => (x: number) => number>) {
  const broad = style === 'flatBroad', pierced = broad && end === 'plain';
  const round = style === 'roundCross', arc = style === 'curvedDown', reverse = style === 'recurved';
  const n = LOW_TIER ? (pierced ? 24 : 20) : 32;
  const geo = fitRoundBar(bar, .2, leaf, Math.round(n / 6) / n);
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  const chart = geo.getAttribute('engraveUv');
  const half = d.width * 500, station = Math.min(1, (half - 30) / 30);
  const centre = d.secY * 1000 - 6.4;
  const turned = end === 'knob' || end === 'finial' || end === 'hooked';
  const radius = 4.5;
  const height = turned ? radius : broad && end !== 'quatrefoil' ? 8.6 : end === 'quatrefoil' ? 2 : arc ? 4.42 : reverse ? 6.41 : 5.23;
  const depth = turned ? radius : end === 'quatrefoil' ? 2.26 : broad ? 3.84 : round ? 5.23 : 6.22;
  const power = turned || round ? 2 : arc ? 2.78 : reverse ? 4.65 : 6.7;
  const h0 = arc ? 4.42 : reverse ? 5.96 : 5.23, d0 = arc ? 6.17 : 6.24;
  const seam = new Map<number, number>();
  const pairs: [number, number][] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 1000, side = Math.sign(x), a = Math.abs(x);
    let y = pos.getY(i) * 1000, z = pos.getZ(i) * 1000;
    const t = a > 76.99 ? wire.getZ(i) : 0;
    const seat = 1 - (broad ? smooth(a, 30, 57) : smooth(a, 12, 48));
    const offset = THREE.MathUtils.clamp(y / 7.95, -1, 1);
    const extra = centre * seat * (broad ? Math.sin(Math.PI * .5 * offset) : offset);
    // Keep the seat and the pierced panels at their original size.
    let s = a + (half - 100 + 23 * (1 - station)) * THREE.MathUtils.clamp((a - 30) / 47, 0, 1);
    if (pierced) {
      if (a > 77) s = half - station * (100 - a);
    } else if (a > 12) {
      const neck = smooth(a, broad ? 26 : round ? 14 : 43, 77);
      const [along, sy, sz] = end === 'quatrefoil' ? quatrefoil(t) : endSection(end, t);
      if (t) s = half - (23 - along) * station;
      const angle = Math.atan2(z / d0, y / h0);
      const c = Math.cos(angle), b = Math.sin(angle);
      const k = lerp(power, end === 'quatrefoil' ? 8 : end === 'flared' ? 5 : power, smooth(t, 0, .34));
      const r = (Math.abs(c) ** k + Math.abs(b) ** k) ** (-1 / k);
      const swell = broad ? 2.42 * Math.sin(Math.PI * neck) : 0;
      const taper = round ? .98 * (1 - smooth(a, 42, 77)) : 0;
      y = lerp(y, (height + swell + taper) * sy * c * r * station, neck);
      z = lerp(z, (depth + taper) * sz * b * r * station, neck);
      if (end === 'quatrefoil' && t > .125) {
        const x = Math.abs(along - boss), across = Math.abs(y / station);
        const lobe = Math.hypot(Math.max(x, across) - petal, Math.min(x, across));
        z *= 1 + .28 * (1 - smooth(lobe, 0, petal)) + .12 * (1 - smooth(Math.hypot(x, across), 0, petal));
      }
    }
    y += extra;
    // Stop bending at the neck. The last 23 mm are carried by a rigid
    // tangent frame, including the hook's own circular return.
    const run = half - 12, neckAt = half - 23 * station;
    const root = pierced ? s : Math.min(s, neckAt);
    const u = Math.max(0, (root - 12) / run);
    const rise = (arc ? .24 : reverse ? .113 : 0) * run;
    const bend = reverse ? .226 * run : 0;
    const dy = 2 * u * rise / run, dz = 2 * u * bend / run;
    const l = Math.hypot(1, dy, dz), q = Math.hypot(1, dz);
    let advance = s - root;
    if (end === 'hooked' && t) {
      const radius = 13.3 * station, angle = advance / radius;
      advance = (radius - y) * Math.sin(angle);
      y = radius - (radius - y) * Math.cos(angle);
    }
    const px = root + advance / l - y * dy / (l * q) - z * side * dz / q;
    const py = rise * u * u + advance * dy / l + y * q / l;
    const pz = side * (bend * u * u + advance * dz / l - y * dy * dz / (l * q)) + z / q;
    pos.setXYZ(i, side * px / 1000, py / 1000, pz / 1000);
    chart.setXY(i, side * s / 1000, y / 1000);
    if (a > 15) wire.setZ(i, 0);
    if (a > 10 && Math.abs(z) < .00001) {
      const key = side * (Math.round(a * 10000) + (y < 0 ? 2e6 : 0));
      const first = seam.get(key);
      if (first === undefined) seam.set(key, i);
      else pairs.push([first, i]);
    }
  }
  // Preserve the split tangents and socket normals at the leaf.
  const seatNormals = geo.getAttribute('normal');
  // Accumulate face area in floats before normalizing millimetre details.
  const normal = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  geo.setAttribute('normal', normal);
  geo.computeVertexNormals();
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i));
    if (x > .029) continue;
    const blend = smooth(x, .009, .029);
    v.fromBufferAttribute(seatNormals, i).lerp(w.fromBufferAttribute(normal, i), blend).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  for (const [a, b] of pairs) {
    v.fromBufferAttribute(normal, a).add(w.fromBufferAttribute(normal, b)).normalize();
    normal.setXYZ(a, v.x, v.y, v.z);
    normal.setXYZ(b, v.x, v.y, v.z);
  }
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
