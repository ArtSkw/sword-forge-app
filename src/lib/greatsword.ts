import type { GripShape, GuardStyle, GuardTerminal, PommelStyle, SwordConfig } from '../store/configStore';
import { currentForm, keepsGuard, keepsGrip } from './forms';
import { BASTARD_CAP, plainCaps } from './bastardHilt';
import { POMMEL_HALF_HEIGHTS, POMMEL_SCALE } from '../presets/pommelProfiles';
import { hiltSpec } from './hilt';

const seats = { toledoBar: .005, gothicBar: .0095, englishBar: .009 };
export const greatFiles = {
  toledoBar: 'great-toledo-cross', toledoCap: 'great-toledo-pommel', toledoHide: 'great-toledo-grip', bow: 'great-bow',
  gothicBar: 'great-gothic-cross', gothicCap: 'great-gothic-pommel', gothicCord: 'great-gothic-grip',
  englishBar: 'great-english-cross', englishCap: 'great-english-pommel', englishHide: 'great-english-grip',
  greatDisc: 'great-disc', greatWheel: 'great-wheel', greatOrnate: 'great-ornate', greatSpiral: 'great-spiral',
  plainCord: 'great-cord-grip',
  cover: 'great-cover-grip',
  plainBar: 'great-plain', flaredBar: 'great-flared', hookedBar: 'great-hooked', knobBar: 'great-knob',
  finialBar: 'great-finial', quatrefoilBar: 'great-quatrefoil', piercing: 'great-piercing',
};

export function greatSeat(part: GreatBar, style: GuardStyle) {
  if (part === 'toledoBar' || part === 'gothicBar' || part === 'englishBar') return seats[part];
  return style === 'flatBroad' ? .014 : style === 'scottish' ? .0116 : style === 'longQuillons' ? .0102 : .0095;
}
/** A Form's own cross, as opposed to one drawn for a free choice. */
export const isFormBar = (part: GreatBar) => part in seats;
export const GREAT_CAP = { toledoCap: .03, gothicCap: .059, englishCap: .0435 };
export const greatCaps = {
  ...plainCaps, disc: 'greatDisc', wheel: 'greatWheel', ornate: 'greatOrnate', writhen: 'greatSpiral',
} as const satisfies Record<PommelStyle, string>;
export const GREAT_GRIP = { toledoHide: .38, gothicCord: .225, englishHide: .257, plainCord: .225 };
export type GreatBar = keyof typeof seats | `${GuardTerminal}Bar` | GuardTerminal;
export type GreatCap = keyof typeof GREAT_CAP | typeof greatCaps[keyof typeof greatCaps];
export type GreatGrip = keyof typeof GREAT_GRIP;

const originals = {
  montante: { bar: 'toledoBar', cap: 'toledoCap', hide: 'toledoHide' },
  gothic: { bar: 'gothicBar', cap: 'gothicCap', hide: 'gothicCord' },
  earlyTwoHander: { bar: 'englishBar', cap: 'englishCap', hide: 'englishHide' },
} as const;

/** From the grip's bearing to the middle of the pommel shown (m). */
export function greatCapHalf(cap: GreatCap, style: PommelStyle) {
  return cap in GREAT_CAP ? GREAT_CAP[cap as keyof typeof GREAT_CAP]
    : POMMEL_SCALE.greatsword! * (cap === 'stopperCap' ? BASTARD_CAP.stopperCap.centre : POMMEL_HALF_HEIGHTS[style]);
}

export function bindingShape(hide: GreatGrip): GripShape {
  return hide === 'toledoHide' ? 'twoStage' : hide === 'englishHide' ? 'swell' : 'straight';
}

export function greatParts(config: SwordConfig) {
  if (config.archetype !== 'greatsword') return;
  const { guard, pommel, finish } = config;
  const form = currentForm(config);
  const own = form && form.id === config.form ? originals[form.id as keyof typeof originals] : undefined;
  const { terminal, rings } = hiltSpec(config);
  const bar: GreatBar = own && form && keepsGuard(config, form) ? own.bar
    : guard.style === 'scottish' || terminal === 'quatrefoil' ? `${terminal}Bar` : terminal;
  const cap: GreatCap = own && form && pommel.style === form.pommel ? own.cap : greatCaps[pommel.style];
  const hide: GreatGrip | undefined = own && form && keepsGrip(config, form, bindingShape(own.hide))
    ? own.hide : finish.gripMaterial === 'cord' ? 'plainCord' : undefined;
  const cover = (config.blade.ricasso ?? (config.blade.profile === 'zweihander' ? 'leather' : 'bare')) === 'leather';
  return { bar, cap, hide, cover, bow: !!rings, foil: terminal === 'quatrefoil' };
}
