import { MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GripShape, GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GuardDef } from '../../presets/guardShapes';
import { BASTARD_BINDING, type BASTARD_CAP, type LateBar } from '../../lib/bastardHilt';
import { GRIP_MOULDING_T, shapeAt } from './gripForm';

const ease = MathUtils.smoothstep;

// Transform the differential frame with the skin. Reaveraging vertex normals
// here would split the UV seams and flatten the stock's narrow arrises.
function form(source: BufferGeometry, shape: (p: Vector3) => void) {
  const mesh = source.clone();
  const { position, normal, tangent } = mesh.attributes;
  const p = new Vector3(), n = new Vector3(), t = new Vector3(), b = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    t.fromBufferAttribute(tangent, i);
    b.crossVectors(n, t).multiplyScalar(.00001).add(p);
    t.multiplyScalar(.00001).add(p);
    shape(p); shape(t); shape(b);
    t.sub(p).normalize();
    n.crossVectors(t, b.sub(p)).normalize();
    position.setXYZ(i, p.x, p.y, p.z);
    normal.setXYZ(i, n.x, n.y, n.z);
    tangent.setXYZ(i, t.x, t.y, t.z);
  }
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
  return mesh;
}

// Draw the stock up to the neck, then carry the entire end in its
// tangent frame. The projected extent of that end determines the arc length.
export function setArms(source: BufferGeometry, style: GuardStyle, def: GuardDef, end: GuardTerminal = def.terminal) {
  const half = def.width / 2;
  const scale = Math.min(1, half / .101);
  const shoulder = Math.min(.031, half * .49);
  const dy = def.tipY, dz = def.recurve ?? 0;
  const lift = Math.hypot(dy, dz);
  const uy = lift ? dy / lift : 0, uz = lift ? dz / lift : 0;
  const angle = 2 * Math.atan(lift / (half - shoulder + scale * .035));
  const sin = Math.sin(angle), cos = Math.cos(angle);
  const broad = style === 'flatBroad', round = style === 'roundCross';
  function section(p: Vector3, x: number) {
    const neck = end === 'plain' ? 0 : ease(x, .08, end === 'quatrefoil' ? .088 : .092);
    const draw = Math.min(1, Math.max(0, (x - .028) / (end === 'plain' ? .087 : .052)));
    const taper = draw * (1 - neck);
    if (round) {
      // Map the flats into an oval, preserving the bearing at the root.
      const y = p.y / .0076, z = p.z / (.01155 - .00215 * Math.max(0, x - .028) / .052);
      const blend = ease(x, .014, .048) * (1 - neck);
      p.y *= 1 - blend * (1 - Math.sqrt(Math.max(.1, 1 - .5 * z * z)));
      p.z *= 1 - blend * (1 - Math.sqrt(Math.max(.1, 1 - .5 * y * y)));
    }
    const flare = end === 'plain' ? .85 : end === 'flared' ? .33 : .17;
    p.y *= 1 + taper * (broad ? flare : round ? -.06 : -.21);
    p.z *= 1 - taper * (broad ? .36 : round ? .16 : .055);
  }
  const pos = source.attributes.position, sample = new Vector3();
  let tip = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (x < .08) continue;
    section(sample.fromBufferAttribute(pos, i), x);
    tip = Math.max(tip, (x - .08) * cos - (sample.y * uy + sample.z * uz) * sin);
  }
  const run = half - shoulder - tip * scale;
  return form(source, p => {
    const x = Math.abs(p.x), side = Math.sign(p.x);
    const along = MathUtils.clamp((x - .028) / .052, 0, 1);
    section(p, x);
    // Keep the entire bearing level even at the shortest saved spans.
    const head = Math.max(0, x - .08) * scale;
    const a = angle * along, c = Math.cos(a), s = Math.sin(a);
    const rise = sin ? run * (1 - c) / sin : 0;
    const projected = sin ? run * s / sin : run * along;
    const size = 1 - (1 - scale) * ease(x, .034, .08);
    p.y *= size;
    p.z *= size;
    const radial = p.y * uy + side * p.z * uz;
    p.x = side * (shoulder * Math.min(x / .028, 1) + projected + head * c - radial * s);
    const shift = rise + head * s + radial * (c - 1);
    p.y += uy * shift;
    p.z += side * uz * shift;
  });
}

// Keep the turn-by-turn relief when changing the shape beneath the binding.
export function fitCore(source: BufferGeometry, binding: keyof typeof BASTARD_BINDING, shape: GripShape, foot?: keyof typeof BASTARD_CAP, bearing?: LateBar) {
  const blue = binding === 'bluedGrip', french = binding === 'hookedGrip', cord = binding === 'raisedGrip';
  if ((blue && foot === 'bluedCap' && bearing === 'bluedCross') ||
      (french && foot === 'hookedCap' && bearing === 'hookedCross') ||
      (cord && shape === 'waisted' && foot === 'raisedCap' && bearing === 'raisedCross')) return source;
  const neck = foot === 'bluedCap' ? 8.3 : foot === 'discCap' || foot === 'ornateCap' ? 8.62
    : foot === 'nutCap' || foot === 'tailCap' || foot === 'threeCap' ? 11.2 : 10.1;
  const top = bearing === 'hookedCross' ? 15.8 : 13.65;
  return form(source, p => {
    const t = MathUtils.clamp(p.y / BASTARD_BINDING[binding] + .5, 0, 1), h = 208 * t;
    const r = cord ? 10.72 + 3.06 * ease(h, 0, 100) + 1.55 * Math.exp(-(((h - 101) / 14) ** 2))
      - 1.46 * ease(h, 114, 185) + .81 * ease(h, 183, 204) : 14;
    let scale = 1;
    if (blue || french) {
      scale += (neck / (blue ? 7.92 : 10.17) - 1) * (1 - ease(t, 0, .18));
      scale += (top / (blue ? 14.9 : 16.63) - 1) * ease(t, .84, 1);
    } else {
      let radius = cord && shape === 'waisted' ? r : 14 * shapeAt(shape, t);
      if (shape === 'twoStage') radius += 2.6 * Math.exp(-(((t - GRIP_MOULDING_T) / .017) ** 2));
      radius = MathUtils.lerp(neck, radius, ease(t, 0, .16));
      scale = MathUtils.lerp(radius, top, ease(t, .87, 1)) / r;
    }
    p.x *= scale;
    p.z *= scale;
  });
}

// Let the leaf into the blade surface. Its rounded edges disappear into
// the grind as it narrows, including over the shoulders of a fuller.
export function seatLeaf(source: BufferGeometry, face: (y: number) => (x: number) => number) {
  return form(source, p => {
    p.z += face(p.y)(Math.abs(p.x)) - .00018;
  });
}
