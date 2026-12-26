import * as THREE from 'three';
import { LOW_TIER } from '../../lib/tier';

// Distance from the axis to a principal flat, in mm. Keep a break at the shoulder.
const profile = [[-22.5, 7.5], [-21, 11.5], [-18, 17], [-14, 20.8], [-10, 22], [-6, 21.4], [0, 19.6], [8, 16.6], [16, 13.6], [22, 12.3], [26, 12.5], [28, 12.5]];
function radius(y: number) {
  let i = 1;
  while (i < profile.length - 1 && y > profile[i][0]) i++;
  const [a, r] = profile[i - 1], [b, s] = profile[i];
  const [c, p] = profile[i === 5 ? i - 1 : Math.max(0, i - 2)], [d, q] = profile[i === 4 ? i : Math.min(profile.length - 1, i + 1)];
  const t = (y - a) / (b - a), u = 1 - t;
  return r + (s - r) * t * t * (3 - 2 * t) + u * t * (b - a) * (u * (s - p) / (b - c) - t * (q - r) / (d - a));
}

const minor = 1.045;
const half = (k: number) => k % 2 ? Math.SQRT2 - minor : Math.SQRT2 * minor - 1;
const smooth = THREE.MathUtils.smoothstep;

/** Eight flats, each bounded by a narrow burnished arris. On the four broad flats a series
 * of nested shield contours replaces the centre of the grid, following the turn of the body. */
export function figPommel() {
  const pos: number[] = [], uv: number[] = [], edge: number[] = [], recess: number[] = [], index: number[] = [];
  function vertex(x: number, y: number, z: number, u: number, v: number, e: number, c: number) {
    // The eight flats fade into an oval tenon 2.5 mm inside the collar.
    if (y > 17 && (x || z)) {
      const t = smooth(y, 17, 26), r = Math.hypot(x, z);
      x *= 1 + t * (14.1 / r - 1);
      z *= 1 + t * (12.52 / r - 1);
      e *= 1 - t;
    }
    pos.push(x / 1000, y / 1000, z * 0.00086);
    uv.push(u / 1000, v / 1000);
    edge.push(e);
    return recess.push(c) - 1;
  }
  // Two loops in the same order, outside to inside (or around the body, bottom to top).
  function bridge(a: number[], b: number[], closed = true) {
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length;
      index.push(a[i], a[j], b[i], a[j], b[j], b[i]);
    }
  }
  const steps = LOW_TIER ? 3 : 6, rows = steps * 4;
  const levels = [-22.5];
  for (const end of [-21, -18, -14, -10.25, -10, -9.75, -9, 7, 16, 22, 26, 28]) {
    const start = levels[levels.length - 1], count = end === 7 ? rows : Math.ceil((end - start) * (LOW_TIER ? 1 : 2));
    for (let i = 1; i <= count; i++) levels.push(start + (end - start) * i / count);
  }
  const bottom: number[] = [], top: number[] = [];
  const corners: number[][] = [];
  const floors: number[] = [], seat = radius(-7.5), slope = (radius(5.5) - seat) / 13;
  for (let k = 0; k < 8; k++) {
    const angle = k * Math.PI / 4, sin = Math.sin(angle), cos = Math.cos(angle), scale = k % 2 ? minor : 1;
    const flat = (x: number, y: number, depth = 0, e = 0, c = 0) => {
      // Cut the socket to a single plane under the curved shoulder.
      const floor = depth === .9;
      if (floor && c < .9) floors.push(recess.length);
      const z = floor ? seat + slope * (y + 7.5) - .93 : scale * radius(y) - depth;
      return vertex(x * cos + z * sin, y, z * cos - x * sin, y, x + k * 50, e, Math.max(c, smooth(y, 23, 26)));
    };
    const grid: number[][] = [], cols = k % 2 ? 2 : 2 * steps;
    const left: number[] = [], right: number[] = [], crest: number[] = [];
    for (const [i, y] of levels.entries()) {
      const a = radius(y), w = a * half(k), row: number[] = [], bevel = y === -10 ? 0.85 : 0;
      const cut = k % 2 === 0 && y > -9 && y < 7;
      for (let j = 0; j <= cols; j++) {
        if (!cut || j === 0 || j === cols) row[j] = flat((w - 0.52) * (2 * j / cols - 1), y, 0, bevel);
      }
      grid.push(row);
      left.push(row[0]); right.push(row[cols]);
      crest.push(flat(w - 0.065, y, 0.135, 1));
      if (i && !cut && (k % 2 || y !== 7)) bridge(grid[i - 1], row, false);
      if (!i || y === 28) (i ? top : bottom).push(...row, crest[i]);
    }
    corners.push(left, right, crest);
    if (k % 2) continue;

    // The flat top faces the shoulder. Two curved flanks meet at a point toward the neck.
    const start = levels.indexOf(-9), end = levels.indexOf(7);
    const border: number[] = [], outline: THREE.Vector2[] = [];
    for (const side of [1, -1]) {
      for (let j = 0; j < cols; j++) {
        const t = j / cols;
        border.push(side > 0 ? grid[start][j] : grid[end][cols - j]);
        const x = 1 - 2 * t;
        outline.push(side > 0 ? new THREE.Vector2(-5.25 * x, -7.5) : new THREE.Vector2(2.84 * x, 5.5 - 2.5 * Math.abs(x) ** 1.16));
      }
      for (let j = 0; j < rows; j++) {
        const t = side > 0 ? j / rows : 1 - j / rows;
        border.push(side > 0 ? right[start + j] : left[end - j]);
        const y = -7.5 + 10.5 * t;
        const x = 5.25 - 2.41 * Math.max(0, (y + 2.95) / 5.95) ** 2.45;
        outline.push(new THREE.Vector2(side * x, y));
      }
    }
    let ring = border;
    // Offset, cut depth, burnish, shade. Closely paired rings keep the lip crisp.
    for (const [offset, depth, e, c] of [[0.85, 0, 0, 0], [0.52, 0, 0.8, 0], [0.32, 0.09, 1, 0], [-0.28, 0.8, 0, 0.62], [-0.45, 0.9, 0, 0.91], [-0.86, 0.9, 0, 0.72]]) {
      const next = outline.map(({ x, y }) => flat(x * (1 + offset / 5.25), (y + 1) * (1 + offset / 6.5) - 1, depth, e, c));
      bridge(ring, next); ring = next;
    }
    for (let i = steps - 1; i > 0; i--) {
      const s = 0.8 * i / steps;
      const next = outline.map((p) => flat(p.x * s, (p.y + 1) * s - 1, 0.9, 0, 0.68));
      bridge(ring, next); ring = next;
    }
    const centre = flat(0, -1, 0.9, 0, 0.68);
    ring.forEach((v, i) => index.push(v, ring[(i + 1) % ring.length], centre));
  }
  for (let k = 0; k < corners.length; k += 3) {
    bridge(corners[k + 2], corners[k + 1], false);
    bridge(corners[(k + 3) % corners.length], corners[k + 2], false);
  }
  // The neck is seated inside the collar. The other end turns in to the hammered tang.
  const neck = vertex(0, 28, 0, 0, 0, 0, 1);
  top.forEach((v, i) => index.push(v, top[(i + 1) % top.length], neck));
  let ring = bottom.reverse();
  for (const [r, y, shade, burnish] of [[6.9, -22.5, 0, 0.6], [5.6, -22.5, 0, 0], [4.1, -22.5, 0.85, 0], [3.95, -22.85, 0.55, 0], [4.18, -23.85, 0, 0.2], [4.12, -24.34, 0, 0.4], [3.88, -24.82, 0, 0.7], [3.47, -25.27, 0, 0.86], [2.78, -25.65, 0, 0.62], [1.73, -25.9, 0, 0.5]]) {
    const next = ring.map((v) => {
      const a = Math.atan2(pos[3 * v], pos[3 * v + 2] / 0.86);
      const d = r * (y < -22.5 ? 1 + 0.007 * Math.sin(3 * a) + 0.004 * Math.cos(5 * a) : 1);
      const x = d * Math.sin(a), z = d * Math.cos(a);
      return vertex(x, y, z, x, z, burnish, shade);
    });
    bridge(ring, next); ring = next;
  }
  const peen = vertex(0, -26, 0, 0, 0, 0.5, 0);
  ring.forEach((v, i) => index.push(v, ring[(i + 1) % ring.length], peen));
  const zone = new Float32Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < -0.0225) zone[i] = 1;
  for (const i of floors) zone[3 * i + 1] = 1;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('surfZone', new THREE.BufferAttribute(zone, 3));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('surfEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setAttribute('surfRecess', new THREE.Float32BufferAttribute(recess, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
