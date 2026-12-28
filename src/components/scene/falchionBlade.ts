import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import { halfWidths, type BladeSpec } from '../../lib/bladeSpec';

const smooth = MathUtils.smoothstep;

// The groove keeps a measured distance from the back as the belly widens. Centre: from the cutting edge.
function channelAt(s: BladeSpec, t: number, side: number) {
  const { spine, edge } = halfWidths(s, t), width = t === 1 ? 0 : spine + edge, thorpe = s.outline === 'narrow';
  // The Norwich cut holds its distance from the back. Its run-out
  // before the clip is reconstructed. Only the depth dies away.
  const runout = thorpe ? 1 - smooth(t, .47, .66) : 1 - smooth(t, s.fullerEnd - .102, s.fullerEnd);
  const offset = s.backPoint ? spine * (1 - s.grooveAt!) : thorpe ? .0064 : .009;
  return {
    centre: width - Math.min(width * .55, offset),
    radius: Math.min(.058 * width, thorpe ? .00108 : .00083),
    cut: (s.fuller === 'none' || (thorpe && side > 0) ? 0 : runout) ** 1.53,
    share: thorpe ? .19 : .127,   // of the blade's depth
  };
}
const depthAt = (s: BladeSpec, t: number, width: number) => s.halfThick * (1 - .63 * t) * Math.tanh(width / .019);

// Distance across the grind is measured from the cutting edge.
export function wedgeFace(s: BladeSpec, t: number, side: number) {
  const { spine, edge, shift } = halfWidths(s, t);
  const width = t === 1 ? 0 : spine + edge;
  const thorpe = s.outline === 'narrow';
  const messer = s.outline === 'messer';
  const { centre, radius, cut: channel, share } = channelAt(s, t, side);
  const clip = s.backPoint ? 0 : thorpe && !s.legacy ? smooth(t, .68, .84) : smooth(t, s.clipT - .028, s.clipT + .036);
  const land = Math.min(.0019, .044 * width);
  const corner = Math.min(.00032, .012 * width);
  const grind = messer ? .0061 : .0034;
  const bevel = grind * Math.tanh(.205 * width / grind);
  const depth = depthAt(s, t, width);
  const face: { x: number; z: number; recess: number; edge: number; crease: boolean; lean: number }[] = [];
  function add(d: number, h: number, crease = false, land = 0, lean = 0, recess = 0) {
    face.push({ x: shift - edge + d, z: side * depth * h, recess, edge: land, crease, lean });
  }
  add(0, 0, true, 1);
  // A nearly planar table on the Messer, a shallow hollow on the cleaver.
  const shoulder = messer ? .82 : s.backPoint ? .236 : .31;
  const hollow = s.backPoint ? -.36 : messer ? 0 : .089;
  function table(d: number, cut = 0, crease = false) {
    const u = (d - bevel) / (width - land - bevel || 1);
    const h = shoulder + (1 - shoulder) * u + hollow * u * (1 - u);
    const roll = (s.backPoint ? .117 : messer ? -.012 : -.062) * (1 - 2 * u);
    add(d, h - share * cut, crease, 0, roll * smooth(width, .002, .033), cut * .52);
  }
  table(bevel, 0, true);
  for (let i = 1; i < 20; i++) table(bevel + i * (centre - radius - bevel) / 20);
  for (const u of [-1, -.7, -.36, 0, .36, .7, 1]) {
    table(centre + u * radius, channel * (.5 + .5 * Math.cos(Math.PI * u)));
  }
  for (const u of [.25, .6, 1]) table(centre + radius + u * (width - centre - radius - land), 0, u === 1);
  add(width - corner, .974 - .78 * clip, true, clip);
  add(width, .855 * (1 - clip), true, clip);
  return face;
}

export function falchionBlade(s: BladeSpec, stations: number[], wear: (t: number, spine: boolean) => number) {
  const positions: number[] = [], uv: number[] = [], index: number[] = [], zone: number[] = [];
  const edge: number[] = [], recess: number[] = [], lean: number[] = [], nickAttr: number[] = [];
  // The strips of the back (its land, corner and flat), each measured 0 to 1 across, and the end of the table they
  // follow when they are thinner than a pixel (surface.ts, THIN_LAND).
  const strip: number[] = [], follows: number[] = [], share: number[] = [];   // share: the flat is drawn in two halves
  // Everywhere else, how the grind runs: its lean from the blade's axis as the edge sweeps, and its chart, length per width.
  const grind: [number, number][] = [];
  // The groove as the shader draws it: how deep it is cut (0 to 1), and where across it the vertex lies (−1 to 1 inside).
  const groove: [number, number][] = [];
  if (s.backPoint) for (let i = 1; i < 9; i++) stations.push(1 - .02 * (i / 9) ** 2);
  // Towards the point the edge sweeps across the columns and shears every cell. Halve the rows there, or the light
  // breaks into teeth along the diagonals.
  for (let i = stations.length - 1; i > 0; i--) if (stations[i] > .7 && stations[i - 1] < .985) stations.push((stations[i] + stations[i - 1]) / 2);
  stations.sort((a, b) => a - b);
  // Seat the root inside even the shallow outer shoulders of a bowed cross.
  stations.unshift(-.0063 / s.length);
  const grooves: [number, number][] = [], thorpe = s.outline === 'narrow';
  for (const side of [1, -1]) {
    let last: number[] = [];
    const grooved = s.fuller !== 'none' && !(thorpe && side > 0);
    function triangle(a: number, b: number, c: number) {
      if (side > 0) index.push(a, b, c);
      else index.push(a, c, b);
    }
    for (const t of stations) {
      const row = wedgeFace(s, Math.max(0, t), side);
      const points: number[] = [];
      let root = 0, mid = 0, left = 0, tableEnd = 0;
      const width = row.at(-1)!.x - row[0].x;
      const channel = channelAt(s, Math.max(0, t), side);
      // The steepest its wall gets.
      const wall = grooved && channel.radius ? channel.cut * channel.share * depthAt(s, Math.max(0, t), width) / channel.radius : 0;
      const back = wear(t, true), nick = wear(t, false);
      const lo = Math.max(0, t - .002), hi = Math.min(1, Math.max(0, t) + .002), before = halfWidths(s, lo), after = halfWidths(s, hi);
      const run = (hi - lo) * s.length, sweep = (after.shift - after.edge - before.shift + before.edge) / run;
      const widen = (after.spine + after.edge - before.spine - before.edge) / run;
      for (let i = 0; i < row.length; i++) {
        const p = row[i], u = width ? (p.x - row[0].x) / width : i / (row.length - 1);
        const nickDelta = nick * (1 - u) ** 4 - back * u ** 4;
        const vertex = (land: number, slope: number, z = p.z, across = -1, half = false) => {
          positions.push(p.x, (t - .5) * s.length, z);
          uv.push(u, t);
          zone.push(2 * u - 1, t, grooved ? -1 - wall : 0);
          edge.push(land);
          recess.push(p.recess);
          nickAttr.push(nickDelta);
          lean.push(slope);
          strip.push(across);
          share.push(half ? .5 : 1);
          groove.push([grooved ? channel.cut : 0, channel.radius ? (p.x - row[0].x - channel.centre) / channel.radius : 9]);
          follows.push(tableEnd);
          const along = MathUtils.clamp(sweep + u * widen, -3, 3);
          grind.push([side * along, width / s.length / Math.hypot(1, along)]);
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
        const a = vertex(i === 1 ? 1 : p.edge, i === 1 ? 0 : p.lean, p.z, i > row.length - 3 ? 1 : -1);
        if (i === row.length - 3) tableEnd = a;
        if (grooved) {
          if (p.recess && !row[i - 1].recess) left = a - 2;
          if (!p.recess && left) {
            grooves.push([left, a + 1]);
            left = 0;
          }
        }
        if (i) points.push(a);
        if (i < row.length - 1) points.push(i && p.crease ? vertex(p.edge, i === 1 ? p.lean : 0, p.z, i > row.length - 4 ? 0 : -1) : a);
        else {
          const back = vertex(0, 0, p.z, 0, true);
          points.push(back, p.z ? vertex(0, 0, 0, 1, true) : back);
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
  geo.setAttribute('surfNick', new Float32BufferAttribute(nickAttr, 1));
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
  // The light takes the uncut table between the two shoulders of each seven-point channel; the shader adds the walls,
  // averaged over a pixel (falchionSatin).
  const other = new Vector3();
  for (const [left, right] of grooves) {
    for (let i = left + 1; i < right; i++) {
      const t = (positions[3 * i] - positions[3 * left]) / (positions[3 * right] - positions[3 * left]);
      n.fromBufferAttribute(normals, left).lerp(other.fromBufferAttribute(normals, right), t).normalize();
      normals.setXYZ(i, n.x, n.y, n.z);
    }
  }
  geo.setAttribute('surfFace', new Float32BufferAttribute(strip.flatMap((across, i) =>
    across < 0 ? [...grind[i], -groove[i][0], groove[i][1]] : [normals.getX(follows[i]), normals.getZ(follows[i]), share[i], across]), 4));
  return geo;
}
