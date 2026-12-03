import { sectionAtHilt, sectionPerimeter, takesFuller } from '../../presets/bladeSections';
import type { ProfilePoint } from '../../presets/bladeProfiles';
import { halfWidths, type BladeSpec } from '../../lib/bladeSpec';

// The blade's section along its length, shared by the blade's own geometry and by parts that lie on it.

export const TIP_THICK_T = 0.02;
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

export function fullerBlend(t: number, s: BladeSpec): number {
  if (s.fuller === 'none' || !takesFuller(s.section)) return 0;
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
  const plain = withHilt(sectionPerimeter(s.section, 'none', s.archetype, s.grooveAt), sectionAtHilt(s.section), hiltBlend(t, s)), fullered = sectionPerimeter(s.section, s.fuller, s.archetype, s.grooveAt);
  const { spine, edge, ricasso, shift } = halfWidths(s, t), ft = fullerBlend(t, s), thick = s.halfThick * (1 - t * (1 - TIP_THICK_T));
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
