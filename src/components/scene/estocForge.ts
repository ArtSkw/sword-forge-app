import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';

const smooth = MathUtils.smoothstep;
const ends = { plain: 1.32, knob: 21.9, finial: 27, hooked: 17.57, flared: 24.7, quatrefoil: 23 };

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

/** Bend the arm about its neutral axis. Stop at the last tangent and
 * turn the entire end in that frame. Dimensions here are millimetres. */
export function estocBar(stock: BufferGeometry, style: GuardStyle, terminal: GuardTerminal, d: GuardDef, depth: number) {
  const geo = stock.clone(), p = geo.getAttribute('position'), n = geo.getAttribute('normal'), t = geo.getAttribute('tangent');
  const uv = geo.getAttribute('uv');
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  const broad = style === 'flatBroad', round = style === 'roundCross', flare = terminal === 'flared';
  const flat = terminal === 'plain' || flare;
  const section = round ? 2 : broad || style === 'longBar' ? 8 : 3.2;
  const half = d.width * 500, bend = d.tipY * 1000;
  const scale = Math.min(1, half / 76) * (broad ? 1.09 : style === 'curvedDown' ? .92 : 1);
  const end = ends[terminal] * scale;
  const run = half - end / Math.hypot(1, 2 * bend / half);
  const length = run - 16, slope = 2 * bend / (length + 2 * (half - run));
  const lift = .5 * length * slope, turn = Math.atan(slope);
  const y0 = d.secY * 1000, z0 = depth * 1000;
  const flower = terminal === 'quatrefoil', hook = terminal === 'hooked';
  const y1 = flat ? (broad ? flare ? 8.13 : 12.62 : round ? 5.26 : 4.93) : (flower ? 2.4 : 5) * scale;
  const z1 = flat ? (broad ? 4.08 : round ? 5.26 : 5.56) : (flower ? 2.05 : 5) * scale;
  const endPower = flat ? (flare ? Math.max(4, section) : section) : 2;
  const mix = MathUtils.lerp;
  function point(x: number, a: number, out: Vector3) {
    const at = x * run / 80, s = Math.max(0, (at - 16) / length);
    // Flat shoulders either side of the blade, followed by a round barrel
    // or a broad cheek. Draw the cheek down before turning a knop.
    const shoulder = smooth(at, 14, Math.min(run, round ? 31 : 48));
    const neck = smooth(s, flat ? .06 : broad || flower ? .31 : .48, 1);
    const arm = broad ? (flat ? y0 : 10.02) : round ? 6.32 : hook ? Math.max(5.1, y0 * .89) : y0 * .88;
    const sy = mix(mix(y0, arm, shoulder), y1, neck);
    const sz = mix(mix(z0, broad ? 4.71 : round ? 6.32 : 6.51, shoulder), z1, neck);
    const power = mix(mix(12, section, shoulder), endPower, neck);
    const c = Math.cos(a), b = Math.sin(a), r = (Math.abs(c) ** power + Math.abs(b) ** power) ** (-1 / power);
    const theta = Math.atan(slope * s);
    return out.set(at - sy * c * r * Math.sin(theta), lift * s * s + sy * c * r * Math.cos(theta), sz * b * r);
  }
  const pos = new Vector3(), along = new Vector3(), around = new Vector3(), temp = new Vector3();
  const axis = new Vector3(0, 0, 1);
  for (let i = 0; i < p.count; i++) {
    const side = Math.sign(p.getX(i)) || 1, x = Math.abs(p.getX(i)) * 1000;
    const y = p.getY(i) * 1000, z = p.getZ(i) * 1000;
    const a = Math.atan2(z, y);
    let at = x * run / 80, across = y;
    if (x <= 80.001) {
      point(x,a,pos);
      point(x+.001,a,along).sub(point(x-.001,a,temp));
      point(x,a+.0001,around).sub(point(x,a-.0001,temp)).normalize();
      along.crossVectors(around,along).normalize();
      n.setXYZ(i,side * along.x,along.y,along.z);
      t.setXYZ(i,side * around.x,around.y,around.z);
      const s = Math.max(0, (at - 16) / length);
      across = (pos.y - lift * s * s) * Math.hypot(1, slope * s);
    } else {
      const advance = (x - 80) * scale;
      at = run + advance;
      let h = y * scale, w = z * scale;
      if (flat && (y || z)) {
        // The UV chart retains the original angle as the flare widens.
        const b = (uv.getX(i) - .25) * 2 * Math.PI, c = Math.cos(b), s = Math.sin(b);
        const r = (Math.abs(c) ** endPower + Math.abs(s) ** endPower) ** (-1 / endPower);
        h = y * y1 * r / 5;
        w = z * z1 * r / 5;
        const ny = Math.sign(c) * Math.abs(c) ** endPower / Math.max(.001, Math.abs(h));
        const nz = Math.sign(s) * Math.abs(s) ** endPower / Math.max(.001, Math.abs(w));
        const rad = Math.hypot(n.getY(i), n.getZ(i)) / Math.hypot(ny, nz);
        temp.set(n.getX(i), ny * rad, nz * rad).normalize();
        n.setXYZ(i, temp.x, temp.y, temp.z);
        temp.set(0, -nz, ny).normalize();
        t.setXYZ(i, temp.x, temp.y, temp.z);
      }
      across = h;
      pos.set(advance,h,w).applyAxisAngle(axis,turn);
      pos.x += run;
      pos.y += lift;
      for (const attr of [n, t]) {
        temp.fromBufferAttribute(attr,i).applyAxisAngle(axis,side * turn);
        attr.setXYZ(i,temp.x,temp.y,temp.z);
      }
    }
    p.setXYZ(i,side * pos.x / 1000,pos.y / 1000,pos.z / 1000);
    chart.setXY(i,side * at / 1000,across / 1000);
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

/** Lay two wires in the annular channel on each face. Evaluate the helix
 * in the plane of the wheel so its ends meet after a whole number of lays. */
export function estocBraid(geo: BufferGeometry, low: boolean) {
  const count = geo.attributes.position.count;
  const steps = low ? 168 : 216, sides = low ? 8 : 10, strand = steps * sides;
  for (const [name, old] of Object.entries(geo.attributes)) {
    const dst = new Float32BufferAttribute(new Float32Array((count + 4 * strand) * old.itemSize), old.itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < old.itemSize; k++) dst.setComponent(i, k, old.getComponent(i, k));
    geo.setAttribute(name, dst);
  }
  const { position, normal, tangent, uv, _wire } = geo.attributes;
  const faces = Array.from(geo.index!.array);
  const radial = new Vector3(), along = new Vector3(), across = new Vector3(), n = new Vector3();
  for (let k = 0; k < 4; k++) {
    const start = count + k * strand, side = k < 2 ? 1 : -1;
    for (let i = 0; i < steps; i++) {
      const a = i * 2 * Math.PI / steps, b = 12 * a + k * Math.PI;
      const r = 16.25 + .64 * Math.cos(b), z = side * (11.29 + .64 * Math.sin(b));
      const c = Math.cos(a), s = Math.sin(a), dr = -7.68 * Math.sin(b);
      along.set(dr * c - r * s, dr * s + r * c, side * 7.68 * Math.cos(b)).normalize();
      radial.set(c * Math.cos(b), s * Math.cos(b), side * Math.sin(b));
      across.crossVectors(along, radial);
      for (let j = 0; j < sides; j++) {
        const angle = j * 2 * Math.PI / sides;
        n.copy(radial).multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
        const v = start + i * sides + j, next = start + ((i + 1) % steps) * sides + j;
        const jump = j + 1 === sides ? 1 - sides : 1;
        position.setXYZ(v, (r * c + .7 * n.x) / 1000, (r * s + .7 * n.y) / 1000, (z + .7 * n.z) / 1000);
        normal.setXYZ(v, n.x, n.y, n.z);
        tangent.setXYZW(v, along.x, along.y, along.z, 1);
        uv.setXY(v, .5, .033);
        _wire.setXYZW(v, .38 * Math.max(0, -Math.cos(angle)), 0, 0, 0);
        faces.push(v, v + jump, next, next, v + jump, next + jump);
      }
    }
  }
  geo.setIndex(faces);
}
