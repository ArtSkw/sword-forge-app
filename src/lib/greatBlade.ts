import type { BladeSpec } from './bladeSpec';

// Stations of the small spurs, millimetres from the root of the blade.
// The concave ramp faces the hands, the stop is almost square to the edge.
const lugs = [
  [82, 0], [83.5, .12], [85, .45], [86.5, .94], [88, 1.65], [89.5, 2.64],
  [91, 4], [92, 5.18], [93, 6.62], [94, 8.4], [95, 10.77], [96, 14],
  [96.7, 17.04], [97.35, 20.61], [97.7, 22.8], [97.92, 23.67],
  [98.2, 24.2], [98.52, 24.53], [99, 24.7], [100.5, 24.75], [103.6, 24.7],
  [104, 24.6], [104.4, 24.3], [104.68, 23.84], [104.85, 23.2],
  [105.65, 12], [106.3, 3.2], [106.49, 2.27], [106.8, 1.4], [107.16, .87],
  [107.6, .48], [108.25, .143], [109, 0],
];

export function lugWidth(mm: number) {
  if (mm <= 82 || mm >= 109) return 0;
  const i = lugs.findIndex(([y]) => y >= mm);
  const [a, u] = lugs[i - 1], [b, v] = lugs[i];
  return (u + (v - u) * (mm - a) / (b - a)) / 1000;
}

export function greatStations(s: BladeSpec) {
  const centre = hookCentre(s);
  const count = centre ? s.flame ? 346 : 135 : s.flame ? 350 : 144;
  const rows = Array.from({ length: count + 1 }, (_, i) => i / count);
  if (centre) {
    const start = (centre-.018)/s.length, stop = (centre+.018)/s.length;
    const a = rows.findIndex(t => t >= start), b = rows.findIndex(t => t > stop);
    rows.splice(a,b-a,...crescent.map((_,i) => start + (stop-start)*i/(crescent.length-1)));
  }
  if (s.ricasso) {
    if (s.ricasso.hooks === 'lugs') {
      const offset = s.montante ? 0 : s.ricasso.t - .112/s.length;
      for (const [mm] of lugs) rows.push(offset + mm / (s.length * 1000));
    }
    for (const d of [-.0006, 0, .0003, .00082, .0015, .0022, .0029, .00358, .0041, .0044, .005]) rows.push(s.ricasso.t + d);
  }
  for (let i = 1; i < 15; i++) rows.push(1 - .042 * (i / 15) ** 2);
  return rows.sort((a,b) => a-b).filter((t,i) => !i || t - rows[i-1] > .000012);
}

// Outline of one parrying hook in millimetres. The outer sweep returns
// past the root, so a single width at each blade station cannot describe it.
function hookOutline() {
  const edge = [[0,-18]];
  function curve(n: number, x: number, y: number, endX: number, endY: number) {
    const [a,b] = edge[edge.length-1];
    for (let i=1; i<=n; i++) {
      const t = i/n, u = 1-t;
      edge.push([u*u*a+2*u*t*x+t*t*endX, u*u*b+2*u*t*y+t*t*endY]);
    }
  }
  curve(6,0,-12.4,6,-11.3);
  curve(17,41,-5,57,31);
  curve(4,58,33.2,56.6,33.91);
  curve(4,55.55,34.4,54.1,32.95);
  curve(17,32,11,6,10.8);
  curve(6,0,10.75,0,18);
  return edge.map(([x,y],i) => {
    const [a,b] = edge[i-1] ?? [0,-19], [c,d] = edge[i+1] ?? [0,19];
    const len = Math.hypot(c-a,d-b);
    const k = i && i<edge.length-1 ? 1/len : 0;
    return { x:x/1000, y:y/1000, dx:k ? k*(d-b) : 1, dy:k*(a-c) };
  });
}
export const crescent = hookOutline();

export function hookCentre(s: BladeSpec) {
  return s.archetype === 'greatsword' && s.ricasso?.hooks === 'crescent' ? s.ricasso.t*s.length-.065 : 0;
}
