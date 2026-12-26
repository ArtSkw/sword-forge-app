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

export const silverWire = ({ archetype, finish }: SwordConfig) =>
  archetype === 'armingSword' && finish.hardwareTone === 'gilt' && finish.gripMaterial === 'wire' && !finish.legacyGoldWire;

export const BAR_HALF = { normanBar: .0067, imperialBar: .00535, cross: GUARD_DEFS.longBar.secY };
export const CAP_HALF = { normanCap: .0193, imperialCap: .02225 };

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
