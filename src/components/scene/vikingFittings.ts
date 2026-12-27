import * as THREE from 'three';
import { fitSkin } from './bastardFit';
import { smoothCharts } from './greatBar';

const { smoothstep: smooth, lerp: mix } = THREE.MathUtils;

// Pull the leather tight under a round rim. Raise only the rolled lip of
// each overlap and leave the underlying strip in contact with the core.
export function dressBinding(hide: THREE.BufferGeometry, round: boolean, foot = 1, rolled = true) {
  if (!round && foot === 1 && !rolled) return hide;
  const geo = hide.clone();
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  for (let i = 0; i < pos.count; i++) {
    const s = wire.getY(i), roll = rolled ? 1 + .007 * wire.getX(i) - .002 * wire.getZ(i) : 1;
    const seat = roll * (foot + (1 - foot) * THREE.MathUtils.smoothstep(s, .015, .30));
    const socket = round ? 1 - THREE.MathUtils.smoothstep(s, 0, .36) : 0;
    pos.setXYZ(i, pos.getX(i) * seat * (1 - .12 * socket), pos.getY(i), pos.getZ(i) * seat * (1 - .46 * socket));
  }
  geo.deleteAttribute('normal');
  geo.deleteAttribute('tangent');
  geo.computeVertexNormals();
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Adapt shared castings at their seats without changing the original mesh.
export function dressCap(source: THREE.BufferGeometry, cap?: string) {
  if (cap === 'pyramid') {
    // Lower the Finnish cap about the line of rivets. Keep the wide
    // bearing and round the two sloping sides into the point.
    return fitSkin(source, p => {
      const t = Math.max(0, (.0085 - p.y) / .033);
      p.y += .0091 * t;
      p.x *= 1 + .21 * t;
    });
  }
  if (cap === 'stopperCap') {
    // Turn the last facets into an oval matching the compressed winding.
    const geo = source.clone(), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), x = p.getX(i), z = p.getZ(i);
      if (y < .017 || !x && !z) continue;
      const a = Math.atan2(z / .89, x);
      const turn = smooth(y, .017, .03065);
      const lip = smooth(y, .03254, .033);
      const r = .01289 - .0005 * lip - .00081 * smooth(geo.attributes.uv.getY(i), .863, .873);
      p.setXYZ(i, mix(x, r * Math.cos(a), turn), y, mix(z, .713 * r * Math.sin(a), turn));
    }
    smoothCharts(geo);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  if (cap === 'nutCap') {
    return fitSkin(source, p => {
      const arc = (p.x / .033) ** 2;
      // Roll the pointed ends back into the nut without thinning its belly.
      const end = smooth(Math.abs(p.x), .026, .033);
      p.x -= Math.sign(p.x) * .00144 * end;
      p.z *= 1 + .32 * end;
      p.y += .28 * end * (p.y - .0021);
      p.y -= .0046 * arc * smooth(p.y, -.009, .008);
      if (p.y < -.009) p.y -= .00072 * (1 - smooth(Math.hypot(p.x, p.z), .0025, .0044));
    });
  }
  return source;
}
