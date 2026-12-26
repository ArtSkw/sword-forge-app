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

// The neck of a quatrefoil runs on into the inner leaf and closes there.
function leafStem(t: number, c: number, b: number) {
  const along = 4.6 * Math.min(1, t / .8), close = Math.sqrt(Math.max(0, 1 - (Math.max(0, t - .8) / .2) ** 2));
  return { along, radial: 2.5 * close * c, face: 2.1 * close * b };
}

// Four equal domed leaves in a cross round a small flat centre (mm, from the centre of the flower). Each is a solid
// of its own, so the valleys fall exactly where the domes meet.
const LEAF = { reach: 5.65, radius: 4.85, depth: 2.9 };
function flower() {
  const leaf = new THREE.SphereGeometry(1, LOW_TIER ? 20 : 36, LOW_TIER ? 10 : 18).rotateX(Math.PI / 2);
  const eye = new THREE.LatheGeometry([[0, 1.5], [1.7, 1.5], [2.3, 1.2], [2.6, 0], [2.3, -1.2], [1.7, -1.5], [0, -1.5]]
    .map(([r, y]) => new THREE.Vector2(r, -y)), LOW_TIER ? 16 : 28).rotateX(Math.PI / 2);
  const centres = [[-LEAF.reach, 0], [LEAF.reach, 0], [0, -LEAF.reach], [0, LEAF.reach]];
  const points: THREE.Vector3[] = [], normals: THREE.Vector3[] = [], recess: number[] = [], index: number[] = [];
  const add = (g: THREE.BufferGeometry, cx: number, cy: number, sx: number, sz: number, own: number) => {
    const from = points.length, pos = g.getAttribute('position'), nor = g.getAttribute('normal');
    for (let i = 0; i < pos.count; i++) {
      const p = new THREE.Vector3(pos.getX(i) * sx + cx, pos.getY(i) * sx + cy, pos.getZ(i) * sz);
      // Dirt and shade stay where two leaves close on each other.
      const gap = Math.min(...centres.map(([x, y], j) => j === own ? 9 : Math.hypot((p.x - x) / LEAF.radius, (p.y - y) / LEAF.radius, p.z / LEAF.depth) - 1));
      points.push(p);
      normals.push(new THREE.Vector3(nor.getX(i) / sx, nor.getY(i) / sx, nor.getZ(i) / sz).normalize());
      recess.push(.6 * (1 - smooth(gap, 0, .3)));
    }
    for (const i of g.index!.array) index.push(from + i);
    g.dispose();
  };
  centres.forEach(([x, y], j) => add(j === 3 ? leaf : leaf.clone(), x, y, LEAF.radius, LEAF.depth, j));
  add(eye, 0, 0, 1, 1, -1);
  return { points, normals, recess, index };
}

// Set a flower on both ends of a finished bar. `place` carries a point (mm along the arm, up, out) to the end of an arm.
function addFlowers(geo: THREE.BufferGeometry, station: number, place: (side: number, p: THREE.Vector3) => THREE.Vector3) {
  const { points, normals, recess, index } = flower();
  const count = geo.getAttribute('position').count, added = points.length * 2;
  for (const [name, old] of Object.entries(geo.attributes)) {
    const array = new Float32Array((count + added) * old.itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < old.itemSize; k++) array[i * old.itemSize + k] = old.getComponent(i, k);
    geo.setAttribute(name, new THREE.BufferAttribute(array, old.itemSize));
  }
  const { position, normal, tangent, uv, _wire: wire, engraveUv: chart } = geo.attributes;
  // The leaves share one plain patch of the arm's own bake.
  let patch = 0;
  for (let i = 1; i < count; i++) if (Math.abs(Math.abs(position.getX(i)) - .05) < Math.abs(Math.abs(position.getX(patch)) - .05)) patch = i;
  const origin = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), faces = Array.from(geo.index!.array);
  [-1, 1].forEach((side, s) => {
    const from = count + s * points.length, zero = place(side, origin);
    const arm = place(side, v.set(1, 0, 0).clone()).sub(zero).normalize();
    points.forEach((p, i) => {
      const at = place(side, p.clone().multiplyScalar(station)), n = place(side, normals[i]).sub(zero).normalize();
      v.copy(arm).addScaledVector(n, -arm.dot(n));
      if (v.lengthSq() < 1e-4) v.copy(up).addScaledVector(n, -up.dot(n));
      v.normalize();
      position.setXYZ(from + i, at.x / 1000, at.y / 1000, at.z / 1000);
      normal.setXYZ(from + i, n.x, n.y, n.z);
      tangent.setXYZW(from + i, v.x, v.y, v.z, 1);
      uv.setXY(from + i, uv.getX(patch), uv.getY(patch));
      wire.setXYZW(from + i, recess[i], 0, 0, 0);
      chart.setXY(from + i, at.x / 1000, p.y * station / 1000);
    });
    for (let i = 0; i < index.length; i += 3) faces.push(from + index[i], from + index[i + (side > 0 ? 1 : 2)], from + index[i + (side > 0 ? 2 : 1)]);
  });
  geo.setIndex(faces);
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
  leaf: false | Array<(y: number) => (x: number) => number>, handAndHalf = false) {
  const broad = style === 'flatBroad';
  const round = style === 'roundCross', arc = style === 'curvedDown', reverse = style === 'recurved';
  const n = LOW_TIER ? 20 : 32;
  const geo = fitRoundBar(bar, .2, leaf, Math.round(n / 6) / n);
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  const chart = geo.getAttribute('engraveUv');
  const { half, station, neckAt } = barSpan(d);
  const centre = handAndHalf ? 0 : d.secY * 1000 - 6.4;
  const flat = end === 'plain' || end === 'flared';
  const flatHeight = end === 'plain' ? 11.6 : end === 'flared' ? 7.7 : 9.6;
  const height = broad ? handAndHalf ? flatHeight : 8.6 : arc ? 4.42 : reverse ? 6.41 : 5.23;
  const depth = round ? 5.23 : handAndHalf ? broad ? 4.65 : 6.6 : broad ? 3.84 : 6.22;
  const power = handAndHalf ? round ? 2 : arc ? 2.75 : reverse ? 3.28 : broad ? 8 : 5.6
    : round ? 2 : arc ? 2.78 : reverse ? 4.65 : 6.7;
  const h0 = arc ? 4.42 : reverse ? 5.96 : 5.23, d0 = arc ? 6.17 : 6.24;
  const neckStart = handAndHalf ? flat ? 74 : broad ? 41 : 49
    : flat ? broad ? 26 : round ? 14 : 43 : broad ? 30 : 49;
  const seam = new Map<number, number>();
  const pairs: [number, number][] = [];
  // Past the neck the end piece is carried rigidly by the arm's tangent there.
  const place = (side: number, root: number, advance: number, y: number, z: number) => {
    const run = half - 12, u = Math.max(0, (root - 12) / run);
    const rise = handAndHalf ? d.tipY * 1000 : (arc ? .24 : reverse ? .113 : 0) * run;
    const bend = handAndHalf ? (d.recurve ?? 0) * 1000 : reverse ? .226 * run : 0;
    const dy = 2 * u * rise / run, dz = 2 * u * bend / run, l = Math.hypot(1, dy, dz), q = Math.hypot(1, dz);
    return new THREE.Vector3(
      side * (root + advance / l - y * dy / (l * q) - z * side * dz / q),
      rise * u * u + advance * dy / l + y * q / l,
      side * (bend * u * u + advance * dz / l - y * dy * dz / (l * q)) + z / q,
    );
  };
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
    // Keep the seat at its original size.
    let s = a + (half - 100 + 23 * (1 - station)) * THREE.MathUtils.clamp((a - 30) / 47, 0, 1);
    // The hand-and-a-half arms start from the same straight stock. Recover
    // the section angle before drawing the flats and turning the neck.
    const stock = smooth(a, 9, 53);
    const angle = handAndHalf ? Math.atan2(z / lerp(7.68, 6.24, stock), y / lerp(7.95, 5.23, stock))
      : Math.atan2(z / d0, y / h0);
    const c = Math.cos(angle), b = Math.sin(angle);
    if (handAndHalf) {
      // Leave a bearing over the tang and under both feet of each side bow.
      const draw = smooth(a, 20, 77), k = lerp(6.6, power, draw);
      const r = (Math.abs(c) ** k + Math.abs(b) ** k) ** (-1 / k);
      y = lerp(7.6, height, draw) * c * r;
      z = lerp(10.24, depth, draw) * b * r;
    }
    if (a > 12) {
      let along, radial, face;
      if (flat) {
        const [x, sy, sz] = endSection(end, t);
        const k = lerp(power, end === 'flared' ? 5 : power, smooth(t, 0, .34));
        const r = (Math.abs(c) ** k + Math.abs(b) ** k) ** (-1 / k);
        const taper = round && !handAndHalf ? .98 * (1 - smooth(a, 42, 77)) : 0;
        const swell = broad && !handAndHalf ? 2.42 * Math.sin(Math.PI * smooth(a, 26, 77)) : 0;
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
        ({ along, radial, face } = leafStem(t, c, b));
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
      const neck = smooth(a, neckStart, 77);
      if (t) s = half - (23 - along) * station;
      y = lerp(y, radial * station, neck);
      z = lerp(z, face * station, neck);
    }
    y += extra;
    // Stop bending at the neck. The last 23 mm are carried by a rigid
    // tangent frame, including the hook's own circular return.
    const root = Math.min(s, neckAt);
    let advance = s - root;
    if (end === 'hooked' && t) {
      const radius = 16.7 * station, angle = advance / radius;
      advance = (radius - y) * Math.sin(angle);
      y = radius - (radius - y) * Math.cos(angle);
    }
    const at = place(side, root, advance, y, z);
    pos.setXYZ(i, at.x / 1000, at.y / 1000, at.z / 1000);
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
  if (end === 'quatrefoil') addFlowers(geo, station, (side, p) => place(side, neckAt, p.x + 12.5 * station, p.y, p.z));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
