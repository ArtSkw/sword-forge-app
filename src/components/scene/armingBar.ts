import { Float32BufferAttribute, MathUtils, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';

const ease = (a: number, b: number, x: number) => MathUtils.smoothstep(x, a, b);
const mix = MathUtils.lerp;

// Stations of a terminal in its own axial plane, in mm. Each section runs
// from the blade side of the bar around to the grip side on both UV charts.
export function terminal(end: GuardTerminal, t: number) {
  if (end === 'knob') {
    const a = mix(-1.11, Math.PI / 2, Math.max(0, (t - 1 / 3) * 1.5));
    const r = 7.4 * Math.cos(a);
    return { x: t < 1 / 3 ? t * 3 * (19.6 + 7.4 * Math.sin(a)) : 19.6 + 7.4 * Math.sin(a), r, z: r };
  }
  if (end === 'quatrefoil') {
    const u = Math.max(0, t * 12 - 3);
    const a = Math.PI * (u < 2 ? .074 + .088 * u : u < 6 ? .25 + .125 * (u - 2) : .75 + (u - 6) / 12);
    return { x: -Math.cos(a), r: Math.sin(a), z: Math.sin(a) };
  }
  // Fillets either side of the raised ring and the smaller button.
  const path = [[0, 0, 3.05], [8, 9.5, 3.05], [9, 10.1, 3.22], [10, 10.48, 4.39],
    [11, 11.02, 4.86], [12, 11.67, 4.99], [13, 12.32, 4.86], [14, 12.86, 4.39],
    [15, 13.28, 3.15], [16, 13.96, 3.02], [17, 14.76, 3.24], [19, 16.4, 4.74],
    [22, 19.3, 6.7], [24, 21.6, 6.96], [26, 23.74, 6.43], [28, 25.48, 4.97],
    [30, 26.53, 2.89], [31, 27.1, 2.86], [32, 27.6, 3.17], [33, 28.5, 3.23],
    [34, 29.4, 2.81], [35, 29.86, 1.7], [36, 30, 0]];
  const u = t * 36;
  const i = path.findIndex((p, i) => i > 0 && p[0] >= u);
  const a = path[i - 1], b = path[i], q = (u - a[0]) / (b[0] - a[0]);
  const along = (k: number) => {
    const prev = path[Math.max(0, i - 2)], next = path[Math.min(path.length - 1, i + 1)];
    const left = (b[k] - prev[k]) / (b[0] - prev[0]);
    const right = (next[k] - a[k]) / (next[0] - a[0]);
    return mix(a[k], b[k], q * q * (3 - 2 * q)) + (b[0] - a[0]) * q * (1 - q) * ((1 - q) * left - q * right);
  };
  const r = along(2);
  return { x: along(1), r, z: r };
}

export function fourLeaf(along: number, radial: number, face: number, b: number, phase: number) {
  // A four-leaf punch. The ridges between the spherical leaves run
  // down to the little flat left by the centre of the die.
  const rho = Math.hypot(along, radial);
  const dir = Math.max(Math.abs(along), Math.abs(radial)) / Math.max(rho, 1e-8);
  const radius = mix(8.5, 10 * dir, ease(.24, .93, rho));
  const lobe = ease(.16, .60, rho) * dir ** 4;
  along = (21 + along * radius) * Math.min(1, 4 * phase);
  radial *= radius;
  face *= 2.82 + 3.17 * lobe;
  if (rho < .16) face = 2.79 * Math.sign(b);
  if (phase < .25) face = mix(2.1 * b, face, ease(.12, .25, phase));
  return { along, radial, face };
}

// The drawn neck shortens on stock barely wider than the blade.
const neckLength = (end: GuardTerminal, reach: number, mouth: number) =>
  Math.min(end === 'quatrefoil' ? 31 : terminal(end, 1).x, reach - mouth - .9);
const shoulderLength = (root: number, mouth: number) => MathUtils.clamp(.81 * (root - mouth), 7, 15);

/** How far from the centre (m) an engraving may run before the stock narrows into a turned end. */
export function engravedReach(d: GuardDef, end: GuardTerminal, halfBlade: number) {
  const reach = d.width * 500, mouth = halfBlade * 1000;
  if (end !== 'knob' && end !== 'finial' && end !== 'quatrefoil') return .64 * reach / 1000;
  const root = reach - neckLength(end, reach, mouth);
  return Math.min(.64 * reach, root - .25 * shoulderLength(root, mouth)) / 1000;
}

// Draw the stock up to the shoulder. Beyond it the neck and ornament share a
// single rigid frame, tangent to the arm. Millimetres until the final write.
export function drawBar(blank: BufferGeometry, style: GuardStyle, d: GuardDef, end: GuardTerminal, halfBlade: number) {
  const geo = blank.clone();
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  const chart = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
  const zone = new Float32BufferAttribute(new Float32Array(pos.count * 3), 3);
  const reach = d.width * 500, mouth = halfBlade * 1000;
  const bow = style === 'bowtie', curved = style === 'curvedDown', stout = style === 'vikingBar';
  const height = d.secY * 1000, depth = stout ? 10.1 : 7.38;
  const turned = end === 'knob' || end === 'finial' || end === 'quatrefoil';
  const full = turned ? (end === 'quatrefoil' ? 31 : terminal(end, 1).x) : 0;
  const length = turned ? neckLength(end, reach, mouth) : 0;
  const neckEnd = end === 'quatrefoil' ? 11 : end === 'knob' ? 12.9 : 9.5;
  const rise = bow ? reach * 26 / 90 : curved ? .195 * reach : 0;
  const power = bow ? 2 : 3.7;
  let root = reach, slope = 0;
  for (let i = 0; i < 5; i++) {
    slope = rise / (reach - root + root / power);
    root = reach - length / Math.hypot(1, slope);
  }
  const cos = 1 / Math.hypot(1, slope);
  const shoulder = shoulderLength(root, mouth);
  const rings = pos.count < 5000 ? 36 : 60;
  const profiles = turned ? Array.from({ length: rings + 1 }, (_, i) => terminal(end, i / rings)) : [];
  const seams = new Map<string, number>();
  const weld = new Uint16Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * 1000, y = pos.getY(i) * 1000, z = pos.getZ(i) * 1000;
    const s = Math.abs(x), side = Math.sign(x);
    const t = Math.round(wire.getZ(i) * rings);
    const seam = wire.getW(i) === 0 || wire.getW(i) === 1;
    const span = s < 28 ? s * mouth / 28 : mouth + (s - 28) * (root - mouth) / (turned ? 20 : 62);
    let at = Math.min(span, root);
    let angle = slope * (at / root) ** (power - 1);
    let lift = at * angle / power;
    // Keep the full section over the cut-out, including on the shortest stock.
    const u = at / reach, taper = ease(mouth, reach, at);
    let h = bow ? height + (end === 'flared' ? 5.55 : 2.75) * u ** 2
      : mix(height, stout ? 7.05 : curved ? 3.32 : 5.38, taper);
    let w = depth * (1 - .146 * taper);
    if (curved) w *= 1 - .37 * ease(.71, 1, u);
    if (end === 'flared' && !bow) {
      h += 5.7 * ease(.64, 1.09, u);
      w *= 1 - .24 * ease(.63, 1, u);
    } else if (end === 'hooked') {
      const q = Math.max(0, (u - .61) / .39);
      const hook = Math.min(reach * .17, 16);
      lift += hook * q ** 2.7;
      angle += hook * 2.7 * q ** 1.7 / (.39 * reach);
      h *= 1 - .49 * q * q;
      w *= 1 - .48 * q * q;
    }
    let across = h * y / 7, thick = w * z / 7;
    let swage = 0;
    if (turned && (t || at > root - shoulder)) {
      const section = profiles[t];
      const neck = neckEnd + length - full;
      const a = Math.PI * wire.getW(i);
      const c = Math.cos(a), b = seam ? 0 : Math.sin(a) * Math.sign(z);
      let along = section.x, radial = section.r * c, face = section.z * b;
      if (end === 'quatrefoil') {
        ({ along, radial, face } = fourLeaf(along, radial, face, b, t / rings));
      }
      if (t) {
        along -= (full - length) * Math.min(1, along / neckEnd);
        angle = slope;
        at = root + along * cos;
        lift = rise + (at - reach) * slope;
      }
      // Start drawing the corners well inside the last straight section.
      // Keep the entire ornament in its own frame, even on a short cross.
      const distance = t ? along : (at - root) / cos;
      swage = ease(-shoulder, neck * .92, distance);
      if (!t) {
        radial = (end === 'quatrefoil' ? 2.3 : section.r) * c;
        face = (end === 'quatrefoil' ? 2.1 : section.z) * b;
      }
      // On very short stock draw the flanks first, leaving the lip over the blade.
      const lip = ease(Math.max(-shoulder, (mouth - root) / cos), neck * .92, distance);
      if (shoulder > root - mouth) across += (h - across) * ease(6.6, 6.69, y) * ease(20, 28, s);
      across = mix(across, radial, mix(swage, Math.min(swage, lip), ease(.24, .93, y / 7)));
      thick = mix(thick, face, swage);
    }
    if (end === 'hooked' && t > rings - 7) {
      // Roll the end face into a hemisphere, finishing at its pole.
      const q = (t + 7 - rings) / 7;
      const round = Math.sin(q * Math.PI / 2);
      const radius = Math.cos(q * Math.PI / 2);
      const a = Math.PI * wire.getW(i);
      const k = ease(0, .4, q);
      const step = 3.45 * round / Math.hypot(1, angle);
      at += step;
      lift += step * angle;
      across = mix(across, h * radius * Math.cos(a), k);
      thick = mix(thick, seam ? 0 : w * radius * Math.sin(a) * Math.sign(z), k);
      swage = k;
    }
    const offset = across / Math.hypot(1, angle);
    const px = at - angle * offset, py = lift + offset;
    pos.setXYZ(i, side * px / 1000, py / 1000, thick / 1000);
    chart.setXY(i, side * at / 1000, across / 1000);
    wire.setXYZW(i, wire.getX(i), wire.getY(i), 0, 0);
    // Lay the compass directly on the finished face, independent of the UV stretch.
    if (bow && !turned && end !== 'hooked') {
      const r = Math.min(end === 'flared' ? 7.28 : 5.5, Math.min(93, reach) * .082);
      zone.setXYZ(i, ((px - reach) * cos + (py - rise) * slope * cos + 1.55 * r) / r,
        ((py - rise) * cos - (px - reach) * slope * cos - .005 * reach) / r, 1);
    } else zone.setZ(i, swage * .5);

    // Share normals across the two UV charts while retaining split tangents.
    const key = seam ? x + '/' + y : '';
    if (!seam || !seams.has(key)) {
      if (seam) seams.set(key, i);
      weld[i] = i;
    } else weld[i] = seams.get(key)!;
  }
  const original = geo.index!;
  geo.setIndex(Array.from(original.array, i => weld[i]));
  geo.deleteAttribute('normal');
  geo.computeVertexNormals();
  const n = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) if (i !== weld[i]) n.setXYZ(i, n.getX(weld[i]), n.getY(weld[i]), n.getZ(weld[i]));
  geo.setIndex(original);
  geo.deleteAttribute('tangent');
  geo.computeTangents();
  geo.setAttribute('engraveUv', chart);
  geo.setAttribute('surfZone', zone);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
