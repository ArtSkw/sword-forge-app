import * as THREE from 'three';
import { useEffect, useMemo } from 'react';
import type { ArchetypeKey, GripMaterial, GripShape } from '../../store/configStore';
import { getGripDetailRecipe } from '../../presets/archetypeDetails';
import { GRIP_MOULDING, GRIP_MOULDING_T, GRIP_RADIUS_BOT, GRIP_RADIUS_TOP, SEAM, SEAM_ANGLE, SEAM_STITCH, WRAPS, shapeAt } from './gripForm';
import { surface } from './surface';
import { woodTexture } from './gripTextures';
import { smoothCharts } from './greatBar';
import { bindingShape, GREAT_GRIP, type GreatGrip } from '../../lib/greatsword';
import { LOW_TIER } from '../../lib/tier';

// The grip, built as one solid whose surface is the wrap itself, so each material reads by its shape:
// - wood: two halves around the tang, planed and oiled (grain texture, a fine seam on each edge);
// - leather: a strip wound in a spiral, each turn overlapping the last (a stepped edge running round);
// - cord: tight turns of cord, every turn a rounded ridge;
// - wire: twisted wire in tight turns, in the fittings' metal or silver on a gilt arming sword.
// The profile (straight, swelling, waisted or two-stage) is shared by all of them.

export const GRIP_FLATTEN = 0.86;
const ROWS_PER_TURN = LOW_TIER ? 4 : 6, STRIP_ROWS = LOW_TIER ? 14 : 24;

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

function gripGeometry(len: number, rBot: number, rTop: number, material: GripMaterial, shape: GripShape, archetype: ArchetypeKey, narrowSeat: boolean, silver: boolean): THREE.BufferGeometry {
  const w = WRAPS[material];
  const great = archetype === 'greatsword';
  const wound = silver || (great && material === 'wire');
  const hero = archetype === 'longsword' && material === 'cord';
  // On the long bindings keep the axial detail of each turn and sample the oval more sparsely.
  const longWire = (archetype === 'longsword' || archetype === 'bastardSword') && material === 'wire';
  const around = great ? (LOW_TIER ? 32 : 56) : silver ? (LOW_TIER ? 44 : 80) : hero ? 64 : LOW_TIER || longWire ? 72 : 112;
  const density = w.kind === 'strip' ? STRIP_ROWS : LOW_TIER ? ROWS_PER_TURN : hero ? 8 : longWire ? 5 : ROWS_PER_TURN;
  // Two extra turns stand proud of the close silver winding. Sample their shoulders
  // explicitly. The individual twisted strands are resolved at screen scale.
  const finished = wound || (great && material === 'wood');
  const turns = finished ? [great ? .0025 : len * .665, len - .0025] : [];
  const stations: number[] = [];
  if (finished) {
    const steps = LOW_TIER ? 45 : 85;
    const moulding = great && shape === 'twoStage' ? len * GRIP_MOULDING_T : 0;
    for (let i = 0; i <= steps; i++) {
      const h = len * i / steps;
      if (moulding && Math.abs(h - moulding) <= .0102) continue;
      if (turns.every(at => Math.abs(h - at) > .00155)) stations.push(h);
    }
    if (moulding) {
      const n = LOW_TIER ? 16 : 24;
      for (let i = -n; i <= n; i++) stations.push(moulding + .010 * i / n);
    }
    for (const at of turns) for (const d of [-1.5, -1.14, -.91, -.55, 0, .55, .91, 1.14, 1.5]) stations.push(at + d / 1000);
    stations.sort((a, b) => a - b);
  }
  const rows = finished ? stations.length - 1 : great ? (LOW_TIER ? 120 : 218) : Math.max(140, Math.ceil(w.pitch ? (len / w.pitch) * density : 140));
  // A dense wrap is a few hundred thousand vertices, rebuilt on every grip choice: typed arrays filled in place, and
  // whatever depends only on the column (the angle round the grip) or only on the row computed once.
  const cols = around + 1, count = (rows + 1) * cols;
  const positions = new Float32Array(count * 3), uvs = new Float32Array(count * 2), crown = new Float32Array(count);
  const recess = hero || wound ? new Float32Array(count) : null;
  const index = count > 65535 ? new Uint32Array(rows * around * 6) : new Uint16Array(rows * around * 6);
  const cosA = new Float64Array(cols), sinA = new Float64Array(cols), bead = new Float64Array(cols), seamAng = new Float64Array(cols), woodSeam = new Float64Array(cols);
  for (let j = 0; j <= around; j++) {
    const a = (j / around) * Math.PI * 2;
    cosA[j] = Math.cos(a); sinA[j] = Math.sin(a);
    bead[j] = 0.5 + 0.5 * Math.cos(a * (LOW_TIER ? 18 : 28));   // the wire's twist of the strands, a whole number per turn (no seam)
    seamAng[j] = Math.atan2(Math.sin(a - SEAM_ANGLE), Math.cos(a - SEAM_ANGLE));   // angle from the leather's seam
    woodSeam[j] = Math.exp(-((Math.cos(a) - 1) ** 2) / 0.0004) + Math.exp(-((Math.cos(a) + 1) ** 2) / 0.0004);
  }
  // The shape's crowns (the swell, the waist's rims, the stages and the moulding), 0–1 by how far the profile stands
  // above its lowest point: where an old grip is burnished by the hand (surface.ts reads it as surfEdge).
  const prof = (t: number) => shapeAt(shape, t) + (shape === 'twoStage' ? (GRIP_MOULDING.height / rBot) * Math.exp(-((((t - GRIP_MOULDING_T) * len) / GRIP_MOULDING.width) ** 2)) : 0);
  let pMin = Infinity, pMax = -Infinity;
  for (let i = 0; i <= 200; i++) { const v = prof(i / 200); pMin = Math.min(pMin, v); pMax = Math.max(pMax, v); }
  let p = 0;
  for (let i = 0; i <= rows; i++) {
    const t = finished ? stations[i] / len : i / rows, y = -len / 2 + t * len;
    let base = (rBot + (rTop - rBot) * t) * shapeAt(shape, t);
    if (silver) {
      // The wooden core has a slender neck and a long swell towards the guard.
      base = (.0091 + .0044 * smooth(.02, .93, t)) * (shape === 'swell' ? 1 + .036 * Math.sin(Math.PI * t) : shapeAt(shape, t));
    }
    // The wrap fades out over the last 3 mm at each end, under the ferrules, and at a two-stage moulding.
    let wrapOn = smooth(0, 0.003, t * len) * smooth(0, 0.003, (1 - t) * len);
    if (shape === 'twoStage') {
      const d = Math.abs(t - GRIP_MOULDING_T) * len;
      if (great && wound) {
        // A narrow plait between two rolled lips, standing above the strands.
        const mm = d*1000;
        base += .00119*(1-smooth(3.2,4.35,mm)) + .00081*Math.exp(-(((mm-3.23)/.54)**2));
      } else base += GRIP_MOULDING.height * (great ? .77 : 1) * Math.exp(-((d / GRIP_MOULDING.width) ** 2));
      wrapOn *= smooth(0.0035, 0.007, d);
    }
    const end = Math.min(t, 1 - t) * len;
    let binding = 0;
    if (wound) {
      const d = Math.min(...turns.map(at => Math.abs(t * len - at))) * 1000;
      binding = 1 - smooth(.85, 1.14, d);
      if (great && shape === 'twoStage') binding = Math.max(binding, 1 - smooth(.00275,.0037,Math.abs(t-GRIP_MOULDING_T)*len));
      base += .00073 * Math.sqrt(Math.max(0, 1 - (d / 1.14) ** 2));
      wrapOn = 0;
    }
    if (hero) {
      // Four turns gathered above a binding at each end and at the palm.
      const distance = Math.min(Math.abs(end - 0.012), Math.abs(t - 0.52) * len);
      const turns = distance / w.pitch;
      const band = 1 - smooth(1.7, 2.3, turns);
      base += (0.00128 - 0.00052 * (1 - smooth(0, 0.64, turns))) * wrapOn * band;
      // The strands immediately under the binding sit in its shadow.
      binding = 0.61 * (1 - smooth(0.1, 0.7, Math.abs(turns - 2.3))) + 0.31 * band;
    }
    // A writhen pommel receives the end of the core inside its narrow neck.
    if (narrowSeat && archetype === 'bastardSword') base *= .74 + .26 * smooth(0, .036, t * len);
    if (!silver && narrowSeat && archetype === 'armingSword') base *= .79 + .21 * smooth(0, .028, t * len);
    if (great) {
      if (narrowSeat) base *= .68 + .32 * smooth(0, .057, t*len);
      base += .0028 * smooth(.49,.995,t);
      base -= .00063 * (1-smooth(0,.00191,end));
      if (material === 'wood') base += .00047 * Math.exp(-(((end-.00264)/.0011)**2));
    }
    // The short upper bar of a five-lobe has a shallower bearing face.
    const flatten = great ? .718 : silver ? .74 : narrowSeat && archetype === 'vikingSword' ? GRIP_FLATTEN * (0.77 + 0.23 * smooth(0, 0.016, t * len)) : GRIP_FLATTEN;
    const rowCrown = pMax - pMin > 0.01 ? ((prof(t) - pMin) / (pMax - pMin)) ** 1.5 : 0;
    // Let the cord take up a little more length under uneven tension. Keep its two plies registered.
    const lay = hero ? y + 0.00032 * Math.sin(287 * y) + 0.00011 * Math.sin(738 * y + 0.47) : y;
    const stitch = 0.65 + 0.35 * Math.cos((y / SEAM_STITCH) * Math.PI * 2);
    for (let j = 0; j <= around; j++, p++) {
      const u = j / around;
      let r = base;
      if (w.kind !== 'none' && wrapOn > 0) {
        // Phase along the helix: one full turn per pitch.
        const phase = lay / w.pitch + u, f = phase - Math.floor(phase);
        if (w.kind === 'cord') r += w.height * wrapOn * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
        if (w.kind === 'wire') r += w.height * wrapOn * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2)) * (0.72 + 0.28 * bead[j]);
        // Leather strip: thickest at its overlapping edge, then a rounded step down onto the next turn.
        if (w.kind === 'strip') r += w.height * wrapOn * (f < 0.92 ? 0.35 + 0.65 * (f / 0.92) : 1 - smooth(0.92, 1, f));
      }
      // Leather: the cover's stitched seam runs straight down the back (away from the default view): a ridge
      // 0.25 mm high and 1.2 mm wide, its stitches every 4 mm.
      if (material === 'leather' && wrapOn > 0) {
        const da = seamAng[j] * base;   // arc distance from the seam (m)
        r += SEAM.height * wrapOn * stitch * Math.exp(-((da / (SEAM.width / 2)) ** 2));
      }
      // Wood: a fine seam where the two halves meet, on each edge of the grip.
      if (material === 'wood') r -= 0.00018 * woodSeam[j];
      positions[p * 3] = cosA[j] * r; positions[p * 3 + 1] = y; positions[p * 3 + 2] = sinA[j] * r * flatten;
      // The plane cuts across growth rings at the swell of the wooden core.
      const grain = great && material === 'wood' ? .087*(base/.014-1)*Math.sin(4*Math.PI*u) + .014*Math.sin(52*y+2*Math.PI*u) : 0;
      uvs[p * 2] = u + grain; uvs[p * 2 + 1] = hero ? lay : t * len;
      if (recess) recess[p] = wound ? binding : Math.max(binding, 1 - smooth(0.0068, 0.0098, end));
      crown[p] = rowCrown;
    }
  }
  let k = 0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < around; j++) {
    const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
    index[k++] = a; index[k++] = c; index[k++] = b; index[k++] = b; index[k++] = c; index[k++] = d;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('surfEdge', new THREE.BufferAttribute(crown, 1));
  if (recess) geo.setAttribute('surfRecess', new THREE.BufferAttribute(recess, 1));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.computeVertexNormals();
  return geo;
}

// The leather and cord keep their turned ends and relief when the core changes shape.
function shapeBinding(hide: THREE.BufferGeometry, shape: GripShape, part: GreatGrip) {
  if (shape === bindingShape(part)) return hide;
  const geo = hide.clone(), pos = geo.getAttribute('position'), wire = geo.getAttribute('_wire');
  for (let i = 0; i < pos.count; i++) {
    const t = wire.getY(i);
    const roll = shape === 'twoStage' ? .105 * Math.exp(-(((t - GRIP_MOULDING_T) / .028) ** 2)) : 0;
    const swell = part === 'englishHide' ? .078 * Math.sin(Math.PI * t) : 0;
    const k = (shapeAt(shape, t) + roll) / (1 + .38 * wire.getZ(i) + swell);
    pos.setXYZ(i, k * pos.getX(i), pos.getY(i), k * pos.getZ(i));
  }
  smoothCharts(geo);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

type GripProps = {
  narrowSeat: boolean;
  hide?: THREE.BufferGeometry;
  greatGrip?: GreatGrip;
  archetype: ArchetypeKey;
  length: number;          // m
  shape: GripShape;
  material: GripMaterial;
  color: string;           // the dyed leather or cord, or the wood's tint
  roughness: number;
  metal: { silver: boolean; color: string; roughness: number; tone: 'iron' | 'copper' };
  position: [number, number, number];
};

export function Grip({ hide, greatGrip, narrowSeat, archetype, length, shape, material, color, roughness, metal, position }: GripProps) {
  const len = length;
  const recipe = getGripDetailRecipe(archetype);
  const rTop = recipe.coreRadiusTop ?? GRIP_RADIUS_TOP, rBot = recipe.coreRadiusBottom ?? GRIP_RADIUS_BOT;
  const hero = archetype === 'longsword' && material === 'cord';
  const { silver } = metal;
  const geo = useMemo(() => greatGrip && hide ? shapeBinding(hide, shape, greatGrip) : hide ?? gripGeometry(len, rBot, rTop, material, shape, archetype, narrowSeat, silver), [greatGrip, hide, len, rBot, rTop, material, shape, archetype, narrowSeat, silver]);
  useEffect(() => () => { if (geo !== hide) geo.dispose(); }, [geo, hide]);
  // Each wrap reads its helix from the grip's uv (u around, v along in metres): strip, cord or wire.
  const fitting = greatGrip ?? (hide && (archetype === 'vikingSword' ? 'binding' : archetype === 'bastardSword' ? 'waist' : 'grip'));
  const leather = surface('leather', undefined, undefined, { hero, fitting, wrap: hide ? undefined : material === 'cord' ? 'cord' : 'strip' });
  const wire = surface(metal.tone, undefined, undefined, { wrap: 'wire' }), wood = surface('wood');
  return (
    <group position={position}>
      <mesh geometry={geo} scale={hide ? [1, len / (greatGrip ? GREAT_GRIP[greatGrip] : fitting === 'binding' ? 0.095 : fitting === 'waist' ? 0.21 : 0.105), 1] : [recipe.sectionX ?? 1, 1, 1]}>
        {material === 'wire' && <meshStandardMaterial key={wire.key} {...wire.props} color={silver ? '#bbb9b6' : metal.color} metalness={1} roughness={silver ? .39 : metal.roughness} />}
        {material === 'wood' && <meshStandardMaterial key={wood.key} {...wood.props} map={woodTexture()} color={archetype === 'greatsword' ? new THREE.Color(color).multiplyScalar(.23) : color} metalness={0} roughness={Math.max(0.38, roughness - 0.3)} />}
        {(material === 'leather' || material === 'cord') && <meshStandardMaterial key={leather.key + (fitting ?? '')} {...leather.props} color={color} metalness={0} roughness={roughness} />}
      </mesh>
    </group>
  );
}
