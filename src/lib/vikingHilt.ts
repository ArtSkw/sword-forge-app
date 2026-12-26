import type { SwordConfig } from '../store/configStore';

// Bearing heights at the blade, independent of how far the ends turn down.
export const VIKING_HALF = { kent: .0092, gicelin: .00505, curved: .0085, long: .00612 };

export function vikingGuard({ archetype, form, guard }: SwordConfig) {
  if (archetype !== 'vikingSword' || guard.mm || (guard.terminal && guard.terminal !== 'plain')) return;
  const { style, cm } = guard;
  if (style === 'vikingBar' && form === 'jarlThree' && (!cm || cm === 10.5)) return 'kent';
  if (style === 'vikingCurved' && (!cm || cm === 11.2)) return 'curved';
  if (style === 'longBar') return cm === 16.5 || cm === 14.2 ? 'gicelin' : !cm || cm === 19 ? 'long' : undefined;
}

export function vikingCap({ archetype, pommel: { style } }: SwordConfig) {
  if (archetype !== 'vikingSword') return;
  if (style === 'wheel') return 'northernWheel';
  if (style === 'writhen') return 'pear';
  if (style !== 'lobed5' && style !== 'pyramid') return style;
}
