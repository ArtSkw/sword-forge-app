import type { SwordConfig } from '../store/configStore';
import { currentForm, sameHilt } from './forms';
import { hiltSpec } from './hilt';
import { DEFAULT_GRIP_SHAPE } from '../presets/forge';
import { SWORD_TYPES } from '../presets/swordTypes';

// Distance from the grip bearing to the peen, and from the bearing to the centre
// of the disc. The French wheel includes the small cuff below its face.
export const BASTARD_CAP = {
  nutCap: { height: .027, centre: .0135 },
  tail: { height: .0434, centre: .0216 },
  threeCap: { height: .055, centre: .0275 },
  estocDisc: { height: .05636, centre: .02936 },
  ornateCap: { height: .06129, centre: .03009 },
  estocPyramid: { height: .049, centre: .0245 },
  fiveCap: { height: .041, centre: .0205 },
  stopperCap: { height: .066, centre: .033 },
  longSpiral: { height: .052, centre: .026 },
  estocWheel: { height: .05636, centre: .02936 },
  bluedCap: { height: .0747, centre: .03735 },
  raisedCap: { height: .0665, centre: .0305 },
  hookedCap: { height: .0625, centre: .031 },
};
export type LateBar = 'longBar' | 'bluedCross' | 'raisedCross' | 'hookedCross';
export const BASTARD_SPAN = { bluedCross: .248, raisedCross: .254, hookedCross: .229 };
export const barHeight = (bar: LateBar, broad: boolean) => bar === 'bluedCross' ? .0062 : bar === 'raisedCross' ? .0075 : bar === 'hookedCross' ? .0074 : broad ? .0116 : .0076;
export const BASTARD_BINDING = { bluedGrip: .228, hookedGrip: .136 };

const originals = {
  swiss: { bar: 'quillons', cap: 'writhen', wrap: 'waist' },
  blued: { bar: 'bluedCross', cap: 'bluedCap', wrap: 'bluedGrip' },
  raisedWheel: { bar: 'raisedCross', cap: 'raisedCap', wrap: 'raisedCord' },
  hookedCross: { bar: 'hookedCross', cap: 'hookedCap', wrap: 'hookedGrip' },
} as const;

const plainCaps = {
  brazilNut: 'nutCap', fishtail: 'tail', lobed3: 'threeCap', disc: 'estocDisc',
  ornate: 'ornateCap', pyramid: 'estocPyramid', lobed5: 'fiveCap', scentStopper: 'stopperCap',
  wheel: 'estocWheel', writhen: 'longSpiral',
} as const;

// Geometry follows each fitting's own controls. An unnamed sword uses
// the plain stock even when all its dimensions happen to match a Form.
export function bastardParts(config: SwordConfig) {
  if (config.archetype !== 'bastardSword') return {};
  const { guard, pommel, grip, finish, archetype } = config;
  const form = currentForm(config);
  const own = form && form.id === config.form ? originals[form.id as keyof typeof originals] : undefined;
  const bar = own && form && !guard.mm && guard.cm === form.guardCm && guard.style === form.guard && sameHilt(config, form)
    ? own.bar : undefined;
  const cap = own && form && pommel.style === form.pommel ? own.cap : undefined;
  const wrap = own && form && finish.gripMaterial === form.grip && grip.cm === form.gripCm
    && grip.length === (form.gripLength ?? SWORD_TYPES[archetype].defaults.grip.length)
    && (!grip.shape || grip.shape === DEFAULT_GRIP_SHAPE[archetype]) ? own.wrap : undefined;
  return {
    whole: bar && cap && wrap ? config.form : undefined,
    bar: bar ?? (guard.mm ? undefined : 'longBar'),
    stock: !bar && !guard.mm ? hiltSpec(config).terminal : undefined,
    cap: cap ?? plainCaps[pommel.style],
    wrap,
  } as const;
}
