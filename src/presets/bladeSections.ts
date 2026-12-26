import type { ArchetypeKey, FullerStyle } from '../store/configStore';
import { PROFILE_FAMILIES, VIKING_LENTICULAR_SINGLE, buildFullProfile, type ProfilePoint } from './bladeProfiles';

// Blade cross-sections as closed perimeters, x across the blade (−1 = edge, +1 = the other edge or the
// back of a single-edged blade), z through it (scaled by the section's half-thickness). Every variant of
// one section has the same number of points, so a fuller can blend in and out along the blade.

export type Section = 'lenticular' | 'diamond' | 'hexagonal' | 'hollow' | 'triangular' | 'square' | 'wedge';

const X15 = [-1, -0.97, -0.88, -0.74, -0.55, -0.28, -0.14, 0, 0.14, 0.28, 0.55, 0.74, 0.88, 0.97, 1];

// Hollow-ground faces: concave between a sharp ridge and the edge bevel.
const hollowZ = (x: number) => (Math.abs(x) >= 1 ? 0 : Math.abs(x) >= 0.97 ? 0.03 : (1 - Math.abs(x)) ** 1.5);
const HOLLOW: ProfilePoint[] = buildFullProfile(X15.map((x) => [x, hollowZ(x)]));

// Triangular (estoc): a hollow-faced ridge over a flat, slightly hollowed back face. Three arrises.
// Centred front to back (ridge and back equally far from the blade's axis), as the other sections are: the cross
// is fitted to the deeper face on both sides, so an off-centre ridge swelled it around the blade.
const TRI_BASE = -0.34, TRI_MID = (1 + TRI_BASE) / 2;
const triangular = (faceZ: (x: number) => number): ProfilePoint[] => [
  ...X15.map((x): ProfilePoint => [x, TRI_BASE + (1 - TRI_BASE) * faceZ(x) - TRI_MID]),
  ...X15.slice(1, -1).reverse().map((x): ProfilePoint => [x, TRI_BASE + 0.08 * (1 - x * x) - TRI_MID]),
];
// All three faces are hollowed. A narrow land at each outer arris catches
// a second reflection without softening the line where the planes meet.
const estocX = [-1, -.918, -.8, -.64, -.48, -.32, -.16, 0, .16, .32, .48, .64, .8, .918, 1];
// A fine channel along the middle of each hollow grind, with a bright
// land either side. Keep the three outer arrises sharp.
const triangleX = [-1, -.918, -.74, -.547, -.485, -.423, -.18, 0, .18, .423, .485, .547, .74, .918, 1];
const ESTOC_TRIANGULAR: ProfilePoint[] = [
  ...triangleX.map((x): ProfilePoint => {
    const u = Math.abs(x);
    const channel = u === .485 ? .077 : 0;
    return [x, .86 - 1.72 * u - .75 * u * (1 - u) + (u === .918 ? .068 : 0) - channel];
  }),
  ...estocX.slice(1, -1).reverse().map((x): ProfilePoint => [x, -.86 + .225 * (1 - x * x)]),
];
const ESTOC_DIAMOND = buildFullProfile(estocX.map(x => {
  const u = Math.abs(x);
  return [x, 1 - u - .104 * u * (1 - u) + (u > .91 && u < 1 ? .058 : 0)];
}));
// Equal diagonals and four identical shallow hollows, including the lands at the arrises.
const squareX = [-1, -.918, -.78, -.6, -.4, -.22, -.082, 0, .082, .22, .4, .6, .78, .918, 1];
const ESTOC_SQUARE = buildFullProfile(squareX.map(x => {
  const u = Math.abs(x), cut = u > .09 && u < .91 ? .096 * (u - .082) * (.918 - u) : 0;
  return [Math.sign(x) * (u - cut), 1 - u - cut];
}));
// The hollows run out before the hilt: the forte is ground with flat faces (same points, so the blade blends from
// one to the other), so the blade meets the cross along straight lines, not a curved cut to a sharp ridge.
const TRIANGULAR = triangular(hollowZ);
const TRIANGULAR_FLAT = triangular((x) => 1 - Math.abs(x));

/** The section at the hilt, where it differs from the blade's own (the estoc's flat forte); else null. */
export const sectionAtHilt = (section: Section): ProfilePoint[] | null => (section === 'triangular' ? TRIANGULAR_FLAT : null);

// Single-edged wedge (falchion): faces rise from the edge to a thick, squared back at +1.
// A distinct edge bevel (to x = −0.88) gives the edge its own line of light against the broad face.
const WEDGE_UPPER: ProfilePoint[] = [
  [-1, 0], [-0.97, 0.04], [-0.88, 0.18], [-0.7, 0.26], [-0.45, 0.38], [-0.2, 0.5], [0.05, 0.62],
  [0.3, 0.73], [0.5, 0.82], [0.65, 0.88], [0.8, 0.94], [0.92, 0.98], [0.975, 0.99], [1, 0.75], [1, 0],
];
// A narrow groove run near the back (the Conyers falchion: about 25 mm from the back).
const WEDGE_GROOVE_UPPER: ProfilePoint[] = WEDGE_UPPER.map(([x, z], i): ProfilePoint =>
  i === 7 ? [0.36, 0.76] : i === 8 ? [0.47, 0.6] : i === 9 ? [0.58, 0.84] : [x, z]);
const WEDGE = buildFullProfile(WEDGE_UPPER), WEDGE_GROOVE = buildFullProfile(WEDGE_GROOVE_UPPER);
// A groove placed by measure instead (the Conyers falchion: an incised groove about 25 mm from the back, Hodges 1892):
// centred at `at` across the section (−1…1), the three face points nearest it move there on both the plain and the
// grooved section, so along the blade the groove only deepens in and out.
const GROOVE_HALF = 0.065, GROOVE_DIP = 0.2;
const wedgeFaceZ = (x: number) => {
  let k = 1;
  while (k < 12 && WEDGE_UPPER[k][0] < x) k++;
  const [x0, z0] = WEDGE_UPPER[k - 1], [x1, z1] = WEDGE_UPPER[k];
  return z0 + (z1 - z0) * ((x - x0) / Math.max(1e-6, x1 - x0));
};
/** Which three upper points (the first index) a groove at `at` replaces: the closest run that keeps the order. */
export function wedgeGrooveIndex(at: number): number {
  const xs = [at - GROOVE_HALF, at, at + GROOVE_HALF];
  let best = 7, cost = Infinity;
  for (let i = 3; i <= 9; i++) {
    if (!(WEDGE_UPPER[i - 1][0] < xs[0] && WEDGE_UPPER[i + 3][0] > xs[2])) continue;
    const c = xs.reduce((a, x, k) => a + Math.abs(WEDGE_UPPER[i + k][0] - x), 0);
    if (c < cost) { cost = c; best = i; }
  }
  return best;
}
function wedgeAt(at: number, grooved: boolean): ProfilePoint[] {
  const i0 = wedgeGrooveIndex(at), xs = [at - GROOVE_HALF, at, at + GROOVE_HALF];
  return WEDGE_UPPER.map((p, i): ProfilePoint => {
    if (i < i0 || i > i0 + 2) return p;
    const x = xs[i - i0];
    return [x, wedgeFaceZ(x) - (grooved && i === i0 + 1 ? GROOVE_DIP : 0)];
  });
}

// A slight hollow between the ridge and a distinct cutting bevel. The fuller
// can replace the central seven points while preserving both leading edges.
const LONG_DIAMOND: ProfilePoint[] = [
  [-1, 0], [-0.93, 0.148], [-0.84, 0.18], [-0.70, 0.255], [-0.50, 0.402], [-0.28, 0.626], [-0.12, 0.826],
  [0, 1], [0.12, 0.826], [0.28, 0.626], [0.50, 0.402], [0.70, 0.255], [0.84, 0.18], [0.93, 0.148], [1, 0],
];

/** The perimeter for a section and fuller (sections that take no fuller ignore it). */
export function sectionPerimeter(section: Section, fuller: FullerStyle, archetype: ArchetypeKey, grooveAt?: number): ProfilePoint[] {
  switch (section) {
    case 'lenticular':
      return buildFullProfile(archetype === 'vikingSword' && fuller === 'single' ? VIKING_LENTICULAR_SINGLE : PROFILE_FAMILIES.lenticular[fuller]);
    case 'diamond': {
      if (archetype === 'estoc' && fuller === 'none') return ESTOC_DIAMOND;
      const points = PROFILE_FAMILIES.diamond[fuller];
      if (archetype !== 'longsword') return buildFullProfile(points);
      return buildFullProfile(LONG_DIAMOND.map((p, i) => fuller !== 'none' && i >= 4 && i <= 10 ? points[i] : p));
    }
    case 'hexagonal': return buildFullProfile(PROFILE_FAMILIES.hexagonal[fuller]);
    case 'hollow': return HOLLOW;
    case 'square': return archetype === 'estoc' ? ESTOC_SQUARE : HOLLOW;
    case 'triangular': return archetype === 'estoc' ? ESTOC_TRIANGULAR : TRIANGULAR;
    case 'wedge':
      if (grooveAt !== undefined) return buildFullProfile(wedgeAt(grooveAt, fuller !== 'none'));
      return fuller === 'none' ? WEDGE : WEDGE_GROOVE;
  }
}

// Hard-shaded points of each section (indices into the 28-point perimeter: upper half 0–14, and the lower
// mirror of upper point j at 28 − j): edges, bevel lines, ridges, shoulders and arrises. Listed by hand,
// because measured angles miss the shallow ridge of a flat diamond and catch the gentle curve of a lens.
const both = (js: number[]) => js.flatMap((j) => (j === 0 || j === 14 ? [j] : [j, 28 - j]));
export function sectionCreases(section: Section, fuller: FullerStyle, grooveAt?: number): Set<number> {
  switch (section) {
    case 'lenticular': return new Set(both([0, 14, 1, 13]));
    case 'diamond': case 'hollow': case 'square': return new Set(both([0, 14, 1, 13, 7]));
    case 'hexagonal': return new Set(both([0, 14, 1, 13, 5, 9]));
    case 'triangular': return new Set([0, 14, 1, 13, 7]);
    case 'wedge': {
      const g = grooveAt === undefined ? 7 : wedgeGrooveIndex(grooveAt);
      return new Set([...both([0, 1, 2, 13]), ...(fuller === 'none' ? [] : both([g, g + 2]))]);
    }
  }
}

/** Area of a perimeter (shoelace), in normalised units: x across −1..1, z through as listed. */
const area = (per: ProfilePoint[]) => Math.abs(per.reduce((a, [x, z], i) => { const [nx, nz] = per[(i + 1) % per.length]; return a + x * nz - nx * z; }, 0)) / 2;

/** Half-thickness at the base of the blade (m). Stiff thrusting sections are much thicker for their width. */
export function sectionHalfThickness(section: Section, halfWidth: number): number {
  switch (section) {
    case 'triangular': return Math.max(0.0075, halfWidth * 0.55);
    case 'square': return halfWidth * 0.8;
    case 'hollow': return 0.0055;
    case 'diamond': return 0.0062;     // a ridged blade is thicker at its ridge than a lens at its crown
    case 'hexagonal': return 0.0058;
    case 'wedge': return 0.0034;
    default: return 0.005;
  }
}

/** The section's area relative to the plain lens, for the weight estimate (the lens is the calibrated case). */
export function sectionArea(section: Section, archetype: ArchetypeKey): number {
  // Weight is calibrated to the nominal diamond before finish grinding.
  const nominal = section === 'diamond' ? buildFullProfile(PROFILE_FAMILIES.diamond.none) : sectionPerimeter(section, 'none', archetype);
  return area(nominal) / area(sectionPerimeter('lenticular', 'none', archetype));
}

export const takesFuller = (section: Section) => section === 'lenticular' || section === 'diamond' || section === 'hexagonal' || section === 'wedge';
