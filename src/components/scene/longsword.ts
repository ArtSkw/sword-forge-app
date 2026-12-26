import * as THREE from 'three';
import { shapeAt, wrappedEnd } from './gripForm';
import type { GripShape } from '../../store/configStore';
import { LOW_TIER } from '../../lib/tier';

const smooth = THREE.MathUtils.smoothstep;

// The optional plate on the half-round finial cross.
export function guardLeaf(faceAt: (y: number) => (x: number) => number) {
  const pos: number[] = [], edge: number[] = [], shadow: number[] = [], index: number[] = [];
  const rows = LOW_TIER ? 32 : 48, cols = LOW_TIER ? 24 : 36;
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, y = t * .026, face = faceAt(y);
    const w = .0054 * (1 - t) + .0055 * Math.sin(Math.PI * t ** 1.24);
    for (let j = 0; j <= cols; j++) {
      const u = Math.abs(2 * j / cols - 1), x = w * (2 * j / cols - 1);
      const rim = smooth(w - Math.abs(x), 0, .00115);
      const vein = Math.exp(-((x / .0011) ** 2));
      const fold = Math.sin(2 * Math.PI * u) * smooth(t, .1, .4) * (1 - t);
      const height = (.00094 + .00046 * vein + .00029 * fold) * rim * smooth(y, 0, .004);
      pos.push(x, y, face(Math.abs(x)) - .00024 + height);
      edge.push(.64 * vein + .36 * (1 - rim));
      shadow.push(.62 * (1 - smooth(y, .004, .008)) + .22 * (1 - rim));
      if (i && j) {
        const d = pos.length / 3 - 1, b = d - cols - 1;
        if (i < rows) index.push(b - 1, b, d - 1, b, d, d - 1);
        else index.push(b - 1, b, d);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('surfEdge', new THREE.Float32BufferAttribute(edge, 1));
  geo.setAttribute('surfRecess', new THREE.Float32BufferAttribute(shadow, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Horn scales. The two swept shoulders continue the central rib of the
// pommel. Follow the carved slopes as they turn around the oval.
export function hornGrip(len: number, shape: GripShape, tail: boolean, round: boolean, slimNeck = false) {
  const pos: number[] = [], uv: number[] = [], shade: number[] = [], index: number[] = [];
  // An end without a cast fitting stands in an open collar, bored for the wooden core (HiltDetails.tsx): fill its mouth.
  const collared = !tail && !slimNeck;
  const head = wrappedEnd('longsword', 'top', len, .009, shape, 'wood') * 1000, heel = wrappedEnd('longsword', 'bottom', len, .009, shape, 'wood') * 1000;
  const n = LOW_TIER ? 72 : 112, rows = LOW_TIER ? 62 : 104;
  for (let i = 0; i <= rows; i++) {
    // Tighter stations around the returning tips of both carved leaves.
    const u = i / rows;
    const t = u < .59 ? u * .68 / .59 : u < .81 ? .68 + (u - .59) * .5 : .79 + (u - .81) * .21 / .19;
    // End the cut before the outside stations meet at the edge of the oval.
    const tip = Math.min(t, .786);
    const foot = smooth(t, .59, .775);
    const shoulder = .127 + .31 * tip + .39 * tip ** 3 + .83 * (tip / .79) ** 17;
    const carve = smooth(t, .015, .11) * (1 - foot);
    const swell = shape === 'swell' ? 1 + .13 * Math.sin(Math.PI * t) : shapeAt(shape, t);
    const moulding = shape === 'twoStage' ? 2 * Math.exp(-(((t - .52) * len / .004) ** 2)) : 0;
    for (let j = 0; j <= n; j++) {
      const quadrant = Math.floor(j * 4 / n), m = n / 4;
      const k = quadrant % 2 ? j % m : m - j % m;
      const inside = LOW_TIER ? 3 : 6, bevel = LOW_TIER ? 8 : 12;
      const d = k < inside ? -.12 - (shoulder - .12) * (1 - k / inside)
        : k <= inside + bevel ? .27 * ((k - inside) / bevel) - .12
        : .15 + (Math.PI / 2 - shoulder - .15) * (k - inside - bevel) / (m - inside - bevel);
      // Spread the last stations evenly across the plain oval at the seat.
      const angle = THREE.MathUtils.lerp(shoulder + d, k * Math.PI / (2 * m), smooth(t, .79, .98));
      const c = Math.sin(angle) * (quadrant === 1 || quadrant === 2 ? -1 : 1);
      const s = Math.cos(angle) * (quadrant < 2 ? 1 : -1);
      const border = Math.exp(-(((d - .049) / .046) ** 2));
      const cut = Math.exp(-(((d + .045) / .035) ** 2));
      const fluting = smooth(d, -.029, .028) * (1.08 - .36 * smooth(d, .082, .51));
      const edge = Math.exp(-((s / .052) ** 2));
      // Sink the return into the shoulder as the carved ridge approaches
      // the narrow edge. The oval continues unbroken up to the cross.
      const returnCut = smooth(t, .42, .69) * smooth(Math.abs(c), .16, .69);
      const relief = (fluting + .19 * border - .29 * cut) * carve * (1 - returnCut) - .088 * edge;
      const width = (11.75 + 2.4 * smooth(t, .05, .83)) * swell + moulding + relief;
      const deep = (9.1 + .83 * Math.sin(Math.PI * t)) * swell + moulding + relief;
      const seat = smooth(t, .78, .989);
      const fill = collared ? 1 - smooth(t, 0, .32) : 0;
      const x = width + ((round ? 11.97 : 1.12 * head) - width) * seat + (1.12 * heel - width) * fill;
      const z = deep + ((round ? 5.91 : .86 * head) - deep) * seat + (.86 * heel - deep) * fill;
      const base = (slimNeck ? .78 + .22 * smooth(t, 0, .23) : 1) * (round ? 1 - .067 * smooth(t, .978, 1) : 1);
      pos.push(.001 * c * x * base, (t - .5) * len, .001 * s * z * base);
      uv.push(Math.atan2(s, c) / (2 * Math.PI) + (quadrant >= 2 ? 1 : 0), t * len);
      shade.push(1 + .19 * edge + .56 * cut * carve * (1 - returnCut) + .5 * (1 - smooth(Math.min(t, 1 - t), 0, .04)));
      if (i && j) {
        const b = i * (n + 1) + j, a = b - n - 1;
        index.push(a - 1, b - 1, a, a, b - 1, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('surfRecess', new THREE.Float32BufferAttribute(shade, 1));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// Draw the broad bar down to a round neck, then turn the knop in the
// same skin. Coordinates in mm along and out from the arm's axis.
export function broadEnd(finial: boolean) {
  const path = new THREE.Path();
  path.moveTo(0, 4.2);
  if (finial) {
    path.bezierCurveTo(1.7, 4.2, 1.5, 5.7, 2.45, 5.7);
    path.bezierCurveTo(3.35, 5.7, 3.6, 4.3, 4.4, 4.3);
    path.bezierCurveTo(6.6, 4.3, 8.6, 7.7, 12.2, 7.7);
    path.bezierCurveTo(15.7, 7.7, 16.8, 3.2, 18.6, 3.2);
    path.bezierCurveTo(19.2, 3.2, 19.5, 3.55, 20, 3.55);
    path.bezierCurveTo(21.3, 3.55, 22, 1.8, 22, 0);
  } else {
    path.bezierCurveTo(3.4, 4.2, 4.5, 8.25, 8.8, 8.25);
    path.bezierCurveTo(13.45, 8.25, 17, 4.53, 17, 0);
  }
  return path.getPoints(finial ? 7 : 14).slice(1, -1);
}

// A different span changes only the shaft. Keep the two forged ends round
// and the flat seat over the mouth at its original width.
export function fitRoundBar(bar: THREE.BufferGeometry, width: number, leaf?: false | Array<(y: number) => (x: number) => number>, opening?: number) {
  const half = bar.boundingBox!.max.x, shift = width / 2 - half;
  if (leaf === undefined && Math.abs(shift) < 1e-6) return bar;
  const geo = bar.clone();
  const pos = geo.getAttribute('position'), chart = geo.getAttribute('engraveUv');
  const wire = geo.getAttribute('_wire'), normal = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    // Both faces grow from a single opening in the bar. Fit the relief to
    // the blade, or draw the same rings flat across the mouth without it.
    if (leaf !== undefined && wire.getW(i) > .49) {
      const t = Math.max(0, wire.getW(i) * 2 - 1), y = pos.getY(i), z = pos.getZ(i);
      if (t > .0001) {
        if (leaf && opening === undefined) {
          // Castillon's plate is forged over a 6.2 mm half-section. Fit the
          // solid to the ridge without bending either face over the bevels.
          const face = leaf[z < 0 ? 1 : 0](y - .002)(0);
          pos.setZ(i, z + Math.sign(z) * wire.getY(i) * (face - .0062) * smooth(t, 0, 4.2 / 20.3));
        } else if (leaf) {
          // A fillet runs out of the round stock under each side lobe.
          // Roll the outer lip down to the blade from both faces.
          const u = wire.getX(i), v = wire.getY(i);
          const root = smooth(t, .04, .18) * (1 - smooth(t, .25, .48));
          const reach = Math.abs(x) + .0026 * root * u ** 2;
          const face = leaf[z < 0 ? 1 : 0](y - .002)(reach);
          const rim = (.00104 - .00083 * u ** 2) * (1 - smooth(t, .92, 1));
          pos.setX(i, Math.sign(x) * reach);
          pos.setZ(i, z + Math.sign(z) * v * (face + rim - .01 * wire.getZ(i)) * smooth(t, .08, .32));
          if (t > .18 && v > .8) {
            const n = new THREE.Vector3().fromBufferAttribute(normal, i);
            n.z += Math.sign(z) * .63 * smooth(t, .18, .34) * smooth(v, .8, 1) * u ** 2;
            n.normalize();
            normal.setXYZ(i, n.x, n.y, n.z);
          }
        } else {
          const angleAtRoot = 2 * Math.PI * (opening ?? (LOW_TIER ? 5 / 28 : 8 / 48));
          const reach = .00768 / (1 + (1 / Math.tan(angleAtRoot)) ** 3.4) ** (1 / 3.4);
          const depth = reach * wire.getY(i) * (1 - .94 * t);
          const height = .00795 * (1 - (depth / .00768) ** 3.4) ** (1 / 3.4);
          pos.setXYZ(i, Math.sign(x) * .009 * wire.getX(i) * (1 - t),
            height, Math.sign(z) * depth);
        }
      }
      if (leaf && t < .21) {
        // Carry the barrel normal over the foot before turning up the stem.
        const barrel = new THREE.Vector3(0, (pos.getY(i) / .00795) ** 2.4 / .00795,
          Math.sign(z) * (Math.abs(z) / .00768) ** 2.4 / .00768).normalize();
        barrel.lerp(new THREE.Vector3().fromBufferAttribute(normal, i), smooth(t, .019, .19)).normalize();
        normal.setXYZ(i, barrel.x, barrel.y, barrel.z);
      }
      // Continue the bar's bearing mask right through the closed socket.
      const bearing = (1 - smooth(Math.abs(pos.getZ(i)), .0052, .007)) * smooth(pos.getY(i), .0055, .0064);
      wire.setXYZW(i, leaf ? 0 : .47 * bearing, 0, leaf ? .72 * (1 - smooth(t, .045, .18)) : 0, 0);
      chart.setXY(i, pos.getX(i), pos.getY(i));
      continue;
    }
    const shaft = THREE.MathUtils.clamp((Math.abs(x) - .030) / (half - .051), 0, 1);
    const moved = x + Math.sign(x) * shaft * shift;
    pos.setX(i, moved);
    chart.setX(i, moved);
  }
  if (leaf === false) {
    // When the socket is closed, restore the uninterrupted barrel normal
    // on both sides of the UV split and omit the recess from the bake.
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i)), y = pos.getY(i), z = pos.getZ(i);
      if (x > .026 || y < 0) continue;
      wire.setZ(i, (1 - smooth(x, .0095, .015)) * smooth(y, .0001, .003));
      // Leave a flat bearing across the ridge. Turn the corners beyond
      // the thickest diamond so the ridge never cuts a V into the fillet.
      const q = Math.min(1, y / .00795), weight = 1 - smooth(x, .002, .026);
      const height = THREE.MathUtils.lerp(y, .00795 * (1 - (1 - q) ** 3 * (1 + 2 * q)), weight);
      pos.setY(i, height);
      chart.setY(i, height);
      // Use the derivative of the same roll around the entire mouth.
      const k = THREE.MathUtils.lerp(1, (1 - q) ** 2 * (1 + 8 * q), weight);
      const angle = Math.atan2(Math.sign(z) * k * (Math.abs(z) / .00768) ** 2.4 / .00768, q ** 2.4 / .00795);
      normal.setXYZ(i, 0, Math.cos(angle), Math.sin(angle));
      geo.getAttribute('tangent').setXYZW(i, 0, -Math.sin(angle), Math.cos(angle), 1);
    }
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
