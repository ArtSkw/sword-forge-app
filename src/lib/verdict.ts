import type { SwordConfig } from '../store/configStore';
import { currentForm, matchesForm, periodNote } from './forms';
import { swordPhysics } from './physics';
import { hiltSpec } from './hilt';
import { ECUSSON_YEARS, GRIPS, GUARDS, MESSER_CAPS, POMMELS, RING_CHOICES, STEELS, TERMINALS, ageLabel } from '../presets/forge';

// Master Gustav's appraisal for the Armory Card: evaluates period coherence, handling balance,
// wear, and notable craft details in the voice of the forge.

export type SmithVerdict = {
  stamp: string;
  /** Full 2-sentence note */
  note: string;
  /** Concise single-line smith's note for the Armory Card */
  shortNote: string;
  offPeriodCount: number;
};

export function smithVerdict(config: SwordConfig): SmithVerdict {
  const form = currentForm(config);
  const ph = swordPhysics(config);
  const h = hiltSpec(config);
  const ownH = form ? hiltSpec({ archetype: config.archetype, guard: { style: form.guard, terminal: form.terminal, ecusson: form.ecusson, rings: form.rings } }) : null;

  let off = 0;
  if (form) {
    const check = (part: { id: string; years?: [number, number] } | undefined, own: string) => {
      if (part && periodNote(part, form, own)) off++;
    };
    check(GUARDS.find((g) => g.id === config.guard.style), form.guard);
    if (config.grip.hilt === 'messer') {
      check(MESSER_CAPS.find((m) => m.id === (config.grip.cap ?? 'beak')), form.cap ?? 'beak');
    } else {
      check(POMMELS.find((p) => p.id === config.pommel.style), form.pommel);
    }
    check(GRIPS.find((g) => g.id === config.finish.gripMaterial), form.grip);
    check(STEELS.find((s) => s.id === config.finish.steelFinish), form.steel);
    if (ownH) {
      check(TERMINALS.find((t) => t.id === h.terminal), ownH.terminal);
      if (h.ecusson && periodNote({ id: 'true', years: ECUSSON_YEARS }, form, String(ownH.ecusson))) off++;
      const ring = RING_CHOICES[h.rings];
      if (h.rings && ring && periodNote({ id: String(ring.id), years: ring.years }, form, String(ownH.rings))) off++;
    }
  }

  const faithful = !!form && matchesForm(config, form);
  const age = config.finish.age;
  const ageName = ageLabel(age).stop.name;

  // Pick a concise stamp worthy of a museum / workshop plate.
  let stamp = 'Custom Forging';
  if (age >= 0.8) stamp = 'Relic of the Earth';
  else if (faithful) stamp = 'True to the Source';
  else if (off === 0) stamp = 'True to the Period';
  else if (off >= 3) stamp = 'Cross-Century Hybrid';
  else stamp = 'Free Commission';

  // Build a crisp, authentic 2-sentence appraisal.
  const craftNote = config.blade.flame
    ? 'A flamberge edge meant to draw every eye on the field.'
    : config.guard.wire
      ? 'Silver and copper wire set tight into iron — slow work at the bench, built to outlast its owner.'
      : config.pommel.enamel
        ? 'Champlevé enamel laid into the pommel face marks a blade carried by a man of rank.'
        : config.finish.steelFinish === 'patternWelded'
          ? 'Twisted rods welded into the core show the smith’s patience along every inch of steel.'
          : config.finish.hardwareTone === 'gilt'
            ? 'Gilded fittings turn a fighting blade into an emblem of office.'
            : '';

  const balanceLine = ph.balanceCm < 11
    ? `Quick and lively at ${ph.massKg.toFixed(2)} kg, with its point of balance close to the hand.`
    : ph.balanceCm < 15
      ? `Well poised at ${ph.massKg.toFixed(2)} kg — steady in the bind and clean in recovery.`
      : `Forward-weighted at ${ph.massKg.toFixed(2)} kg, built to put authority behind every cut.`;

  let periodLine: string;
  if (age >= 0.8) {
    periodLine = `Weathered to an ${ageName.toLowerCase()} state, yet the geometry of its line still speaks clearly.`;
  } else if (faithful && form) {
    periodLine = `Faithful to ${form.name} (${form.era}), forged without departing from its surviving form.`;
  } else if (off === 0 && form) {
    periodLine = `Every fitting belongs to the age of ${form.name} (${form.era}), reworked to your hand.`;
  } else if (off === 1) {
    periodLine = 'A smith’s liberty — one fitting borrows from another century, yet sits naturally on the hilt.';
  } else {
    periodLine = `A bold commission blending ${off} forms across centuries, answering to your eye rather than one guild book.`;
  }

  // Concise single-line appraisal tailored to the sword's handling and signature craft.
  const shortCraft = config.blade.flame
    ? 'Flamberge steel — forged to command every eye on the field.'
    : config.guard.wire
      ? 'Silver and copper wire laid tight in iron, built to outlast its owner.'
      : config.pommel.enamel
        ? 'Enamelled pommel — the mark of a blade carried by rank.'
        : config.finish.steelFinish === 'patternWelded'
          ? 'Pattern-welded core — patient forge work down every inch of steel.'
          : config.finish.hardwareTone === 'gilt'
            ? 'Gilded fittings — a fighting blade dressed for high office.'
            : age >= 0.8
              ? 'Weathered by centuries, its fighting geometry still unmistakable.'
              : off >= 2
                ? `Blends ${off} eras by your eye — bold, personal, unapologetic.`
                : ph.balanceCm < 11
                  ? 'Lively and quick in the hand, built for swift recovery.'
                  : ph.balanceCm < 15
                    ? 'Well poised in the bind and clean through every cut.'
                    : 'Forward-weighted steel — built to put authority behind the blow.';

  return {
    stamp,
    note: [periodLine, craftNote || balanceLine].join(' '),
    shortNote: shortCraft,
    offPeriodCount: off,
  };
}
