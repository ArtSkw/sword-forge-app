import * as THREE from 'three';
import { fitSkin } from './bastardFit';
import { smoothCharts } from './greatBar';

const { smoothstep: smooth, lerp: mix } = THREE.MathUtils;

// Pull the leather tight under a round rim. Raise only the rolled lip of
// each overlap and leave the underlying strip in contact with the core.
export function dressBinding(hide: THREE.BufferGeometry, round: boolean, foot = 1, rolled = true) {
  const raised = rolled && !round;
  const geo = hide.clone();
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  for (let i = 0; i < pos.count; i++) {
    // Keep the high rolled edge on the flat Kent seat. Press the
    // other leather laps down by about a third of their 0.42 mm rise.
    const s = wire.getY(i);
    const roll = raised ? 1 + .007 * wire.getX(i) - .002 * wire.getZ(i)
      : 1 - (rolled ? .003 : .007) * wire.getX(i) + (rolled ? .001 : .0025) * wire.getZ(i);
    const seat = roll * (foot + (1 - foot) * THREE.MathUtils.smoothstep(s, .015, .30));
    const socket = round ? 1 - THREE.MathUtils.smoothstep(s, 0, .36) : 0;
    pos.setXYZ(i, pos.getX(i) * seat * (1 - .12 * socket), pos.getY(i), pos.getZ(i) * seat * (1 - .46 * socket));
  }
  if (raised) {
    geo.deleteAttribute('normal');
    geo.deleteAttribute('tangent');
    geo.computeVertexNormals();
    geo.computeTangents();
  } else smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Adapt shared castings at their seats without changing the original mesh.
export function dressCap(source: THREE.BufferGeometry, cap?: string) {
  if (cap === 'pyramid') {
    // Lower the Finnish cap about the line of rivets. Keep the wide
    // bearing and round the two sloping sides into the point.
    const geo = fitSkin(source, p => {
      const t = Math.max(0, (.0085 - p.y) / .033);
      p.y += .0091 * t;
      p.x *= 1 + .21 * t;
    });
    // A long file pass levels the two broad planes clear of the arrises.
    const { position: p, normal: n } = geo.attributes;
    const face = new THREE.Vector3(), plane = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > .006 || y < -.009) continue;
      face.fromBufferAttribute(n, i);
      const flat = smooth(Math.abs(face.z), .83, .95) * smooth(y, -.009, -.004) * (1 - smooth(y, .003, .006));
      plane.set(4.2 * p.getX(i), 22 * y - .294, Math.sign(face.z)).normalize();
      face.lerp(plane, .86 * flat).normalize();
      n.setXYZ(i, face.x, face.y, face.z);
    }
    return geo;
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
      const end = smooth(Math.abs(p.x), .025, .033);
      p.x -= Math.sign(p.x) * .00215 * Math.max(0, (Math.abs(p.x) - .024) / .009) ** 2;
      p.z *= 1 + .38 * end;
      p.y += .32 * end * (p.y - .0021);
      p.y -= .0046 * arc * smooth(p.y, -.009, .008);
      if (p.y < -.009) p.y -= .00072 * (1 - smooth(Math.hypot(p.x, p.z), .0025, .0044));
    });
  }
  return source;
}
