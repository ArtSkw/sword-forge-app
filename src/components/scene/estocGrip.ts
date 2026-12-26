import { refinish } from './estocForge';
import { Float32BufferAttribute, MathUtils, type BufferGeometry } from 'three';
import type { GripMaterial, GripShape } from '../../store/configStore';
import { shapeAt, GRIP_MOULDING_T } from './gripForm';

/** Shape a closed core. The pressed margins stay the same distance from
 * the seats as the middle of the grip grows or shrinks. */
export function estocGrip(core: BufferGeometry, length: number, material: GripMaterial, shape: GripShape) {
  const geo = core.clone(), p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  const recess = new Float32BufferAttribute(new Float32Array(p.count), 1);
  const crown = new Float32BufferAttribute(new Float32Array(p.count), 1);
  const pitch = new Float32BufferAttribute(new Float32Array(2 * p.count), 2);
  const smooth = MathUtils.smoothstep;
  const wood = material === 'wood';
  for (let i = 0; i < p.count; i++) {
    const h = MathUtils.clamp(.083 + p.getY(i), 0, .166);
    const y = h < .005 ? h : h > .161 ? length - (.166 - h) : .005 + (h - .005) / .156 * (length - .01);
    const t = y / length, end = Math.min(y, length - y);
    const neck = smooth(y, .003, .026);
    const moulding = shape === 'twoStage' ? Math.exp(-(((t - GRIP_MOULDING_T) / .024) ** 2)) : 0;
    const profile = shapeAt(shape, t);
    const blank = (.00935 + .0034 * neck - .00118 * smooth(t, .5, 1)) * profile;
    const seam = wood ? .00024 * Math.exp(-((p.getZ(i) / .00061) ** 2)) : 0;
    const radius = blank + .00172 * moulding - seam;
    const u = uv.getX(i);
    const lay = material === 'cord' ? y + .00029 * Math.sin(y * 228) + .00011 * Math.sin(y * 771) : y;
    pitch.setXY(i, u, lay);
    crown.setX(i, Math.max(moulding, smooth(profile, .87, 1.18)));
    recess.setX(i, Math.max(1 - smooth(end, .0028, .0043), .84 * moulding));
    p.setXYZ(i, p.getX(i) * radius / .012, y - length / 2, p.getZ(i) * radius / .012 * (.88 + .12 * neck));
  }
  refinish(geo);
  if (material !== 'leather') geo.setAttribute('uv', pitch);
  geo.setAttribute('surfRecess', recess);
  geo.setAttribute('surfEdge', crown);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
