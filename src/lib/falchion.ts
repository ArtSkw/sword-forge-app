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

/** A Form's own cross or pommel, as opposed to one chosen in its place. */
export const isFormCross = (cross: string | undefined): cross is 'conyers' | 'pierced' | 'messer' => cross === 'conyers' || cross === 'pierced' || cross === 'messer';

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
  // Both the knob and the four-leaf punch need a single closed end.
  const end = hiltSpec(c).terminal;
  const cross = own && form && keepsGuard(c, form)
    ? own.cross : end === 'quatrefoil' ? 'knob' : end;
  const disc = knife ? undefined : own?.disc && pommel.style === form?.pommel ? own.disc : falchionCaps[pommel.style];
  const handle = own && form && grip.hilt === form.hilt && keepsGrip(c, form, DEFAULT_GRIP_SHAPE.falchion)
    ? own.handle : undefined;
  return { cross, disc, handle, knife } as const;
}

/**
 * A Form's engraving and enamel belong to its own cross and pommel. A part chosen in their place arrives plain, and they
 * come back with the Form's part. What the user set differs from the Form's own, so it stays.
 */
export function carryEngraving(before: SwordConfig, after: SwordConfig): SwordConfig {
  const form = currentForm(after);
  if (after.archetype !== 'falchion' || !form || form.id !== after.form) return after;
  let { guard, pommel } = after;
  const bar = keepsGuard(after, form), disc = pommel.style === form.pommel;
  if (bar !== keepsGuard(before, form)) {
    if (bar) guard = { ...guard, engraved: guard.engraved || form.engravedGuard };
    else if (!!guard.engraved === !!form.engravedGuard) guard = { ...guard, engraved: undefined };
  }
  if (disc !== (before.pommel.style === form.pommel)) {
    const face = { engraved: !!form.enamel || form.engravedPommel, enamel: form.enamel };
    if (disc) pommel = pommel.engraved ? pommel : { ...pommel, ...face };
    else if (!!pommel.engraved === !!face.engraved && pommel.enamel === face.enamel) pommel = { ...pommel, engraved: undefined, enamel: undefined };
  }
  return { ...after, guard, pommel };
}

export type FalchionDisc = NonNullable<ReturnType<typeof falchionParts>['disc']>;

export function falchionCap(c: SwordConfig) {
  const { disc, knife } = falchionParts(c);
  return knife ? .014 : disc === 'arms' ? .022 : disc === 'beasts' ? .0255
    : disc && disc !== 'falchionTwist' ? BASTARD_CAP[disc].height / 2 : undefined;
}
