import type { SwordConfig } from '../store/configStore';
import { hiltSpec } from './hilt';

const bars = {
  plain: 'barPlain', knob: 'barKnob', finial: 'barFinial', flared: 'barFlared', hooked: 'barHooked', quatrefoil: 'barLeaf',
} as const;

const caps = {
  wheel: 'raisedWheel', ornate: 'ornateWheel', scentStopper: 'stopper', brazilNut: 'nut', fishtail: 'tail',
  writhen: 'twist', pyramid: 'peak', lobed3: 'three', lobed5: 'five',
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
