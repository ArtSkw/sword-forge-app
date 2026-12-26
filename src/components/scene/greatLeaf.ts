import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';

// Width stations from the root of the stem to the tip of A474's palmette.
// The transverse knot is chased separately from the five lobes below it.
const widths = [
  [0,6], [6,4.2], [10,3.54], [12,3.94], [13,6.1], [14,8.36], [15.6,9.12],
  [17.2,8.63], [18.5,6.35], [19.9,3.54], [21,3.27], [22.1,4.14],
  [24,8.01], [25.7,9.63], [27.2,9.95], [28.7,9.36], [30.2,7.44],
  [31.1,7.08], [32,7.76], [33.7,7.92], [35,7.25], [36.4,5.86],
  [37.3,3.94], [38,3.68], [39.1,3.85], [40.7,3.47], [42.1,2.4], [44,.06],
];

export function greatLeaf(faceAt: (y: number) => (x: number) => number, short: boolean) {
  const pos: number[] = [], edge: number[] = [], recess: number[] = [], index: number[] = [];
  const cols = 42, rows = 108;
  const bell = (x: number) => Math.exp(-x*x);
  for (let i = 0; i <= rows; i++) {
    const mm = i / rows * 44, y = mm * (short ? .00071 : .001);
    const face = faceAt(y);
    const k = Math.max(1, widths.findIndex(([h]) => h >= mm));
    const [a,b] = widths[k-1], [c,d] = widths[k];
    const width = MathUtils.lerp(b, d, (mm-a)/(c-a));
    for (let j = 0; j <= cols; j++) {
      const x = width * (2*j/cols - 1), u = Math.abs(x);
      const rim = Math.sqrt(MathUtils.smoothstep(Math.min(mm, width-u),0,2.1));
      const knot = bell((mm-15.67)/2.52);
      const rib = bell(u/1.53);
      const cuts = bell((mm-22.1-.99*u)/1.07) + bell((mm-23.4-3.63*u)/2.33);
      const cut = Math.min(1, cuts * (1-rib) + .42*bell((mm-20)/.9));
      const height = 2.45 + .97 * rib + knot - 1.14 * cut + 1.47 * bell((mm-4)/5);
      pos.push(x*.001,y,face(u*.001)+.001*(height*rim-.28));
      edge.push(.51 * rib + .47 * (1-rim));
      recess.push(.64 * cut);
      if (i && j) {
        const d = i*(cols+1)+j, a = d-cols-2;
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
  return geo;
}
