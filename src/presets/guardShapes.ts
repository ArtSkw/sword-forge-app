import type { ArchetypeKey, GuardMm, GuardStyle, GuardTerminal } from '../store/configStore';

// The guards (crosses) a sword can carry, each after the research's museum objects, as plain numbers so the
// UI can draw silhouettes without the 3D bundle. Lengths in metres; the section is the bar's half-height
// (along the blade) and half-depth (front to back) at the centre; `round` rounds its corners (1 = round bar).

export type GuardDef = {
  width: number;          // tip to tip
  tipScale: number;       // section at the tips relative to the centre
  tipScaleZ?: number;     // its depth (front to back) at the tips, where that scales apart from the height
  pointScale?: number;    // a hooked end tapering to a point: its height there relative to the centre
  blockless?: boolean;    // no central block: the bar's own centre holds the blade (a measured cross, drawn as recorded)
  flareEase?: number;    // late flare on a broad, straight arm
  pierced?: boolean;     // cut crosses at the ends of the bar
  crisp?: boolean;       // flat, chamfered ends
  cover?: number;        // metal left over each face of the blade
  tipY: number;           // how far the tips bend toward the blade
  linear?: boolean;       // bend in a straight line (forward slope) instead of a curve
  recurve?: number;       // arms bend in opposite directions seen from above (front-back, at the tips)
  secY: number; secZ: number; round: number;
  terminal: GuardTerminal;
  scales?: boolean;       // grows with the sword (false for guards whose length is already a two-hander's)
  // Swelling of the centre front to back where the blade enters (fitToBlade, below): the cross stands
  // proud of a thick blade. Extra half-depth at the centre, easing to nothing at ±swellWidth.
  swell?: number; swellWidth?: number;
};

export const GUARD_DEFS: Record<GuardStyle, GuardDef> = {
  // Petersen H/X: short, heavy, elliptical in section with gently domed faces (8–12 cm).
  vikingBar: { width: 0.105, tipScale: 0.86, tipY: 0, secY: 0.0092, secZ: 0.0128, round: 0.95, terminal: 'plain' },
  // Petersen L/Y: the lower guard curved toward the blade.
  vikingCurved: { width: 0.112, tipScale: 0.74, tipY: 0.012, secY: 0.0085, secZ: 0.0112, round: 0.9, terminal: 'plain' },
  // The knightly cross, 17–20 cm, a slim chamfered bar.
  longBar: { width: 0.19, tipScale: 0.76, tipY: 0, secY: 0.0074, secZ: 0.0074, round: 0.34, terminal: 'plain' },
  // Flat, flaring to the ends: the bow-tie cross.
  bowtie: { width: 0.18, tipScale: 0.8, tipY: 0, secY: 0.0082, secZ: 0.0046, round: 0.4, terminal: 'flared' },
  // Slender quillons curving toward the blade (late 13th–14th c.).
  curvedDown: { width: 0.2, tipScale: 0.56, tipY: 0.022, secY: 0.0066, secZ: 0.0066, round: 0.6, terminal: 'plain' },
  // A round bar, straight, often ending in knobs (15th-c. English and Castillon crosses).
  roundCross: { width: 0.23, tipScale: 0.8, tipY: 0, secY: 0.0064, secZ: 0.0064, round: 1, terminal: 'knob' },
  // Horizontally S-recurved: the arms bend opposite ways seen from above (c. 1400–30).
  recurved: { width: 0.22, tipScale: 0.66, tipY: 0.004, recurve: 0.022, secY: 0.0068, secZ: 0.0068, round: 0.7, terminal: 'plain' },
  // Broad and flat, widening toward the ends.
  flatBroad: { width: 0.22, tipScale: 1.6, tipY: 0, secY: 0.0095, secZ: 0.0042, round: 0.36, terminal: 'plain' },
  // Short, strongly arched toward the blade (13th-c. falchions, Hungarian estocs).
  arched: { width: 0.155, tipScale: 0.7, tipY: 0.03, secY: 0.0076, secZ: 0.0072, round: 0.6, terminal: 'plain' },
  // The great two-hander's long quillons (Cleveland 1919.70: 53.7 cm).
  longQuillons: { width: 0.44, tipScale: 0.62, tipY: 0.012, secY: 0.0098, secZ: 0.0098, round: 0.5, terminal: 'knob', scales: false },
  // Scottish: quillons sloping forward toward the point, ending in quatrefoils.
  scottish: { width: 0.36, tipScale: 0.7, tipY: 0.05, linear: true, secY: 0.0088, secZ: 0.0088, round: 0.6, terminal: 'quatrefoil', scales: false },
};

// Guards grow with the sword (a two-hander's round cross is longer than a longsword's).
const SIZE: Record<ArchetypeKey, { width: number; section: number }> = {
  vikingSword: { width: 1, section: 1 }, armingSword: { width: 1, section: 1 }, longsword: { width: 1.05, section: 1 },
  bastardSword: { width: 1.08, section: 1 }, falchion: { width: 1, section: 1 }, estoc: { width: 1.2, section: 0.9 },
  greatsword: { width: 1.35, section: 1.2 },
};

const TYPE_SHAPES: Partial<Record<ArchetypeKey, Partial<Record<GuardStyle, Partial<GuardDef>>>>> = {
  longsword: {
    flatBroad: { tipScaleZ: 0.6, round: 0.265, blockless: true, flareEase: 1.8, pierced: true, crisp: true, cover: 0.0028 },
  },
};

/** The guard's numbers on this sword type. */
export function guardDef(style: GuardStyle, archetype: ArchetypeKey, cm?: number, mm?: GuardMm): GuardDef {
  // A measured cross (cm, tip to tip) sets the length; the bend grows with it. A measured section (mm, [centre, ends])
  // sets its height and depth, and the cross is drawn as recorded: its own centre, no block added.
  const d = GUARD_DEFS[style], s = SIZE[archetype], w = cm ? cm / 100 / d.width : d.scales === false ? 1 : s.width;
  const sec = mm
    ? { secY: mm.high[0] / 2000, secZ: mm.deep[0] / 2000, tipScale: mm.high[1] / mm.high[0], tipScaleZ: mm.deep[1] / mm.deep[0],
        pointScale: mm.point === undefined ? undefined : mm.point / mm.high[0], blockless: true }
    : { secY: d.secY * s.section, secZ: d.secZ * s.section };
  return { ...d, ...TYPE_SHAPES[archetype]?.[style], width: d.width * w, tipY: d.tipY * w, recurve: (d.recurve ?? 0) * w, ...sec };
}

/**
 * Half the cross's height at its centre, where the blade sits on it and the grip runs up to it. The centre
 * section is upright, so a straight-armed (linear) cross is cut on a slant there and stands a little taller
 * (as the arm sections are grown in Crossguard.tsx).
 */
export function guardHalfHeight(d: Pick<GuardDef, 'secY' | 'tipY' | 'width' | 'linear'>): number {
  const slope = d.linear ? d.tipY / (d.width / 2) : 0;
  return d.secY * Math.min(1.7, Math.sqrt(1 + slope * slope));
}

/** Extra half-depth of the cross at x (m from the centre) from its swelling over the blade. */
export function swellAt(d: Pick<GuardDef, 'swell' | 'swellWidth'>, x: number): number {
  if (!d.swell || !d.swellWidth || Math.abs(x) >= d.swellWidth) return 0;
  const k = 1 - (x / d.swellWidth) ** 2;
  return d.swell * k * k;
}

// The cross stands at least this far proud of the blade's faces where the blade enters it, so a thick blade
// (the estoc's square and triangular sections) never shows past the cross. Chosen above the écusson's
// thickness, so a plate on the blade never lies flush with the cross's face.
const BLADE_COVER = 0.0015;
const SWELL_REACH = 1.3;   // the swelling eases out this far past the blade's edges (× the blade's half-width)
const GRIP_COVER = 0.0003;  // a grip that runs straight into the cross is covered with this to spare (as a collar is)

/**
 * The cross on this blade: where the blade (`face`: its depth at x across its width, the deeper of its two
 * faces; 0 off the blade) is thicker than the bar allows, the centre swells front to back — a smooth forged
 * swelling that eases into the arms, not a box — until the cross covers the blade with BLADE_COVER to spare.
 * A grip that runs straight into the cross with no collar (`grip`: the most its end reaches, half-width x and
 * half-depth z, an oval) is held the same way, with GRIP_COVER to spare.
 */
export function fitToBlade(d: GuardDef, face: (x: number) => number, grip?: { x: number; z: number }): GuardDef {
  const need: [number, number][] = [];
  let reach = 0;
  for (let x = 0; x <= 0.06; x += 0.0005) {
    const z = Math.max(face(x), face(-x));
    if (z > 0) { need.push([x, z + (d.cover ?? BLADE_COVER)]); reach = x; }
    if (grip && x < grip.x) need.push([x, grip.z * Math.sqrt(1 - (x / grip.x) ** 2) + GRIP_COVER]);
  }
  const width = Math.max(reach, grip?.x ?? 0, 0.001) * SWELL_REACH, half = d.width / 2;
  let swell = 0;
  for (const [x, z] of need) {
    const bar = d.secZ * (1 - (x / half) * (1 - (d.tipScaleZ ?? d.tipScale))), k = (1 - (x / width) ** 2) ** 2;   // the bar's own taper
    swell = Math.max(swell, (z - bar) / k);
  }
  return swell > 0 ? { ...d, swell, swellWidth: width } : d;
}

/** The guards each type offers; the first is its default. */
export const GUARDS_BY_TYPE: Record<ArchetypeKey, GuardStyle[]> = {
  vikingSword: ['vikingBar', 'vikingCurved', 'longBar'],
  armingSword: ['longBar', 'bowtie', 'curvedDown', 'vikingBar'],
  longsword: ['roundCross', 'longBar', 'curvedDown', 'recurved', 'flatBroad'],
  bastardSword: ['roundCross', 'longBar', 'flatBroad', 'curvedDown', 'recurved'],
  falchion: ['arched', 'longBar', 'curvedDown', 'roundCross'],
  estoc: ['longBar', 'arched', 'roundCross', 'flatBroad', 'curvedDown'],
  greatsword: ['longQuillons', 'roundCross', 'flatBroad', 'scottish'],
};
