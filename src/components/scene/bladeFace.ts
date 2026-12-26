import { sectionAtHilt, sectionPerimeter, takesFuller } from '../../presets/bladeSections';
import { VIKING_LENTICULAR_SINGLE, buildFullProfile, type ProfilePoint } from '../../presets/bladeProfiles';
import { halfWidths, type BladeSpec } from '../../lib/bladeSpec';

// The blade's section along its length, shared by the blade's own geometry and by parts that lie on it.

export const TIP_THICK_T = 0.02;
// Follow the narrowing spine through the run-out and down to the point.
// Use the same depth for the blade and for the seat cut into the cross.
export function bladeThickness(s: BladeSpec, t: number, spine: number) {
  if (s.archetype === 'vikingSword' && !s.earlyViking) {
    return s.halfThick * (1 - .35 * t) * (spine / s.halfWidth) ** .82;
  }
  return s.halfThick * (1 - t * (1 - TIP_THICK_T));
}

const FULLER_BLEND = 0.05;
export const BLUNT = 0.6;           // ricasso: the edges are flattened to this share of the thickness

// A section with its own form at the hilt (the estoc's flat forte) keeps it this far up the blade (m), then eases
// into the blade's own section by HILT_TO.
const HILT_FROM = 0.015, HILT_TO = 0.06;

/** How much of the hilt's section the blade has at t (1 at the hilt, 0 past HILT_TO; 0 for sections without one). */
export function hiltBlend(t: number, s: BladeSpec): number {
  if (!sectionAtHilt(s.section)) return 0;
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
export function bladeSection(s: BladeSpec, grooved: boolean) {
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
    if (!s.earlyViking) {
      // The broad cutting blade carries a wider hollow than the long late point.
      // Narrow both the floor and its shoulders as the stone lifts free.
      const lip = s.shoulder === 0 ? .364 : s.shoulder < .06 ? .445 : .523;
      const x = grooved ? [1, .966, .791, lip + .083, lip, lip - .066, lip * .48, 0]
                         : [1, .966, .791, .428, .227, .133, .064, 0];
      const z = grooved ? [0, .119, .406, .758, .822, .719, .485, .416]
                         : [0, .119, .406, .786, .925, .97, .993, 1];
      return buildFullProfile(lensX.map((u, i) => {
        const j = Math.min(i, 14 - i);
        return [Math.sign(u) * x[j], z[j]];
      }));
    }
    if (grooved) return buildFullProfile(VIKING_LENTICULAR_SINGLE);
    // At the point fill the channel without disturbing the flats or the bevel.
    const tip = [.756, .745, .721, .688];
    return buildFullProfile(VIKING_LENTICULAR_SINGLE.map(([x, z], i) => [x, tip[Math.abs(7 - i)] ?? z]));
  }
  return sectionPerimeter(s.section, grooved ? s.fuller : 'none', s.archetype, s.grooveAt);
}

export function fullerBlend(t: number, s: BladeSpec): number {
  if (s.fuller === 'none' || !takesFuller(s.section)) return 0;
  if ((s.archetype === 'armingSword' || s.archetype === 'bastardSword' || s.archetype === 'vikingSword') && s.section === 'lenticular' && s.fuller === 'single' && !s.ricasso) {
    if (s.archetype === 'armingSword' || (s.archetype === 'vikingSword' && s.shoulder === 0)) {
      // The stone lifts progressively. Ease the curvature to zero at both ends.
      const u = Math.max(0, Math.min(1, (s.fullerEnd - t) / .16));
      return u ** 3 * (10 + u * (6 * u - 15));
    }
    const u = Math.max(0, Math.min(1, (s.fullerEnd - t) / 0.085));
    return u * u * (3 - 2 * u);
  }
  return Math.max(0, Math.min(1, (t - s.fullerStart) / FULLER_BLEND, (s.fullerEnd - t) / FULLER_BLEND));
}

/**
 * The blade's front face (z ≥ 0) across its width at t, as z at x (sword space, metres): what a plate laid
 * on the blade (the écusson) is bent to. Same section, fuller and ricasso as the blade's own rings.
 * `side` −1 gives the back face instead, as its depth (−z). Only where the face stands in front of the blade's
 * centre plane, unless `whole`: then the whole face, edge to edge, also where it lies behind that plane (the
 * estoc's triangle, whose faces run down to arrises behind its centre).
 */
export function bladeFaceAt(s: BladeSpec, t: number, side: 1 | -1 = 1, whole = false): (x: number) => number {
  const plain = withHilt(bladeSection(s, false), sectionAtHilt(s.section), hiltBlend(t, s)), fullered = bladeSection(s, true);
  const { spine, edge, ricasso, shift } = halfWidths(s, t), ft = fullerBlend(t, s), thick = bladeThickness(s, t, spine);
  const pts = plain.map(([px, pz], j) => {
    const nx = px + (fullered[j][0] - px) * ft;
    let nz = pz + (fullered[j][1] - pz) * ft;
    if (ricasso > 0 && nz !== 0) nz += ricasso * Math.sign(nz) * Math.max(0, BLUNT - Math.abs(nz));
    return [shift + nx * (nx >= 0 ? spine : edge), nz * thick * side] as const;
  }).filter(([, z], j) => (whole ? (side > 0 ? j <= 14 : j === 0 || j >= 14) : z > 0)).sort((a, b) => a[0] - b[0]);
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
