import { MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GreatBar } from '../../lib/greatsword';

const smooth = MathUtils.smoothstep;
const tilt = Math.atan(50 / 180);

// Leave room for the grip on the centre of a Highland cross. Outside
// the seat the arms are straight, including the necks of the quatrefoils.
export function greatLift(style: GuardStyle, x: number) {
  return style === 'scottish' ? Math.tan(tilt) * (x < .038 ? Math.max(0,x-.012)**2/.052 : x-.025) : 0;
}

export function foilFrame(style: GuardStyle, half: number, side: number) {
  const angle = style === 'scottish' ? tilt : 0;
  return { x: side * (half + .0181*Math.cos(angle)), y: greatLift(style,half) + .0181*Math.sin(angle), angle: side*angle };
}

// Split glTF vertices at UV seams must still reflect the same light.
export function smoothCharts(geo: BufferGeometry) {
  // The face areas here are below the resolution of packed glTF normals.
  geo.deleteAttribute('normal');
  geo.deleteAttribute('tangent');
  geo.computeVertexNormals();
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  const sums = new Map<string, Vector3>(), normal = new Vector3();
  const all = [];
  for (let i = 0; i < p.count; i++) {
    const key = p.getX(i) + '/' + p.getY(i) + '/' + p.getZ(i);
    const sum = sums.get(key) ?? new Vector3();
    sums.set(key, sum.add(normal.fromBufferAttribute(n,i)));
    all.push(sum);
  }
  all.forEach((v,i) => { v.normalize(); n.setXYZ(i,v.x,v.y,v.z); });
  geo.computeTangents();
}

/** Draw the shank to length, carrying the original end as one rigid piece. */
export function drawBar(blank: BufferGeometry, part: GreatBar, style: GuardStyle, end: GuardTerminal, half: number) {
  const span = blank.boundingBox!.max.x;
  const original = part === 'toledoBar' || part === 'gothicBar' || part === 'englishBar';
  if (original && Math.abs(half-span) < .00001) return blank;
  const geo = blank.clone(), p = geo.getAttribute('position'), uv = geo.getAttribute('engraveUv');
  const flat = style === 'flatBroad', scot = style === 'scottish', long = style === 'longQuillons';
  const neck = original ? span - .032 : .110;
  const run = Math.max(.028, half - (span-neck));
  for (let i=0; i<p.count; i++) {
    const sign = Math.sign(p.getX(i)), x = Math.abs(p.getX(i));
    const t = Math.min(1,x/neck), station = run*t + Math.max(0,x-neck);
    if (original) {
      p.setX(i, sign*station);
      uv.setX(i, sign*station);
      continue;
    }
    const a = scot ? tilt*MathUtils.clamp((station-.012)/.026,0,1) : 0;
    const c = p.getY(i)/.006, s = p.getZ(i)/.006;
    const grip = 1-smooth(station,.012,.055);
    const die = end === 'plain' ? 1 : 1-smooth(t,.54,1);
    const radius = Math.max(.00001, Math.hypot(c,s));
    const power = scot ? 1.07 + 2.6*grip : flat ? 7 : long ? 3.42 : 2 + 1.9*grip;
    const k = 1 + die*(radius / Math.max(.00001,(Math.abs(c)**power + Math.abs(s)**power)**(1/power)) - 1);
    const taper = t*(1-grip);
    const height = flat ? 10.1 + 4.7*t*t : scot ? 11.6 - 5.2*taper : long ? 7.3 - 2.6*taper : 9.5 - 4.3*taper;
    const depth = flat ? 8.6 - 2.7*t : scot ? 11.7 - 5.3*t : long ? 10.6 - 5.6*t : 11.3 - 6.1*t;
    const y = .001*c*k*(6+die*(height-6)) + .0038*Math.max(0,c)**3*Math.exp(-station/.011);
    const z = .001*s*k*(6+die*(depth-6));
    p.setXYZ(i,sign*(station-y*Math.sin(a)),greatLift(style,station)+y*Math.cos(a),z);
    uv.setXY(i, sign*station/Math.cos(a), y);
  }
  smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
