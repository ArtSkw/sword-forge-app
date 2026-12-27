import type { SwordConfig } from '../store/configStore';
import { DEFAULT_GRIP_SHAPE } from '../presets/forge';
import { BASTARD_CAP, plainCaps } from './bastardHilt';
import { currentForm, keepsGrip, keepsGuard } from './forms';
import { hiltSpec } from './hilt';

export const falchionFiles = {
  falchionTwist: 'falchion-twist',
  conyers: 'falchion-conyers', arms: 'falchion-arms', ash: 'falchion-ash',
  pierced: 'falchion-pierced', beasts: 'falchion-beasts', hide: 'falchion-hide',
  messer: 'falchion-messer', scales: 'falchion-scales', tang: 'falchion-tang', nagel: 'falchion-nagel',
  beak: 'falchion-beak', cylinder: 'falchion-cylinder', stud: 'falchion-stud',
};

export const falchionCaps = { ...plainCaps, writhen: 'falchionTwist' } as const;

const originals = {
  conyers: { cross: 'conyers', disc: 'arms', handle: 'ash' },
  thorpe: { cross: 'pierced', disc: 'beasts', handle: 'hide' },
  grossesMesser: { cross: 'messer', disc: undefined, handle: 'scales' },
} as const;

export function falchionParts(c: SwordConfig) {
  if (c.archetype !== 'falchion') return {};
  const { grip, pommel } = c;
  const form = currentForm(c);
  const own = form && form.id === c.form ? originals[form.id as keyof typeof originals] : undefined;
  const knife = grip.hilt === 'messer';
  const cross = own && form && keepsGuard(c, form)
    ? own.cross : hiltSpec(c).terminal;
  const disc = knife ? undefined : own?.disc && pommel.style === form?.pommel ? own.disc : falchionCaps[pommel.style];
  const handle = own && form && grip.hilt === form.hilt && keepsGrip(c, form, DEFAULT_GRIP_SHAPE.falchion)
    ? own.handle : undefined;
  return { cross, disc, handle, knife } as const;
}

export type FalchionDisc = NonNullable<ReturnType<typeof falchionParts>['disc']>;

export function falchionCap(c: SwordConfig) {
  const { disc, knife } = falchionParts(c);
  return knife ? .014 : disc === 'arms' ? .022 : disc === 'beasts' ? .0255
    : disc && disc !== 'falchionTwist' ? BASTARD_CAP[disc].height / 2 : undefined;
}
