import type { SwordConfig } from '../store/configStore';

// Bearing heights at the blade, independent of how far the ends turn down.
export const VIKING_HALF = { vikingKent: .0092, vikingGicelin: .00505, vikingCurved: .0085, vikingLong: .00612 };

export const vikingFiles = {
  vikingKent: 'viking-kent', vikingGicelin: 'viking-gicelin', vikingCurved: 'viking-curved', vikingLong: 'viking-long',
  vikingThree: 'viking-three', vikingDisc: 'viking-disc', vikingWheel: 'viking-wheel', vikingOrnate: 'viking-ornate',
  vikingFrankish: 'viking-frankish', vikingLobes: 'viking-lobes',
};

export function vikingGuard({ archetype, form, guard }: SwordConfig) {
  if (archetype !== 'vikingSword' || guard.mm || guard.rings || guard.ecusson || (guard.terminal && guard.terminal !== 'plain')) return;
  const { style, cm } = guard;
  if (style === 'vikingBar') {
    if (form === 'jarlThree' && (!cm || cm === 10.5)) return 'vikingKent';
    if (!cm || cm === 10.5 || cm === 10.6) return 'bar';
  }
  if (style === 'vikingCurved' && (!cm || cm === 11.2)) return 'vikingCurved';
  if (style === 'longBar') {
    if (form === 'gicelin' && (cm === 16.5 || cm === 14.2)) return 'vikingGicelin';
    if (!cm || cm === 19) return 'vikingLong';
  }
}

export function vikingEnd({ archetype, guard: { terminal } }: SwordConfig) {
  if (archetype === 'vikingSword' && terminal && terminal !== 'plain') return terminal === 'quatrefoil' ? 'knob' : terminal;
}

// The plain disc, the short straight bar and the type H cap are common stock.
// Both five-lobed heads use the Wallace die. The Kent leaves belong to their own hilt.
// The free three lobes hang from a level bar: its silver is laid square to it.
const caps = {
  lobed3: 'vikingLobes', disc: 'vikingDisc', wheel: 'vikingWheel', ornate: 'vikingOrnate', writhen: 'longSpiral',
  scentStopper: 'stopperCap', fishtail: 'tail', brazilNut: 'nutCap', pyramid: 'pyramid', lobed5: 'vikingFrankish',
} as const;
export function vikingCap({ archetype, form, pommel: { style } }: SwordConfig) {
  if (archetype !== 'vikingSword') return;
  if (form === 'jarlThree' && style === 'lobed3') return 'vikingThree';
  return caps[style];
}

/** The northern castings and drawn bronze wire share the pale alloy of A456. */
export const paleBronze = ({ archetype, finish }: SwordConfig) =>
  archetype === 'vikingSword' && finish.hardwareTone === 'bronze';

export function vikingBinding({ archetype, grip, finish }: SwordConfig) {
  if (archetype === 'vikingSword' && finish.gripMaterial === 'leather' && grip.length === 'short'
      && !grip.cm && (!grip.shape || grip.shape === 'straight')) return 'binding';
}
