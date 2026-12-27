import * as THREE from 'three';
import type { GripMaterial, GripShape } from '../../store/configStore';
import { bindingShape, type GreatGrip } from '../../lib/greatsword';
import { LOW_TIER } from '../../lib/tier';
import { smoothCharts } from './greatBar';
import { GRIP_MOULDING, GRIP_MOULDING_T, SEAM, SEAM_ANGLE, SEAM_STITCH, WRAPS, shapeAt } from './gripForm';

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/** The two-hander's grip: bare wood, drawn wire, and a plain winding until the modelled binding is in. */
export function greatCore(len: number, rBot: number, rTop: number, material: GripMaterial, shape: GripShape, narrowSeat: boolean, wheelSeat: boolean): THREE.BufferGeometry {
  const w = WRAPS[material], wound = material === 'wire', wood = material === 'wood', staged = shape === 'twoStage';
  const around = LOW_TIER ? 32 : 56, moulding = len * GRIP_MOULDING_T;
  // A turned ring or a level turn of wire closes each end. Sample its shoulders explicitly.
  const turns = [.0025, len - .0025];
  const stations: number[] = [];
  if (wound || wood) {
    const steps = LOW_TIER ? 45 : 85, n = LOW_TIER ? 16 : 24;
    for (let i = 0; i <= steps; i++) {
      const h = i === steps ? len : len * i / steps;
      if (staged && Math.abs(h - moulding) <= .0102) continue;
      if (turns.every(at => Math.abs(h - at) > .00155)) stations.push(h);
    }
    if (staged) for (let i = -n; i <= n; i++) stations.push(moulding + .010 * i / n);
    for (const at of turns) for (const d of [-1.5, -1.14, -.91, -.55, 0, .55, .91, 1.14, 1.5]) stations.push(at + d / 1000);
    stations.sort((a, b) => a - b);
  }
  const rows = stations.length ? stations.length - 1 : LOW_TIER ? 120 : 218;
  const cols = around + 1, count = (rows + 1) * cols;
  const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2), crown = new Float32Array(count);
  const recess = wound ? new Float32Array(count) : null;
  const index = new Uint16Array(rows * around * 6);
  // The crowns of the profile, where the hand burnishes an old grip.
  const prof = (t: number) => shapeAt(shape, t) + (staged ? (GRIP_MOULDING.height / rBot) * Math.exp(-((((t - GRIP_MOULDING_T) * len) / GRIP_MOULDING.width) ** 2)) : 0);
  let pMin = Infinity, pMax = -Infinity;
  for (let i = 0; i <= 200; i++) { const v = prof(i / 200); pMin = Math.min(pMin, v); pMax = Math.max(pMax, v); }
  let p = 0;
  for (let i = 0; i <= rows; i++) {
    const t = stations.length ? stations[i] / len : i / rows, y = -len / 2 + t * len;
    let base = (rBot + (rTop - rBot) * t) * shapeAt(shape, t);
    // The winding fades out over the last 3 mm at each end and at a two-stage moulding.
    let wrapOn = smooth(0, 0.003, t * len) * smooth(0, 0.003, (1 - t) * len);
    if (staged) {
      const d = Math.abs(t - GRIP_MOULDING_T) * len;
      if (wound) {
        // A narrow plait between two rolled lips, standing above the strands.
        const mm = d*1000;
        base += .00119*(1-smooth(3.2,4.35,mm)) + .00081*Math.exp(-(((mm-3.23)/.54)**2));
      } else base += GRIP_MOULDING.height * .77 * Math.exp(-((d / GRIP_MOULDING.width) ** 2));
      wrapOn *= smooth(0.0035, 0.007, d);
    }
    const end = Math.min(t, 1 - t) * len;
    let binding = 0;
    if (wound) {
      const d = Math.min(...turns.map(at => Math.abs(t * len - at))) * 1000;
      binding = 1 - smooth(.85, 1.14, d);
      if (staged) binding = Math.max(binding, 1 - smooth(.00275,.0037,Math.abs(t-GRIP_MOULDING_T)*len));
      base += .00073 * Math.sqrt(Math.max(0, 1 - (d / 1.14) ** 2));
      wrapOn = 0;
    }
    if (narrowSeat) base *= 1 - (wheelSeat ? .405 : .32) * (1 - smooth(0, .057, t*len));
    base += .0028 * smooth(.49,.995,t);
    base -= .00063 * (1-smooth(0,.00191,end));
    if (wood) base += .00047 * Math.exp(-(((end-.00264)/.0011)**2));
    // Leave room under the sloping shoulders even for the widest wire turn.
    const oval = (wheelSeat ? .55 + .168 * smooth(0,.034,t*len) : .718)
      - (narrowSeat && wound ? .16 * smooth(len-.042,len,t*len) : 0);
    const rowCrown = pMax - pMin > 0.01 ? ((prof(t) - pMin) / (pMax - pMin)) ** 1.5 : 0;
    const stitch = 0.65 + 0.35 * Math.cos((y / SEAM_STITCH) * Math.PI * 2);
    for (let j = 0; j <= around; j++, p++) {
      const u = j / around, a = u * Math.PI * 2;
      let r = base;
      if (wrapOn > 0) {
        // Phase along the helix: one full turn per pitch.
        const phase = y / w.pitch + u, f = phase - Math.floor(phase);
        if (w.kind === 'cord') r += w.height * wrapOn * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
        if (w.kind === 'strip') {
          r += w.height * wrapOn * (f < 0.92 ? 0.35 + 0.65 * (f / 0.92) : 1 - smooth(0.92, 1, f));
          // The stitched seam runs straight down the back.
          const da = Math.atan2(Math.sin(a - SEAM_ANGLE), Math.cos(a - SEAM_ANGLE)) * base;
          r += SEAM.height * wrapOn * stitch * Math.exp(-((da / (SEAM.width / 2)) ** 2));
        }
      }
      // A fine seam where the two halves of the wood meet, on each edge of the grip.
      if (wood) r -= 0.00018 * (Math.exp(-((Math.cos(a) - 1) ** 2) / 0.0004) + Math.exp(-((Math.cos(a) + 1) ** 2) / 0.0004));
      positions[p * 3] = Math.cos(a) * r; positions[p * 3 + 1] = y; positions[p * 3 + 2] = Math.sin(a) * r * oval;
      // The plane cuts across growth rings at the swell of the wooden core.
      const grain = wood ? .087*(base/.014-1)*Math.sin(4*Math.PI*u) + .014*Math.sin(52*y+2*Math.PI*u) : 0;
      uvs[p * 2] = u + grain; uvs[p * 2 + 1] = t * len;
      if (recess) recess[p] = binding;
      crown[p] = rowCrown;
    }
  }
  let k = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('surfEdge', new THREE.BufferAttribute(crown, 1));
  if (recess) geo.setAttribute('surfRecess', new THREE.BufferAttribute(recess, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  return geo;
}

// The leather and cord keep their turned ends and relief when the core changes shape.
export function shapeBinding(hide: THREE.BufferGeometry, shape: GripShape, part: GreatGrip, wheelSeat: boolean) {
  const original = shape === bindingShape(part);
  if (original && !wheelSeat) return hide;
  const geo = hide.clone(), pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  for (let i = 0; i < pos.count; i++) {
    const t = wire.getY(i);
    const roll = shape === 'twoStage' ? .105 * Math.exp(-(((t - GRIP_MOULDING_T) / .028) ** 2)) : 0;
    const swell = part === 'englishHide' ? .078 * Math.sin(Math.PI * t) : 0;
    const k = original ? 1 : (shapeAt(shape, t) + roll) / (1 + .38 * wire.getZ(i) + swell);
    // Plane the last few centimetres to a narrow oval on the turned rim.
    const heel = wheelSeat ? 1 - smooth(0,.14,t) : 0;
    pos.setXYZ(i, k * pos.getX(i) * (1 - .21 * heel), pos.getY(i), k * pos.getZ(i) * (1 - .36 * heel));
  }
  smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
