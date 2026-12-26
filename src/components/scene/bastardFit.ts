import { Vector3, type BufferGeometry } from 'three';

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

// Let the leaf into the blade surface. Its rounded edges disappear into
// the grind as it narrows, including over the shoulders of a fuller.
export function seatLeaf(source: BufferGeometry, face: (y: number) => (x: number) => number) {
  return form(source, p => {
    p.z += face(p.y)(Math.abs(p.x)) - .00018;
  });
}
