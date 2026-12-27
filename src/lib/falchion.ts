import type { SwordConfig } from '../store/configStore';
import { hiltSpec } from './hilt';

export const falchionFiles = {
  raisedWheel: 'falchion-wheel', ornateWheel: 'falchion-ornate', stopper: 'falchion-stopper',
  falchionNut: 'falchion-nut', falchionTail: 'falchion-tail', falchionTwist: 'falchion-twist', peak: 'falchion-peak',
  falchionThree: 'falchion-three', falchionFive: 'falchion-five', wire: 'falchion-wire', cord: 'falchion-cord',
  conyers: 'falchion-conyers', arms: 'falchion-arms', ash: 'falchion-ash',
  pierced: 'falchion-pierced', beasts: 'falchion-beasts', hide: 'falchion-hide',
  messer: 'falchion-messer', scales: 'falchion-scales', tang: 'falchion-tang', nagel: 'falchion-nagel',
  beak: 'falchion-beak', cylinder: 'falchion-cylinder', stud: 'falchion-stud',
  barPlain: 'falchion-bar-plain', barKnob: 'falchion-bar-knob', barFlared: 'falchion-bar-flared',
  barFinial: 'falchion-bar-finial', barHooked: 'falchion-bar-hooked', barLeaf: 'falchion-bar-quatrefoil',
};

const bars = {
  plain: 'barPlain', knob: 'barKnob', finial: 'barFinial', flared: 'barFlared', hooked: 'barHooked', quatrefoil: 'barLeaf',
} as const;

const caps = {
  wheel: 'raisedWheel', ornate: 'ornateWheel', scentStopper: 'stopper', brazilNut: 'falchionNut', fishtail: 'falchionTail',
  writhen: 'falchionTwist', pyramid: 'peak', lobed3: 'falchionThree', lobed5: 'falchionFive',
} as const;

export function falchionParts(c: SwordConfig) {
  if (c.archetype !== 'falchion') return {};
  const { terminal, rings, ecusson } = hiltSpec(c);
  const { style, cm, mm } = c.guard;
  const knife = c.grip.hilt === 'messer';
  const cross = rings || ecusson ? undefined
    : style === 'longBar' && terminal === 'hooked' && cm === 16.8 && mm?.high[0] === 19 ? 'conyers'
    : style === 'longBar' && terminal === 'plain' && !mm && (!cm || cm === 19) ? 'pierced'
    : style === 'roundCross' && terminal === 'plain' && !cm && !mm ? 'messer'
    : ['arched', 'curvedDown', 'longBar', 'roundCross'].includes(style) ? bars[terminal] : undefined;
  const disc = knife ? undefined : c.pommel.style === 'disc' ? (c.form === 'thorpe' ? 'beasts' : 'arms') : caps[c.pommel.style];
  const handle = knife ? 'scales' : c.finish.gripMaterial === 'wood' ? 'ash' : c.finish.gripMaterial === 'leather' ? 'hide' : c.finish.gripMaterial;
  return { cross, disc, handle, knife } as const;
}

/** Half the height of the wheels and the knife's cap that are measured on their own originals. */
export function falchionCap(c: SwordConfig) {
  const { disc, knife } = falchionParts(c);
  return knife ? .014 : disc === 'arms' ? .022 : disc === 'beasts' ? .0255 : undefined;
}
