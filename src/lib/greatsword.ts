import type { GripShape, GuardStyle, GuardTerminal, PommelStyle, SwordConfig } from '../store/configStore';
import { hiltSpec } from './hilt';

const seats = { toledoBar: .005, gothicBar: .0095, englishBar: .009 };
export const greatFiles = {
  toledoBar: 'great-toledo-cross', toledoCap: 'great-toledo-pommel', toledoHide: 'great-toledo-grip', bow: 'great-bow',
  gothicBar: 'great-gothic-cross', gothicCap: 'great-gothic-pommel', gothicCord: 'great-gothic-grip',
  englishBar: 'great-english-cross', englishCap: 'great-english-pommel', englishHide: 'great-english-grip',
  greatDisc: 'great-disc', greatWheel: 'great-wheel', greatOrnate: 'great-ornate', greatSpiral: 'great-spiral',
  greatNut: 'great-nut', greatPyramid: 'great-pyramid', greatThree: 'great-three', greatFive: 'great-five',
  cover: 'great-cover-grip',
  plainBar: 'great-plain', flaredBar: 'great-flared', hookedBar: 'great-hooked', knobBar: 'great-knob',
  finialBar: 'great-finial', quatrefoilBar: 'great-quatrefoil', piercing: 'great-piercing',
};

export function greatSeat(part: GreatBar, style: GuardStyle) {
  if (part === 'toledoBar' || part === 'gothicBar' || part === 'englishBar') return seats[part];
  return style === 'flatBroad' ? .0101 : style === 'scottish' ? .0116 : style === 'longQuillons' ? .0073 : .0095;
}
export const GREAT_CAP = { toledoCap: .03, gothicCap: .059, englishCap: .0435 };
const alternatives = {
  disc: 'greatDisc', wheel: 'greatWheel', ornate: 'greatOrnate', writhen: 'greatSpiral',
  brazilNut: 'greatNut', pyramid: 'greatPyramid', lobed3: 'greatThree', lobed5: 'greatFive',
} as const satisfies Record<Exclude<PommelStyle, 'fishtail' | 'scentStopper'>, keyof typeof greatFiles>;
export const GREAT_GRIP = { toledoHide: .38, gothicCord: .225, englishHide: .257 };
export type GreatBar = keyof typeof seats | `${GuardTerminal}Bar`;
export type GreatCap = keyof typeof GREAT_CAP | typeof alternatives[keyof typeof alternatives];
export type GreatGrip = keyof typeof GREAT_GRIP;

export function bindingShape(hide: GreatGrip): GripShape {
  return hide === 'gothicCord' ? 'straight' : hide === 'englishHide' ? 'swell' : 'twoStage';
}

export function greatShape(config: SwordConfig) {
  const hide = greatParts(config)?.hide;
  return hide && bindingShape(hide);
}

// Two fifteenth-century swords share the round cross and fish-tail choices.
export function greatParts(config: SwordConfig) {
  if (config.archetype !== 'greatsword') return;
  const { guard, pommel, form, finish } = config;
  const english = form === 'earlyTwoHander';
  const { terminal, rings } = hiltSpec(config);
  const bar: GreatBar = terminal === 'knob' && guard.style === 'longQuillons' ? 'toledoBar'
    : terminal === 'knob' && guard.style === 'roundCross' ? english ? 'englishBar' : 'gothicBar'
    : `${terminal}Bar`;
  const cap: GreatCap = pommel.style === 'scentStopper' ? 'toledoCap'
    : pommel.style === 'fishtail' ? english ? 'englishCap' : 'gothicCap' : alternatives[pommel.style];
  const hide: GreatGrip | undefined = finish.gripMaterial === 'leather' ? english ? 'englishHide' : 'toledoHide'
    : finish.gripMaterial === 'cord' ? 'gothicCord' : undefined;
  const cover = (config.blade.ricasso ?? (config.blade.profile === 'zweihander' ? 'leather' : 'bare')) === 'leather';
  return { bar, cap, hide, cover, bow: !!rings, foil: terminal === 'quatrefoil' };
}
