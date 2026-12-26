import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardDef } from '../../presets/guardShapes';

// Both ends of the stock are cut at 60 mm. Fit the arms to the span left
// between the two rotated ends, keeping the full section over the grip.
const neck = .06;
export function bendBar(stock: BufferGeometry, def: GuardDef) {
  const geo = stock.clone();
  const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal'), tangent = geo.getAttribute('tangent');
  const chart = new Float32BufferAttribute(new Float32Array(pos.count * 2), 2);
  const half = def.width / 2;
  const slope = 2 * def.tipY / half;
  const angle = Math.atan(slope);
  let length = half;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - neck;
    if (x > 0) length = Math.min(length, half - x * Math.cos(angle) + pos.getY(i) * Math.sin(angle));
  }

  const n = new Vector3(), v = new Vector3(), scale = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const side = Math.sign(x), q = Math.abs(x), u = Math.min(1, q / neck);
    const reach = u * length, tip = Math.max(0, q - neck);
    const a = Math.atan(slope * u * u * (3 - 2 * u)), c = Math.cos(a), s = Math.sin(a);
    const rise = .5 * slope * reach * u * u * (2 - u);
    const root = 1 - MathUtils.smoothstep(u, .27, 1);
    const sy = 1 + root * (def.secY / .0074 - 1);
    const sz = 1 - .21 * (def.round - .34) * Math.sin(Math.PI * u) ** 2;
    pos.setXYZ(i, side * (reach + c * tip - s * y * sy), rise + s * tip + c * y * sy, z * sz);
    chart.setXY(i, x, y);
    // Transform the local frame as well as the section. The draw varies
    // through the bend and becomes exactly one on the rigid end.
    const draw = u === 1 ? 1 : (length / c - y * sy * slope * 6 * u * (1 - u) * c * c) / neck;
    scale.set(draw, sy, sz);
    n.fromBufferAttribute(normal, i).divide(scale).normalize();
    v.fromBufferAttribute(tangent, i).multiply(scale).normalize();
    normal.setXYZ(i, c * n.x - side * s * n.y, side * s * n.x + c * n.y, n.z);
    tangent.setXYZ(i, c * v.x - side * s * v.y, side * s * v.x + c * v.y, v.z);
  }
  geo.setAttribute('engraveUv', chart);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
