import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';

const smooth = MathUtils.smoothstep;
const ends = { plain: 1.32, knob: 21.9, finial: 27, hooked: 26.9, flared: 24.7, quatrefoil: 32.83 };

/** A deeper blade opens up the mouth without stretching the ends of the cross. */
export function estocSeat(stock: BufferGeometry, ratio: number) {
  if (ratio <= 1) return stock;
  const geo = stock.clone(), p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  const t = geo.getAttribute('tangent'), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    if (Math.abs(x) >= .033 || Math.abs(p.getY(i)) > .012) continue;
    const u = Math.max(0, (Math.abs(x) - .009) / .024);
    const f = ratio + (1 - ratio) * u * u * (3 - 2 * u);
    const shear = z * Math.sign(x) * (1 - ratio) * 6 * u * (1 - u) / .024;
    p.setZ(i, z * f);
    v.set(n.getX(i) - shear * n.getZ(i) / f, n.getY(i), n.getZ(i) / f).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
    v.set(t.getX(i), t.getY(i), t.getZ(i) * f + shear * t.getX(i)).normalize();
    t.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Forge the straight stock up to its last station. Beyond it carry the
 * entire end in the last tangent frame, including the drawn neck. */
export function estocBar(stock: BufferGeometry, style: GuardStyle, terminal: GuardTerminal, d: GuardDef, depth: number) {
  const geo = stock.clone(), p = geo.getAttribute('position'), n = geo.getAttribute('normal'), t = geo.getAttribute('tangent');
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  const broad = style === 'flatBroad', round = style === 'roundCross', plain = terminal === 'plain';
  const section = round ? 2 : broad || style === 'longBar' ? 10 : 4;
  const half = d.width * 500, bend = d.tipY * 1000;
  const scale = Math.min(1, half / 84) * (broad ? 1.12 : style === 'curvedDown' ? .89 : 1);
  const run = half - ends[terminal] * scale / Math.hypot(1, 2 * bend / half);
  const y0 = d.secY * 1000, z0 = depth * 1000;
  const length = Math.max(1, run - 16);
  const lift = bend * (run / half) ** 2;
  const slope = 2 * lift / length;
  const turn = Math.atan(slope);
  const y1 = plain ? (broad ? 12.7 : round ? 5.04 : 4.93) : 5 * scale;
  const z1 = plain ? (broad ? 3.62 : round ? 5.04 : 5.36) : 5 * scale;

  // The bearing flat spans the mouth. The two sides of the arc meet it
  // with zero slope. Section coordinates stay normal to the bent centreline.
  function point(x: number, a: number, out: Vector3) {
    const s = Math.max(0, (x * run / 80 - 16) / length);
    const blend = smooth(s, 0, 1), shoulder = smooth(s, 0, .54);
    const neck = plain ? 0 : smooth(s, .64, 1);
    const sy = y0 + (y1 - y0) * (broad && !plain ? neck : blend)
      + (broad && !plain ? 2.4 * Math.sin(Math.PI * s) ** 2 : 0);
    const sz = z0 + (z1 - z0) * blend ** 1.75;
    const k = 12 + (section - 12) * shoulder;
    const power = k + (2 - k) * neck;
    const c = Math.cos(a), b = Math.sin(a), r = (Math.abs(c) ** power + Math.abs(b) ** power) ** (-1 / power);
    const theta = Math.atan(slope * s);
    return out.set(x * run / 80 - sy * c * r * Math.sin(theta), lift * s * s + sy * c * r * Math.cos(theta), sz * b * r);
  }
  const pos = new Vector3(), along = new Vector3(), around = new Vector3(), temp = new Vector3();
  const axis = new Vector3(0, 0, 1);
  for (let i = 0; i < p.count; i++) {
    const side = Math.sign(p.getX(i)) || 1, x = Math.abs(p.getX(i)) * 1000;
    const y = p.getY(i) * 1000, z = p.getZ(i) * 1000;
    const a = Math.atan2(z, y);
    if (x <= 80.001) {
      point(x,a,pos);
      point(x+.001,a,along).sub(point(x-.001,a,temp));
      point(x,a+.0001,around).sub(point(x,a-.0001,temp)).normalize();
      along.crossVectors(around,along).normalize();
      n.setXYZ(i,side * along.x,along.y,along.z);
      t.setXYZ(i,side * around.x,around.y,around.z);
    } else {
      const ky = plain ? y1 / 5 : scale, kz = plain ? z1 / 5 : scale;
      const r = plain && !round ? (Math.abs(Math.cos(a)) ** section + Math.abs(Math.sin(a)) ** section) ** (-1 / section) : 1;
      pos.set((x - 80) * scale, y * ky * r, z * kz * r).applyAxisAngle(axis,turn);
      pos.x += run;
      pos.y += lift;
      for (const attr of [n, t]) {
        temp.fromBufferAttribute(attr,i).applyAxisAngle(axis,side * turn);
        attr.setXYZ(i,temp.x,temp.y,temp.z);
      }
    }
    p.setXYZ(i,side * pos.x / 1000,pos.y / 1000,pos.z / 1000);
    chart.setXY(i,side * x * run / 80000,(pos.y - lift * Math.max(0,(x * run / 80 - 16) / length) ** 2) / 1000);
  }
  geo.setAttribute('engraveUv',chart);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** Follow both grinds, including the hollow back of the three-sided section. */
export function estocLeaf(stock: BufferGeometry, faceAt: (y: number) => (x: number) => number) {
  const geo = stock.clone(), p = geo.getAttribute('position');
  const rows = new Map<number, (x: number) => number>();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (!rows.has(y)) rows.set(y, faceAt(y));
    p.setZ(i, rows.get(y)!(Math.abs(p.getX(i))) + p.getZ(i) - .00012);
  }
  refinish(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// The glTF normals are packed shorts. Accumulate face areas in floats,
// joining the two sides of the UV seam before normalising them.
export function refinish(geo: BufferGeometry) {
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), uv = geo.getAttribute('uv');
  const seam = new Map<number, number>();
  const a = new Vector3(), b = new Vector3();
  for (let i = 0; i < p.count; i++) {
    if (uv.getX(i) !== 0 && uv.getX(i) !== 1) continue;
    const j = seam.get(p.getY(i));
    if (j === undefined) seam.set(p.getY(i), i);
    else {
      a.fromBufferAttribute(n, i).add(b.fromBufferAttribute(n, j)).normalize();
      n.setXYZ(i, a.x, a.y, a.z);
      n.setXYZ(j, a.x, a.y, a.z);
    }
  }
}
