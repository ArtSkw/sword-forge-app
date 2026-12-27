import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';
import { roundSeat, smoothCharts } from './greatBar';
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
export function estocBar(stock: BufferGeometry, style: GuardStyle, terminal: GuardTerminal, d: GuardDef, depth: number, hand: boolean | 'great' | 'falchion' = false) {
  const geo = stock.clone();
  const falchion = hand === 'falchion', great = hand === 'great', open = great && terminal === 'quatrefoil';
  // A custom span can be shorter than the combined shoulders, necks
  // and ends. Draw those at full length, then shorten the finished bar.
  const lengthScale = hand && !great ? Math.min(1, d.width / .185) : 1;
  if (hand) {
    const steps = lengthScale < 1 ? 7 : style === 'roundCross' ? 5 : great && style === 'flatBroad' ? 4 : 3;
    const finial = great && style === 'roundCross' && terminal === 'finial';
    drawStations(geo, (LOW_TIER || finial) && steps > 3 ? steps - 1 : steps, open ? .110 : .080);
  }
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal'), t = geo.getAttribute('tangent');
  const uv = geo.getAttribute('uv');
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  const broad = style === 'flatBroad', round = style === 'roundCross', flare = terminal === 'flared';
  const blank = LOW_TIER && great && round ? p.clone() : undefined;
  const flat = terminal === 'plain' || flare;
  const reverse = hand && style === 'recurved';
  const section = round ? 2 : hand ? 32 : broad || style === 'longBar' ? 8 : 3.2;
  const half = d.width * 500 / lengthScale, bend = reverse ? half * .32 : falchion ? d.tipY * (style === 'arched' ? 1260 : 870) : hand ? d.tipY * 1350 : d.tipY * 1000;
  const flower = terminal === 'quatrefoil', hook = terminal === 'hooked';
  const y0 = d.secY * 1000, z0 = depth * 1000;
  const curved = style === 'curvedDown';
  const wideHook = broad && hook;
  const turned = broad && !flat;
  const arm = falchion ? (round ? 5.75 : curved ? 5.15 : style === 'arched' ? 6.15 : 4.65)
    : great ? (broad ? y0 : round ? 8.6 : 5.85) : hand ? (broad ? 11.6 : round ? 7.12 : curved || reverse ? 6.55 : 5.55)
    : broad ? 10.65 : round ? 5.85 : y0 * .88;
  // Four equal leaves span 21 mm on the blank, the root spans 9.6 mm.
  const slimFlower = flower && !open && (hand || !broad);
  const size = great ? (open ? 1 : hook ? 1.53 : broad ? 1.49 : terminal === 'knob' ? 1.38 : 1.27)
    : hand ? flower ? (broad ? 1.3 : 1.7) * arm / 10.5
    : falchion ? (terminal === 'knob' ? 1 : .91) : Math.min(1, half / 72) * (broad ? 1.25 : terminal === 'knob' ? 1.15 : 1.03)
    : flower ? (broad ? 1.3 : round ? 1.82 : 1.78) * arm / 10.5 : Math.min(1, half / 76) * (broad ? 1.09 : curved ? .92 : 1);
  const scale = falchion ? size * Math.min(1, d.width / .16) : size;
  const stem = hand && flower ? .78 : slimFlower ? .8 : 1;
  const bud = hand && terminal === 'finial' ? 1.15 : 1;
  const end = open ? 17 : great && hook ? (wideHook ? 35.1 : 32.8) : ends[terminal] * scale * bud;
  // A short measured span still needs the full blade seat. Compress
  // only the stock beyond it, including the end, to keep the span.
  const span = great ? Math.max(half, end + (round ? 56 : 50)) : half;
  let run = span - end / Math.hypot(1, 2 * bend / half);
  const mix = MathUtils.lerp;
  // A shallow crown at the seat, falling into a progressively tighter arc.
  // Continue the tangent through the rigid end to the specified tip height.
  // Keep the full blade shoulder under the descending half of the S.
  // The single-edged blade is broad at the shoulder. Keep the centre
  // level across its full width, including on the shortest arch.
  const seat = falchion ? 28 / lengthScale : reverse ? Math.min(23, run * .6) : 0;
  // A hook past the steep arch turns back over the arm: its bend lies outermost, not its tip. Let the arm out until
  // the bend reaches the span.
  if (falchion && hook && style === 'arched') for (let i = 0; i < 4; i++) {
    const lean = Math.atan(2.56 * bend / (run - seat + 2.56 * (half - run)));
    run = span - end + 12.6 * scale * Math.sin(lean);   // the bend turns about a point 12.6 mm above the arm
  }
  const arc = run - seat;
  const fraction = (at: number) => reverse || falchion ? Math.max(0, at - seat) / arc : at / run;
  const lift = bend * arc / (arc + 2.56 * (half - run));
  const slopeAt = (u: number) => lift / arc * u * (.88 + 1.68 * u);
  const riseAt = (u: number) => lift * u * u * (.44 + .56 * u);
  const turn = Math.atan(slopeAt(1));
  const bead = hand && (terminal === 'knob' || terminal === 'finial');
  const neckRadius = Math.min(.6 * arm, great ? 6.7 : 5.6);
  const armDepth = round ? arm : falchion ? 7.75 : great ? (broad ? 9.35 : 9.6) : broad ? 5.1 : 6.08;
  const y1 = open ? 6 : bead ? neckRadius : hand && flat ? arm
    : flat ? (broad ? flare ? 8.13 : 12.62 : round ? 5.26 : 4.93) : (flower ? 4.8 * stem : wideHook ? 8.6 : 5) * scale;
  const z1 = open ? 6 : bead ? neckRadius : hand && flat ? armDepth
    : flat ? (broad ? 4.08 : round ? 5.26 : 5.56) : (flower ? 2.63 * stem : wideHook ? 3.65 : 5) * scale;
  const endPower = hand && flat ? section : flat ? (flare ? Math.max(4, section) : section) : 2;
  const straight = style === 'longBar' && (terminal === 'plain' || hook);
  // Hold the strap parallel until the short draw into its terminal.
  const draw = hand ? flat ? 0 : Math.min(great ? hook ? 34 : 15 : broad ? 14.8 : 13.5, run * .34)
    : slimFlower ? Math.min(22, run * .48) : Math.min(14, run * .34);
  // The full section under the blade. On the round bar a short block
  // ends there at a clean flat face.
  const bearing = great ? Math.min(34, run - draw - 1) : 21, block = falchion ? seat : great ? bearing : 25.5;
  const shoulderLength = falchion ? 5.2 : 2.4;
  function station(x: number) {
    if (hand) {
      // Spend the extra sections on the shoulders of the round bar and the neck.
      const last = draw ? 56 : 80;
      if (x > last) return run + (x - 80) * draw / 24;
      // Spend the stations on the short taper, not on the flat blade seat.
      if (falchion && !round && lengthScale < 1)
        return x < 22 ? x * seat / 22 : seat + (x - 22) * (run - draw - seat) / (last - 22);
      if (!round) return x * (run - draw) / last;
      if (x < 8) return x * block / 8;
      if (x < 44) return block + (falchion ? shoulderLength * (x - 8) / 36 : (x - 8) / 15);
      return block + shoulderLength + (x - 44) * (run - draw - block - shoulderLength) / (last - 44);
    }
    return turned || flower ? x < 60 ? x * (run - draw) / 60 : run + (x - 80) * draw / 20 : x * run / 80;
  }
  // Put two stations either side of the arris instead of spending
  // almost the entire section on the four planes.
  function bevel(a: number, power: number) {
    return a + .2 * Math.sin(4 * a) * (power - 2) / 30;
  }
  const shorten = (x: number) => 34 + (x - 34) * (half - 34) / (span - 34);
  let direction = 1;
  function point(x: number, a: number, out: Vector3) {
    if (great && round && x < 44) return roundSeat(x, a, block, y0, z0, arm, out);
    const at = station(x), u = fraction(at);
    let sy, sz, power;
    if (hand) {
      // Interpolate corresponding points of two finished sections. Varying
      // the exponent through the neck concentrates the whole turn at its tip.
      const shoulder = smooth(at, bearing, great ? run - draw : Math.min(58, run - draw));
      const start = falchion ? seat : great ? bearing : 23;
      const f = MathUtils.clamp((at - start) / Math.max(1, run - draw - start), 0, 1);
      // A falchion leaves the middle of the taper straight, easing just the ends.
      let taper = !falchion ? f : f < .2 ? 3.125 * f * f : f > .8 ? 1 - 3.125 * (1 - f) ** 2 : 1.25 * f - .125;
      // Level the edges out before they open into a flare or a hook.
      if (great && (flare || hook)) taper = 1.25 * (f - Math.max(0, f - .6) ** 2 / .8);
      const width = broad ? arm : round ? y0 : mix(y0, arm, taper);
      const depth = round ? z0 : mix(z0, armDepth, falchion ? taper : shoulder);
      const edge = bevel(a, 32), c = Math.cos(edge), b = Math.sin(edge);
      const r = (c ** 32 + b ** 32) ** (-1 / 32);
      const neck = draw ? (great && hook ? MathUtils.smootherstep : smooth)(at, run - draw, run) : 0;
      const turn = round ? smooth(at, block, block + shoulderLength) : neck;
      const y = mix(width * c * r, (round ? mix(arm, y1, neck) : y1) * Math.cos(a), turn);
      const z = mix(depth * b * r, (round ? mix(arm, z1, neck) : z1) * Math.sin(a), turn);
      const theta = direction * Math.atan(slopeAt(u));
      return out.set(at - y * Math.sin(theta), direction * riseAt(u) + y * Math.cos(theta), z);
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
      if (great && round) at = pos.x;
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
        const ratio = neckRadius / (5 * scale);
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
            // The hand-and-a-half's leaves are broad, low domes that meet at their sides.
            const reach = hand ? 6.9 : 6.32, size = hand ? 1.09 : .862, dome = hand ? .74 : .862;
            advance = (12.5 + reach * dx + size * (x - 92.5 - 5.65 * dx)) * scale;
            h = (reach * dy + size * (y - 5.65 * dy)) * scale;
            w *= dome;
            if (hand) for (const attr of [n, t]) {
              temp.fromBufferAttribute(attr, i);
              temp.z *= attr === n ? size / dome : dome / size;
              temp.normalize();
              attr.setXYZ(i, temp.x, temp.y, temp.z);
            }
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
        if (hand && flare && Math.abs(c) > .001) {
          // The flare opens directly from the parallel strap. Scale the
          // increase alone, then preserve the turn over the lip.
          const radius = h / (c * r);
          const gain = broad && !great ? .36 : .62;
          h *= 1 - (1 - gain) * (x > 104.18 ? 1 - 5 / 11.836 : 1 - y1 / radius);
        }
        const ny = Math.sign(c) * Math.abs(c) ** endPower / Math.max(.001, Math.abs(h));
        const nz = Math.sign(s) * Math.abs(s) ** endPower / Math.max(.001, Math.abs(w));
        const rad = Math.hypot(n.getY(i), n.getZ(i)) / Math.hypot(ny, nz);
        temp.set(n.getX(i), ny * rad, nz * rad).normalize();
        n.setXYZ(i, temp.x, temp.y, temp.z);
        temp.set(0, -nz, ny).normalize();
        t.setXYZ(i, temp.x, temp.y, temp.z);
      }
      across = h;
      if (hand && hook) {
        const radius = 14.6 * scale * (great ? 1.29 : 1);
        const theta = Math.min(great ? 1.73 * .94 : 1.73, Math.atan2(advance, radius - h));
        across = radius + (h - radius) * Math.cos(theta) - advance * Math.sin(theta);
        at = run + radius * theta;
      }
      pos.set(advance,h,w).applyAxisAngle(axis,direction * turn);
      pos.x += run;
      pos.y += direction * lift;
      for (const attr of [n, t]) {
        temp.fromBufferAttribute(attr,i).applyAxisAngle(axis,side * direction * turn);
        attr.setXYZ(i,temp.x,temp.y,temp.z);
      }
    }
    // Run the grain of the two-hander along the narrow faces too, and on
    // through the neck, in step with the edges of the drawn section.
    if (great && !(open && x > 80) && !(flat && Math.abs(n.getX(i)) > .7)) {
      const edge = bevel(a, 32), c = Math.cos(edge), b = Math.abs(Math.sin(edge));
      if (Math.abs(c) > b) across = Math.sign(c) * (y0 + z0 * (1 - b / Math.abs(c)));
      else if ((round && flare || bead) && x > 80) across = y1 * Math.cos(a);
    }
    if (span > half && pos.x > 34) at = pos.x = shorten(pos.x);
    p.setXYZ(i,side * pos.x / 1000,pos.y / 1000,pos.z / 1000);
    chart.setXY(i,side * at / 1000,across / 1000);
  }
  geo.setAttribute('engraveUv',chart);
  if (lengthScale < 1) geo.scale(lengthScale, 1, 1);
  if (great && (hook || open || span > half)) smoothCharts(geo, () => {
    // Area weighting across the end face would soften the shoulder.
    if (round) for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getX(i)) < (block + 1) / 1000) geo.attributes.normal.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i));
    }
  });
  else if (great && flare && !round) {
    // Take the slope of the flare from the finished surface, and the turn
    // over its edges from the drawn section, so they run on from the arm.
    const drawn = n.clone();
    smoothCharts(geo, () => {
      const cut = geo.attributes.normal;
      for (let i = 0; i < cut.count; i++) {
        const y = drawn.getY(i), z = drawn.getZ(i);
        const r = Math.hypot(cut.getY(i), cut.getZ(i)) / Math.max(.001, Math.hypot(y, z));
        cut.setXYZ(i, cut.getX(i), y * r, z * r);
      }
    });
  }
  if (blank) {
    // At the narrow return an interpolated tangent plane can pass through
    // the arm. Evaluate each new midpoint on the same die as its neighbours.
    smoothCasting(geo, 0, (a, b, mid) => {
      const x = Math.abs(blank.getX(a) + blank.getX(b)) * (open ? 40000 / 110 : 500);
      if (x >= 44) return;
      const side = Math.sign(mid.x);
      const angle = open ? Math.atan2(blank.getZ(a) + blank.getZ(b), blank.getY(a) + blank.getY(b))
        : (uv.getX(a) + uv.getX(b) - .5) * Math.PI;
      roundSeat(x, angle, block, y0, z0, arm, mid);
      mid.x = side * (span > half && mid.x > 34 ? shorten(mid.x) : mid.x);
      mid.multiplyScalar(.001);
    });
  } else if (LOW_TIER && (hand || !straight)) smoothCasting(geo);
  // The two-hander's balls and buds are large enough to show their facets.
  else if (great && bead) smoothCasting(geo, (span > half ? shorten(run) : run) / 1000 - .000001);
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

// The shared blank has only a handful of sections between neck and
// shoulder. Insert rings before bending it, leaving the cast ends intact.
export function drawStations(geo: BufferGeometry, steps: number, reach: number) {
  const { position, uv } = geo.attributes;
  const rings = new Map<number, number[]>();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    if (Math.abs(x) > reach + .000001) continue;
    if (!rings.has(x)) rings.set(x, []);
    rings.get(x)!.push(i);
  }
  const rows = [...rings.values()].sort((a, b) => position.getX(a[0]) - position.getX(b[0]));
  for (const row of rows) row.sort((a, b) => uv.getX(a) - uv.getX(b));
  const indices = geo.index!.array, faces: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (Math.max(Math.abs(position.getX(a)), Math.abs(position.getX(b)), Math.abs(position.getX(c))) > reach + .000001) faces.push(a, b, c);
  }
  const count = rows[0].length;
  let next = position.count;
  extendGeometry(geo, (rows.length - 1) * (steps - 1) * count);
  for (let i = 1; i < rows.length; i++) {
    const start = rows[i - 1], end = rows[i];
    let prev = start;
    for (let j = 1; j <= steps; j++) {
      const row = j === steps ? end : start.map(() => next++);
      for (let k = 0; k < count; k++) {
        if (row !== end) for (const attr of Object.values(geo.attributes)) {
          for (let d = 0; d < attr.itemSize; d++) {
            attr.setComponent(row[k], d, MathUtils.lerp(attr.getComponent(start[k], d), attr.getComponent(end[k], d), j / steps));
          }
        }
        if (k) faces.push(prev[k - 1], prev[k], row[k], prev[k - 1], row[k], row[k - 1]);
      }
      prev = row;
    }
  }
  geo.setIndex(faces);
}

/** Reconstruct the curve between the stations of a light casting from
 * its two tangent planes. Split every edge once, including UV seams.
 * On a long bar, `from` leaves the arms inside that distance as they are. */
export function smoothCasting(geo: BufferGeometry, from = 0, project?: (a: number, b: number, mid: Vector3) => void) {
  const edges = new Map<number, number>(), pairs: number[] = [], faces: number[] = [], arms: number[] = [];
  const count = geo.attributes.position.count, idx = geo.index!.array;
  const reach = (i: number) => Math.abs(geo.attributes.position.getX(i));
  const edge = (a: number, b: number) => Math.min(a, b) * count + Math.max(a, b);
  function middle(a: number, b: number) {
    let at = edges.get(edge(a, b));
    if (at === undefined) {
      at = count + pairs.length / 2;
      edges.set(edge(a, b), at);
      pairs.push(a, b);
    }
    return at;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i+1], c = idx[i+2];
    if (from && Math.min(reach(a), reach(b), reach(c)) < from) {
      arms.push(a, b, c, b, c, a, c, a, b);
      continue;
    }
    const x = middle(a, b), y = middle(b, c), z = middle(c, a);
    faces.push(a, x, z, x, b, y, z, y, c, x, y, z);
  }
  // A face of the arm that meets the finer end is halved along the shared edge.
  for (let i = 0; i < arms.length; i += 9) {
    let k = 0;
    while (k < 9 && !edges.has(edge(arms[i+k], arms[i+k+1]))) k += 3;
    const [a, b, c] = arms.slice(i + k % 9, i + k % 9 + 3), m = edges.get(edge(a, b));
    if (m === undefined) faces.push(a, b, c);
    else faces.push(a, m, c, m, b, c);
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
    project?.(a, b, w);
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
