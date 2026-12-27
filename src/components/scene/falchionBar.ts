import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardTerminal, SwordConfig } from '../../store/configStore';
import type { FalchionDisc } from '../../lib/falchion';
import { guardDef } from '../../presets/guardShapes';
import { drawStations, estocBar, smoothCasting } from './estocForge';
import { fourLeaf } from './armingBar';
import { roundSeat, smoothCharts } from './greatBar';
import { fitSkin } from './bastardFit';

const { smoothstep: smooth, lerp: mix } = MathUtils;
const lengths = { plain: 1.32, knob: 21.9, finial: 27, hooked: 17.57, flared: 24.7, quatrefoil: 26 };

// Use the same crowned die as the larger two-hander, scaled to this stock.
const scale = .78, armRadius = 9.6 * scale;

export function bendBar(stock: BufferGeometry, guard: SwordConfig['guard'], end: GuardTerminal, north = false) {
  const { style, cm, mm } = guard;
  const def = guardDef(style, north ? 'vikingSword' : 'falchion', cm, mm);
  if (!north && style === 'longBar' && end === 'hooked') return estocBar(stock, style, end, def, .00965, 'falchion');

  const round = style === 'roundCross', arch = style === 'arched', straight = style === 'longBar';
  const flower = end === 'quatrefoil', flare = end === 'flared', flat = end === 'plain' || flare;
  const half = def.width * 500, height = def.secY * 1000;
  const size = Math.min(1, half / 76) * (end === 'finial' ? .92 : 1);
  const bend = def.tipY * (north ? 1000 : arch ? 1190 : 740);
  // Continue the tangent through the rigid end. The deep arch tightens
  // towards its tips, the gentler bow has nearly constant curvature.
  const power = arch ? 2.58 : 2;
  const run = Math.max(37, half - lengths[end] * size / Math.hypot(1, power * bend / half));
  const lift = bend * run / (run + power * (half - run));
  const seat = Math.min(25, run - 11);
  const geo = stock.clone(), die = new Vector3();
  drawStations(geo, flower ? 6 : round ? 4 : 3, .08);
  if (end === 'knob' || end === 'finial') smoothCasting(geo, .079999);
  const { position: p, uv } = geo.attributes;
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  const petals = flower && new Float32BufferAttribute(new Float32Array(p.count * 3), 3);
  let extent = 0;
  for (let i = 0; i < p.count; i++) {
    const side = Math.sign(p.getX(i)) || 1, raw = Math.abs(p.getX(i)) * 1000;
    const a = ((uv.getX(i) % 1) - .25) * 2 * Math.PI;
    const c = Math.cos(a), s = Math.sin(a);
    // The quatrefoil is struck from the same closed blank as the knob.
    const v = 2 * Math.abs(uv.getY(i) - .5);
    const u = Math.min(1, flower ? v / .5 : raw / 80);
    let at = run * u, y = 0, z = 0, advance = 0;
    const shoulder = round ? .46 : 0;
    const arm = Math.max(0, u - shoulder) / (1 - shoulder);
    if (round && u <= shoulder) {
      roundSeat(44 * u / shoulder, a, seat / scale, 11.9, 10.64, 9.6, die).multiplyScalar(scale);
      at = die.x;
      y = die.y;
      z = die.z;
    } else if (flower && v > .5) {
      const phase = (v - .5) * 2;
      const lat = Math.PI * (.085 + .915 * Math.max(0, (phase - .25) / .75));
      const leaf = fourLeaf(-Math.cos(lat), Math.sin(lat) * c, Math.sin(lat) * s, s, phase);
      advance = size * (leaf.along - 5 * Math.min(1, phase * 4));
      y = size * leaf.radial;
      z = size * leaf.face * (1 - .32 * smooth(phase, .16, .32));
    } else if (raw > 80.001 && !flat) {
      advance = (raw - 80) * size;
      y = p.getY(i) * 1000 * size;
      z = p.getZ(i) * 1000 * size;
      if (end === 'knob') {
        const d = Math.abs(raw - 82.78);
        const collar = 1 + .19 * (1 - smooth(d, .41, 1.35)) - .038 * Math.exp(-(((d - 1.57) / .38) ** 2));
        y *= collar;
        z *= collar;
      }
    } else {
      if (round) at = mix(seat + 2.4 * scale, run, arm);
      // File the corners continuously into the oval neck. Keep the
      // shoulder small and the centre thick enough to carry the grip.
      const taper = straight ? 1 - Math.exp(-((arm * 3.35) ** 2)) : smooth(arm, 0, 1);
      // The broad northern blade enters a level bearing across its
      // full 56 mm width. Draw down only past the shoulders.
      const bearing = north && !bend ? (flare ? 27.4 : 29.8) / run : 0;
      const draw = flat ? 0 : smooth(arm, north ? Math.max(.55, bearing) : .32, 1);
      const section = round ? 2 : 5.5;
      const k = (Math.abs(c) ** section + Math.abs(s) ** section) ** (-1 / section);
      const h = north ? (flare ? 5.55 : height * .84) : straight ? 4.85 : arch ? 5.65 : 4.97;
      const neck = size * (flower ? 2.64 : 5);
      y = c * mix(k * (round ? armRadius : mix(height, h, bearing ? smooth(arm, bearing, 1) : taper)), neck, draw);
      z = s * mix(k * (round ? armRadius : north ? mix(12.81, 10.36, taper) : mix(9.48, 7.72, taper)), flower ? 2.1 * size : neck, draw);
      if (raw > 80.001) {
        advance = (raw - 80) * size;
        if (!flare) {
          // Carry the file round the chamfer onto a low domed end face.
          const radius = Math.hypot(p.getY(i), p.getZ(i)) * 200;
          advance += 1.04 * size * (1 - radius * radius);
        }
        // Ease both axes of the flare off the tangent of the arm.
        const open = flare ? smooth(advance, 0, 5) : 1;
        y *= Math.abs(c) > .0001 ? mix(1, p.getY(i) * 200 / c, open) : 0;
        z *= Math.abs(s) > .0001 ? mix(1, p.getZ(i) * 200 / s, open) : 0;
      }
    }
    const slope = power * lift / run * u ** (power - 1);
    const cos = 1 / Math.hypot(1, slope);
    const x = at + cos * (advance - slope * y);
    const rise = lift * u ** power + cos * (y + slope * advance);
    p.setXYZ(i, side * x / 1000, rise / 1000, z / 1000);
    extent = Math.max(extent, x);
    // Lay the satin along the centre line, including the return of a hook.
    let along = at + advance, grain = y;
    if (advance && end === 'hooked') {
      const radius = 14.6 * size, theta = Math.min(1.73, Math.atan2(advance, radius - y));
      grain = radius + (y - radius) * Math.cos(theta) - advance * Math.sin(theta);
      along = run + radius * theta;
    }
    // Developed coordinates of the casting for the brush and central punch.
    if (petals) petals.setXYZ(i, advance / size - 16, y / size, 0);
    chart.setXY(i, side * along / 1000, grain / 1000);
  }
  if (north) {
    // At every station, measure the dressed face perpendicular to its
    // tangent. The same coordinates fan out on a flare and turn on a hook.
    const wire = geo.attributes._wire;
    const heights = new Map<number, number>();
    const length = run + size * (flare ? 22.25 : end === 'hooked' ? 22.4 : -3.2);
    for (let i = 0; i < p.count; i++) {
      const row = uv.getY(i);
      heights.set(row, Math.max(heights.get(row) ?? 0, Math.abs(chart.getY(i)) * 1000));
    }
    for (let i = 0; i < p.count; i++) {
      const height = heights.get(uv.getY(i))!;
      wire.setXYZW(i, chart.getX(i) * 1000, chart.getY(i) * 1000, length, Math.max(.9, .76 * height - .35));
    }
  }
  if (petals) geo.setAttribute('surfZone', petals);
  geo.setAttribute('engraveUv', chart);
  geo.scale(half / extent, 1, 1);
  smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// The named grips have broad feet that disappear into their own round
// pommels. Plane only the part that enters a free fitting's smaller neck.
export function seatGrip(geo: BufferGeometry, disc: FalchionDisc) {
  if (disc === 'arms' || disc === 'beasts') return geo;
  const rim = disc === 'estocWheel' || disc === 'ornateCap';
  return fitSkin(geo, p => {
    const end = 1 - MathUtils.smoothstep(p.y, -.053, -.025);
    p.x *= 1 - (rim ? .3 : .14) * end;
    p.z *= 1 - (rim ? .32 : .11) * end;
  });
}

// A free cross is slimmer in the middle than the Durham one. Shave the end of the timber, most of it in the last
// centimetre, so that it goes into the metal a millimetre inside its outline. `depth` is how far the grip's end sits
// above the cross's underside.
export function shaveTimber(geo: BufferGeometry, depth: number, coarse = false) {
  if (coarse) {
    // The Durham handle has few rings along it. Turn it onto the bars' axis and add some for the curve.
    geo = geo.clone().rotateZ(-Math.PI / 2);
    drawStations(geo, 3, .0545);
    geo.rotateZ(Math.PI / 2);
  }
  geo.computeBoundingBox();
  const mouth = geo.boundingBox!.max.y - depth, { position, _wire } = geo.attributes;
  let half = 0;
  for (let i = 0; i < position.count; i++) if (position.getY(i) > mouth - .001) half = Math.max(half, Math.abs(position.getX(i)));
  const cut = (y: number) => MathUtils.clamp((y - mouth) / .016 + 1, 0, 1) ** 2;
  const mesh = fitSkin(geo, p => {
    const k = cut(p.y);
    p.x *= mix(1, Math.min(1, .0124 / half), k);
    p.z *= 1 - .1 * k;
  });
  // The shader reads the end from the wrap's length: carry it past 1 at the mouth.
  const wrap = new Float32BufferAttribute(new Float32Array(position.count * 4), 4);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), at = (y - mouth) / .11;
    wrap.setXYZW(i, _wire.getX(i), mix(_wire.getY(i), 1.012 + at, cut(y)), _wire.getZ(i), _wire.getW(i));
  }
  return mesh.setAttribute('_wire', wrap);
}

// Keep the grip bearing and the lower band at their original stations.
export function lobedCap(geo: BufferGeometry, five: boolean) {
  const uv = geo.attributes.uv;
  return fitSkin(geo, (p, i) => {
    if (uv.getY(i) > .27) {
      // Bed the roots of the lobes just inside the underside of the bar.
      p.z *= 1 + .21 * smooth(p.y, -.0015, five ? .008 : .012);
      p.y += .00215 * smooth(p.y, -.003, five ? .009 : .013);
    }
    if (five) {
      const h = Math.max(0, .006 - p.y);
      p.y += h * (.14 + 8 * h);
    } else {
      const valley = Math.exp(-(((Math.abs(p.x) - .015) / .0038) ** 2));
      p.z *= 1 - .18 * valley * (1 - smooth(p.y, 0, .011));
      p.y += 8 * Math.max(0, -.006 - p.y) ** 2;
    }
  });
}
