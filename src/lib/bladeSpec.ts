import { longGrind } from './hilt';
import type { ArchetypeKey, BladeWidth, FullerStyle, SwordConfig } from '../store/configStore';
import { SWORD_TYPES } from '../presets/swordTypes';
import { BLADE_PROFILES, FORMS } from '../presets/catalogue';
import { BLADE_LENGTHS } from '../components/scene/dimensions';
import { sectionArea, sectionHalfThickness, type Section } from '../presets/bladeSections';
import type { BladeProfile, RicassoCover } from '../presets/forge';

// The full description of a blade, merged from the sword type, the chosen blade profile and the user's
// own choices. One source for the 3D blade, the card silhouettes and the weight estimate.

export const BLADE_HALF_WIDTHS: Record<BladeWidth, number> = { narrow: 0.014, standard: 0.022, wide: 0.030 };
const DEFAULT_FULLER: [number, number] = [0.10, 0.68];
const RICASSO_WIDTH = 0.72;     // the ricasso steps in to this share of the blade's width
const RICASSO_STEP = 0.012;     // length of the step from ricasso to blade (share of blade length)
const FLAME = { amp: 0.12, wavelength: 0.062, end: 0.86 };   // m per wave: the Wallace A470 flame runs ~6 cm a wave

export type BladeSpec = {
  archetype: ArchetypeKey;
  swiss?: boolean;
  montante?: boolean;
  roundPoint?: boolean;
  diamondCrown?: number;
  pointEase?: number;   // how far the final grind is rounded off the ellipse
  typeX?: boolean;
  outline?: string;             // a single-edged blade's profile, for its own outline and grind
  legacy?: boolean;             // …in the outline it was first released with
  typeXI?: boolean;
  typeXII?: boolean;
  typeXIV?: boolean;
  typeXX?: boolean;
  longRunout?: boolean;
  acutePoint?: boolean;
  sweptPoint?: boolean;
  length: number;               // m
  halfWidth: number;            // m
  halfThick: number;            // m, at the base
  section: Section;
  fuller: FullerStyle;
  fullerStart: number; fullerEnd: number;
  taperEnd: number; midWidth: number; shoulder: number;
  singleEdged: boolean; swell: number; clipT: number;
  // A back that runs straight to the point (see singleEdged): widest width and the section's back half (m), and that
  // half at the hilt (the groove, at a fixed place in it, runs out from the back along the blade).
  backPoint?: { widest: number; back: number; backHilt: number };
  grooveAt?: number;            // where the groove lies across the section (−1…1), when placed by measure
  ricasso: { t: number; cover: RicassoCover; hooks: 'lugs' | 'crescent' } | null;
  flame: boolean;
};

function build(archetype: ArchetypeKey, profile: BladeProfile | undefined, blade: Partial<SwordConfig['blade']> & Pick<SwordConfig['blade'], 'length' | 'width' | 'fuller'>): BladeSpec {
  const preset = SWORD_TYPES[archetype];
  // A profile's measured size wins over the length/width classes (which remain for older saved configs).
  const length = profile?.cm ? profile.cm / 100 : BLADE_LENGTHS[blade.length];
  const width = profile?.widthCm ? profile.widthCm / 200 : BLADE_HALF_WIDTHS[blade.width];
  const original = profile?.section ?? preset.section;
  const section = blade.section ?? original;
  // Reforge the same stock into a narrower square spike. Equal diagonals
  // preserve the area of the original forte without enlarging the tang.
  const square = archetype === 'estoc' && section === 'square';
  const halfWidth = square ? Math.sqrt(width * sectionHalfThickness(original, width)
    * sectionArea(original, archetype) / sectionArea(section, archetype)) : width;
  const singleEdged = section === 'wedge';
  const cover = blade.ricasso === undefined ? profile?.ricasso?.cover : blade.ricasso === 'none' ? undefined : blade.ricasso;
  const ricassoT = cover ? Math.min(0.4, (profile?.ricasso?.cm ?? 24) / 100 / length) : 0;
  const [fs, fe] = profile?.fullerSpan ?? [preset.fullerStart ?? DEFAULT_FULLER[0], preset.fullerEnd ?? DEFAULT_FULLER[1]];
  return {
    archetype, length, halfWidth, halfThick: square ? halfWidth : profile?.backPoint && !blade.legacySize ? .0032 : sectionHalfThickness(section, halfWidth), section,
    ...(singleEdged && { outline: profile?.id, legacy: blade.legacySize }),
    typeX: archetype === 'armingSword' && profile?.id === 'x',
    typeXI: archetype === 'armingSword' && profile?.id === 'xi',
    typeXII: archetype === 'armingSword' && profile?.id === 'xii',
    typeXIV: archetype === 'armingSword' && profile?.id === 'xiv',
    fuller: blade.fuller,
    fullerStart: Math.max(fs, ricassoT ? ricassoT + 0.03 : 0), fullerEnd: fe,
    taperEnd: blade.shape?.bodyTaperEnd ?? profile?.shape?.bodyTaperEnd ?? preset.bodyTaperEnd,
    midWidth: blade.shape?.bodyTaperMidWidth ?? profile?.shape?.bodyTaperMidWidth ?? preset.bodyTaperMidWidth,
    shoulder: blade.shape?.tipShoulderRound ?? profile?.shape?.tipShoulderRound ?? preset.tipShoulderRound,
    singleEdged,
    swell: profile?.swell ?? 0,
    clipT: profile?.clip ?? 1,
    ...(singleEdged && profile?.backPoint ? {
      backPoint: {
        widest: profile.backPoint.widestCm / 100, back: profile.backPoint.backCm / 100,
        backHilt: (profile.backPoint.backCm * (profile.backPoint.grooveHiltCm ?? profile.backPoint.grooveCm)) / profile.backPoint.grooveCm / 100,
      },
      grooveAt: 1 - profile.backPoint.grooveCm / profile.backPoint.backCm,
    } : {}),
    ricasso: cover ? { t: ricassoT, cover, hooks: profile?.ricasso?.hooks ?? 'lugs' } : null,
    flame: !!blade.flame,
  };
}

// The two-hander and falchion blades as first released. A link made then still opens with them (blade.legacySize).
const LEGACY_BLADES: Record<string, Partial<BladeProfile>> = {
  gothic: { widthCm: 5.8 },
  montante: { cm: 122, widthCm: 4.8, ricasso: { cm: 19, cover: 'bare', hooks: 'lugs' } },
  narrow: { swell: 0.33, clip: 0.85 },
  messer: { swell: 0.04 },
};

export function bladeSpec(config: SwordConfig): BladeSpec {
  const profiles = BLADE_PROFILES[config.archetype] ?? [];
  const profile = profiles.find((p) => p.id === config.blade.profile) ?? profiles[0];
  if (config.blade.legacySize) return build(config.archetype, { ...profile, ...LEGACY_BLADES[profile.id] }, config.blade);
  const spec = build(config.archetype, profile, config.blade);
  if (config.archetype === 'greatsword') {
    if (profile?.id === 'montante') return { ...spec, montante: true, roundPoint: true, taperEnd: .958, midWidth: .56, shoulder: .023, halfThick: .0044 };
    if (profile?.id === 'gothic') return config.form === 'earlyTwoHander'
      ? { ...spec, length: 1.099, halfWidth: .027, halfThick: .0049, midWidth: .39, taperEnd: .873, shoulder: .099 }
      : { ...spec, roundPoint: true, halfWidth: .03, halfThick: .0053, midWidth: .565, taperEnd: .863, shoulder: .085 };
  }
  if (longGrind(config)) spec.acutePoint = true;
  if (config.archetype === 'longsword' && profile?.id === 'xx') spec.typeXX = true;
  if (config.archetype === 'longsword' && profile?.id === 'xviiia') spec.sweptPoint = true;
  // Whittlesea has its own single fuller. The broad X and slender XI carry the
  // hollow nearly to the point, the XIV only halfway down the blade.
  spec.longRunout = config.archetype === 'armingSword' && spec.section === 'lenticular' && !spec.ricasso
    && (!spec.typeXII || spec.fuller !== 'single' || config.form === 'norman' || config.form === 'imperial');
  if (spec.longRunout) spec.fullerEnd = spec.typeX ? .958 : spec.typeXI ? .925 : spec.typeXIV ? .55 : .69;
  // Estimate the exposed blade of C 104 from its overall 112.5 cm and the short sheathed grip.
  // The earlier, longer grip used the profile's usual blade.
  if (config.archetype === 'estoc' && config.form === 'hungarian' && config.grip.cm === 8.3 && profile?.id === 'panzerstecher') {
    return { ...spec, length: .9905 };
  }
  // Cleveland 1921.1253 shares a profile choice with the longer-fullered blued hilt.
  if (config.archetype === 'bastardSword' && (config.form ?? 'swiss') === 'swiss' && profile?.id === 'fullered') {
    const halfWidth = 0.0235;
    const swiss = spec.section === 'lenticular' && spec.fuller === 'single' && !spec.ricasso && !spec.flame;
    return { ...spec, swiss, length: 0.902, halfWidth, halfThick: sectionHalfThickness(spec.section, halfWidth),
      taperEnd: .834, midWidth: .702, pointEase: 1.76, shoulder: 0.016, fullerStart: 0, fullerEnd: 0.558 };
  }
  // The same profile choice follows the dimensions of its museum blade on these hilts.
  // Links made before the measured hilts carry another grip length: they keep the profile's usual blade.
  if (config.archetype === 'bastardSword') {
    const form = FORMS.bastardSword?.find((f) => f.id === config.form && f.gripCm === config.grip.cm)?.id;
    const measured = (length: number, halfWidth: number, taperEnd: number, midWidth: number, pointEase: number) =>
      ({ ...spec, length, halfWidth, halfThick: sectionHalfThickness(spec.section, halfWidth), taperEnd, midWidth, pointEase });
    if (form === 'blued' && profile?.id === 'fullered') return measured(.923, .0245, .797, .407, 1.65);
    if (profile?.id === 'xva') {
      // A stiff, almost flat diamond. The edges converge from the hilt.
      const blade = form === 'hookedCross' ? measured(1.038, .029, .867, .39, .31)
        : measured(spec.length, spec.halfWidth, .855, .432, .29);
      return { ...blade, diamondCrown: .092 };
    }
    if (profile?.id === 'xviiib') {
      // More stock along the edge and a convex grind, turning in later.
      const blade = form === 'raisedWheel' ? measured(.937, .026, .846, .499, 1.45)
        : measured(spec.length, spec.halfWidth, .837, .612, 1.45);
      return { ...blade, diamondCrown: .62 };
    }
  }
  return spec;
}

/** A profile as drawn on its card: the profile's own section, ricasso and shape, nothing chosen on top. */
export const profileSpec = (archetype: ArchetypeKey, profile: BladeProfile) =>
  build(archetype, profile, { length: profile.length, width: profile.width, fuller: profile.fuller, shape: profile.shape });

const smooth = (a: number, b: number, x: number) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// Polished steel shows every break in the curvature of an outline as a kink in its reflections, so corners
// in the outline are rounded by easing the slope (not the width) from one line to the next: the curvature
// rises and falls to nothing, the outline stays convex and the lines meet where the sharp corner would.
// The corner at tc (value vc) between slopes s0 and s1, rounded over tc ± r.
const MIN_ROUND = 0.025;   // even a "sharp" shoulder is ground round over a couple of centimetres
function corner(t: number, tc: number, vc: number, s0: number, s1: number, r: number): number {
  const d = t - tc;
  if (r <= 0 || d >= r) return vc + (d < 0 ? s0 : s1) * d;
  if (d <= -r) return vc + s0 * d;
  const u = (d + r) / (2 * r), area = u ** 4 * (2.5 + u * (u - 3));   // ∫ smootherstep from 0 to u
  return vc + s0 * d + (s1 - s0) * 2 * r * area;
}

// The double-edged taper: straight to taperEnd, then straight to the point, the shoulder between rounded.
function taper(s: BladeSpec, t: number) {
  const hw = s.halfWidth, te = s.taperEnd, mid = hw * s.midWidth;
  if (s.pointEase !== undefined) {
    // A tangent join at the shoulder and a finite slope at the very end.
    const u = Math.max(0, (t - te) / (1 - te)), q = s.pointEase;
    const run = (1 - u * u) * (Math.hypot(1, q) + q) / (Math.sqrt(1 - u * u + q * q) + q);
    return (hw + (mid - hw) * t / te) * run;
  }
  // Keep the initial taper and progressively increase the curvature
  // towards the point. The broader the forte, the later the turn.
  if (s.acutePoint) {
    const slope = Math.min(1, (1 - s.midWidth) / te);
    const power = s.sweptPoint ? 4.3 : 1 + .82 / (1 - Math.min(te, .96));
    return hw * (slope * (1 - t) + (1 - slope) * (1 - t ** power));
  }
  // Type X and broad Viking blades sweep into a rounded point. Continue the
  // body's taper under an elliptical arc so the slopes agree at the join.
  if (s.typeX || s.roundPoint || (s.archetype === 'vikingSword' && s.shoulder > 0)) {
    const start = te - s.shoulder * 0.5;
    const u = Math.max(0, (t - start) / (1 - start));
    const point = Math.sqrt(Math.max(0, 1 - u * u));
    return (hw + (mid - hw) * t / te) * point * (s.roundPoint && !s.montante ? 1 - .51 * u * u : 1);
  }
  // Continue the line of the body with a tangent parabola at the point.
  if (s.typeXI || s.typeXIV) {
    const start = s.typeXI ? .846 : .774;
    const slope = (mid - hw) / te;
    if (t <= start) return hw + slope * t;
    const u = (t - start) / (1 - start);
    return (1 - t) * ((hw + slope) * (1 + u) / (1 - start) - slope);
  }
  // The XII approaches a straight tip with zero curvature.
  const start = .81;
  if (s.typeXII && t > start) {
    const u = (t - start) / (1 - start);
    const slope = (mid - hw) / te;
    return hw + slope * t - (hw + slope) * u * u * (6 - 4 * u + u * u) / 3;
  }
  const r = Math.min(Math.max(s.shoulder, s.archetype === 'bastardSword' ? .13 : MIN_ROUND), 0.9 * (1 - te), 0.5 * te);
  return Math.max(0, corner(t, te, mid, -(hw - mid) / te, -mid / (1 - te), r));
}

// Single-edged blades. The back runs straight and turns down at the clip (rounded like a shoulder); the edge
// swells to the clip, then sweeps up to meet the back in a point. The sweep, top·(1 − g(u)), starts with the
// swell's own curvature (the a·u² part) and reaches the point at a finite angle, so the tip is a point.
const CLIP_ROUND = 0.04, SWEEP = 2.6, GROOVE_SETTLE = 0.45;
// Width and tangent of the returning edge, after Hodges pl. XX. The
// shoulder starts to turn well before the final fifth of the blade.
const returnEdge = [[.71, .945, 1], [.8, 1, 0], [.845, .936, -2.94], [.92, .611, -5.31], [.98, .242, -7.6], [1, 0, -19]];
function cleaverWidth(t: number, root: number, widest: number) {
  if (t >= 1) return 0;
  const [start, w] = returnEdge[0];
  if (t <= start) return root + (widest * w - root) * t / start;
  const i = returnEdge.findIndex(([end]) => end >= t);
  const [a, h, m] = returnEdge[i - 1], [b, k, n] = returnEdge[i];
  const u = (t - a) / (b - a);
  const slope = i === 1 ? (w - root / widest) / a : m;
  // Roll the last few millimetres around the tip, tangent to the return.
  const roll = Math.max(0, (t - .992) / .008);
  return widest * (h + (k - h) * smooth(0, 1, u) + u * (1 - u) * (b - a) * ((1 - u) * slope - u * n)) + .0056 * roll ** 2 * Math.sqrt(1 - roll);
}

// The same blade as first released: straight to its widest at 0.8, then one convex sweep to the point.
function firstCleaverWidth(t: number, root: number, widest: number) {
  const u = Math.max(0, (t - .8) / .2);
  return Math.max(0, corner(t, .8, widest, (widest - root) / .8, 0, .06) * (1 - Math.min(1, u) ** SWEEP));
}

function backPointEdged(s: BladeSpec & { backPoint: { widest: number; back: number; backHilt: number } }, t: number) {
  const hw = s.halfWidth;
  const S = s.backPoint.backHilt + (s.backPoint.back - s.backPoint.backHilt) * Math.min(1, t / GROOVE_SETTLE);
  const W = (s.legacy ? firstCleaverWidth : cleaverWidth)(t, 2 * hw, s.backPoint.widest);
  const edge = Math.max(W - S, 0.18 * W), spine = W - edge;
  const rounding = Math.min(1, Math.max(0, (t - .986) / .014));
  const nose = s.legacy ? 0 : .0037 * (1 - Math.sqrt(1 - rounding * rounding));
  return { spine, edge, shift: hw - spine - nose };
}

function singleEdged(s: BladeSpec, t: number): { spine: number; edge: number; shift?: number } {
  if (s.backPoint) return backPointEdged(s as BladeSpec & { backPoint: { widest: number; back: number; backHilt: number } }, t);
  if (s.outline === 'messer' && !s.legacy) {
    const hw = s.halfWidth;
    const u = corner(t, s.clipT, 0, 0, 1 / (1 - s.clipT), .023);
    // The short straight clip meets the swept cutting edge off centre.
    const tip = .55 * hw;
    const flare = hw * .47 * smooth(0, s.clipT, t);
    return { spine: hw * (1 - u), edge: (hw + flare) * (1 - u ** 2.26) + tip * (u - u ** 2.26), shift: tip * u };
  }
  if (s.outline === 'narrow' && !s.legacy) {
    const swell = .008 * smooth(.06, .69, t);
    const u = Math.max(0, (t - .69) / .31);
    const spine = .024 * (1 - u * u * (1.72 - .72 * u));
    return { spine, edge: (.024 + swell) * (1 - u ** 3.18) };
  }
  const hw = s.halfWidth, clip = s.clipT, peak = Math.min(clip, 0.92), top = hw * (1 + s.swell);
  const spine = Math.max(0, corner(t, clip, hw, 0, -hw / (1 - clip), Math.min(CLIP_ROUND, 0.45 * (1 - clip))));
  if (t <= peak) return { spine, edge: hw + (top - hw) * Math.sin((Math.PI / 2) * (t / peak)) };
  const a = Math.min(1, ((top - hw) * (Math.PI / (2 * peak)) ** 2 * (1 - peak) ** 2) / (2 * top));
  const u = Math.min(1, (t - peak) / (1 - peak));
  return { spine, edge: top * (1 - a * u * u - (1 - a) * u ** SWEEP) };
}

/**
 * Half-widths at t (0 = hilt, 1 = point): toward the back/right (`spine`) and toward the edge/left (`edge`),
 * how far into the ricasso t is (1 = fully, for blunting the edges there), and how far the section's centre lies
 * off the tang's line toward the back (`shift`, m; 0 but on a back-pointed blade).
 */
export function halfWidths(s: BladeSpec, t: number): { spine: number; edge: number; ricasso: number; shift: number } {
  let spine: number, edge: number, shift = 0;
  if (s.singleEdged) ({ spine, edge, shift = 0 } = singleEdged(s, t));
  else spine = edge = taper(s, t);
  let ricasso = 0;
  if (s.ricasso) {
    ricasso = 1 - smooth(s.ricasso.t, s.ricasso.t + RICASSO_STEP, t);
    const r = s.halfWidth * (s.montante ? RICASSO.toledo : RICASSO_WIDTH);
    spine += (r - spine) * ricasso; edge += (r - edge) * ricasso;
  }
  return { spine, edge, ricasso, shift };
}

/**
 * The flamboyant edge: a sideways wave at t, from below the hooks to near the point.
 * The greatsword carries its entire section along the wave, including the ridge or fuller.
 */
export function flameOffset(s: BladeSpec, t: number): number {
  if (!s.flame) return 0;
  const start = (s.ricasso ? s.ricasso.t + 0.05 : 0.06), span = FLAME.end - start;
  if (t <= start || t >= FLAME.end) return 0;
  const u = (t - start) / span, fade = smooth(0, 0.06, u) * (1 - smooth(0.85, 1, u));
  const waves = Math.max(4, Math.round((span * s.length) / FLAME.wavelength));
  return s.halfWidth * FLAME.amp * Math.sin(u * waves * Math.PI * 2) * fade;
}

export const RICASSO = { width: RICASSO_WIDTH, toledo: .91 };
