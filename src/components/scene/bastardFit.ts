import { MathUtils, Vector3, type BufferGeometry } from 'three';

// Transform the differential frame with the skin. Reaveraging vertex normals
// here would split the UV seams and flatten the stock's narrow arrises.
export function fitSkin(source: BufferGeometry, shape: (p: Vector3, index: number) => void) {
  const mesh = source.clone();
  const { position, normal, tangent } = mesh.attributes;
  const p = new Vector3(), n = new Vector3(), t = new Vector3(), b = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i);
    t.fromBufferAttribute(tangent, i);
    b.crossVectors(n, t).multiplyScalar(.00001).add(p);
    t.multiplyScalar(.00001).add(p);
    shape(p, i); shape(t, i); shape(b, i);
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

// Let the leaf into the blade surface. Its rounded edges disappear into
// the grind as it narrows, including over the shoulders of a fuller.
export function seatLeaf(source: BufferGeometry, face: (y: number) => (x: number) => number) {
  return fitSkin(source, p => {
    p.z += face(p.y)(Math.abs(p.x)) - .00018;
  });
}

// Fit the saddle to the hand-and-a-half grip. Its chart surrounds the
// centre line of the wheel's unwrap. Leave the circular rim itself intact.
export function wheelNeck(source: BufferGeometry) {
  const uv = source.getAttribute('uv');
  return fitSkin(source, (p, i) => {
    const v = Math.abs(uv.getY(i) - .5);
    if (v < .001 || v > .04) return;
    const top = MathUtils.smoothstep(p.y, .026, .02936);
    p.y -= .00084 * top * (p.x / .0116) ** 4;
    p.x *= .84 + .087 * top + .165 * (1 - MathUtils.smoothstep(p.y, .025, .0267));
    p.z *= 1 + .055 * top;
  });
}
