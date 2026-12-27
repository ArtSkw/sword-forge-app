import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';

// Subdivide the fitted core along its meridians. One pitch is one turn in
// the normal map, whatever the length of the grip. The turns closest to
// either ferrule are gathered to keep the end of the binding down.
export function windGrip(core: BufferGeometry, length: number, wire: boolean) {
  const pos = core.getAttribute('position'), uv = core.getAttribute('uv');
  const normal = core.getAttribute('normal'), tangent = core.getAttribute('tangent');
  const rings = new Map<number, Map<number, number>>();
  for (let i = 0; i < pos.count; i++) {
    if (!pos.getX(i) && !pos.getZ(i)) continue;
    const y = pos.getY(i);
    if (!rings.has(y)) rings.set(y, new Map());
    rings.get(y)!.set(uv.getX(i), i);
  }
  const ys = [...rings.keys()].sort((a, b) => a - b);
  const us = [...rings.get(ys[0])!.keys()].sort((a, b) => a - b);
  const pitchCount = wire ? 72 : 40;
  const turns = Math.round(length * pitchCount / .11);
  const stride = turns * (us.length - 1) > (wire ? 3950 : 2950) ? 2 : 1;
  const cols = (us.length - 1) / stride + 1;
  const rows = Math.min(Math.floor(12300 / (cols - 1)), turns * (wire ? 3 : 6) + 1);
  const out = new BufferGeometry();
  const attr = (name: string, n: number) => {
    const data = new Float32BufferAttribute(new Float32Array(((rows + 1) * cols + 2) * n), n);
    out.setAttribute(name, data);
    return data;
  };
  const points = attr('position', 3), normals = attr('normal', 3), tangents = attr('tangent', 4);
  const chart = attr('uv', 2), marks = attr('_wire', 4);
  const index = [];
  let k = 1;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    const y = MathUtils.lerp(ys[0], ys.at(-1)!, t);
    while (k < ys.length - 1 && y > ys[k]) k++;
    const l = rings.get(ys[k - 1])!, r = rings.get(ys[k])!;
    const mix = (a: number, b: number) => MathUtils.lerp(a, b, (y - ys[k - 1]) / (ys[k] - ys[k - 1]));
    const end = Math.min(t, 1 - t) * length * 1000;
    const binding = MathUtils.smoothstep(end, .5, 1.8) * (1 - MathUtils.smoothstep(end, 6.7, 8.2));
    const tuck = MathUtils.smoothstep(end, 0, 5) * (1 - MathUtils.smoothstep(end, 6.5, 13));
    const lay = t * turns + .062 * Math.sin(8 * Math.PI * t) + .038 * Math.sin(16 * Math.PI * t)
              + (t < .5 ? .47 : -.47) * tuck;
    for (let j = 0; j < cols; j++) {
      const u = us[j * stride], a = l.get(u)!, b = r.get(u)!;
      const x = mix(pos.getX(a), pos.getX(b)), z = mix(pos.getZ(a), pos.getZ(b));
      const phase = lay + u;
      const ridge = Math.sqrt(1 - (2 * (phase - Math.floor(phase)) - 1) ** 2);
      const rise = (wire ? .00008 : .00048) * (ridge - .65) * MathUtils.smoothstep(end, 0, 1.6);
      const scale = 1 + (rise + .00048 * binding) / Math.hypot(x, z);
      const p = i * cols + j;
      points.setXYZ(p, x * scale, y, z * scale);
      chart.setXY(p, u, lay / pitchCount);
      marks.setXYZW(p, .16 + .49 * binding, t, (wire ? .11 : .31) * (1 - ridge), 0);
      // Keep the baked tangent frame. The filtered map carries the fine
      // slopes of the plies even when a turn is smaller than a pixel.
      normals.setXYZ(p, mix(normal.getX(a), normal.getX(b)), mix(normal.getY(a), normal.getY(b)), mix(normal.getZ(a), normal.getZ(b)));
      tangents.setXYZW(p, tangent.getX(a), tangent.getY(a), tangent.getZ(a), tangent.getW(a));
      if (i && j) index.push(p - cols - 1, p - cols, p - 1, p - 1, p - cols, p);
    }
  }
  for (const end of [0, 1]) {
    const centre = (rows + 1) * cols + end;
    points.setY(centre, end ? ys.at(-1)! : ys[0]);
    normals.setY(centre, end ? 1 : -1);
    tangents.setXYZW(centre, 1, 0, 0, 1);
    for (let j = 0; j < cols - 1; j++) {
      const p = end * rows * cols + j;
      if (end) index.push(centre, p, p + 1);
      else index.push(centre, p + 1, p);
    }
  }
  out.setIndex(index);
  return out;
}
