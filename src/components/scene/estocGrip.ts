import { refinish } from './estocForge';
import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';
import type { GripMaterial, GripShape } from '../../store/configStore';
import { shapeAt, GRIP_MOULDING_T, WRAPS } from './gripForm';

const { smoothstep: smooth, clamp } = MathUtils;

// The same oval under every binding. A gradual taper carries the turns into the pommel.
function profileAt(shape: GripShape, length: number, y: number) {
  const t = y / length, end = Math.min(y, length - y);
  const neck = smooth(y, .001, Math.min(.038, .3 * length));
  const moulding = shape === 'twoStage' ? Math.exp(-(((t - GRIP_MOULDING_T) / .028) ** 2)) : 0;
  const profile = shapeAt(shape, t);
  const radius = (.00935 + .0034 * neck - .00118 * smooth(t, .5, 1)) * profile + .00172 * moulding;
  return { radius, end, neck, moulding, profile };
}

// The columns follow the winding. A level binding at each end takes up
// the partial last turn. Join adjacent columns at the closest height.
function winding(length: number, shape: GripShape, low: boolean) {
  const geo = new BufferGeometry();
  const pos: number[] = [], uv: number[] = [], edge: number[] = [], shade: number[] = [], index: number[] = [];
  const turns = Math.min(115, Math.round((length - .01) / .00255));
  const pitch = (length - .01) / turns;
  const steps = low ? 3 : 4;
  const cols = Math.min(low ? 22 : 36, Math.floor(12400 / (steps * turns + 16)));
  const binding = [0, .00042, .00135, .00249, .0037, .00436, .005];
  const rims: number[][] = [[], []];
  let prev: number[] = [];
  for (let j = 0; j <= cols; j++) {
    const u = j / cols, theta = (j % cols) * 2 * Math.PI / cols - Math.PI / 2;
    const column: number[] = [];
    function station(y: number, height: number, bound: number, phase: number) {
      const { radius, neck, moulding } = profileAt(shape, length, y);
      const r = radius + height;
      column.push(pos.length / 3);
      pos.push(r * Math.cos(theta), y - length / 2, r * (.65 + .09 * neck) * Math.sin(theta));
      uv.push(u, phase * WRAPS.cord.pitch);
      edge.push(bound);
      shade.push(.18 * moulding + .22 * bound);
    }
    function hem(distance: number, top: boolean) {
      const y = top ? length - distance : distance;
      const rim = .00055 * Math.sin(Math.PI * distance / .0048) - .0003 * (1 - smooth(distance, 0, .0006));
      station(y, rim, 1 - smooth(distance, .00424, .0052), (y - .005) / pitch);
    }
    for (const d of binding) hem(d, false);
    for (let i = Math.floor(u * steps) + 1; i < (turns + u) * steps - .0001; i++) {
      const q = i / steps - u;
      const y = .005 + q * pitch;
      const tension = .00013 * Math.sin(262 * y) + .000073 * Math.cos(639 * y);
      const rise = .000595 * Math.sin((i % steps) * Math.PI / steps) ** .68;
      const active = smooth(Math.min(q, turns - q), 0, .48);
      station(y + active * tension, (rise - .00011) * active, 0, q);
    }
    for (let i = binding.length - 1; i >= 0; i--) hem(binding[i], true);
    if (j) {
      let a = 0, b = 0;
      while (a + 1 < prev.length || b + 1 < column.length) {
        const left = prev[a], right = column[b];
        if (b + 1 === column.length || (a + 1 < prev.length && pos[3 * prev[a + 1] + 1] <= pos[3 * column[b + 1] + 1])) {
          index.push(left, prev[++a], right);
        } else index.push(left, column[++b], right);
      }
    }
    rims[0].push(column[0]);
    rims[1].push(column[column.length - 1]);
    prev = column;
  }
  // Close the two flat cuts inside the seats.
  for (const top of [false, true]) {
    const rim = rims[+top];
    for (let i = 1; i < cols - 1; i++) {
      if (top) index.push(rim[0], rim[i + 1], rim[i]);
      else index.push(rim[0], rim[i], rim[i + 1]);
    }
  }
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setAttribute('surfRecess', new Float32BufferAttribute(shade, 1));
  geo.setAttribute('surfEdge', new Float32BufferAttribute(edge, 1));
  geo.setIndex(index);
  refinish(geo);
  return geo;
}

/** Shape a closed core. The pressed margins stay the same distance from
 * the seats as the middle of the grip grows or shrinks. */
export function estocGrip(core: BufferGeometry, length: number, material: GripMaterial, shape: GripShape) {
  if (material === 'cord') return winding(length, shape, core.attributes.position.count < 2000);
  const geo = core.clone(), p = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  const recess = new Float32BufferAttribute(new Float32Array(p.count), 1);
  const crown = new Float32BufferAttribute(new Float32Array(p.count), 1);
  const pitch = new Float32BufferAttribute(new Float32Array(2 * p.count), 2);
  const wood = material === 'wood', wire = material === 'wire';
  for (let i = 0; i < p.count; i++) {
    const h = clamp(.083 + p.getY(i), 0, .166);
    const y = h < .005 ? h : h > .161 ? length - (.166 - h) : .005 + (h - .005) / .156 * (length - .01);
    const { radius, neck, end, moulding, profile } = profileAt(shape, length, y);
    const seam = wood ? .00024 * Math.exp(-((p.getZ(i) / .00061) ** 2)) : 0;
    const ring = wire ? .00063 * Math.exp(-(((end - .0023) / .00127) ** 2)) : 0;
    const r = radius + ring - seam;
    const u = uv.getX(i);
    const x = p.getX(i) * r / .012, z = p.getZ(i) * r / .012 * (.88 + .12 * neck);
    // Plane through growth rings with an offset heart and a wandering axis.
    const grain = Math.hypot(x + .005 + .0019 * Math.sin(36 * y), z + .009 + .0012 * Math.cos(53 * y));
    pitch.setXY(i, wood ? u + 14 * grain : u, y);
    crown.setX(i, Math.max(moulding, smooth(profile, .87, 1.18)));
    recess.setX(i, Math.max(1 - smooth(end, .0035, .00435), .84 * moulding));
    p.setXYZ(i, x, y - length / 2, z);
  }
  refinish(geo);
  if (material !== 'leather') geo.setAttribute('uv', pitch);
  geo.setAttribute('surfRecess', recess);
  geo.setAttribute('surfEdge', crown);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
