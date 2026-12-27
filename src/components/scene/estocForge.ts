import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';
import { smoothCharts } from './greatBar';
import { LOW_TIER } from '../../lib/tier';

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
export function estocBar(stock: BufferGeometry, style: GuardStyle, terminal: GuardTerminal, d: GuardDef, depth: number, hand: boolean | 'great' = false) {
  const geo = stock.clone(), p = geo.getAttribute('position'), n = geo.getAttribute('normal'), t = geo.getAttribute('tangent');
  const uv = geo.getAttribute('uv');
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  const broad = style === 'flatBroad', round = style === 'roundCross', flare = terminal === 'flared';
  const flat = terminal === 'plain' || flare;
  const reverse = hand && style === 'recurved';
  const section = round ? 2 : hand ? 32 : broad || style === 'longBar' ? 8 : 3.2;
  const half = d.width * 500, bend = reverse ? half * .32 : hand ? d.tipY * 1350 : d.tipY * 1000;
  const flower = terminal === 'quatrefoil', hook = terminal === 'hooked';
  const y0 = d.secY * 1000, z0 = depth * 1000;
  const curved = style === 'curvedDown';
  const wideHook = broad && hook;
  const turned = broad && !flat;
  const great = hand === 'great';
  const open = great && flower;
  const arm = great ? (broad ? y0 : round ? 8.6 : 5.85) : hand ? (broad ? 11.6 : round ? 6.35 : curved || reverse ? 6.55 : 5.55)
    : broad ? 10.65 : round ? 5.85 : y0 * .88;
  // Four equal leaves span 21 mm on the blank, the root spans 9.6 mm.
  const slimFlower = flower && !open && (hand || !broad);
  const scale = great ? (open ? 1 : hook ? 1.53 : broad ? 1.49 : terminal === 'knob' ? 1.38 : 1.27)
    : hand ? flower ? (broad ? 1.3 : 1.7) * arm / 10.5
    : Math.min(1, half / 72) * (broad ? 1.25 : terminal === 'knob' ? 1.15 : 1.03)
    : flower ? (broad ? 1.3 : round ? 1.82 : 1.78) * arm / 10.5 : Math.min(1, half / 76) * (broad ? 1.09 : curved ? .92 : 1);
  const stem = hand && flower ? .78 : slimFlower ? .8 : 1;
  const bud = hand && terminal === 'finial' ? 1.15 : 1;
  const end = open ? 17 : great && hook ? (wideHook ? 35.1 : 32.8) : ends[terminal] * scale * bud;
  // A short measured span still needs the full blade seat. Compress
  // only the stock beyond it, including the end, to keep the span.
  const span = great ? Math.max(half, end + 50) : half;
  const run = span - end / Math.hypot(1, 2 * bend / half);
  const mix = MathUtils.lerp;
  // A shallow crown at the seat, falling into a progressively tighter arc.
  // Continue the tangent through the rigid end to the specified tip height.
  // Keep the full blade shoulder under the descending half of the S.
  const seat = reverse ? Math.min(23, run * .6) : 0;
  const arc = run - seat;
  const fraction = (at: number) => reverse ? Math.max(0, at - seat) / arc : at / run;
  const lift = bend * arc / (arc + 2.56 * (half - run));
  const slopeAt = (u: number) => lift / arc * u * (.88 + 1.68 * u);
  const riseAt = (u: number) => lift * u * u * (.44 + .56 * u);
  const turn = Math.atan(slopeAt(1));
  const bead = hand && (terminal === 'knob' || terminal === 'finial');
  const y1 = open ? 6 : bead ? .6 * arm : hand && flat ? (flare ? arm * .79 : arm)
    : flat ? (broad ? flare ? 8.13 : 12.62 : round ? 5.26 : 4.93) : (flower ? 4.8 * stem : wideHook ? 8.6 : 5) * scale;
  const armDepth = round ? arm : great ? (broad ? 9.35 : 9.6) : broad ? 5.1 : 6.08;
  const z1 = open ? 6 : bead ? .6 * arm : hand && flat ? armDepth
    : flat ? (broad ? 4.08 : round ? 5.26 : 5.56) : (flower ? 2.63 * stem : wideHook ? 3.65 : 5) * scale;
  const endPower = flat ? (flare ? Math.max(4, section) : section) : 2;
  const straight = style === 'longBar' && (terminal === 'plain' || hook);
  // Reserve the final quarter of the stations for the short draw.
  const draw = hand ? terminal === 'plain' ? 0 : Math.min(great ? 15 : 13.5, run * .34)
    : slimFlower ? Math.min(22, run * .48) : Math.min(14, run * .34);
  function station(x: number) {
    return (hand ? !flat || flare : turned || flower) ? x < 60 ? x * (run - draw) / 60 : run + (x - 80) * draw / 20 : x * run / 80;
  }
  // Put two stations either side of the arris instead of spending
  // almost the entire section on the four planes.
  function bevel(a: number, power: number) {
    return a + .2 * Math.sin(4 * a) * (power - 2) / 30;
  }
  let direction = 1;
  function point(x: number, a: number, out: Vector3) {
    const at = station(x), u = fraction(at);
    let sy, sz, power;
    if (hand) {
      // The seat is flat under the grip. The four-sided bar is drawn
      // straight from that seat. A strap keeps its width up to the neck.
      const bearing = great ? Math.min(34, run - draw - 1) : 21;
      const shoulder = smooth(at, bearing, Math.min(great ? 74 : 58, run - draw));
      const neck = flat && !flare ? 0 : smooth(at, run - draw, run);
      const start = great ? bearing : 23;
      const taper = MathUtils.clamp((at - start) / Math.max(1, run - draw - start), 0, 1);
      const width = broad ? arm : round ? mix(y0, arm, smooth(at, bearing, great ? 57 : 46)) : mix(y0, arm, taper);
      sy = mix(width, y1, neck);
      sz = mix(mix(z0, armDepth, shoulder), z1, neck);
      power = mix(round ? mix(5.2, 2, smooth(at, great ? 32 : 14, great ? 55 : 33)) : section, endPower, neck);
      a = bevel(a, power);
    } else if (straight || (broad && flat)) {
      const shoulder = smooth(at, 14, Math.min(run, 48));
      const neck = smooth((at - 16) / (run - 16), flat ? .06 : .48, 1);
      const stock = broad ? y0 : hook ? Math.max(5.1, y0 * .89) : arm;
      sy = mix(mix(y0, stock, shoulder), y1, neck);
      sz = mix(mix(z0, broad ? 4.71 : 6.51, shoulder), z1, neck);
      power = mix(mix(12, section, shoulder), endPower, neck);
    } else {
      // Draw the depth down before the height. The last bend then flows
      // into the oval stem without a raised shoulder on the inside.
      const neck = smooth(at, run - draw, run);
      const flatten = slimFlower ? smooth(at, run - 1.45 * draw, run) : neck;
      const shoulder = smooth(at, 0, Math.min(run, broad ? 53 : 61));
      const taper = u * u * (2 - u);
      const height = round ? 7.16 : y0;
      const drawEnd = flower || turned;
      // The seat opens for the blade in depth. Its underside closes over
      // the oval of the grip even where the arm has begun to lift.
      const stock = turned ? mix(y0, arm, Math.min(1, at / (run - draw))) : mix(height, drawEnd ? arm : y1, taper);
      sy = mix(stock, y1, drawEnd ? neck : 0);
      sz = mix(mix(z0, broad ? 4.36 : round ? 6.22 : 6.54, shoulder), z1, drawEnd ? flatten : taper);
      const seatPower = round ? 3.18 : bend ? 5.6 : 8;
      power = mix(mix(seatPower, section, shoulder), endPower, flatten);
      if (bend) sy += .36 * (1 - smooth(at, 9, 29));
    }
    const c = Math.cos(a), b = Math.sin(a), r = (Math.abs(c) ** power + Math.abs(b) ** power) ** (-1 / power);
    const theta = direction * Math.atan(slopeAt(u));
    return out.set(at - sy * c * r * Math.sin(theta), direction * riseAt(u) + sy * c * r * Math.cos(theta), sz * b * r);
  }
  const pos = new Vector3(), along = new Vector3(), around = new Vector3(), temp = new Vector3();
  const axis = new Vector3(0, 0, 1);
  for (let i = 0; i < p.count; i++) {
    const side = Math.sign(p.getX(i)) || 1, raw = Math.abs(p.getX(i)) * 1000;
    // The pierced end has its own 110 mm blank and a turned stem. Draw
    // the first 16 mm of the stem short, leaving the bead and eye intact.
    const x = !open ? raw : raw <= 110 ? raw * 80 / 110 : 80 + (raw - 110) * .25 + .75 * Math.max(0, raw - 126);
    const y = p.getY(i) * 1000, z = p.getZ(i) * 1000;
    direction = reverse ? -side : 1;
    const a = open ? Math.atan2(z, y) : hand ? (uv.getX(i) - .25) * 2 * Math.PI : Math.atan2(z, y);
    let at = station(x), across = y;
    if (x <= 80.001) {
      point(x,a,pos);
      point(x+.001,a,along).sub(point(x-.001,a,temp));
      point(x,a+.0001,around).sub(point(x,a-.0001,temp)).normalize();
      along.crossVectors(around,along).normalize();
      n.setXYZ(i,side * along.x,along.y,along.z);
      t.setXYZ(i,side * around.x,around.y,around.z);
      across = (pos.y - direction * riseAt(fraction(at))) * Math.hypot(1, slopeAt(fraction(at)));
    } else {
      let advance = (x - 80) * scale;
      at = run + advance;
      let h = y * scale, w = z * scale;
      if (bead) {
        // Forge a short neck into a ball, or a moulding and a longer,
        // smaller bud. Transform the tangent frame with the profile.
        const knob = terminal === 'knob';
        const k = bud;
        const u = MathUtils.clamp((x - 84) / 6, 0, 1);
        const ratio = .6 * arm / (5 * scale);
        const delta = (knob ? 1.07 : .89) - ratio;
        const r = ratio + delta * u * u * (3 - 2 * u);
        const slope = delta * u * (1 - u);
        for (const attr of [n, t]) {
          temp.fromBufferAttribute(attr,i);
          if (attr === n) {
            temp.x = (temp.x - side * slope * (temp.y * y + temp.z * z) / r) / k;
            temp.y /= r;
            temp.z /= r;
          } else {
            temp.y = r * temp.y + side * slope * temp.x * y;
            temp.z = r * temp.z + side * slope * temp.x * z;
            temp.x *= k;
          }
          temp.normalize();
          attr.setXYZ(i,temp.x,temp.y,temp.z);
        }
        h *= r;
        w *= r;
        advance *= k;
      } else if (slimFlower) {
        // The domes share a small chart at mid-height. Recover each centre
        // from the spherical UVs and move the four leaves clear of the eye.
        const v = uv.getY(i) - .5;
        if (Math.abs(v) < .011) {
          const angle = 2 * Math.PI * uv.getX(i);
          const radius = 4.85 * Math.cos(50 * Math.PI * v);
          const dx = Math.round((x - 92.5 - radius * Math.sin(angle)) / 5.65);
          const dy = Math.round((y + radius * Math.cos(angle)) / 5.65);
          if (dx || dy) {
            advance = (12.5 + 6.32 * dx + .862 * (x - 92.5 - 5.65 * dx)) * scale;
            h = (6.32 * dy + .862 * (y - 5.65 * dy)) * scale;
            w *= .862;
          }
        } else {
          advance *= stem;
          h *= stem;
          w *= stem;
        }
        at = run + advance;
      } else if (great && hook) {
        // Draw the return out to a point. Open the bend and taper both
        // axes continuously into the last rounded cut of the blank.
        const radius = 14.6 * scale;
        const theta = Math.min(1.73, Math.atan2(advance, radius - h));
        const cut = Math.max(0, advance * Math.cos(theta) + (h - radius) * Math.sin(theta));
        const radial = (h - radius) * Math.cos(theta) - advance * Math.sin(theta) + radius;
        const taper = 1 - .63 * smooth(theta, 0, 1.73);
        const angle = theta * .94, r = radius * 1.29;
        const distance = r - radial * (wideHook ? 1.72 : 1) * taper;
        advance = distance * Math.sin(angle) + cut * taper * Math.cos(angle);
        h = r - distance * Math.cos(angle) + cut * taper * Math.sin(angle);
        w *= (wideHook ? .73 : 1) * taper;
        at = run + advance;
      } else if (wideHook) {
        // Flatten the returning tip in its own moving radial frame.
        const radius = 14.6 * scale, theta = Math.min(1.73, Math.atan2(advance, radius - h));
        const c = Math.cos(theta), b = Math.sin(theta);
        const radial = (h - radius) * c - advance * b + radius;
        const stretch = (radius - 1.72 * radial) / (radius - radial);
        advance -= .72 * radial * b;
        h += .72 * radial * c;
        w *= .73;
        for (const attr of [n, t]) {
          temp.fromBufferAttribute(attr,i).applyAxisAngle(axis,-side * theta);
          temp.x *= attr === n ? 1 / stretch : stretch;
          temp.y *= attr === n ? 1 / 1.72 : 1.72;
          temp.z *= attr === n ? 1 / .73 : .73;
          temp.applyAxisAngle(axis,side * theta).normalize();
          attr.setXYZ(i,temp.x,temp.y,temp.z);
        }
      } else if (flat && (y || z)) {
        // The UV chart retains the original angle as the flare widens.
        const b = (uv.getX(i) - .25) * 2 * Math.PI;
        const angle = hand ? bevel(b, endPower) : b, c = Math.cos(angle), s = Math.sin(angle);
        if (hand) {
          if (Math.abs(Math.cos(b)) > .001) h = y * c / Math.cos(b);
          else h = 0;
          if (Math.abs(Math.sin(b)) > .001) w = z * s / Math.sin(b);
          else w = 0;
        }
        const r = (Math.abs(c) ** endPower + Math.abs(s) ** endPower) ** (-1 / endPower);
        h = (hand ? h : y) * y1 * r / 5;
        w = (hand ? w : z) * z1 * r / 5;
        const ny = Math.sign(c) * Math.abs(c) ** endPower / Math.max(.001, Math.abs(h));
        const nz = Math.sign(s) * Math.abs(s) ** endPower / Math.max(.001, Math.abs(w));
        const rad = Math.hypot(n.getY(i), n.getZ(i)) / Math.hypot(ny, nz);
        temp.set(n.getX(i), ny * rad, nz * rad).normalize();
        n.setXYZ(i, temp.x, temp.y, temp.z);
        temp.set(0, -nz, ny).normalize();
        t.setXYZ(i, temp.x, temp.y, temp.z);
      }
      across = h;
      pos.set(advance,h,w).applyAxisAngle(axis,direction * turn);
      pos.x += run;
      pos.y += direction * lift;
      for (const attr of [n, t]) {
        temp.fromBufferAttribute(attr,i).applyAxisAngle(axis,side * direction * turn);
        attr.setXYZ(i,temp.x,temp.y,temp.z);
      }
    }
    if (span > half && pos.x > 34) {
      at = pos.x = 34 + (pos.x - 34) * (half - 34) / (span - 34);
    }
    p.setXYZ(i,side * pos.x / 1000,pos.y / 1000,pos.z / 1000);
    chart.setXY(i,side * at / 1000,across / 1000);
  }
  geo.setAttribute('engraveUv',chart);
  if (great && (hook || open || span > half)) smoothCharts(geo);
  if (LOW_TIER && (hand || !straight)) smoothCasting(geo);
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

function extendGeometry(geo: BufferGeometry, added: number) {
  const count = geo.attributes.position.count;
  for (const [name, old] of Object.entries(geo.attributes)) {
    const dst = new Float32BufferAttribute(new Float32Array((count + added) * old.itemSize), old.itemSize);
    for (let i = 0; i < count; i++) for (let k = 0; k < old.itemSize; k++) dst.setComponent(i, k, old.getComponent(i, k));
    geo.setAttribute(name, dst);
  }
}

/** Reconstruct the curve between the stations of a light casting from
 * its two tangent planes. Split every edge once, including UV seams. */
export function smoothCasting(geo: BufferGeometry) {
  const edges = new Map<number, number>(), pairs: number[] = [], faces: number[] = [];
  const count = geo.attributes.position.count, idx = geo.index!.array;
  function middle(a: number, b: number) {
    const key = Math.min(a, b) * count + Math.max(a, b);
    let at = edges.get(key);
    if (at === undefined) {
      at = count + pairs.length / 2;
      edges.set(key, at);
      pairs.push(a, b);
    }
    return at;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i+1], c = idx[i+2];
    const x = middle(a, b), y = middle(b, c), z = middle(c, a);
    faces.push(a, x, z, x, b, y, z, y, c, x, y, z);
  }
  extendGeometry(geo, pairs.length / 2);
  for (const [name, dst] of Object.entries(geo.attributes)) {
    for (let j = 0; j < pairs.length; j += 2) for (let k = 0; k < dst.itemSize; k++) {
      const a = dst.getComponent(pairs[j], k), b = dst.getComponent(pairs[j+1], k);
      dst.setComponent(count + j / 2, k, k === 3 && name === 'tangent' ? a : (a + b) / 2);
    }
  }
  const { position, normal, tangent } = geo.attributes;
  const dp = new Vector3(), dn = new Vector3(), v = new Vector3(), w = new Vector3();
  for (let j = 0; j < pairs.length; j += 2) {
    const a = pairs[j], b = pairs[j+1], i = count + j / 2;
    dp.fromBufferAttribute(position, b).sub(w.fromBufferAttribute(position, a));
    dn.fromBufferAttribute(normal, b).sub(w.fromBufferAttribute(normal, a));
    v.fromBufferAttribute(normal, i).normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
    const offset = MathUtils.clamp(dp.dot(dn) / 8, -.00018, .00018);
    w.fromBufferAttribute(position, i).addScaledVector(v, offset);
    position.setXYZ(i, w.x, w.y, w.z);
    w.fromBufferAttribute(tangent, i);
    w.addScaledVector(v,-w.dot(v)).normalize();
    tangent.setXYZ(i, w.x, w.y, w.z);
  }
  geo.setIndex(faces);
}

/** Lay two wires in the annular channel on each face. Evaluate the helix
 * in the plane of the wheel so its ends meet after a whole number of lays. */
export function estocBraid(geo: BufferGeometry, low: boolean) {
  const count = geo.attributes.position.count;
  const steps = low ? 168 : 216, sides = low ? 8 : 10, strand = steps * sides;
  extendGeometry(geo, 4 * strand);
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
