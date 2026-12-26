import type { SwordConfig } from '../store/configStore';
import { currentForm, matchesForm } from './forms';

// Distance from the grip bearing to the peen, and from the bearing to the centre
// of the disc. The French wheel includes the small cuff below its face.
export const BASTARD_CAP = {
  nutCap: { height: .027, centre: .0135 },
  tailCap: { height: .044, centre: .0216 },
  threeCap: { height: .055, centre: .0275 },
  longDisc: { height: .054, centre: .027 },
  ornateCap: { height: .05849, centre: .02729 },
  pyramidCap: { height: .049, centre: .0245 },
  fiveCap: { height: .041, centre: .0205 },
  stopperCap: { height: .066, centre: .033 },
  longSpiral: { height: .052, centre: .026 },
  longWheel: { height: .054, centre: .027 },
  bluedCap: { height: .0747, centre: .03735 },
  raisedCap: { height: .0665, centre: .0305 },
  hookedCap: { height: .0625, centre: .031 },
};
export type LateBar = 'longBar' | 'bluedCross' | 'raisedCross' | 'hookedCross';
export const BASTARD_SPAN = { bluedCross: .248, raisedCross: .254, hookedCross: .229 };
export const barHeight = (bar: LateBar) => bar === 'bluedCross' ? .0062 : bar === 'raisedCross' ? .0075 : bar === 'hookedCross' ? .0074 : .0076;
export const BASTARD_BINDING = { bluedGrip: .228, hookedGrip: .136 };

// A saved starting point survives every edit. Only an intact Form wears
// its museum fittings. The age and optional engraving can vary on that set.
export function bastardForm(config: SwordConfig) {
  if (config.archetype !== 'bastardSword' || !config.form || config.guard.mm) return;
  const form = currentForm(config);
  if (form && form.id === config.form && matchesForm(config, form)
    && (!config.guard.cm || config.guard.cm === form.guardCm)
    && (!config.grip.cm || config.grip.cm === form.gripCm)) return form.id;
}

const plainCaps = {
  brazilNut: 'nutCap', fishtail: 'tailCap', lobed3: 'threeCap', disc: 'longDisc',
  ornate: 'ornateCap', pyramid: 'pyramidCap', lobed5: 'fiveCap', scentStopper: 'stopperCap',
  wheel: 'longWheel', writhen: 'longSpiral',
} as const;

export function bastardCap(config: SwordConfig) {
  if (config.archetype !== 'bastardSword') return;
  switch (bastardForm(config)) {
    case 'swiss': return;
    case 'blued': return 'bluedCap';
    case 'raisedWheel': return 'raisedCap';
    case 'hookedCross': return 'hookedCap';
    default: return plainCaps[config.pommel.style];
  }
}

export function bastardCross(config: SwordConfig): LateBar | undefined {
  if (config.archetype !== 'bastardSword' || config.guard.mm) return;
  switch (bastardForm(config)) {
    case 'swiss': return;
    case 'blued': return 'bluedCross';
    case 'raisedWheel': return 'raisedCross';
    case 'hookedCross': return 'hookedCross';
    default: return 'longBar';
  }
}

export function bastardBinding(config: SwordConfig) {
  if (config.archetype !== 'bastardSword' || config.finish.gripMaterial !== 'leather') return;
  switch (bastardForm(config)) {
    case 'swiss': return;
    case 'blued': return 'bluedGrip';
    case 'hookedCross': return 'hookedGrip';
  }
}
