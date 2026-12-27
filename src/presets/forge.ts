import type {
  ArchetypeKey, BladeLength, BladeWidth, FullerStyle, GripLength, GripMaterial, GripShape, GuardMm, GuardStyle, GuardTerminal, MesserCap,
  HardwareTone, PommelStyle, SteelFinish, SwordCondition, SwordConfig, WireInlay,
} from '../store/configStore';
import type { Section } from './bladeSections';

// Content and choices for the forge UI ("Smith's Eye"). Kept free of three.js.

export type StationId = 'blade' | 'guard' | 'grip' | 'pommel' | 'finish';

// Edit mode steps up the sword, left to right: pommel → grip → guard → blade, then the whole sword's finish.
export const STATIONS: { id: StationId; name: string }[] = [
  { id: 'pommel', name: 'Pommel' },
  { id: 'grip', name: 'Grip' },
  { id: 'guard', name: 'Guard' },
  { id: 'blade', name: 'Blade' },
  { id: 'finish', name: 'Finish' },
];

// ── Blade profiles: a named historical blade (Geibig / Oakeshott) maps to the blade parameters ──
export type BladeShape = { bodyTaperEnd?: number; bodyTaperMidWidth?: number; tipShoulderRound?: number };
export type RicassoCover = 'bare' | 'leather';
export type BladeProfile = {
  id: string;
  name: string;
  era: string;
  length: BladeLength;
  width: BladeWidth;
  fuller: FullerStyle;
  shape?: BladeShape;
  // Measured size (research): blade length and width at the hilt, in cm. They replace the length/width classes.
  cm?: number;
  widthCm?: number;
  section?: Section;            // omitted = the sword type's section
  swell?: number;               // single-edged blades: how much the edge widens toward the clip (× half-width)
  clip?: number;                // single-edged blades: where the back starts to drop to the point (0–1)
  // Single-edged blades whose back runs straight to the point (the Conyers cleaver): the widest the blade
  // gets, the section's back half (back to the tang's line), and the groove's distance from the back, all in cm;
  // grooveHiltCm: nearer the back at the hilt, the groove running out to grooveCm by mid-blade.
  backPoint?: { widestCm: number; backCm: number; grooveCm: number; grooveHiltCm?: number };
  fullerSpan?: [number, number];  // fuller start and end along the blade (0–1); omitted = the type's
  ricasso?: { cm: number; cover: RicassoCover; hooks: 'lugs' | 'crescent' };
  note: string;
  story: string;
};

// ── Blade sections and the blade options each type offers ────────────────────────
export const SECTIONS: { id: Section; name: string; note: string }[] = [
  { id: 'lenticular', name: 'Lens', note: 'A lens-shaped section: broad faces that flex a little in the cut.' },
  { id: 'diamond', name: 'Diamond', note: 'Four flat faces meet in a central ridge: stiff, with one line of light down the middle.' },
  { id: 'hexagonal', name: 'Hexagonal', note: 'A flat band runs between two shoulders: stiff, and broad across the faces.' },
  { id: 'hollow', name: 'Hollow-ground', note: 'Hollowed faces either side of a sharp ridge: light, stiff and bright along the ridge.' },
  { id: 'triangular', name: 'Triangular', note: 'Three hollowed faces and no real edge: a spike for the gaps in plate.' },
  { id: 'square', name: 'Square', note: 'Four hollowed faces and four arrises: the stiffest, narrowest point of all.' },
  { id: 'wedge', name: 'Single edge', note: 'A thick back thinning to one edge.' },
];
// Types whose sections changed with the period offer the choice (see research: longsword XV vs XVII,
// hollow-ground late XV, the estoc's three sections, the two-hander's diamond or hexagonal blade).
export const SECTION_CHOICES: Partial<Record<ArchetypeKey, Section[]>> = {
  longsword: ['diamond', 'hexagonal', 'hollow'],
  bastardSword: ['lenticular', 'diamond', 'hollow'],
  estoc: ['triangular', 'square', 'diamond'],
  greatsword: ['diamond', 'hexagonal'],
};
export const RICASSO_CHOICES: { id: 'none' | RicassoCover; name: string; note: string }[] = [
  { id: 'none', name: 'None', note: '' },
  { id: 'bare', name: 'Bare', note: 'An unsharpened stretch below the guard, for a second hand on the blade.' },
  { id: 'leather', name: 'Leather', note: 'The ricasso wrapped in tooled leather over wood: a second grip on the blade.' },
];
// Guard ends, side rings and the écusson (research: long-bastard-great, viking-arming).
// years: when each kind of end was in use (research: guards and terminals), for the period badge.
export const TERMINALS: { id: GuardTerminal; name: string; note: string; years?: [number, number] }[] = [
  { id: 'plain', name: 'Plain', note: 'The arms end plainly, with no ornament.' },
  { id: 'knob', name: 'Knobs', note: 'Round knobs at the ends, as on the English and Castillon crosses of the fifteenth century.', years: [1380, 1550] },
  { id: 'finial', name: 'Finials', note: 'Turned finials at the ends, a fashion of the later fifteenth and sixteenth centuries.', years: [1460, 1650] },
  { id: 'flared', name: 'Flared', note: 'The arms broaden into flat, spatulate ends.', years: [1300, 1550] },
  { id: 'hooked', name: 'Hooked', note: 'The tips turn sharply toward the blade, as on an early fifteenth-century French cross.', years: [1250, 1550] },
  { id: 'quatrefoil', name: 'Quatrefoil', note: 'Each arm ends in four small lobes set in a cross.', years: [1450, 1550] },
];
// Grip shapes and the shape each type has by default (research: long-bastard-great).
export const GRIP_SHAPES: { id: GripShape; name: string; note: string }[] = [
  { id: 'straight', name: 'Straight', note: 'An even grip, the same thickness all along.' },
  { id: 'swell', name: 'Swelling', note: 'A gentle swell in the middle fills the hand.' },
  { id: 'waisted', name: 'Waisted', note: 'Narrow in the middle and swelling toward each hand: the late fifteenth-century hand-and-a-half grip.' },
  { id: 'twoStage', name: 'Two-stage', note: 'Two grips in one, parted by a raised moulding: a place for each hand on a great two-hander.' },
];
export const DEFAULT_GRIP_SHAPE: Record<ArchetypeKey, GripShape> = {
  armingSword: 'swell', longsword: 'swell', bastardSword: 'waisted', vikingSword: 'straight', falchion: 'swell', estoc: 'straight', greatsword: 'twoStage',
};
export const GRIP_SHAPE_OFFERED: ArchetypeKey[] = ['longsword', 'bastardSword', 'estoc', 'greatsword'];
// The Messer: the German knife-hilted cousin of the falchion (research: falchion-estoc).
export const HILT_NOTE = {
  wood: 'A knife hilt: wooden scales riveted to a flat tang, a lug (Nagel) on the cross to guard the knuckles, and a metal cap over the end.',
  leather: 'A knife hilt: a flat tang between two wooden scales under the leather, a lug (Nagel) on the cross to guard the knuckles, and a metal cap over the end.',
  bound: 'A knife hilt: a flat tang between two wooden scales under the binding, a lug (Nagel) on the cross to guard the knuckles, and a metal cap over the end.',
};
export const MESSER_CAPS: { id: MesserCap; name: string; era: string; years: [number, number]; note: string }[] = [
  { id: 'beak', name: 'Bird’s beak', era: '15th–16th c.', years: [1400, 1600], note: 'A metal cap over the grip’s end, bent sideways into a beak toward the edge.' },
  { id: 'cylinder', name: 'Plain cap', era: 'c. 1500', years: [1480, 1530], note: 'A short, flat-topped metal cap over the grip’s end.' },
];
// Viking wire inlay (Petersen types H and V; drawn in surface.ts): wires hammered flush into close-set furrows
// across the guards and the cap. A treatment of iron hilts: with brass, bronze or gilt fittings it is not offered.
export const INLAYS: { id: 'none' | WireInlay; name: string; note: string; anchor?: string; anchorUrl?: string }[] = [
  { id: 'none', name: 'None', note: '' },
  { id: 'stripes', name: 'Stripes', note: 'Silver wire hammered into the iron in short upright bars, each course standing over the gaps of the last. A cord of silver and copper runs along the pommel’s seam.',
    anchor: 'Petersen, De Norske Vikingesverd, type H', anchorUrl: 'https://id33158.securedata.net/svaerd/petersen/ptsn089h.html' },
  { id: 'lozenge', name: 'Lozenges', note: 'A skin of hammered silver wire, broken by small dark lozenges: after the lattice of Petersen’s type V.',
    anchor: 'Finnish Heritage Agency KM 15175:1' },
];
export const INLAY_TONES: HardwareTone[] = ['steel', 'darkIron'];
/** Wire inlay is offered on Viking swords with iron fittings only. */
export const inlayOffered = (config: Pick<SwordConfig, 'archetype' | 'finish'>) => config.archetype === 'vikingSword' && INLAY_TONES.includes(config.finish.hardwareTone);
export const ENAMEL_NOTE = 'The medallion’s field cut away round the cross and filled with coloured enamel, fired hard and polished flush (champlevé).';
export const ECUSSON_NOTE = 'A small leaf-shaped plate at the centre of the cross, lying over the blade on both faces.';
export const ECUSSON_YEARS: [number, number] = [1420, 1600];
// Side rings appear on European hilts only from about 1480 (research: none on longswords before then).
export const RING_CHOICES: { id: 0 | 1 | 2; name: string; note: string; years?: [number, number] }[] = [
  { id: 0, name: 'None', note: '' },
  { id: 1, name: 'One', note: 'A side ring in front of the cross guards the fingers laid over it.', years: [1480, 1650] },
  { id: 2, name: 'Two', note: 'A ring on each face of the cross, as on the great two-handers of the sixteenth century.', years: [1500, 1650] },
];
export const EDGE_CHOICES: { id: 'straight' | 'flame'; name: string; note: string }[] = [
  { id: 'straight', name: 'Straight', note: '' },
  { id: 'flame', name: 'Flame', note: 'A flamboyant edge that waves down the blade; the light snakes along it.' },
];

// ── Forms: named starting points per type, each anchored to a surviving object ──
export type Form = {
  id: string;
  name: string;
  era: string;                 // display, e.g. "c. 800–950"
  years: [number, number];     // for period-harmony checks
  anchor: string;              // "After Wallace Collection A456"
  anchorUrl?: string;
  // Where the grip departs from the original (lost, replaced, or a colour we chose), told after the story. A pair: as
  // the Form opens, and once the grip's material or dye has been changed.
  gripNote?: string | [asMade: string, changed: string];
  note: string;                // one line (≤ ~100 chars): switcher list and inspector
  story: string;               // a short paragraph for the historical account
  blade: string;               // BladeProfile id of this type
  guard: GuardStyle;
  pommel: PommelStyle;
  grip: GripMaterial;
  gripColor?: string;          // hex; omitted = the type's natural colour
  steel: SteelFinish;
  fittings: HardwareTone;
  terminal?: GuardTerminal;    // only where the object differs from the guard style's own
  gripLength?: GripLength;     // omitted = the type's own
  gripCm?: number;             // the object's grip, where recorded (else the type's own)
  guardCm?: number;            // the object's cross tip to tip, where recorded
  guardMm?: GuardMm;           // the object's cross section, [centre, ends] in mm, where recorded
  hilt?: 'messer';
  cap?: MesserCap;
  wire?: WireInlay;
  engravedGuard?: boolean;
  engravedPommel?: boolean;
  enamel?: 'azure' | 'gules';
  ecusson?: boolean;
  rings?: 1 | 2;
};




// ── Variants with their notes ──────────────────────────────────────────────────
// years: when the part was in use, for period-harmony notes (none = no historical model).
// anchor / anchorUrl: the surviving object a part follows (shown as "After …" with a link in the inspector).
type Variant<T extends string> = { id: T; name: string; era?: string; years?: [number, number]; note: string; anchor?: string; anchorUrl?: string };

export const GUARDS: Variant<GuardStyle>[] = [
  { id: 'vikingBar', name: 'Short bar', era: '8th–11th c.', years: [750, 1050], note: 'A short, heavy guard, elliptical in section with gently domed faces: 8 to 12 cm across.', anchor: 'Finnish Heritage Agency KM 18402:1', anchorUrl: 'https://museovirasto.finna.fi/Record/museovirasto.FE4D68B51D0D5FEE17E1354056773CBA' },
  { id: 'vikingCurved', name: 'Curved bar', era: 'late 9th–11th c.', years: [870, 1100], note: 'A short guard curved toward the blade, as on the English and late Viking hilts.' },
  { id: 'longBar', name: 'Long cross', era: '10th–16th c.', years: [950, 1600], note: 'The knightly cross: a slim straight bar, 17 to 20 cm across.' },
  { id: 'bowtie', name: 'Bow-tie', era: '12th–14th c.', years: [1150, 1350], note: 'The arms sweep toward the blade and broaden at the ends.', anchor: 'the Szczerbiec, Wawel', anchorUrl: 'https://en.wikipedia.org/wiki/Szczerbiec' },
  { id: 'curvedDown', name: 'Curved cross', era: 'late 13th–15th c.', years: [1270, 1450], note: 'Slender arms curving toward the blade, often over a short, broad blade.', anchor: 'V&A M.53-1921', anchorUrl: 'https://collections.vam.ac.uk/item/O97444/' },
  { id: 'roundCross', name: 'Round cross', era: '15th–16th c.', years: [1400, 1550], note: 'A straight bar of round section ending in knobs, as on the English and Castillon crosses.' },
  { id: 'recurved', name: 'S-recurved', era: 'c. 1400–1450', years: [1400, 1450], note: 'Seen from above, the arms bend opposite ways in a flat S.', anchor: 'the Met 2006.564', anchorUrl: 'https://www.metmuseum.org/art/collection/search/27966' },
  { id: 'flatBroad', name: 'Broad flat', era: '15th–16th c.', years: [1400, 1600], note: 'A flat cross broadening toward its ends.', anchor: 'the Met 14.25.1196', anchorUrl: 'https://www.metmuseum.org/art/collection/search/35888' },
  { id: 'arched', name: 'Arched', era: '13th–16th c.', years: [1240, 1600], note: 'A short cross arched hard toward the blade.', anchor: 'Kunsthistorisches Museum C 104', anchorUrl: 'https://www.khm.at/en/artworks/panzerstecher-373635-1' },
  { id: 'longQuillons', name: 'Long quillons', era: '16th c.', years: [1500, 1600], note: 'The great two-hander’s quillons, half a metre across.', anchor: 'Cleveland Museum of Art 1919.70', anchorUrl: 'https://clevelandart.org/art/1919.70' },
  { id: 'scottish', name: 'Highland', era: 'c. 1500–1650', years: [1500, 1650], note: 'Quillons sloping forward toward the point and ending in quatrefoils: the Scottish two-hander.' },
];
export const POMMELS: Variant<PommelStyle>[] = [
  { id: 'brazilNut', name: 'Brazil nut', era: '10th–13th c.', years: [950, 1250], note: 'The common Viking counterweight, peened over the end of the tang.', anchor: 'Portable Antiquities Scheme PUBLIC-4221F3', anchorUrl: 'https://finds.org.uk/database/artefacts/record/id/567833' },
  { id: 'disc', name: 'Disc', era: '10th–16th c.', years: [950, 1550], note: 'A flat disc. It weighs less, so the balance drifts toward the point.' },
  { id: 'wheel', name: 'Wheel', era: '12th–15th c.', years: [1100, 1500], note: 'A disc with raised rims, the knightly pommel of the high Middle Ages.', anchor: 'the Met 14.25.1196', anchorUrl: 'https://www.metmuseum.org/art/collection/search/35888' },
  { id: 'scentStopper', name: 'Scent stopper', era: '14th–16th c.', years: [1350, 1600], note: 'Shaped like the stopper of a perfume bottle; popular in the late Middle Ages.' },
  { id: 'fishtail', name: 'Fishtail', era: '15th c.', years: [1400, 1500], note: 'A flared, faceted pommel of the late fifteenth century.' },
  { id: 'ornate', name: 'Ornate', era: '15th–16th c.', years: [1400, 1550], note: 'A grooved wheel with a decorative band.' },
  { id: 'pyramid', name: 'Pyramid cap', era: 'c. 775–950', years: [775, 950], note: 'A small three-sided cap riveted to a wide, domed upper guard: the commonest Norwegian hilt.', anchor: 'Finnish Heritage Agency KM 18402:1', anchorUrl: 'https://museovirasto.finna.fi/Record/museovirasto.FE4D68B51D0D5FEE17E1354056773CBA' },
  { id: 'lobed5', name: 'Five-lobe', era: '9th–10th c.', years: [800, 1000], note: 'Five even lobes in a row over a short, square-ish upper guard: the Frankish hilt.', anchor: 'Wallace Collection A456', anchorUrl: 'https://artsandculture.google.com/asset/sword-detail-unknown/SgEJJIhsBWl9YA' },
  { id: 'writhen', name: 'Writhen', era: 'c. 1490–1530', years: [1490, 1530], note: 'A pear-shaped pommel cut with spiral flutes: the mark of a South German or Swiss sword of about 1500.', anchor: 'Cleveland Museum of Art 1921.1253', anchorUrl: 'https://clevelandart.org/art/1921.1253' },
  { id: 'lobed3', name: 'Three-lobe', era: 'late 9th–10th c.', years: [870, 1000], note: 'A great rounded central lobe between two smaller ones, over its own upper guard.', anchor: 'Portable Antiquities Scheme KENT-328AD5', anchorUrl: 'https://finds.org.uk/database/artefacts/record/id/237370' },
];
// The two-hander's free crosses, ends and pommels where they differ from the shared profiles.
export const GREAT_NOTES: Partial<Record<GuardStyle | PommelStyle, string>> = {
  longQuillons: 'A long straight cross of square section, deepest over the blade and drawn slimmer toward the ends.',
  roundCross: 'Two round arms on either side of a short square block.',
  flatBroad: 'A heavy bar with broad, flat faces, kept straight along its arms.',
  scottish: 'Two arms slope forward from a thick centre toward the point: the cross of the Scottish two-hander.',
  wheel: 'A broad wheel with bevelled edges and a raised boss on each face.',
  ornate: 'A wheel with a twisted rope moulding around a low domed boss.',
  pyramid: 'A broad, flat-topped cap whose facets narrow to a single point.',
  lobed5: 'Five lobes in a row under a thick curved bar, the middle one the longest.',
};
export const GREAT_ENDS: Partial<Record<GuardTerminal, string>> = {
  hooked: 'The tips sweep round toward the blade, drawn out thin.',
  quatrefoil: 'Four equal loops form an open quatrefoil at the end of each arm.',
};
// The falchions' own crosses and the Messer's tooled grip, where they differ from the shared profiles.
export const FALCHION_NOTES = {
  conyers: { note: 'A straight bar that deepens toward the ends, where the tips turn down toward the blade.' },
  pierced: { note: 'A nearly straight bar with broad ends, each pierced with a small cross.' },
  messer: { name: 'Straight cross', note: 'A straight, faceted bar that broadens a little toward its square ends.' },
  scales: { note: 'Leather over the wooden scales, tooled with a feather pattern along the whole grip.' },
};
export const GRIPS: Variant<GripMaterial>[] = [
  { id: 'wood', name: 'Wood', years: [700, 1600], note: 'Two halves of wood around the tang, planed and oiled; the grain shows.' },
  { id: 'leather', name: 'Leather', years: [700, 1600], note: 'Leather over a wooden core, wound on as a strip or sewn as one skin. It darkens with handling.' },
  { id: 'cord', name: 'Cord', years: [1100, 1600], note: 'Tight turns of cord over the core: a ridged, sure grip.' },
  { id: 'wire', name: 'Wire', era: '12th–16th c.', years: [1150, 1600], note: 'Twisted wire wound in tight turns, in the same metal as the fittings.' },
];
export const STEELS: Variant<SteelFinish>[] = [
  { id: 'satin', name: 'Satin', years: [700, 1600], note: 'A hand-ground finish: the strokes of the stone still show.' },
  { id: 'polished', name: 'Polished', years: [700, 1600], note: 'Mirror-bright: a lord’s sword.' },
  { id: 'patternWelded', name: 'Pattern-welded', years: [500, 1100], note: 'Twisted rods forge-welded into the core, lightly etched so the pattern shows grey on grey.' },
];
export const FITTINGS: { id: HardwareTone; name: string; swatch: string }[] = [
  { id: 'darkIron', name: 'Dark iron', swatch: 'radial-gradient(circle at 35% 30%, #8a857e, #3c3b38 60%, #1d1c1a)' },
  { id: 'steel', name: 'Steel', swatch: 'radial-gradient(circle at 35% 30%, #f2f4f6, #aeb2b1 55%, #5f6262)' },
  { id: 'bronze', name: 'Bronze', swatch: 'radial-gradient(circle at 35% 30%, #e7b47a, #9b6a35 55%, #4a2f16)' },
  { id: 'gilt', name: 'Gilt', swatch: 'radial-gradient(circle at 35% 30%, #fff1b8, #d9b866 50%, #7a5a1e)' },
  { id: 'brass', name: 'Brass', swatch: 'radial-gradient(circle at 35% 30%, #f6dfa4, #b8925a 55%, #5e4524)' },
];
// The sword's age is continuous; these are the named stops on the way (a slider in the Finish station).
export const AGE_STOPS: { id: SwordCondition; name: string; at: number; note: string }[] = [
  { id: 'pristine', name: 'From the forge', at: 0, note: 'Fresh from the grinder: crisp grind lines and a bright edge bevel.' },
  { id: 'used', name: 'Carried', at: 1 / 3, note: 'Carried and cared for: a freshly honed edge, fine scratches, leather darkened by the hand.' },
  { id: 'battleWorn', name: 'Heirloom', at: 2 / 3, note: 'Polished by generations: softened edges, small nicks, dark patina in the fuller.' },
  { id: 'ancient', name: 'Excavated', at: 1, note: 'Dug from the ground: pitted, rusted in patches, the grip rotted to its core.' },
];
/** The named stop nearest to an age, or the two it lies between. */
export function ageLabel(raw: number): { stop: (typeof AGE_STOPS)[number]; between?: [string, string] } {
  const age = Math.max(0, Math.min(1, raw));
  const stop = AGE_STOPS.reduce((a, b) => (Math.abs(b.at - age) < Math.abs(a.at - age) ? b : a));
  if (Math.abs(stop.at - age) < 0.04) return { stop };
  const i = AGE_STOPS.findIndex((s) => s.at > age);
  return { stop, between: [AGE_STOPS[i - 1].name, AGE_STOPS[i].name] };
}
// Historical dyes for leather and cord; "natural" keeps the archetype's own colour. Spread apart in lightness and
// hue (at least ΔE 18 between any two), so each still reads as its own colour on an aged grip.
// `formOnly`: a Form's own colour, offered on that Form alone.
export const DYES: { id: string; name: string; color: string | null; formOnly?: true }[] = [
  { id: 'natural', name: 'Natural', color: null },
  { id: 'oxblood', name: 'Oxblood', color: '#6b1e19' },
  { id: 'darkRed', name: 'Dark red', color: '#351310', formOnly: true },
  // `darkRed1` and `darkGreen1` are the shades first released: only a sword whose link carries one shows it.
  { id: 'darkRed1', name: 'Dark red', color: '#561813', formOnly: true },
  { id: 'black', name: 'Black', color: '#1f1b18' },
  { id: 'darkBrown', name: 'Dark brown', color: '#2b211c', formOnly: true },
  { id: 'tan', name: 'Tan', color: '#8c6a45' },
  { id: 'deepTan', name: 'Deep tan', color: '#80603c', formOnly: true },
  { id: 'umber', name: 'Umber', color: '#5a3c20' },
  { id: 'bottle', name: 'Bottle green', color: '#22442b' },
  { id: 'darkGreen', name: 'Dark green', color: '#1a251d', formOnly: true },
  { id: 'darkGreen1', name: 'Dark green', color: '#233528', formOnly: true },
];
// A dye this close to the type's own colour (CIELAB ΔE76 of the swatches) would look the same on the grip: not offered.
const DYE_MIN_DE = 17;
/** CIELAB (D65) of an sRGB hex colour. */
function hexLab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16), lin = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const r = lin((n >> 16) & 255), g = lin((n >> 8) & 255), b = lin(n & 255);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/**
 * A dye's swatch as a lit chip of leather, like the Fittings swatches: under the forge light the grip reads lighter
 * than its dye and a little greyed by its sheen (sampled on Forge captures: about +45 on each sRGB channel where it
 * faces the light), darker where it turns away.
 */
export function dyeSwatch(hex: string): string {
  const n = parseInt(hex.slice(1), 16), ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const at = (add: number, mul: number) => `#${ch.map((c) => Math.max(0, Math.min(255, Math.round(c * mul + add))).toString(16).padStart(2, '0')).join('')}`;
  return `radial-gradient(circle at 35% 30%, ${at(62, 1.1)}, ${at(34, 1.05)} 55%, ${at(0, 0.7)})`;
}
export const colourDistance = (a: string, b: string) => { const p = hexLab(a), q = hexLab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
/**
 * The dyes offered on a type whose own (natural) grip colour is `natural`: those that would look like it, or like the
 * Form's own colour, are left out. The one now on the grip is always there, and so is the Form's colour, unless an
 * earlier link brought a dye that looks like it: that dye then stands in its place.
 */
export function dyesFor(natural: string, form?: string, current?: string) {
  const worn = DYES.find((d) => d.color && d.color === current?.toLowerCase())?.color;
  const own = form && worn && colourDistance(worn, form) < DYE_MIN_DE ? worn : form;
  return DYES.filter((d) => !d.color || d.color === own || d.color === worn
    || !d.formOnly && colourDistance(d.color, natural) >= DYE_MIN_DE && (!own || colourDistance(d.color, own) >= DYE_MIN_DE));
}
if (import.meta.env.DEV) {
  for (const a of DYES) for (const b of DYES) if (a.color && b.color && a !== b && !a.formOnly && !b.formOnly && colourDistance(a.color, b.color) < 18) console.error(`forge: dyes ${a.id} and ${b.id} are too alike`);
}

// ── Archetype eras (shown in the type tooltips) ──────────────────────────────
export const ARCHETYPE_ERA: Record<ArchetypeKey, string> = {
  armingSword: '12th–14th centuries', longsword: '14th–16th centuries', bastardSword: '14th–16th centuries',
  vikingSword: '8th–11th centuries', falchion: '13th–16th centuries', estoc: '14th–16th centuries', greatsword: '15th–16th centuries',
};

// ── History & use: opening paragraph and how each type was fought ───────
export const ACCOUNT: Record<ArchetypeKey, { title: string; lead: string; fighting: string }> = {
  vikingSword: {
    title: 'The Viking sword',
    lead: 'Between the eighth and eleventh centuries a sword was the most valuable weapon a Norse warrior could own. It was often an heirloom, and sometimes it had a name of its own. Many blades were forged in the Frankish Rhineland and traded north, where the hilts were fitted, so a Frankish blade might wear a Scandinavian pommel.',
    fighting: 'Used in one hand, with a round wooden shield in the other. Fighters favoured strong cuts. The short guard only kept the hand from sliding onto the edge; the shield did the defending.',
  },
  armingSword: {
    title: 'The arming sword',
    lead: 'The knightly sword of the high Middle Ages: a straight, double-edged blade with a cruciform hilt. Men-at-arms wore it at the hip from the twelfth to the fourteenth century.',
    fighting: 'Used in one hand, usually with a shield or buckler. It is balanced to cut and to thrust.',
  },
  longsword: {
    title: 'The longsword',
    lead: 'A sword with a grip long enough for two hands. It served on late medieval battlefields and fills the fencing books of the German and Italian masters.',
    fighting: 'Held in both hands. The masters taught its cuts, thrusts and binds as one system, built on a set of guards.',
  },
  bastardSword: {
    title: 'The bastard sword',
    lead: 'Also called the hand-and-a-half sword. The grip leaves room for a second hand, so it works with one hand on horseback or with two on foot.',
    fighting: 'One hand in the saddle; both hands once the rider was down and fighting on foot.',
  },
  falchion: {
    title: 'The falchion',
    lead: 'A single-edged, broad-bladed sword of the thirteenth to sixteenth centuries, related to the cleaver as much as to the knightly sword. Its back runs nearly straight; the edge swells toward a clipped point.',
    fighting: 'A chopping weapon. The weight sits toward the point, and the cuts land heavy.',
  },
  estoc: {
    title: 'The estoc',
    lead: 'A long, rigid blade with a stiff, narrow point, made to find the gaps in plate armour.',
    fighting: 'A thrusting weapon. Fighters often kept one hand on the grip and the other on the blade to drive the point hard and true.',
  },
  greatsword: {
    title: 'The greatsword',
    lead: 'The largest swords of the late Middle Ages and the Renaissance, carried by specialist soldiers in front of the pike block.',
    fighting: 'Swung in wide, two-handed blows. The parrying lugs above the guard let the wielder shorten his hold by taking the blade itself.',
  },
};
