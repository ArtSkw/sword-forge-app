import type { ArchetypeKey, GuardStyle, GuardTerminal, SwordConfig } from '../store/configStore';
import { GUARD_DEFS } from '../presets/guardShapes';

// The guard's ends, écusson and side rings: what a guard style brings by default, and what the sword has.

/** The ends a guard style has on this sword type when nothing else is chosen. */
export function defaultTerminal(_archetype: ArchetypeKey, style: GuardStyle): GuardTerminal {
  return GUARD_DEFS[style].terminal;
}

export type HiltSpec = { terminal: GuardTerminal; ecusson: boolean; rings: 0 | 1 | 2 };

export function hiltSpec(config: Pick<SwordConfig, 'archetype' | 'guard'>): HiltSpec {
  const g = config.guard;
  return { terminal: g.terminal ?? defaultTerminal(config.archetype, g.style), ecusson: !!g.ecusson, rings: g.rings ?? 0 };
}

/** The long bar for this span and pair of ends, if the sword takes one. */
export function wearsModelledLongBar({ archetype, guard }: Pick<SwordConfig, 'archetype' | 'guard'>, style = guard.style) {
  if (style !== 'longBar' || archetype !== 'armingSword' || guard.mm || (guard.terminal ?? defaultTerminal(archetype, style)) !== 'plain') return;
  const standard = GUARD_DEFS.longBar.width * 100;
  const cm = guard.cm ?? standard;
  return cm === 18.5 ? 'cross' : cm === 13.9 ? 'normanBar' : cm === standard ? 'imperialBar' : undefined;
}

export function armingBar(config: Pick<SwordConfig, 'archetype' | 'guard'>) {
  if (config.archetype !== 'armingSword') return;
  return wearsModelledLongBar(config) ?? (config.guard.style === 'bowtie' ? 'bowBlank' : 'barBlank');
}

export function armingCap({ archetype, pommel, form }: Pick<SwordConfig, 'archetype' | 'pommel' | 'form'>) {
  if (archetype === 'armingSword' && pommel.style === 'brazilNut') return form === 'imperial' ? 'imperialCap' : 'normanCap';
}

const longCaps = {
  wheel: 'longWheel', disc: 'longDisc', ornate: 'longOrnate', scentStopper: 'longFig',
  brazilNut: 'longNut', pyramid: 'pyramid', lobed3: 'longTrefoil', lobed5: 'lobed5', writhen: 'longSpiral',
} as const;

export function fittedCap(config: SwordConfig) {
  if (config.archetype !== 'longsword') return armingCap(config);
  if (gothicHilt(config)) return;
  if (config.pommel.style === 'fishtail') return config.form === 'castillon' ? 'castillonTail' : 'milaneseTail';
  return longCaps[config.pommel.style];
}

// Keep the original pierced bar, shielded fig and binding together.
export function gothicHilt(c: SwordConfig) {
  return c.archetype === 'longsword' && (c.form ?? 'italianGothic') === 'italianGothic'
    && c.guard.style === 'flatBroad' && !c.guard.cm && !c.guard.mm && !c.guard.ecusson
    && hiltSpec(c).terminal === 'plain' && c.pommel.style === 'scentStopper'
    && c.finish.hardwareTone === 'steel' && (c.finish.gripMaterial === 'cord' || c.finish.gripMaterial === 'wire')
    && (c.grip.shape ?? 'swell') === 'swell' && !c.grip.cm;
}

export function longGrind(c: Pick<SwordConfig, 'archetype' | 'form' | 'blade'>) {
  return c.archetype === 'longsword' && c.blade.profile !== 'xx' && !((c.form ?? 'italianGothic') === 'italianGothic' && (c.blade.profile ?? 'xv') === 'xv'
    && (c.blade.section ?? 'diamond') === 'diamond' && c.blade.fuller === 'none');
}

export function longswordBar(config: SwordConfig) {
  if (config.archetype !== 'longsword' || config.guard.mm || config.guard.rings || gothicHilt(config)) return;
  const { terminal } = hiltSpec(config);
  switch (config.guard.style) {
    case 'roundCross': return terminal === 'knob' ? 'castillonBar' : terminal === 'finial' ? 'milaneseBar' : 'longBar';
    case 'longBar': return 'longBar';
    case 'curvedDown': return 'longArc';
    case 'recurved': return 'longReverse';
    case 'flatBroad': return terminal === 'plain' ? 'longBroad' : 'longBar';
  }
}

export const silverWire = ({ archetype, finish }: SwordConfig) =>
  archetype === 'armingSword' && finish.hardwareTone === 'gilt' && finish.gripMaterial === 'wire' && !finish.legacyGoldWire;

export const BAR_HALF = { normanBar: .0067, imperialBar: .00535, cross: GUARD_DEFS.longBar.secY };
export const CAP_HALF = {
  normanCap: .0193, imperialCap: .02225, castillonTail: .048, milaneseTail: .036,
  longWheel: .027, longDisc: .027, longOrnate: .027, longFig: .026, longTrefoil: .0275,
  pyramid: .0245, lobed5: .0205, longSpiral: .026, longNut: .0193,
};

/** Which of these a sword type offers in its Guard station. */
export const HILT_OPTIONS: Record<ArchetypeKey, { terminals: boolean; ecusson: boolean; rings: boolean }> = {
  armingSword: { terminals: true, ecusson: false, rings: false },
  longsword: { terminals: true, ecusson: true, rings: false },
  bastardSword: { terminals: true, ecusson: true, rings: true },
  vikingSword: { terminals: false, ecusson: false, rings: false },
  falchion: { terminals: true, ecusson: false, rings: false },
  estoc: { terminals: true, ecusson: true, rings: true },
  greatsword: { terminals: true, ecusson: true, rings: true },
};
