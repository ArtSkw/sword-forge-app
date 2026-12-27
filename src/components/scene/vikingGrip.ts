import * as THREE from 'three';
import type { GripMaterial, GripShape } from '../../store/configStore';
import { GRIP_MOULDING, GRIP_MOULDING_T, SEAM, SEAM_ANGLE, SEAM_STITCH, WRAPS, shapeAt } from './gripForm';
import { LOW_TIER } from '../../lib/tier';

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * The Viking Sword's wound or wooden grip: a slim oval with its ends under the bearing faces of the bar and the cap.
 * The cord has a round silhouette of its own. The close metal winding is resolved per pixel.
 */
export function vikingGrip(len: number, rBot: number, rTop: number, material: GripMaterial, shape: GripShape, narrowSeat: boolean, roundSeat: boolean, flat: number, foot: number, capInset: number): THREE.BufferGeometry {
  const w = WRAPS[material], cord = material === 'cord', wire = material === 'wire';
  const around = LOW_TIER ? 36 : 48;
  const rows = cord ? Math.min(256, Math.ceil(len / w.pitch * (LOW_TIER ? 4 : 8))) : wire ? (LOW_TIER ? 112 : 192) : LOW_TIER ? 58 : 104;
  const cols = around + 1, count = (rows + 1) * cols;
  const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2), crown = new Float32Array(count);
  const recess = cord || wire || material === 'wood' ? new Float32Array(count) : null;
  const index = new Uint16Array((rows * around + around - 2) * 6);
  const cosA = new Float64Array(cols), sinA = new Float64Array(cols), seamAng = new Float64Array(cols), woodSeam = new Float64Array(cols);
  for (let j = 0; j <= around; j++) {
    const a = (j / around) * Math.PI * 2;
    cosA[j] = Math.cos(a); sinA[j] = Math.sin(a);
    seamAng[j] = Math.atan2(Math.sin(a - SEAM_ANGLE), Math.cos(a - SEAM_ANGLE));   // angle from the leather's seam
    woodSeam[j] = Math.exp(-((Math.cos(a) - 1) ** 2) / 0.0004) + Math.exp(-((Math.cos(a) + 1) ** 2) / 0.0004);
  }
  // The shape's crowns, 0-1 by how far the profile stands above its lowest point: burnished by the hand on an old grip.
  const prof = (t: number) => shapeAt(shape, t) + (shape === 'twoStage' ? (GRIP_MOULDING.height / rBot) * Math.exp(-((((t - GRIP_MOULDING_T) * len) / GRIP_MOULDING.width) ** 2)) : 0);
  let pMin = Infinity, pMax = -Infinity;
  for (let i = 0; i <= 200; i++) { const v = prof(i / 200); pMin = Math.min(pMin, v); pMax = Math.max(pMax, v); }
  let p = 0;
  for (let i = 0; i <= rows; i++) {
    // Concentrate rings at the two ends of the fine helix.
    const uRow = i / rows;
    const t = wire ? uRow - .113 * Math.sin(2 * Math.PI * uRow) : uRow;
    const y = -len / 2 + t * len;
    let base = (rBot + (rTop - rBot) * t) * shapeAt(shape, t);
    // The wrap fades out over the last 3 mm at each end and at a two-stage moulding.
    let wrapOn = smooth(0, 0.003, t * len) * smooth(0, 0.003, (1 - t) * len);
    if (shape === 'twoStage') {
      const d = Math.abs(t - GRIP_MOULDING_T) * len;
      base += GRIP_MOULDING.height * Math.exp(-((d / GRIP_MOULDING.width) ** 2));
      wrapOn *= smooth(0.0035, 0.007, d);
    }
    const end = Math.min(t, 1 - t) * len;
    // Keep the ends under the bearing faces, even on a narrow fishtail.
    base *= .784 + .084 * t + .141 * Math.sin(Math.PI * t);
    base *= foot + (1 - foot) * smooth(.015, .30, t);
    if (roundSeat) base *= .89 + .11 * Math.sin(.5 * Math.PI * t);
    if (wire || cord) {
      // Keep the helix right through the last visible turn. Bury only
      // the cut end, inside the metal, including under the rim of a disc.
      wrapOn = smooth(0, .00071, end);
      base -= .00028 * (1 - smooth(0, capInset + .0005, t * len));
    }
    // The short upper bar of a five-lobe has a shallower bearing face.
    const flatten = narrowSeat ? flat * (roundSeat ? .6 + .4 * Math.sin(.5 * Math.PI * t) : .77 + .23 * Math.sin(.5 * Math.PI * t)) : flat;
    const rowCrown = material === 'wood' ? smooth(.005, .044, end) : pMax - pMin > 0.01 ? ((prof(t) - pMin) / (pMax - pMin)) ** 1.5 : 0;
    const stitch = 0.65 + 0.35 * Math.cos((y / SEAM_STITCH) * Math.PI * 2);
    for (let j = 0; j <= around; j++, p++) {
      const u = j / around;
      let r = base;
      if (w.kind !== 'none' && wrapOn > 0) {
        // Phase along the helix: one full turn per pitch.
        const phase = y / w.pitch + u, f = phase - Math.floor(phase);
        if (wire) {
          const mm = t * len * 1000;
          const turn = mm / 1.02 + u + .071 * Math.sin(mm * .43 + 2 * Math.PI * u) + .036 * Math.sin(mm * .88);
          const roll = 1 - smooth(.003, .008, end);
          r += wrapOn * (.00012 - .000087 * roll * Math.cos(2 * Math.PI * turn));
        }
        if (w.kind === 'cord') r += w.height * wrapOn * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
        // Leather strip: thickest at its overlapping edge, then a rounded step down onto the next turn.
        if (w.kind === 'strip') r += w.height * wrapOn * (f < 0.92 ? 0.35 + 0.65 * (f / 0.92) : 1 - smooth(0.92, 1, f));
      }
      if (material === 'leather' && wrapOn > 0) {
        const da = seamAng[j] * base;   // arc distance from the seam (m)
        r += SEAM.height * wrapOn * stitch * Math.exp(-((da / (SEAM.width / 2)) ** 2));
      }
      // Wood: a fine seam where the two halves meet, on each edge of the grip.
      if (material === 'wood') r -= 0.00018 * woodSeam[j];
      positions[p * 3] = cosA[j] * r; positions[p * 3 + 1] = y; positions[p * 3 + 2] = sinA[j] * r * flatten;
      uvs[p * 2] = u; uvs[p * 2 + 1] = cord ? y : t * len;
      if (material === 'wood') {
        uvs[p * 2] += (.017 * Math.sin(39 * y + 6.283185 * u) + .006 * Math.sin(96 * y)) * Math.sin(Math.PI * u);
        uvs[p * 2 + 1] = .087 * t;
      }
      if (recess && material === 'wood') recess[p] = -2;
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
  geo.setIndex(new THREE.BufferAttribute(index.subarray(0, k), 1));
  geo.computeVertexNormals();
  // Smooth through the UV seam. Both end faces are sunk into the metal,
  // so exclude the closing fans from the normals of the oval.
  const n = geo.getAttribute('normal'), v = new THREE.Vector3(), other = new THREE.Vector3();
  for (let i = 0; i <= rows; i++) {
    const first = i * cols, last = first + around;
    v.fromBufferAttribute(n, first).add(other.fromBufferAttribute(n, last)).normalize();
    n.setXYZ(first, v.x, v.y, v.z);
    n.setXYZ(last, v.x, v.y, v.z);
  }
  const top = rows * cols;
  for (let j = 1; j < around - 1; j++) {
    index[k++] = 0; index[k++] = j; index[k++] = j + 1;
    index[k++] = top; index[k++] = top + j + 1; index[k++] = top + j;
  }
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}
