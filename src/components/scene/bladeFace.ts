import { sectionAtHilt, sectionPerimeter, takesFuller } from '../../presets/bladeSections';
import { buildFullProfile, type ProfilePoint } from '../../presets/bladeProfiles';
import { wedgeFace } from './falchionBlade';
import { halfWidths, type BladeSpec } from '../../lib/bladeSpec';

// The blade's section along its length, shared by the blade's own geometry and by parts that lie on it.

export const TIP_THICK_T = 0.02;

// Close the section with the outline. The rounded X describes an ellipse.
// An acute point loses the remaining thickness gradually, with a finite slope.
export function bladeHalfThickness(s: BladeSpec, t: number) {
  // Follow the narrowing spine of a late Viking blade through the run-out and down to the point.
  if (s.archetype === 'vikingSword') return s.halfThick * (1 - .35 * t) * (halfWidths(s, t).spine / s.halfWidth) ** .82;
  // Carry enough stock along the spine to keep the dihedral angle
  // readable even at the last third of a broad blade.
  if (s.acutePoint) return s.halfThick * (.54 * (1 - t) + .46 * halfWidths(s, t).spine / s.halfWidth);
  if (s.archetype === 'estoc') {
    // A thrusting point keeps its arrises all the way to the end of the taper.
    const { edge } = halfWidths(s, t);
    return s.section === 'square' ? edge : s.halfThick * (.26 * (1 - t) + .74 * edge / s.halfWidth);
  }
  // A thrusting diamond carries its spine almost to the end of the point.
  const scale = 1 - t * (1 - (s.diamondCrown !== undefined && s.section === 'diamond' ? .24 : TIP_THICK_T));
  if (s.archetype === 'bastardSword') return s.halfThick * scale * (1 - Math.max(0, 1 - (1 - t) / .04) ** 2);
  if (s.typeX && t > .97) return s.halfThick * scale * Math.sqrt(Math.max(0, 1 - ((t - .97) / .03) ** 2));
  if (s.typeXI || s.typeXIV) return s.halfThick * (1 - t ** 1.85);
  if (s.typeXII && t > .915) {
    const u = (t - .915) / (1 - .915);
    return s.halfThick * (1 - t + TIP_THICK_T * (t - u ** 3));
  }
  return s.halfThick * scale;
}

const FULLER_BLEND = 0.05;
export const BLUNT = 0.6;           // ricasso: the edges are flattened to this share of the thickness

// A section with its own form at the hilt (the estoc's flat forte) keeps it this far up the blade (m), then eases
// into the blade's own section by HILT_TO.
const HILT_FROM = 0.015, HILT_TO = 0.06;

/** How much of the hilt's section the blade has at t (1 at the hilt, 0 past HILT_TO; 0 for sections without one). */
export function hiltBlend(t: number, s: BladeSpec): number {
  if (s.archetype === 'estoc' || !sectionAtHilt(s.section)) return 0;
  const u = Math.max(0, Math.min(1, (t * s.length - HILT_FROM) / (HILT_TO - HILT_FROM)));
  return 1 - u * u * (3 - 2 * u);
}

/** The blade's section at t: its own, eased into its hilt section near the hilt (`hilt`, as from sectionAtHilt). */
export function withHilt(per: ProfilePoint[], hilt: ProfilePoint[] | null, h: number): ProfilePoint[] {
  if (!hilt || h <= 0) return per;
  return per.map(([x, z], j): ProfilePoint => [x + (hilt[j][0] - x) * h, z + (hilt[j][1] - z) * h]);
}

// A shallow hollow with rounded shoulders and a narrow, steeper cutting bevel.
// All three sections meet at the same stations so the groove can run out softly.
export const LENS_BEVEL = 0.966;
const lensX = [-1, -LENS_BEVEL, -0.76, -0.52, -0.392, -0.31, -0.18, 0, 0.18, 0.31, 0.392, 0.52, 0.76, LENS_BEVEL, 1];
const crown = [0, 0.092, 0.536, 0.838, 0.918, 0.951, 0.985, 1];
const channel = [0, 0.092, 0.536, 0.838, 0.9, 0.736, 0.59, 0.548];
// The crown and hollow share the same cutting bevel and grinding stations.
// On a double fuller the last two stations form the spine between the cuts.
const armingSections = {
  broad:  [[1, LENS_BEVEL, .79, .60, .53, .42, .23, 0], [0, .092, .49, .745, .81, .89, .969, 1], [0, .092, .49, .745, .78, .70, .608, .59]],
  narrow: [[1, LENS_BEVEL, .69, .38, .235, .17, .10, 0], [0, .092, .585, .884, .955, .976, .992, 1], [0, .092, .585, .884, .94, .804, .718, .68]],
  double: [[1, LENS_BEVEL, .69, .5, .40, .245, .09, 0], [0, .092, .59, .81, .88, .954, .994, 1], [0, .092, .59, .793, .68, .59, .78, 1]],
};

// The cutting land ends at the same station on all four long blades.
// Keep the middle of the grind registered as the channels fill in.
export const LONG_BEVEL = .98;
const longX = [1, LONG_BEVEL, .731, .514, .382, .253, .123, 0];
const longFaces = {
  diamond: [0, .049, .238, .43, .56, .696, .846, 1],
  hexagonal: [0, .055, .369, .646, .815, .985, .998, 1],
  hollow: [0, .043, .151, .328, .466, .616, .797, 1],
  lenticular: [0, .079, .551, .819, .908, .96, .99, 1],
};

export function bladeSection(s: BladeSpec, grooved: boolean) {
  if (s.acutePoint && s.section in longFaces) {
    const heights = longFaces[s.section as keyof typeof longFaces];
    const groove = grooved && takesFuller(s.section) ? s.fuller : 'none';
    return buildFullProfile(lensX.map((u, i) => {
      const j = Math.min(i, 14 - i);
      let z = heights[j];
      if (groove === 'double') z -= [0, 0, 0, 0, .124, .382, .158, 0][j];
      if (groove === 'single' || groove === 'decorative') {
        z = Math.min(z, [1, 1, 1, 1, .887, .71, .576, .525][j] + (groove === 'decorative' ? .08 : 0));
      }
      return [Math.sign(u) * longX[j], z];
    }));
  }
  if (s.longRunout && s.fuller !== 'none') {
    const section = s.fuller === 'double' ? armingSections.double
      : s.typeX ? armingSections.broad : s.typeXI ? armingSections.narrow : null;
    if (section) return buildFullProfile(lensX.map((u, i) => {
      const j = Math.min(i, 14 - i);
      return [Math.sign(u) * section[0][j], section[grooved ? 2 : 1][j]];
    }));
  }
  if ((s.archetype === 'armingSword' || s.archetype === 'bastardSword') && s.section === 'lenticular' && (s.fuller === 'single' || s.fuller === 'none')) {
    if (s.swiss && s.fuller === 'single') {
      // The narrow channel draws down into the crown as it runs out.
      const x = grooved ? [1, LENS_BEVEL, .69, .39, .24, .187, .111, 0]
                        : [1, LENS_BEVEL, .69, .39, .154, .086, .042, 0];
      const z = grooved ? [0, .087, .611, .877, .962, .94, .743, .657]
                        : [0, .087, .611, .877, .984, .995, .999, 1];
      return buildFullProfile(lensX.map((u, i) => {
        const j = Math.min(i, 14 - i);
        return [Math.sign(u) * x[j], z[j]];
      }));
    }
    const z = grooved && s.fuller === 'single' ? channel : crown;
    return buildFullProfile(lensX.map((x, i) => [x, z[Math.min(i, 14 - i)]]));
  }
  if (s.archetype === 'vikingSword' && s.section === 'lenticular' && s.fuller === 'single') {
    // The broad cutting blade carries a wider hollow than the long late point.
    // Narrow both the floor and its shoulders as the stone lifts free.
    const lip = s.shoulder === 0 ? .364 : s.shoulder < .06 ? .445 : .523;
    const x = grooved ? [1, .966, .791, lip + .083, lip, lip - .066, lip * .48, 0]
                       : [1, .966, .791, .428, .227, .133, .064, 0];
    const z = grooved ? [0, .119, .406, .758, .822, .719, .485, .416]
                       : s.shoulder === 0 ? [0, .119, .406, .852, .97, .992, .999, 1]
                       : [0, .119, .406, .786, .925, .97, .993, 1];
    return buildFullProfile(lensX.map((u, i) => {
      const j = Math.min(i, 14 - i);
      return [Math.sign(u) * x[j], z[j]];
    }));
  }
  const perimeter = sectionPerimeter(s.section, grooved ? s.fuller : 'none', s.archetype);
  if (s.archetype !== 'bastardSword' || s.swiss || s.section !== 'diamond') return perimeter;
  // A shallow crown on either side of the arris. Leave enough stock at
  // the last land for a distinct, continuous cutting bevel.
  return perimeter.map(([x, z]): ProfilePoint => {
    const u = Math.abs(x);
    const lift = (s.diamondCrown ?? .46) * u * (1 - u) + .043 * u ** 7;
    return [x, z + Math.sign(z) * lift];
  });
}

export function fullerBlend(t: number, s: BladeSpec, x = 0): number {
  if (s.fuller === 'none' || !takesFuller(s.section)) return 0;
  if (s.acutePoint) {
    // Separate lifts of the stone on the paired fullers. The lips
    // finish before each floor, closing it into a rounded runout.
    const pair = s.fuller === 'double';
    if (pair) {
      // Lift each pass before starting the next. Keep both walls parallel
      // as they shallow out, so the two highlights never pinch together.
      const offset = Math.abs(Math.abs(x) - .253);
      const end = s.fullerEnd - (x < 0 ? .112 : 0) - .052 * offset;
      const u = Math.max(0, Math.min(1, (t - s.fullerStart - .028 * offset) / .057, (end - t) / .123));
      return u * u * (3 - 2 * u);
    }
    const offset = Math.abs(x) * .5;
    const run = s.fullerEnd - .087 * offset;
    const u = Math.max(0, Math.min(1, (t - s.fullerStart - .047 * offset) / .041, (run - t) / .069));
    return u ** 3 * (10 + u * (6 * u - 15));
  }
  if (s.longRunout) {
    const u = Math.max(0, Math.min(1, (s.fullerEnd - t) / (s.typeXII ? .29 : .19)));
    return u * u * (2 - u * u);
  }
  if ((s.archetype === 'armingSword' || s.archetype === 'bastardSword' || s.archetype === 'vikingSword') && s.section === 'lenticular' && s.fuller === 'single' && !s.ricasso) {
    if (s.archetype === 'vikingSword' && s.shoulder === 0) {
      // The late blade has a plain 70 mm point after the last pass of the stone.
      const u = Math.max(0, Math.min(1, ((1 - t) * s.length - .07) / .032));
      return u * u * (3 - 2 * u);
    }
    if (s.archetype === 'armingSword' || (s.archetype === 'vikingSword' && s.shoulder < .06)) {
      // The stone lifts progressively. Ease the curvature to zero at both ends.
      const u = Math.max(0, Math.min(1, (s.fullerEnd - t) / .16));
      return u ** 3 * (10 + u * (6 * u - 15));
    }
    const u = Math.max(0, Math.min(1, (s.fullerEnd - t) / 0.085));
    return u * u * (3 - 2 * u);
  }
  if (s.archetype === 'bastardSword' && !s.swiss) {
    const u = Math.max(0, Math.min(1, t / .09, (s.fullerEnd - t) / .12));
    return u * u * (3 - 2 * u);
  }
  return Math.max(0, Math.min(1, (t - s.fullerStart) / FULLER_BLEND, (s.fullerEnd - t) / FULLER_BLEND));
}

// The section of a double-edged blade as its own rings draw it, the z of face `side` counted outward.
function ringAt(s: BladeSpec, t: number, side: 1 | -1) {
  const plain = withHilt(bladeSection(s, false), sectionAtHilt(s.section), hiltBlend(t, s)), fullered = bladeSection(s, true);
  const { spine, edge, ricasso, shift } = halfWidths(s, t), thick = bladeHalfThickness(s, t);
  return plain.map(([px, pz], j) => {
    const ft = fullerBlend(t, s, px);
    const nx = px + (fullered[j][0] - px) * ft;
    let nz = pz + (fullered[j][1] - pz) * ft;
    if (ricasso > 0 && nz !== 0) nz += ricasso * Math.sign(nz) * Math.max(0, BLUNT - Math.abs(nz));
    return [shift + nx * (nx >= 0 ? spine : edge), nz * thick * side] as const;
  });
}

/**
 * The blade's front face (z ≥ 0) across its width at t, as z at x (sword space, metres): what a plate laid
 * on the blade (the écusson) is bent to. Same section, fuller and ricasso as the blade's own rings.
 * `side` −1 gives the back face instead, as its depth (−z). Only where the face stands in front of the blade's
 * centre plane, unless `whole`: then the whole face, edge to edge, also where it lies behind that plane (the
 * estoc's triangle, whose faces run down to arrises behind its centre).
 */
export function bladeFaceAt(s: BladeSpec, t: number, side: 1 | -1 = 1, whole = false): (x: number) => number {
  const pts = (s.singleEdged ? wedgeFace(s, t, side).map(p => [p.x, p.z * side] as const) : ringAt(s, t, side)).filter(([, z], j) => (whole ? (side > 0 ? j <= 14 : j === 0 || j >= 14) : z > 0)).sort((a, b) => a[0] - b[0]);
  return (x) => {
    if (!pts.length || x <= pts[0][0] || x >= pts[pts.length - 1][0]) return 0;
    let k = 1;
    while (pts[k][0] < x) k++;
    const [x0, z0] = pts[k - 1], [x1, z1] = pts[k];
    return z0 + (z1 - z0) * ((x - x0) / Math.max(1e-9, x1 - x0));
  };
}

/** The blade's depth (the deeper of its two faces) across its width at t: what the cross must cover. */
export function bladeDepthAt(s: BladeSpec, t: number): (x: number) => number {
  const front = bladeFaceAt(s, t), back = bladeFaceAt(s, t, -1);
  return (x) => Math.max(front(x), back(x));
}
