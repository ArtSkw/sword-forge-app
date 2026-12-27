import { BufferGeometry, Float32BufferAttribute, MathUtils, Vector3 } from 'three';
import type { armFace } from './greatBar';

// A474, in millimetres. Draw the sides of the stem into a transverse bead,
// then fan out the two pairs of leaves on either side of the medial point.
const outline = [
  [0,10], [3,7.4], [6.8,4.7], [10.8,4.06], [12.4,4.68],
  [13.35,7.17], [14.44,8.96], [15.78,9.34], [17.12,8.73], [18.36,6.11],
  [19.42,3.54], [20.39,3.38], [21.64,4.46], [23.8,8.31], [25.47,9.87],
  [27.2,10.06], [28.54,9.45], [29.9,7.24], [30.74,7.03],
  [32.16,7.97], [33.74,7.8], [35.34,6.51], [36.75,4.04],
  [37.59,3.61], [39.34,3.71], [41.38,2.77], [44.8,0],
];

export function greatLeaf(faceAt: (y: number) => (x: number) => number, short: boolean, seat?: ReturnType<typeof armFace>, offset = 0) {
  const pos: number[] = [], edge: number[] = [], recess: number[] = [], index: number[] = [];
  const cols = 56, rows = (outline.length-1)*6;
  const bell = (x: number) => Math.exp(-x*x);
  const smooth = MathUtils.smoothstep;
  for (let i=0; i<=rows; i++) {
    const k = Math.min(outline.length-2, Math.floor(i/6)), t = i/6-k;
    const at = (axis: number) => {
      const a=outline[Math.max(0,k-1)][axis], b=outline[k][axis], c=outline[k+1][axis];
      const d=outline[Math.min(outline.length-1,k+2)][axis];
      return MathUtils.lerp(b,c,t*t*(3-2*t)) + .5*t*(1-t)*((1-t)*(c-a)-t*(d-b));
    };
    const mm = at(0), width = at(1), y = mm*(short ? .00071 : .001);
    const face = faceAt(y);
    const bead = bell((mm-15.67)/2.31);
    const fan = smooth(mm,19.5,23);
    const neck = Math.max(0,1-mm/12)**1.28;
    for (let j=0; j<=cols; j++) {
      const angle = Math.PI*(j/cols-.5);
      const x = width*Math.sin(angle), u = Math.abs(x), rim = Math.cos(angle);
      const rib = bell(u/(1.32+.51*neck));
      const cut = fan*(bell((mm-21.92-1.10*u)/.92)+bell((mm-23.4-3.54*u)/2.18))*(1-rib);
      const furrow = .57*bell((mm-19.85)/.91);
      const taper = Math.min(1,width/3.3);
      // The central vein rides over the arris. Only the returned lip
      // follows the exact grind of the blade, including a blunt ricasso.
      const rise = 2.3+2.29*neck+1.16*bead+.84*rib-1.32*cut-furrow;
      const z = MathUtils.lerp(face(u*.001),face(0),smooth(rim,0,.72));
      pos.push(x*.001,y,z+.001*(rise*taper*rim**.72-.43));
      edge.push(.27*rib+.36*bead+.3*(1-rim));
      recess.push(.53*cut+.35*furrow+.29*(1-rim));
      if (i && j) {
        const d=i*(cols+1)+j, a=d-cols-2;
        index.push(a,a+1,d-1,a+1,d,d-1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos,3));
  geo.setAttribute('surfEdge', new Float32BufferAttribute(edge,1));
  geo.setAttribute('surfRecess', new Float32BufferAttribute(recess,1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // Let the first few millimetres of the stem take the cross's reflection.
  if (seat) {
    const normals = geo.getAttribute('normal'), axis = new Vector3();
    for (let i=0; i<normals.count && pos[3*i+1]<.011; i++) {
      const wall = seat(pos[3*i], offset+pos[3*i+1]);
      if (!wall) continue;
      const distance = (pos[3*i+2]-wall.depth)*Math.max(.5,wall.normal.z);
      const weight = 1-smooth(distance,0,.00091);
      axis.fromBufferAttribute(normals,i).lerp(wall.normal,weight).normalize();
      normals.setXYZ(i,axis.x,axis.y,axis.z);
    }
  }
  return geo;
}
