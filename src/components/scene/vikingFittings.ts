import * as THREE from 'three';

function finish(geo: THREE.BufferGeometry, crown = false) {
  // The packed mesh stores signed integers. Accumulate normals in floats.
  geo.deleteAttribute('normal');
  geo.deleteAttribute('tangent');
  geo.computeVertexNormals();
  if (crown) {
    // The two UV charts meet at the rounded tips. Give both sides of
    // each tip the same normal while keeping their own file directions.
    const pos = geo.getAttribute('position'), normal = geo.getAttribute('normal');
    const sums = new Map<string, THREE.Vector3>();
    const shared = new Map<number, THREE.Vector3>();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) >= 0 || Math.abs(pos.getZ(i)) > .0003) continue;
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].join();
      const sum = sums.get(key) ?? new THREE.Vector3();
      sums.set(key, sum.add(n.fromBufferAttribute(normal, i)));
      shared.set(i, sum);
    }
    for (const [i, sum] of shared) {
      sum.normalize();
      normal.setXYZ(i, sum.x, sum.y, sum.z);
    }
  }
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Pull the leather tight under a round rim. Raise only the rolled lip of
// each overlap and leave the underlying strip in contact with the core.
export function dressBinding(hide: THREE.BufferGeometry, round: boolean, foot = 1, rolled = true) {
  if (!round && foot === 1 && !rolled) return hide;
  const geo = hide.clone();
  const pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  for (let i = 0; i < pos.count; i++) {
    const s = wire.getY(i), roll = rolled ? 1 + .021 * wire.getX(i) - .006 * wire.getZ(i) : 1;
    const seat = roll * (foot + (1 - foot) * THREE.MathUtils.smoothstep(s, .015, .30));
    const socket = round ? 1 - THREE.MathUtils.smoothstep(s, 0, .36) : 0;
    pos.setXYZ(i, pos.getX(i) * seat * (1 - .12 * socket), pos.getY(i), pos.getZ(i) * seat * (1 - .46 * socket));
  }
  return finish(geo);
}

// Each column on the five-lobe die runs from the seat to the crest.
// Draw the outer cheeks up to the same shallow arc as the inner pair.
// Preserve the twin seam, the grip seat and the bearing face.
export function roundLobes(source: THREE.BufferGeometry) {
  const geo = source.clone();
  const pos = geo.getAttribute('position'), uv = geo.getAttribute('uv');
  const tips = new Map<number, number>();
  for (let i = 0; i < pos.count; i++) {
    const u = uv.getX(i);
    tips.set(u, Math.min(tips.get(u) ?? 0, pos.getY(i)));
  }
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y >= 0) continue;
    const tip = tips.get(uv.getX(i))!;
    const x = Math.min(24, Math.abs(pos.getX(i)) * 1000);
    const valley = .5 - .5 * Math.cos(Math.PI * x / 6);
    const reach = 20.45 - .0032 * x * x - 4.2 * valley;
    pos.setY(i, y - (.001 * reach + tip) * (y / tip) ** 2);
  }
  return finish(geo, true);
}
