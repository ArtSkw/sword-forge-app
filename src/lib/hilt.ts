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

/** Whether the long cross, once chosen, is the modelled one. The Arming Sword's modelled cross has the Whittlesea Mere length: other lengths and ends keep the built one. */
export const wearsModelledLongBar = (config: Pick<SwordConfig, 'archetype' | 'guard'>) =>
  config.archetype === 'armingSword' && config.guard.cm === 18.5 && (config.guard.terminal ?? defaultTerminal('armingSword', 'longBar')) === 'plain';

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
