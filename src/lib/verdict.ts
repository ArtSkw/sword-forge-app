import type { SwordConfig } from '../store/configStore';
import { currentForm, matchesForm, periodNote } from './forms';
import { hiltSpec } from './hilt';
import { POMMEL_FORM } from '../presets/pommelProfiles';
import { ECUSSON_YEARS, GRIPS, GUARDS, inlayOffered, MESSER_CAPS, POMMELS, RING_CHOICES, STEELS, TERMINALS } from '../presets/forge';

// Master Gustav's word on the sword, for the Armory Card. One voice: a working smith, first person, dry, concrete,
// short. He says what he did.

export type SmithVerdict = {
  /** The Armory Card's one line: the craft if the sword has one, otherwise how it stands to its period */
  card: string;
};

export function smithVerdict(config: SwordConfig): SmithVerdict {
  const form = currentForm(config);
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
  const earthFound = config.finish.age >= 0.8;

  const wire = inlayOffered(config) && config.guard.wire;
  const enamel = config.pommel.enamel && (config.archetype !== 'vikingSword'
    || (config.pommel.engraved && POMMEL_FORM[config.pommel.style].axis === 'z'));
  const cord = config.pommel.style === 'pyramid' || config.pommel.style === 'lobed5';
  const inlay = cord ? 'Silver and copper wire, hammered in cold.'
    : wire === 'lozenge' ? 'Silver wire burnished around dark lozenges.' : 'Silver wire hammered into the iron.';

  const card = earthFound
    ? 'Out of the ground, and the line still holds.'
    : config.blade.flame
      ? 'A waved edge, because you asked.'
      : wire
        ? inlay
        : enamel
          ? 'Champlevé on the pommel. Meant to be seen.'
          : config.finish.steelFinish === 'patternWelded'
            ? 'Twisted rods, welded and ground back.'
            : config.finish.hardwareTone === 'gilt'
              ? 'Fire-gilt fittings. A sword for the hall.'
              : faithful
                ? 'Made as the original was made.'
                : !form
                  ? 'Made to your order.'
                  : off === 0
                    ? 'Every fitting of its own time.'
                    : off === 1
                      ? 'One fitting from another century. I let it stand.'
                      : 'Fittings of several ages. I rather like it.';

  // An earth-found sword speaks of the ground first; otherwise the craft, when there is one, outranks the period.
  return { card };
}
