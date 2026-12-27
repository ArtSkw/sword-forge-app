import type { SwordConfig } from '../store/configStore';

// Bearing heights at the blade, independent of how far the ends turn down.
export const VIKING_HALF = { vikingKent: .0092, vikingGicelin: .00505, vikingCurved: .0085, vikingLong: .00612 };

export const vikingFiles = {
  vikingKent: 'viking-kent', vikingGicelin: 'viking-gicelin', vikingCurved: 'viking-curved', vikingLong: 'viking-long',
  vikingThree: 'viking-three', vikingDisc: 'viking-disc', vikingWheel: 'viking-wheel', vikingOrnate: 'viking-ornate',
  vikingPear: 'viking-pear', vikingStopper: 'viking-stopper', vikingTail: 'viking-tail', vikingNut: 'viking-nut',
};

export function vikingGuard({ archetype, form, guard }: SwordConfig) {
  if (archetype !== 'vikingSword' || guard.mm || (guard.terminal && guard.terminal !== 'plain')) return;
  const { style, cm } = guard;
  if (style === 'vikingBar' && form === 'jarlThree' && (!cm || cm === 10.5)) return 'vikingKent';
  if (style === 'vikingCurved' && (!cm || cm === 11.2)) return 'vikingCurved';
  if (style === 'longBar') return cm === 16.5 || cm === 14.2 ? 'vikingGicelin' : !cm || cm === 19 ? 'vikingLong' : undefined;
}

// The pyramid and the five lobes are shared with the other types.
const caps = {
  lobed3: 'vikingThree', disc: 'vikingDisc', wheel: 'vikingWheel', ornate: 'vikingOrnate', writhen: 'vikingPear',
  scentStopper: 'vikingStopper', fishtail: 'vikingTail', brazilNut: 'vikingNut', pyramid: undefined, lobed5: undefined,
} as const;
export const vikingCap = ({ archetype, pommel }: Pick<SwordConfig, 'archetype' | 'pommel'>) =>
  archetype === 'vikingSword' ? caps[pommel.style] : undefined;
