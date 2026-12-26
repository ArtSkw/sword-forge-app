import * as THREE from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';
import { LOW_TIER } from '../../lib/tier';
import { terminal } from './armingBar';
import { fitRoundBar } from './longsword';

const { smoothstep: smooth, lerp } = THREE.MathUtils;

// Last 23 mm of stock, from the neck to the end. Each station gives distance,
// height and depth as multiples of the neck radii. Round over the cut face
// within the same skin, including on the flat spatula.
const ends = {
  plain: [[0,1,1],[9,1,1],[16,1.04,1],[20,1.06,1],[22,1.03,.96],[22.75,.91,.84],[23,.68,.62],[23,0,0]],
  flared: [[0,1,1],[5,1.06,.96],[11,1.29,.87],[18,1.79,.73],[21.9,2.1,.71],[22.44,2.12,.69],[22.82,2.09,.64],[23,2.01,.54],[23,0,0]],
};

// Interpolate each dimension without overshooting a shoulder or rolling
// back on a flat end. The knots coincide with the rings of the blank.
function endSection(terminal: keyof typeof ends, t: number) {
  const values = ends[terminal], s = t * (values.length - 1), i = Math.min(values.length - 2, Math.floor(s));
  const u = s - i, a = values[i], b = values[i + 1];
  const slope = (x: number, y: number) => x * y > 0 ? 2 * x * y / (x + y) : 0;
  return a.map((v, j) => {
    const d = b[j] - v, l = i ? slope(v - values[i - 1][j], d) : j ? 0 : d;
    const r = i + 2 < values.length ? slope(d, values[i + 2][j] - b[j]) : j ? d : 0;
    return v + d * u * u * (3 - 2 * u) + u * (1 - u) * (l * (1 - u) - r * u);
  });
}

// Four equal circular punches on the axes of the bar. The two diagonal
// valleys meet a flat centre. The neck replaces a small arc of the inner leaf.
function quatrefoil(t: number, c: number, b: number) {
  const neck = .1875;
  const angle = t < .3125 ? lerp(.248, Math.PI / 4, smooth(t, neck, .3125))
    : t < .6875 ? Math.PI * (.25 + (t - .3125) / .75) : Math.PI * (.75 + (t - .6875) / 1.25);
  const x = -Math.cos(angle), y = c * Math.sin(angle), z = b * Math.sin(angle);
  const rho = Math.hypot(x, y), axis = Math.max(Math.abs(x), Math.abs(y));
  const direction = axis / Math.max(1e-8, rho);
  const centre = 5.65, radius = 4.85;
  const reach = centre * direction;
  const rim = reach + Math.sqrt(Math.max(0, radius * radius - centre * centre + reach * reach));
  const scale = lerp(7, rim, smooth(rho, .23, .95));
  const valley = Math.abs(Math.abs(x) - Math.abs(y));
  const dome = smooth(valley, .015, .42) * smooth(rho, .16, .64);
  const socket = Math.min(1, t / neck);
  const along = (23 - centre - radius + x * scale) * socket;
  const radial = lerp(2.46 * c, y * scale, socket);
  const land = Math.sign(z) * 2.04;
  const face = lerp(2.22 * b, lerp(land, z * (2.04 + 3.27 * dome), smooth(rho, .16, .29)), smooth(t, neck, .3125));
  const recess = .65 * (1 - smooth(valley, .025, .32)) * smooth(rho, .15, .41);
  return { along, radial, face, recess };
}

function barSpan(d: GuardDef) {
  const half = d.width * 500, station = Math.min(1, (half - 30) / 30);
  return { half, station, neckAt: half - 23 * station };
}

// On the broad bar a turned end draws the flat down into a narrow neck.
// Keep the leaves on the first third of the shoulder and off the last bevel on short arms.
export function broadEngravedReach(d: GuardDef, end: GuardTerminal) {
  if (!d.pierced || end === 'plain' || end === 'flared') return;
  const { neckAt } = barSpan(d);
  return Math.min(lerp(30, neckAt, 1 / 3), neckAt - 6) / 1000;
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
  const { half, station, neckAt } = barSpan(d);
  const centre = d.secY * 1000 - 6.4;
  const flat = end === 'plain' || end === 'flared';
  const height = broad ? 8.6 : arc ? 4.42 : reverse ? 6.41 : 5.23;
  const depth = broad ? 3.84 : round ? 5.23 : 6.22;
  const power = round ? 2 : arc ? 2.78 : reverse ? 4.65 : 6.7;
  const h0 = arc ? 4.42 : reverse ? 5.96 : 5.23, d0 = arc ? 6.17 : 6.24;
  const seam = new Map<number, number>();
  const pairs: [number, number][] = [];
  const petals = end === 'quatrefoil' ? new Map<number, THREE.Vector3>() : undefined;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 1000, side = Math.sign(x), a = Math.abs(x);
    let y = pos.getY(i) * 1000, z = pos.getZ(i) * 1000;
    // Identify the seam before bending. On the inside of a returned
    // hook both sides of the section finish above the arm axis.
    const seamSide = y < 0 ? 2e6 : 0;
    const t = a > 76.99 ? wire.getZ(i) : 0;
    const seat = 1 - (broad ? smooth(a, 30, 57) : smooth(a, 12, 48));
    const offset = THREE.MathUtils.clamp(y / 7.95, -1, 1);
    const extra = centre * seat * (broad ? Math.sin(Math.PI * .5 * offset) : offset);
    // Keep the seat and the pierced panels at their original size.
    let s = a + (half - 100 + 23 * (1 - station)) * THREE.MathUtils.clamp((a - 30) / 47, 0, 1);
    if (pierced) {
      if (a > 77) s = half - station * (100 - a);
    } else if (a > 12) {
      const angle = Math.atan2(z / d0, y / h0);
      const c = Math.cos(angle), b = Math.sin(angle);
      let along, radial, face;
      if (flat) {
        const [x, sy, sz] = endSection(end, t);
        const k = lerp(power, end === 'flared' ? 5 : power, smooth(t, 0, .34));
        const r = (Math.abs(c) ** k + Math.abs(b) ** k) ** (-1 / k);
        const taper = round ? .98 * (1 - smooth(a, 42, 77)) : 0;
        const swell = broad ? 2.42 * Math.sin(Math.PI * smooth(a, 26, 77)) : 0;
        along = x;
        radial = (height + swell + taper) * sy * c * r;
        face = (depth + taper) * sz * b * r;
      } else if (end === 'hooked') {
        // Draw the stock down continuously, then roll the last four
        // stations over the pole, normal to the tangent of the bend.
        const u = Math.min(1, t / .81);
        const roll = Math.max(0, t - .81) * Math.PI / .38;
        const r = (4.62 - 2.64 * u ** 1.65) * Math.cos(roll);
        along = 21.02 * u + 1.98 * Math.sin(roll);
        radial = r * c;
        face = r * b;
      } else if (end === 'quatrefoil') {
        const leaf = quatrefoil(t, c, b);
        ({ along, radial, face } = leaf);
        if (t) wire.setX(i, leaf.recess);
      } else {
        const section = terminal(end, t);
        const knob = end === 'knob';
        along = section.x - (knob ? 4 : 7) * Math.min(1, section.x / (knob ? 12.9 : 9.5));
        // A shallow reveal under the small end bead keeps the metal
        // of the finial flowing into it at the smaller scale.
        const shoulder = knob ? 0 : .82 * Math.exp(-(((section.x - 26.48) / .77) ** 2));
        radial = (section.r + shoulder) * c;
        face = (section.z + shoulder) * b;
      }
      const neck = smooth(a, flat ? broad ? 26 : round ? 14 : 43 : broad ? 30 : 49, 77);
      if (t) s = half - (23 - along) * station;
      y = lerp(y, radial * station, neck);
      z = lerp(z, face * station, neck);
    }
    y += extra;
    // Stop bending at the neck. The last 23 mm are carried by a rigid
    // tangent frame, including the hook's own circular return.
    const run = half - 12;
    const root = pierced ? s : Math.min(s, neckAt);
    const u = Math.max(0, (root - 12) / run);
    const rise = (arc ? .24 : reverse ? .113 : 0) * run;
    const bend = reverse ? .226 * run : 0;
    const dy = 2 * u * rise / run, dz = 2 * u * bend / run;
    const l = Math.hypot(1, dy, dz), q = Math.hypot(1, dz);
    let advance = s - root;
    if (end === 'hooked' && t) {
      const radius = 16.7 * station, angle = advance / radius;
      advance = (radius - y) * Math.sin(angle);
      y = radius - (radius - y) * Math.cos(angle);
    }
    const px = root + advance / l - y * dy / (l * q) - z * side * dz / q;
    const py = rise * u * u + advance * dy / l + y * q / l;
    const pz = side * (bend * u * u + advance * dz / l - y * dy * dz / (l * q)) + z / q;
    if (petals && t > .1875) {
      // Use the punch centres for the normals too. Averaging the
      // triangles here carries the diagonal cuts across the domes.
      const x = advance - 12.5 * station, radius = 5.65 * station;
      const weight = smooth((Math.abs(x) - Math.abs(y)) / station, -2.05, 2.05);
      const face = smooth(Math.hypot(x, y) / station, 1.38, 4.12);
      const nx = face * (x - Math.sign(x) * radius * weight);
      const ny = face * (y - Math.sign(y) * radius * (1 - weight));
      const nz = 1.25 * z;
      petals.set(i, new THREE.Vector3(
        side * (nx / l - ny * dy / (l * q)) - nz * dz / q,
        nx * dy / l + ny * q / l,
        side * (nx * dz / l - ny * dy * dz / (l * q)) + nz / q,
      ).normalize());
    }
    pos.setXYZ(i, side * px / 1000, py / 1000, pz / 1000);
    chart.setXY(i, side * s / 1000, y / 1000);
    if (a > 15) wire.setZ(i, 0);
    if (a > 10 && Math.abs(z) < .00001) {
      const key = side * (Math.round(a * 10000) + seamSide);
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
  petals?.forEach((v, i) => normal.setXYZ(i, v.x, v.y, v.z));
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
