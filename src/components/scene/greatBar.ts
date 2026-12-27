import { Float32BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import type { GuardStyle, GuardTerminal } from '../../store/configStore';
import type { GreatBar } from '../../lib/greatsword';

const smooth = MathUtils.smoothstep;
const tilt = Math.atan(50 / 180);

// Leave room for the grip on the centre of a Highland cross. Outside
// the seat the arms are straight, including the necks of the quatrefoils.
function greatLift(style: GuardStyle, x: number) {
  return style === 'scottish' ? Math.tan(tilt) * (x < .038 ? Math.max(0,x-.012)**2/.052 : x-.025) : 0;
}

export function foilFrame(style: GuardStyle, half: number, side: number) {
  const angle = style === 'scottish' ? tilt : 0;
  return { x: side * (half + .0181*Math.cos(angle)), y: greatLift(style,half) + .0181*Math.sin(angle), angle: side*angle };
}

// Split glTF vertices at UV seams must still reflect the same light.
export function smoothCharts(geo: BufferGeometry, finishNormals?: () => void) {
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
  finishNormals?.();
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
    // Keep broad and flaring stock in one sweep all the way to the cut.
    // The other ends are carried rigidly past a drawn shoulder.
    const continuous = end === 'plain' || end === 'flared';
    const u = continuous ? station/half : t;
    const die = continuous ? 1 : 1-smooth(station,Math.max(.019,run-.037),run);
    // The flaring blank already has a flattened section. Measure its
    // radius in that section before drawing it through the final die.
    const norm = (p: number) => (Math.abs(c)**p + Math.abs(s)**p)**(1/p);
    const radius = end === 'flared' ? norm(2+4*smooth(x,.081,.138)) : Math.hypot(c,s);
    const block = 1-smooth(station,.016,.034);
    const shank = scot ? 1.08+7.5*block : flat ? 8 : long ? 3.42 : 2+1.4*grip;
    const power = end === 'flared' && !flat ? MathUtils.lerp(shank,6,smooth(u,.57,.99)) : shank;
    const k = radius ? 1 + die*(radius/norm(power) - 1) : 1;
    const taper = u*(1-grip);
    const flare = end === 'flared' ? Math.max(0,(u-.51)/.49)**2.7 : 0;
    const height = flat ? 10.1 + (continuous ? 4.7 : 1.4)*u*u : scot ? 11.6 - 5.2*taper : long ? 7.3 - 2.6*taper : 9.5 - 4.3*taper;
    const depth = flat ? 8.6 - 2.7*u*u : scot ? 10.6 - 4.2*taper : long ? 10.6 - 5.6*taper : 11.3 - 6.1*taper;
    const rise = scot || flat ? 0 : .0037*Math.exp(-((station/.017)**2));
    const y = .001*c*k*(6+die*(height-6)+flare*(flat ? 3.6 : 8.1)) + rise*Math.max(0,c)**3;
    const z = .001*s*k*(6+die*(depth-6)-.84*flare);
    p.setXYZ(i,sign*(station-y*Math.sin(a)),greatLift(style,station)+y*Math.cos(a),z);
    uv.setXY(i, sign*station/Math.cos(a), y);
  }
  smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// Project a seat onto the dressed arm. Interpolate the depth and the
// direction of the steel at the joint with a bow or the palmette.
export function armFace(bar: BufferGeometry, foot: number) {
  const arm = bar.getAttribute('position'), ix = bar.index!;
  const surface = bar.getAttribute('normal');
  const patches: {
    a: number; b: number; c: number; x: number; y: number;
    bx: number; by: number; cx: number; cy: number; det: number;
  }[] = [];
  for (let i=0; i<ix.count; i+=3) {
    const a=ix.getX(i), b=ix.getX(i+1), c=ix.getX(i+2);
    const x=arm.getX(a), y=arm.getY(a);
    const bx=arm.getX(b)-x, by=arm.getY(b)-y, cx=arm.getX(c)-x, cy=arm.getY(c)-y;
    const det = bx*cy-by*cx;
    if (det>0 && Math.abs(Math.abs(x)-foot)<.011+Math.max(Math.abs(bx),Math.abs(cx)))
      patches.push({a,b,c,x,y,bx,by,cx,cy,det});
  }
  return (x: number, y: number) => {
    for (const f of patches) {
      const u=((x-f.x)*f.cy-(y-f.y)*f.cx)/f.det;
      const v=((y-f.y)*f.bx-(x-f.x)*f.by)/f.det;
      if (u<-.00001 || v<-.00001 || u+v>1.00001) continue;
      const depth=arm.getZ(f.a)*(1-u-v)+arm.getZ(f.b)*u+arm.getZ(f.c)*v;
      const n = new Vector3().fromBufferAttribute(surface,f.a).multiplyScalar(1-u-v);
      n.addScaledVector(new Vector3().fromBufferAttribute(surface,f.b),u);
      n.addScaledVector(new Vector3().fromBufferAttribute(surface,f.c),v);
      return { depth, normal:n.normalize() };
    }
  };
}

const LEAN = .4;
export function seatBow(blank: BufferGeometry, bar: BufferGeometry, style: GuardStyle) {
  const geo = blank.clone(), p = geo.getAttribute('position');
  // The draw-file ran along the oval. Project the section onto its
  // diameter so the two sides of the UV seam have the same finish.
  const uv = geo.attributes.uv;
  const chart = new Float32BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const angle = 2 * Math.PI * (uv.getX(i) - .02) / .96;
    chart.setXY(i, .21 * (uv.getY(i) - .5), .003 * Math.sin(angle + .37));
  }
  geo.setAttribute('engraveUv', chart);
  // Keep the feet inboard of the terminal even on a shortened cross.
  const foot = MathUtils.clamp(bar.boundingBox!.max.x-.044,.026,.057);
  const lift = greatLift(style,foot), sample = armFace(bar,foot);
  const blend: {i: number; n: Vector3; weight: number}[] = [];
  for (let i=0; i<p.count; i++) {
    const z=p.getZ(i), weight=1-smooth(z,.008,.024);
    const x=p.getX(i) - (.057-foot)*MathUtils.clamp(p.getX(i)/.051,-1,1);
    // The bow leans towards the point: seen from the front it opens instead of hiding on the bar.
    const out=Math.max(0,z-.008);
    const y=p.getY(i)+lift+weight*(greatLift(style,Math.abs(x))-lift)+LEAN*out*out/(out+.006);
    p.setXY(i,x,y);
    if (!weight) continue;
    const hit = sample(x,y);
    if (!hit) continue;
    p.setZ(i,z+weight*(hit.depth-.008));
    if (z>.0075 && z<.00854) blend.push({i, n:hit.normal, weight:1-smooth(z,.008,.00854)});
  }
  smoothCharts(geo, () => {
    const normals=geo.getAttribute('normal'), axis=new Vector3();
    for (const {i,n,weight} of blend) {
      axis.fromBufferAttribute(normals,i).lerp(n,weight).normalize();
      normals.setXYZ(i,axis.x,axis.y,axis.z);
    }
  });
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

// The crowned seat and the round arms share one skin. File the four
// long edges, turn over the end, then leave a flat land around the arm.
// Dimensions in mm. The blank's first 44 units end 2.4 mm past the seat.
export function roundSeat(x: number, a: number, half: number, height: number, depth: number, arm: number, out: Vector3) {
  const corner = 3.1, roll = 2.1, fillet = .32;
  const c = Math.cos(a), s = Math.sin(a);
  const quadrant = Math.atan2(Math.abs(s), Math.abs(c)) * 2 / Math.PI;
  const bevel = MathUtils.clamp(2 * quadrant - .5, 0, 1);
  const face = Math.min(1, 4 * (1 - quadrant));
  const swell = 1 - smooth(x, 0, 8);
  const tilt = MathUtils.clamp((x - 8) / 14, 0, 1) * Math.PI / 2;
  const inset = 1 - Math.cos(tilt);
  // Shallow parabola across each cheek. Ease the ends of the chamfer
  // into the slope of the cheek on one side and the flat on the other.
  const flat = height + .95 * swell - corner;
  const crown = 1 - face * face;
  const yRoll = corner - (height - arm - .48) * inset;
  const zRoll = corner - 1.55 * inset;
  // The derivative of the easing at t = 1 is the requested end slope.
  const ease = (t: number, slope: number) => t * (1 + (1 - slope) * (1 - t ** 6) / 6);
  const slope = (2 / flat) * (7 / 6) * yRoll / zRoll;
  const y = flat * face + yRoll * ease(1 - bevel, 0);
  const z = (depth - corner + .32 * swell) * Math.min(1, 4 * quadrant)
          + zRoll * ease(bevel, slope) + crown;
  const land = MathUtils.clamp((x - 22) / 10, 0, 1);
  const root = MathUtils.clamp((x - 32) / 6, 0, 1) * Math.PI / 2;
  const radius = arm + fillet * (1 - Math.sin(root));
  const at = x < 8 ? (half - roll) * x / 8
    : half - roll * (1 - Math.sin(tilt)) + fillet * (1 - Math.cos(root)) + Math.max(0, x - 38) * (2.4 - fillet) / 6;
  return out.set(at, MathUtils.lerp(Math.sign(c) * y, radius * c, land), MathUtils.lerp(Math.sign(s) * z, radius * s, land));
}
