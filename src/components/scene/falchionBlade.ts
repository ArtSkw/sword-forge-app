import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import { halfWidths, type BladeSpec } from '../../lib/bladeSpec';

const smooth = MathUtils.smoothstep;

// Distance across the grind is measured from the cutting edge. Keep the
// groove at a measured distance from the back as the belly widens.
export function wedgeFace(s: BladeSpec, t: number, side: number) {
  const { spine, edge, shift } = halfWidths(s, t);
  const width = t === 1 ? 0 : spine + edge;
  const thorpe = s.outline === 'narrow';
  const messer = s.outline === 'messer';
  const bevel = Math.min(.145 * width, messer ? .0061 : .0034);
  const offset = s.backPoint ? spine * (1 - s.grooveAt!) : thorpe ? .006 + .0047 * smooth(t, .064, .084) : .009;
  const centre = width - Math.min(width * .55, offset);
  const radius = Math.min(.06 * width, thorpe ? .001 : .00083);
  const channel = s.fuller === 'none' || (thorpe && side > 0) ? 0
    : thorpe ? 1 - smooth(t, .071, .088) : 1 - smooth(t, s.fullerEnd - .075, s.fullerEnd);
  const clip = s.backPoint ? 0 : thorpe ? smooth(t, .68, .84) : smooth(t, s.clipT - .016, s.clipT + .022);
  const depth = s.halfThick * (1 - .63 * t) * Math.min(1, width / .021);
  const face: { x: number; z: number; recess: number; edge: number; crease: boolean; lean: number }[] = [];
  function add(d: number, h: number, crease = false, land = 0, lean = 0, recess = 0) {
    face.push({ x: shift - edge + d, z: side * depth * h, recess, edge: land, crease, lean });
  }
  add(0, 0, true, 1);
  const shoulder = messer ? .5 : .245;
  add(bevel, shoulder, true);
  // A hollow between the line and the edge, a nearly flat spine beyond it.
  const ledge = s.backPoint ? .756 : .942;
  for (let i = 1; i < 10; i++) {
    const u = i / 10;
    const h = shoulder + (ledge - shoulder) * u + (s.backPoint ? -.36 : .16) * u * (1 - u);
    add(bevel + u * (centre - radius - bevel), h, false, 0, (s.backPoint ? .098 : messer ? -.116 : -.091) * (1 - 2 * u));
  }
  for (const u of [-1, -.7, -.36, 0, .36, .7, 1]) {
    const cut = channel * (.5 + .5 * Math.cos(Math.PI * u));
    add(centre + u * radius, ledge + .012 * u - .144 * cut, false, 0, 0, cut * .52);
  }
  const land = Math.min(.0019, .044 * width);
  const corner = Math.min(.00032, .012 * width);
  for (const u of [.25, .6, 1]) {
    add(centre + radius + u * (width - centre - radius - land), ledge + (1 - ledge) * u, u === 1);
  }
  add(width - corner, .974 - .78 * clip, true, clip);
  add(width, .855 * (1 - clip), true, clip);
  return face;
}

export function falchionBlade(s: BladeSpec, stations: number[], wear: (t: number, spine: boolean) => number) {
  const positions: number[] = [], uv: number[] = [], index: number[] = [], zone: number[] = [];
  const edge: number[] = [], recess: number[] = [], lean: number[] = [];
  // Keep the Messer's angled clip sharp at either resolution.
  if (s.outline === 'messer') {
    const i = stations.findIndex(t => t >= s.clipT);
    stations[s.clipT - stations[i - 1] < stations[i] - s.clipT ? i - 1 : i] = s.clipT;
  }
  if (s.outline === 'narrow') {
    for (let i = 0; i < 13; i++) stations.push(.063 + i * .0024);
    stations.sort((a, b) => a - b);
  }
  // Seat the root inside even the shallow outer shoulders of a bowed cross.
  stations.unshift(-.0063 / s.length);
  for (const side of [1, -1]) {
    let last: number[] = [];
    function triangle(a: number, b: number, c: number) {
      if (side > 0) index.push(a, b, c);
      else index.push(a, c, b);
    }
    for (const t of stations) {
      const row = wedgeFace(s, Math.max(0, t), side);
      const points: number[] = [];
      let root = 0, mid = 0;
      const width = row.at(-1)!.x - row[0].x;
      const back = wear(t, true), nick = wear(t, false);
      for (let i = 0; i < row.length; i++) {
        const p = row[i], u = width ? (p.x - row[0].x) / width : i / (row.length - 1);
        const x = p.x + nick * (1 - u) ** 4 - back * u ** 4;
        const vertex = (land: number, slope: number, z = p.z) => {
          positions.push(x, (t - .5) * s.length, z);
          uv.push(u, t);
          zone.push(2 * u - 1, t, 0);
          edge.push(land);
          recess.push(p.recess);
          lean.push(slope);
          return edge.length - 1;
        };
        if (t < 0) {
          // Close the blade inside the guard with its own flat normals.
          const outer = vertex(0, 0), inner = vertex(0, 0, 0);
          if (i) triangle(mid, inner, outer);
          if (i > 1) triangle(mid, outer, root);
          root = outer;
          mid = inner;
        }
        const a = vertex(i === 1 ? 1 : p.edge, p.lean);
        if (i) points.push(a);
        if (i < row.length - 1) points.push(i && p.crease ? vertex(p.edge, p.lean) : a);
        else {
          const back = vertex(0, 0);
          points.push(back, p.z ? vertex(0, 0, 0) : back);
        }
      }
      if (last.length) for (let j = 0; j < last.length; j += 2) {
        const a = last[j], b = last[j + 1], c = points[j], d = points[j + 1];
        if (a !== b) triangle(a, b, c);
        if (t < 1 && c !== d) triangle(b, d, c);
      }
      last = points;
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setAttribute('surfEdge', new Float32BufferAttribute(edge, 1));
  geo.setAttribute('surfRecess', new Float32BufferAttribute(recess, 1));
  geo.setAttribute('surfZone', new Float32BufferAttribute(zone, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const normals = geo.getAttribute('normal'), n = new Vector3();
  // Broaden the rolling highlight across the shallow hollow.
  for (let i = 0; i < normals.count; i++) {
    n.fromBufferAttribute(normals, i);
    if (!n.lengthSq()) n.set(0, 1, 0);
    n.x += lean[i];
    n.normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}
