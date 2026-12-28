import type { GripShape, SwordConfig } from '../store/configStore';
import { SWORD_TYPES } from '../presets/swordTypes';
import { hiltSpec } from './hilt';
import { vikingGuard } from './vikingHilt';
import { BLADE_PROFILES, FORMS } from '../presets/catalogue';
import { colourDistance, DEFAULT_GRIP_SHAPE, DYES, dyesFor, GRIPS, GUARDS, POMMELS, STEELS, type BladeProfile, type Form } from '../presets/forge';

// Forms are named starting points per sword type. A Form sets the blade profile and the hilt parts;
// the user may then change any part. Period harmony compares a chosen part's years with the Form's.

export const formsOf = (config: SwordConfig): Form[] => FORMS[config.archetype] ?? [];
export const profilesOf = (config: SwordConfig): BladeProfile[] => BLADE_PROFILES[config.archetype] ?? [];

/** The Form the sword started from (falls back to the type's first Form). */
export function currentForm(config: SwordConfig): Form | undefined {
  const forms = formsOf(config);
  return forms.find((f) => f.id === config.form) ?? forms[0];
}

export function currentProfile(config: SwordConfig): BladeProfile | undefined {
  const profiles = profilesOf(config);
  return profiles.find((p) => p.id === config.blade.profile) ?? profiles[0];
}

/** The blade fields a profile sets (its own section and ricasso; the user's choices start fresh). */
export const profileBlade = (p: BladeProfile): Partial<SwordConfig['blade']> => ({
  length: p.length, width: p.width, fuller: p.fuller, profile: p.id, shape: p.shape,
  section: undefined, ricasso: undefined, flame: undefined, legacySize: undefined,
});

/** The config a Form produces on this sword type (age is kept: it is the sword's history, not its form). */
export function applyForm(config: SwordConfig, form: Form): SwordConfig {
  const preset = SWORD_TYPES[config.archetype];
  const profile = profilesOf(config).find((p) => p.id === form.blade);
  return {
    ...config,
    form: form.id,
    blade: { ...config.blade, ...(profile ? profileBlade(profile) : {}) },
    guard: { ...config.guard, style: form.guard, ...(config.archetype === 'falchion' && { engraved: form.engravedGuard }), terminal: form.terminal, ecusson: form.ecusson, rings: form.rings, wire: form.wire, cm: form.guardCm, mm: form.guardMm },
    grip: {
      ...config.grip,
      ...(config.archetype === 'bastardSword' || config.archetype === 'greatsword' ? { shape: undefined } : {}),
      length: form.gripLength ?? preset.defaults.grip.length, hilt: form.hilt, cap: form.cap, cm: form.gripCm,
    },
    pommel: { ...config.pommel, style: form.pommel, enamel: form.enamel, engraved: form.enamel ? true : config.archetype === 'falchion' ? form.engravedPommel : config.pommel.engraved },
    finish: {
      age: config.finish.age,
      gripMaterial: form.grip,
      gripColor: form.gripColor ?? preset.defaults.finish.gripColor,
      steelFinish: form.steel,
      hardwareTone: form.fittings,
    },
  };
}

// Keep the implicit profile stable while changing length or restoring a binding.
export function greatShape(config: SwordConfig) {
  if (config.archetype !== 'greatsword') return;
  if (config.finish.gripMaterial === 'cord') return 'straight';
  if (config.finish.gripMaterial === 'leather') return config.form === 'earlyTwoHander' ? 'swell' : 'twoStage';
}

/** True while the grip's material and colour are still as the Form left them. */
export const gripAsMade = ({ archetype, finish }: SwordConfig, form: Form) => finish.gripMaterial === form.grip
  && finish.gripColor.toLowerCase() === (form.gripColor ?? SWORD_TYPES[archetype].defaults.finish.gripColor).toLowerCase();

/** The Milanese court sword's wood is black horn, until its grip is dyed another colour. */
export function woodIsHorn(config: SwordConfig) {
  const form = currentForm(config);
  return form?.id === 'milanese' && config.finish.gripColor.toLowerCase() === form.gripColor?.toLowerCase();
}

/** True while every part the Form sets is still as the Form left it. */
export function matchesForm(config: SwordConfig, form: Form): boolean {
  const b = config.blade;
  return (b.profile ?? profilesOf(config)[0]?.id) === form.blade && b.section === undefined && b.ricasso === undefined && !b.flame && !b.legacySize
    && config.guard.style === form.guard
    && (config.archetype !== 'falchion' || (!!config.guard.engraved === !!form.engravedGuard && (form.hilt || !!config.pommel.engraved === !!(form.enamel || form.engravedPommel))))
    && (config.archetype !== 'bastardSword' && config.archetype !== 'greatsword' && config.archetype !== 'falchion'
      || keepsGuard(config, form) && keepsGrip(config, form, greatShape(config) ?? DEFAULT_GRIP_SHAPE[config.archetype]))
    && (form.id !== 'gicelin' || vikingGuard(config) === 'vikingGicelin')
    && sameHilt(config, form) && config.guard.wire === form.wire && config.pommel.enamel === form.enamel
    && config.grip.hilt === form.hilt && (config.grip.hilt !== 'messer' || (config.grip.cap ?? 'beak') === (form.cap ?? 'beak'))
    && (config.grip.hilt === 'messer' || config.pommel.style === form.pommel)
    && gripAsMade(config, form) && !(config.finish.legacyGoldWire && form.fittings === 'gilt')
    && config.finish.steelFinish === form.steel
    && config.finish.hardwareTone === form.fittings;
}

// The guard's ends, écusson and rings match the Form's (an unset value is the guard style's own).
export function sameHilt(config: SwordConfig, form: Form) {
  const a = hiltSpec(config), b = hiltSpec({ archetype: config.archetype, guard: { style: form.guard, terminal: form.terminal, ecusson: form.ecusson, rings: form.rings } });
  return a.terminal === b.terminal && a.ecusson === b.ecusson && a.rings === b.rings;
}

// A change of finish leaves each fitting in its own seat.
export function keepsGuard(config: SwordConfig, form: Form) {
  const { guard } = config;
  const a = guard.mm, b = form.guardMm;
  const section = config.archetype !== 'falchion' ? !a : a === b || !!a && !!b
    && a.high[0] === b.high[0] && a.high[1] === b.high[1] && a.deep[0] === b.deep[0] && a.deep[1] === b.deep[1]
    && a.point === b.point && a.holdsGrip === b.holdsGrip;
  return section && guard.cm === form.guardCm && guard.style === form.guard && sameHilt(config, form);
}

export function keepsGrip(config: SwordConfig, form: Form, shape: GripShape) {
  const { grip, finish, archetype } = config;
  return finish.gripMaterial === form.grip && grip.cm === form.gripCm
    && grip.length === (form.gripLength ?? SWORD_TYPES[archetype].defaults.grip.length)
    && (!grip.shape || grip.shape === shape);
}

export const overlaps = (a: [number, number] | undefined, b: [number, number]) => !!a && a[0] <= b[1] && a[1] >= b[0];

export type PeriodNote = { title: string; body: string };

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const century = (year: number) => ordinal(Math.floor((year - 1) / 100) + 1);

// Why a part sits outside the current Form's age, for the badge on its card (null when it belongs).
// The Form's own part always belongs to it, whatever the tables say.
export function periodNote(part: { id: string; years?: [number, number] }, form: Form | undefined, own: string): PeriodNote | null {
  if (!form || part.id === own || overlaps(part.years, form.years)) return null;
  const era = form.era.endsWith('.') ? form.era : `${form.era}.`;
  // Three kinds, each one fact: when the part was in use against when this Form was made, or that it is invented.
  if (!part.years) return null;
  return part.years[0] > form.years[1]
    ? { title: 'Later than this form', body: `In use from the ${century(part.years[0])} century. ${form.name} dates to ${era}` }
    : { title: 'Earlier than this form', body: `Out of use by about ${part.years[1]}. ${form.name} dates to ${era}` };
}

// Self-check (dev only): every Form's blade exists, every Form's own parts sit in its period, and its own grip colour
// has a swatch in a row where no two dyes look alike, whichever of them is on the grip.
if (import.meta.env.DEV) {
  for (const [type, forms] of Object.entries(FORMS)) {
    // At most four Forms per type, so the list never overwhelms (author's rule).
    if (forms.length > 4) console.warn(`[forms] ${type}: ${forms.length} Forms, the limit is 4`);
    for (const form of forms) {
      if (!BLADE_PROFILES[type as keyof typeof BLADE_PROFILES]?.some((p) => p.id === form.blade)) console.warn(`[forms] ${type}/${form.id}: unknown blade "${form.blade}"`);
      const parts: [string, { years?: [number, number] } | undefined][] = [
        ['guard', GUARDS.find((g) => g.id === form.guard)], ['pommel', POMMELS.find((p) => p.id === form.pommel)],
        ['grip', GRIPS.find((g) => g.id === form.grip)], ['steel', STEELS.find((x) => x.id === form.steel)],
      ];
      for (const [name, part] of parts) if (!overlaps(part?.years, form.years)) console.warn(`[forms] ${type}/${form.id}: ${name} is outside ${form.years.join('–')}`);
      const own = form.gripColor;
      if (own) for (const worn of [own, ...DYES.flatMap((d) => (d.color && !d.formOnly ? [d.color] : []))]) {
        const row = dyesFor(SWORD_TYPES[type as keyof typeof SWORD_TYPES].defaults.finish.gripColor, own, worn).flatMap((d) => d.color ?? []);
        if (!row.includes(worn) || row.some((a, i) => row.some((b, k) => k > i && colourDistance(a, b) < 15))) console.warn(`[forms] ${type}/${form.id}: the dye row with ${worn} on the grip`, row);
      }
    }
  }
}
