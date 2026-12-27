import { Float32BufferAttribute, MathUtils, type BufferGeometry } from 'three';
import type { GuardTerminal, SwordConfig } from '../../store/configStore';
import type { FalchionDisc } from '../../lib/falchion';
import { guardDef } from '../../presets/guardShapes';
import { drawStations, estocBar, smoothCasting } from './estocForge';
import { fourLeaf } from './armingBar';
import { smoothCharts } from './greatBar';
import { fitSkin } from './bastardFit';

const { smoothstep: smooth, lerp: mix } = MathUtils;
const lengths = { plain: 1.32, knob: 21.9, finial: 27, hooked: 17.57, flared: 24.7, quatrefoil: 26 };

// The round arms leave the crowned cheeks through a rolled shoulder,
// with a narrow land and a root fillet. Dimensions in millimetres.
const armRadius = 7.6;
function roundSeat(t: number, c: number, s: number, half: number) {
  const q = Math.atan2(Math.abs(s), Math.abs(c)) * 2 / Math.PI;
  const bevel = MathUtils.clamp(2 * q - .5, 0, 1);
  const face = Math.min(1, 4 * (1 - q));
  const crown = 1 - smooth(t, 0, .35);
  const tilt = MathUtils.clamp((t - .35) / .32, 0, 1) * Math.PI / 2;
  const roll = 1 - Math.cos(tilt);
  const shoulder = MathUtils.clamp((t - .67) / .18, 0, 1);
  const root = Math.max(0, (t - .85) / .15) * Math.PI / 2;
  const r = armRadius + .38 * (1 - Math.sin(root));
  const x = t < .35 ? (half - 3.2) * t / .35
    : half - 3.2 * (1 - Math.sin(tilt)) + .38 * (1 - Math.cos(root));
  // Ease the chamfer into the flat on one side and the crown on the other.
  const ease = (u: number, slope: number) => u * (1 + (1 - slope) * (1 - u ** 6) / 6);
  const flat = 5.3 + .95 * crown;
  const yRoll = 3 - .22 * roll, zRoll = 3 - .87 * roll;
  const y = flat * face + yRoll * ease(1 - bevel, 0);
  const z = (5.3 + .29 * crown) * Math.min(1, 4 * q)
    + zRoll * ease(bevel, 1.6 / flat * (7 / 6) * yRoll / zRoll) + .8 * (1 - face * face);
  return { x, y: mix(Math.sign(c) * y, r * c, shoulder), z: mix(Math.sign(s) * z, r * s, shoulder) };
}

export function bendBar(stock: BufferGeometry, guard: SwordConfig['guard'], end: GuardTerminal) {
  const { style, cm, mm } = guard;
  const def = guardDef(style, 'falchion', cm, mm);
  if (style === 'longBar' && end === 'hooked') return estocBar(stock, style, end, def, .00965, 'falchion');

  const round = style === 'roundCross', arch = style === 'arched', straight = style === 'longBar';
  const flower = end === 'quatrefoil', flare = end === 'flared', flat = end === 'plain' || flare;
  const half = def.width * 500, height = def.secY * 1000;
  const size = Math.min(1, half / 76) * (end === 'finial' ? .92 : 1);
  const bend = def.tipY * (arch ? 1190 : 740);
  // Continue the tangent through the rigid end. The deep arch tightens
  // towards its tips, the gentler bow has nearly constant curvature.
  const power = arch ? 2.58 : 2;
  const run = Math.max(37, half - lengths[end] * size / Math.hypot(1, power * bend / half));
  const lift = bend * run / (run + power * (half - run));
  const seat = Math.min(25, run - 11);
  const geo = stock.clone();
  drawStations(geo, flower ? 6 : round ? 4 : 3, .08);
  if (end === 'knob' || end === 'finial') smoothCasting(geo, .079999);
  const { position: p, uv } = geo.attributes;
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  let extent = 0;
  for (let i = 0; i < p.count; i++) {
    const side = Math.sign(p.getX(i)) || 1, raw = Math.abs(p.getX(i)) * 1000;
    const a = ((uv.getX(i) % 1) - .25) * 2 * Math.PI;
    const c = Math.cos(a), s = Math.sin(a);
    // The quatrefoil is struck from the same closed blank as the knob.
    // Its last meridians turn into four overlapping domes in one skin.
    const v = 2 * Math.abs(uv.getY(i) - .5);
    const u = Math.min(1, flower ? v / .5 : raw / 80);
    let at = run * u, y = 0, z = 0, advance = 0;
    const shoulder = round ? .46 : 0;
    const arm = Math.max(0, u - shoulder) / (1 - shoulder);
    if (round && u <= shoulder) {
      ({ x: at, y, z } = roundSeat(u / shoulder, c, s, seat));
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
    } else {
      if (round) at = mix(seat + .38, run, arm);
      // File the corners continuously into the oval neck. Keep the
      // shoulder small and the centre thick enough to carry the grip.
      const taper = straight ? 1 - Math.exp(-((arm * 3.35) ** 2)) : smooth(arm, 0, 1);
      const draw = flat ? 0 : smooth(arm, .32, 1);
      const section = round ? 2 : 5.5;
      const k = (Math.abs(c) ** section + Math.abs(s) ** section) ** (-1 / section);
      const h = straight ? 4.85 : arch ? 5.65 : 4.97;
      const neck = size * (flower ? 2.64 : 5);
      y = c * mix(k * (round ? armRadius : mix(height, h, taper)), neck, draw);
      z = s * mix(k * (round ? armRadius : mix(9.48, 7.72, taper)), flower ? 2.1 * size : neck, draw);
      if (raw > 80.001) {
        advance = (raw - 80) * size;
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
    chart.setXY(i, side * along / 1000, grain / 1000);
  }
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

// Keep the grip bearing and the lower band at their original stations.
export function lobedCap(geo: BufferGeometry, five: boolean) {
  return fitSkin(geo, p => {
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
