import type { ReactNode } from 'react';
import { useConfigStore, type GripMaterial, type GuardStyle, type PommelStyle, type SwordConfig } from '../../store/configStore';
import { naturalGripColor } from '../../presets/materialRecipes';
import { SWORD_TYPES } from '../../presets/swordTypes';
import { ageLabel, DEFAULT_GRIP_SHAPE, ENAMEL_NOTE, INLAYS, inlayOffered, HILT_NOTE, FALCHION_NOTES, GREAT_ENDS, GREAT_NOTES, MESSER_CAPS, dyesFor, dyeSwatch, GRIP_SHAPES, GRIP_SHAPE_OFFERED, ECUSSON_NOTE, ECUSSON_YEARS, RING_CHOICES, TERMINALS, EDGE_CHOICES, FITTINGS, GRIPS, GUARDS, POMMELS, RICASSO_CHOICES, SECTIONS, SECTION_CHOICES, STEELS, type StationId } from '../../presets/forge';
import { greatShape, currentForm, woodIsHorn, currentProfile, keepsGuard, overlaps, periodNote, profileBlade, profilesOf, type PeriodNote } from '../../lib/forms';
import { bladeSpec, profileSpec } from '../../lib/bladeSpec';
import { POMMEL_FORM } from '../../presets/pommelProfiles';
import { GUARDS_BY_TYPE } from '../../presets/guardShapes';
import { greatParts, isFormBar } from '../../lib/greatsword';
import { falchionParts, isFormCross } from '../../lib/falchion';
import { HILT_OPTIONS, defaultTerminal, hiltSpec, wearsModelledLongBar } from '../../lib/hilt';
import { estocParts } from '../../lib/estoc';
import { vikingGuard } from '../../lib/vikingHilt';
import { PartArt } from './PartArt';
import { offersPatternWelded } from '../../presets/finishCharacter';
import { CONYERS_CROSS_NOTE, ENGRAVED_FACE_NOTE, FALCHION_FACES, GUARD_ENGRAVINGS } from '../../presets/engravings';

// The choices offered at each station, as one model shared by the chooser, the inspector and the keyboard.

// `off` explains why a part sits outside the Form's age (shown as a badge on its card).
export type Choice = { id: string; name: string; era?: string; period: boolean; off: PeriodNote | null; selected: boolean; note: string; anchor?: string; anchorUrl?: string; art: ReactNode; apply: () => void };
export type OptionRow = { label: string; kind: 'dots' | 'chips' | 'list' | 'age'; value?: number; set?: (v: number) => void; items: { id: string; name: string; swatch?: string; selected: boolean; off?: PeriodNote | null; apply: () => void }[] };
export type StationChoices = { cards: Choice[]; rows: OptionRow[]; note: string };

/** The cross a falchion's guard card stands for. A style not worn yet is shown as it would arrive. */
function falchionCross(config: SwordConfig, style: GuardStyle) {
  const form = currentForm(config);
  const guard = style === config.guard.style ? config.guard : { ...config.guard, style, mm: style === form?.guard ? form.guardMm : undefined };
  return falchionParts({ ...config, guard }).cross;
}

/** A part of the falchion in its own words, where it differs from the shared profile. */
function falchionWords(config: SwordConfig, station: StationId, id: string): { name?: string; note: string } | undefined {
  if (config.archetype !== 'falchion') return;
  if (station === 'grip') return falchionParts({ ...config, finish: { ...config.finish, gripMaterial: id as GripMaterial } }).handle === 'scales' ? FALCHION_NOTES.scales : undefined;
  if (station !== 'guard') return;
  const style = id as GuardStyle, cross = falchionCross(config, style), end = hiltSpec({ ...config, guard: { ...config.guard, style } }).terminal;
  if (isFormCross(cross)) return FALCHION_NOTES[cross];
  // Its knobs are only one of the ends the round bar can have.
  if (style === 'roundCross' && end !== 'knob') return { note: GREAT_NOTES.roundCross! };
}

// Two Viking Forms have a cross of their own; the disc is thicker than on the later swords.
const vikingWords = (config: SwordConfig, station: StationId, id: string) => {
  if (config.archetype !== 'vikingSword') return;
  const { guard, form } = config;
  if (station === 'pommel' && id === 'disc') return { note: 'A thick disc with a broad bevel around each face. The tang is hammered shut at the rim.' };
  if (station === 'pommel' && id === 'lobed5') return { note: 'Five rounded lobes, tallest in the middle, over a short, square-ish upper guard: the Frankish hilt.' };
  if (station === 'guard' && id === 'longBar' && form === 'gicelin' && (guard.style !== 'longBar' || vikingGuard(config) === 'vikingGicelin'))
    return { note: 'A slim iron cross with rounded ends that turn slightly towards the point.' };
  if (station === 'guard' && id === 'vikingBar' && form === 'jarlThree' && !guard.engraved && !(inlayOffered(config) && guard.wire))
    return { note: 'A broad straight bar engraved with a running stem, after the leaves on the three-lobed pommel.' };
};
/** A part in its own words, where a type differs from the shared profile. */
export const partWords = (config: SwordConfig, station: StationId, id: string): { name?: string; note: string } | undefined =>
  greatWords(config, station, id) ?? falchionWords(config, station, id) ?? vikingWords(config, station, id)
  ?? (station === 'grip' && id === 'wood' && woodIsHorn(config) ? { name: 'Horn', note: 'Two scales of black horn around the tang, shaped and polished; fine lines run along them.' } : undefined);

function greatWords(config: SwordConfig, station: StationId, id: string): { name?: string; note: string } | undefined {
  if (config.archetype !== 'greatsword') return;
  if (station === 'pommel') {
    const cap = greatParts({ ...config, pommel: { ...config.pommel, style: id as PommelStyle } })!.cap;
    if (cap === 'toledoCap') return { name: 'Fluted pear', note: 'Eight shallow facets rise from the narrow neck to a domed crown.' };
    if (cap === 'gothicCap') return { name: 'Gothic pear', note: 'Two cheeks meet along a ridge that runs down the long neck.' };
    if (cap === 'englishCap') return { name: 'Faceted pear', note: 'A broad flat face, sloping shoulders and a gently rounded crown.' };
  } else if (station === 'guard') {
    const bar = greatParts({ ...config, guard: { ...config.guard, style: id as GuardStyle } })!.bar;
    if (bar === 'toledoBar') return { note: 'A long straight cross with small drop-shaped ends, after the Toledo montante.' };
    if (isFormBar(bar)) return;
  } else return;
  const note = GREAT_NOTES[id as GuardStyle | PommelStyle];
  return note ? { note } : undefined;
}

export function useStationChoices(station: StationId | null): StationChoices | null {
  const config = useConfigStore((s) => s.config);
  const update = useConfigStore((s) => s.update);
  if (!station) return null;
  const arch = config.archetype, preset = SWORD_TYPES[arch];
  // "Own age" = in use during the current Form's years; everything else sits under Other ages.
  const form = currentForm(config), years = form?.years ?? [0, 3000] as [number, number];
  const hersirInlay = inlayOffered(config) && config.guard.wire === 'stripes';
  const ofAge = (y?: [number, number]) => overlaps(y, years);
  const off = (part: { id: string; years?: [number, number] }, own?: string) => (form && own ? periodNote(part, form, own) : null);
  // A Form's own part always counts as of its age (the badge agrees: it never marks one).
  const ofForm = (part: { id: string; years?: [number, number] }, own?: string) => part.id === own || ofAge(part.years);
  let cards: Choice[] = [];
  const rows: OptionRow[] = [];
  let extraNote = '';

  if (station === 'blade') {
    const profiles = profilesOf(config);
    cards = profiles.map((p) => ({ id: p.id, name: p.name, era: p.era, period: true, off: null, selected: (config.blade.profile ?? profiles[0].id) === p.id, note: p.note,
      art: <PartArt name={`blade-${arch}-${p.id}`} bleed />, apply: () => update('blade', profileBlade(p)) }));
    // Options on top of the profile. A choice equal to the profile's own is stored as "not changed",
    // so the Form still reads as itself.
    const spec = bladeSpec(config), profile = currentProfile(config), own = profile ? profileSpec(arch, profile) : spec;
    const offered = SECTION_CHOICES[arch];
    // The profile's own section is always offered, so it can be chosen back (Type XX is a lens).
    const sections = offered && (offered.includes(own.section) ? offered : [own.section, ...offered]);
    if (sections) {
      rows.push({ label: 'Section', kind: sections.length > 2 ? 'list' : 'chips', items: sections.map((id) => ({ id, name: SECTIONS.find((x) => x.id === id)?.name ?? id, selected: spec.section === id,
        apply: () => update('blade', { section: id === own.section ? undefined : id }) })) });
      extraNote = SECTIONS.find((x) => x.id === spec.section)?.note ?? '';
    }
    if (arch === 'greatsword') {
      const cover = spec.ricasso?.cover ?? 'none', ownCover = own.ricasso?.cover ?? 'none';
      rows.push({ label: 'Ricasso', kind: 'chips', items: RICASSO_CHOICES.map((r) => ({ id: r.id, name: r.name, selected: cover === r.id,
        apply: () => update('blade', { ricasso: r.id === ownCover ? undefined : r.id }) })) });
      rows.push({ label: 'Edge', kind: 'chips', items: EDGE_CHOICES.map((e) => ({ id: e.id, name: e.name, selected: (spec.flame ? 'flame' : 'straight') === e.id,
        apply: () => update('blade', { flame: e.id === 'flame' ? true : undefined }) })) });
      extraNote = [extraNote, cover !== ownCover ? RICASSO_CHOICES.find((r) => r.id === cover)?.note : '', spec.flame ? EDGE_CHOICES[1].note : ''].filter(Boolean).join(' ');
    }
  }
  // Engraving: one motif of the type's own period on each arm of the guard (presets/engravings.ts).
  const engraving = (part: 'guard' | 'pommel', on: boolean) =>
    rows.push({ label: 'Engraving', kind: 'chips', items: [false, true].map((v) => ({ id: v ? 'engraved' : 'plain', name: v ? 'Engraved' : 'Plain', selected: on === v, apply: () => update(part, { engraved: v || undefined }) })) });
  if (station === 'guard') {
    const opts = HILT_OPTIONS[arch], h = hiltSpec(config), base = defaultTerminal(arch, config.guard.style);
    // The Form's own ends, écusson and rings never carry a period badge.
    const own = form ? hiltSpec({ archetype: arch, guard: { style: form.guard, terminal: form.terminal, ecusson: form.ecusson, rings: form.rings } }) : null;
    if (opts.terminals) {
      rows.push({ label: 'Ends', kind: 'chips', items: TERMINALS.map((t) => ({ id: t.id, name: t.name, selected: h.terminal === t.id, off: off(t, own?.terminal),
        apply: () => update('guard', { terminal: t.id === base ? undefined : t.id }) })) });
      // The Saddle's own cross curls its two tips opposite ways, unlike the hooked bar of a free choice.
      // The two-hander's own notes leave the ends to this line, except on a Form's own cross.
      const great = greatParts(config), apart = great && !isFormBar(great.bar) && base !== 'plain';
      if (h.terminal !== base || apart) extraNote = estocParts(config).bar === 'hooks' ? 'The tips curl in opposite directions, one toward the rider and one away.'
        : TERMINALS.find((t) => t.id === h.terminal)?.note ?? '';
      if (great) extraNote = GREAT_ENDS[h.terminal] ?? extraNote;
      if (isFormCross(falchionParts(config).cross)) extraNote = '';   // its own note tells the ends
    }
    if (opts.ecusson) {
      rows.push({ label: 'Écusson', kind: 'chips', items: [false, true].map((v) => ({ id: String(v), name: v ? 'Leaf' : 'None', selected: h.ecusson === v, off: v ? off({ id: 'true', years: ECUSSON_YEARS }, String(own?.ecusson)) : null, apply: () => update('guard', { ecusson: v || undefined }) })) });
      if (h.ecusson) extraNote = `${extraNote} ${ECUSSON_NOTE}`.trim();
    }
    if (opts.rings) {
      rows.push({ label: 'Side rings', kind: 'chips', items: RING_CHOICES.map((r) => ({ id: String(r.id), name: r.name, selected: h.rings === r.id, off: off({ id: String(r.id), years: r.years }, String(own?.rings)), apply: () => update('guard', { rings: r.id || undefined }) })) });
      if (h.rings) extraNote = `${extraNote} ${RING_CHOICES[h.rings].note}`.trim();
    }
    // Wire inlay: on iron fittings only (with brass, bronze or gilt the row hides and the choice rests).
    const inlay = inlayOffered(config) ? INLAYS.find((w) => w.id === (config.guard.wire ?? 'none')) : undefined;
    if (inlay) {
      rows.push({ label: 'Inlay', kind: 'chips', items: INLAYS.map((w) => ({ id: w.id, name: w.name, selected: inlay.id === w.id, apply: () => update('guard', { wire: w.id === 'none' ? undefined : w.id }) })) });
      if (inlay.note) extraNote = `${extraNote} ${inlay.note}`.trim();
    }
    // An inlaid Viking guard is decorated by its inlay: no engraving row (a choice made before rests until the inlay goes).
    const engraved = !inlay || inlay.id === 'none' ? !!config.guard.engraved : null;
    if (engraved !== null) engraving('guard', engraved);
    const motif = engraved ? GUARD_ENGRAVINGS[arch] : null;
    if (motif) extraNote = `${extraNote} ${falchionParts(config).cross === 'conyers' ? CONYERS_CROSS_NOTE : motif.note}`.trim();
    const guardArt = (style: typeof config.guard.style) => {
      if (arch === 'greatsword' && form?.guard === style && isFormBar(greatParts({ ...config, guard: { ...config.guard, style } })!.bar)) {
        return `guard-greatsword-${form.id}`;
      }
      if (arch === 'falchion' && form && isFormCross(falchionCross(config, style))) return `guard-falchion-${form.id}`;
      if (arch === 'vikingSword' && form?.guard === style && form.id === config.form) {
        // A switch back restores the Form's span. An older Gicelin can still wear the stock long bar.
        const guard = config.guard.style === style ? config.guard : { ...config.guard, style, cm: form.guardCm, mm: form.guardMm };
        const ownFinish = form.id === 'hersirH' ? hersirInlay : form.id !== 'frankishFive' || config.finish.hardwareTone === form.fittings;
        if (ownFinish && keepsGuard({ ...config, guard }, form)) return `guard-vikingSword-${form.id}`;
      }
      return `guard-${arch}-${style}${arch === 'armingSword' && style === 'longBar' && wearsModelledLongBar(config, style) !== 'cross' ? '-plain' : ''}`;
    };
    // A measured section belongs to the form's own cross: another style drops it, the form's style brings it back.
    cards = GUARDS.filter((g) => GUARDS_BY_TYPE[arch].includes(g.id)).sort((a, b) => GUARDS_BY_TYPE[arch].indexOf(a.id) - GUARDS_BY_TYPE[arch].indexOf(b.id)).map((g) => ({ ...g, period: ofForm(g, form?.guard), off: off(g, form?.guard), selected: config.guard.style === g.id, art: <PartArt name={guardArt(g.id)} bleed />, apply: () => update('guard', { style: g.id, mm: g.id === form?.guard ? form.guardMm : undefined }) }));
    // With an inlay or an engraving chosen, the inspector's "After …" names its own source, as its note does.
    const source = motif?.anchor ? motif : inlay?.anchor ? inlay : null;
    if (source) cards = cards.map((c) => (c.selected ? { ...c, anchor: source.anchor, anchorUrl: source.anchorUrl } : c));
  }
  if (station === 'pommel' && config.grip.hilt === 'messer') {
    // A Messer has a cap over the grip's end instead of a pommel.
    const own = form?.cap ?? 'beak', cur = config.grip.cap ?? 'beak';
    cards = MESSER_CAPS.map((m) => ({ ...m, period: m.id === own || ofAge(m.years), off: form ? periodNote(m, form, own) : null, selected: cur === m.id,
      art: <PartArt name={`cap-${m.id}`} bleed />, apply: () => update('grip', { cap: m.id === 'beak' ? undefined : m.id }) }));
  } else if (station === 'pommel') {
    if (POMMEL_FORM[config.pommel.style].axis === 'z') {
      // The face: plain, engraved, or engraved with its cuts filled with enamel.
      const p = config.pommel, cur = !p.engraved ? 'plain' : p.enamel ?? 'engraved';
      rows.push({ label: 'Face', kind: 'chips', items: ([['plain', 'Plain'], ['engraved', 'Engraved'], ['azure', 'Blue enamel'], ['gules', 'Red enamel']] as const).map(([id, name]) => ({ id, name, selected: cur === id,
        apply: () => update('pommel', { engraved: id === 'plain' ? undefined : true, enamel: id === 'azure' || id === 'gules' ? id : undefined }) })) });
      const { disc } = falchionParts(config), own = disc === 'arms' || disc === 'beasts' ? FALCHION_FACES[disc] : undefined;
      if (p.engraved) extraNote = own ? own[p.enamel ? 'enamel' : 'engraved'] : p.enamel ? ENAMEL_NOTE : ENGRAVED_FACE_NOTE;
    }
    const pommelArt = (style: typeof config.pommel.style) => {
      if (arch === 'greatsword') return `pommel-greatsword-${form && form.id === config.form && form.pommel === style ? form.id : style}`;
      if (arch === 'falchion') {
        const { disc } = falchionParts({ ...config, pommel: { ...config.pommel, style } });
        return `pommel-falchion-${form && (disc === 'arms' || disc === 'beasts') ? form.id : style}`;
      }
      if (arch === 'armingSword') return style === 'wheel' ? 'pommel-wheel' : `pommel-armingSword-${style}`;
      if (arch === 'vikingSword' && form?.pommel === style && form.id === config.form) {
        // The Kent crown has its own die. The other three share their shape with a plain steel choice.
        const own = form.id === 'hersirH' ? hersirInlay : form.id === 'jarlThree' || config.finish.hardwareTone === form.fittings;
        if (own) return `pommel-vikingSword-${form.id}`;
      }
      return `pommel-${arch}-${style}`;
    };
    cards = POMMELS.map((g) => ({ ...g, period: ofForm(g, form?.pommel), off: off(g, form?.pommel), selected: config.pommel.style === g.id, art: <PartArt name={pommelArt(g.id)} />, apply: () => update('pommel', { style: g.id }) }));
  }
  if (station === 'grip') {
    // A Messer's grip is wooden scales, bare or leather-covered.
    const gripArt = (material: typeof config.finish.gripMaterial) => {
      if (material === 'wood' && woodIsHorn(config)) return 'grip-longsword-milanese';
      // These Forms have a grip colour of their own, unlike the type's picture of the material.
      if (form && material === form.grip && ['whittlesea', 'italianGothic', 'gothicStiff', 'earlyTwoHander'].includes(form.id)) return `grip-${arch}-${form.id}`;
      if (arch === 'armingSword') return material === 'leather' ? 'grip-leather' : `grip-armingSword-${material}`;
      if (arch === 'falchion') {
        // The Messer's tooled leather, the Thorpe's ribbed hide and the bare scales of a knife hilt look unlike the type's own wraps.
        const { handle, knife } = falchionParts({ ...config, finish: { ...config.finish, gripMaterial: material } });
        return `grip-falchion-${form && (handle === 'scales' || handle === 'hide') ? form.id : knife && material === 'wood' ? 'scales' : material}`;
      }
      return `grip-${arch}-${material}`;
    };
    cards = GRIPS.filter((g) => config.grip.hilt !== 'messer' || g.id === 'wood' || g.id === 'leather').map((g) => ({ ...g, period: ofForm(g, form?.grip), off: off(g, form?.grip), selected: config.finish.gripMaterial === g.id, art: <PartArt name={gripArt(g.id)} bleed />, apply: () => update('finish', { gripMaterial: g.id }) }));
    // Falchion: a sword hilt or the Messer's knife hilt.
    if (arch === 'falchion') {
      const knife = config.grip.hilt === 'messer';
      rows.push({ label: 'Hilt', kind: 'chips', items: [false, true].map((v) => ({ id: v ? 'messer' : 'sword', name: v ? 'Knife (Messer)' : 'Sword', selected: knife === v,
        apply: () => update('grip', { hilt: v ? 'messer' : undefined, cap: v ? form?.cap : undefined }) })) });
      if (knife) extraNote = HILT_NOTE[config.finish.gripMaterial === 'wood' || config.finish.gripMaterial === 'leather' ? config.finish.gripMaterial : 'bound'];
    }
    if (GRIP_SHAPE_OFFERED.includes(arch) && config.grip.hilt !== 'messer') {
      const own = greatShape(config) ?? DEFAULT_GRIP_SHAPE[arch], cur = config.grip.shape ?? own;
      rows.push({ label: 'Shape', kind: 'chips', items: GRIP_SHAPES.map((g) => ({ id: g.id, name: g.name, selected: cur === g.id, apply: () => update('grip', { shape: g.id === own ? undefined : g.id }) })) });
      extraNote = greatShape(config) === 'straight' && cur === 'straight'
        ? 'The core tapers towards the pommel. A plait secures each end.'
        : GRIP_SHAPES.find((g) => g.id === cur)?.note ?? '';
    }
    const { gripMaterial, gripColor } = config.finish;
    if (gripMaterial === 'leather' || gripMaterial === 'cord') {
      const natural = naturalGripColor(arch, gripMaterial);
      rows.push({ label: 'Dye', kind: 'dots', items: dyesFor(natural, form?.gripColor, gripColor).map((d) => {
        const color = d.color ?? preset.defaults.finish.gripColor;
        return { id: d.id, name: d.name, swatch: dyeSwatch(d.color ?? natural),
          selected: color.toLowerCase() === gripColor.toLowerCase(), apply: () => update('finish', { gripColor: color }) };
      }) });
    }
  }
  if (station === 'finish') {
    // Pattern-welded only where it belongs (Viking; arming sword with the "earlier" badge its Form's years give it).
    cards = STEELS.filter((s) => s.id !== 'patternWelded' || offersPatternWelded(arch)).map((s) => ({ ...s, period: ofForm(s, form?.steel), off: off(s, form?.steel), selected: config.finish.steelFinish === s.id, art: <PartArt name={`steel-${s.id}`} bleed />, apply: () => update('finish', { steelFinish: s.id }) }));
    rows.push({ label: 'Fittings', kind: 'dots', items: FITTINGS.map((f) => ({ id: f.id, name: f.name, swatch: f.swatch, selected: config.finish.hardwareTone === f.id, apply: () => update('finish', { hardwareTone: f.id }) })) });
    rows.push({ label: 'Age', kind: 'age', value: config.finish.age, set: (v: number) => update('finish', { age: v }), items: [] });
  }
  if (arch === 'armingSword') {
    for (const card of cards) {
      if (station === 'guard' && card.id === 'vikingBar') card.note = 'A short, stout bar, nearly square in section with softened corners.';
      if (station === 'grip' && card.id === 'wire') card.note = 'Twisted wire wound in tight turns: silver on gilt fittings, otherwise in their metal.';
    }
  }
  if (arch === 'bastardSword') {
    // These parts differ from the shared profiles on the other swords, and belong to the Forms that own them.
    const own = form?.id === config.form ? form : undefined;
    for (const card of cards) {
      if (station === 'blade' && card.id === 'fullered' && form?.id === 'swiss') {
        card.note = 'Nearly parallel edges sweep into a rounded point. A narrow fuller fades just past the middle.';
      }
      if (station === 'guard' && card.id === 'roundCross' && own?.id === 'swiss'
          && (config.guard.terminal ?? defaultTerminal(arch, 'roundCross')) === 'knob'
          && !config.guard.cm && !config.guard.mm && !config.guard.rings && !config.guard.ecusson) {
        card.name = 'Swiss cross';
        card.note = 'A flat-sided cross with diagonal cuts between the collars and a turned finial at each end.';
      }
      if (station === 'pommel' && card.id === 'writhen' && own?.id === 'swiss') {
        card.note = 'Six rounded ribs twist from a narrow neck to a small flat button.';
      }
      if (station === 'grip' && card.id === 'leather' && own?.grip === 'leather' && (config.grip.shape ?? DEFAULT_GRIP_SHAPE[arch]) === 'waisted') {
        card.note = 'A single skin over wood, joined along the back and polished by the hand.';
      }
    }
  }
  for (const card of cards) Object.assign(card, partWords(config, station, card.id));
  const sel = cards.find((c) => c.selected);
  const note = station === 'finish' ? `${sel?.note ?? ''} ${ageLabel(config.finish.age).stop.note}`.trim() : `${sel?.note ?? ''} ${extraNote}`.trim();
  return { cards, rows, note };
}
