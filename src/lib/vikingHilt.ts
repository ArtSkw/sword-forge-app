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

// The plain disc and the short straight bar are common stock. The Kent
// leaves, the type H crown and the Frankish die belong to their own hilts.
// The free three lobes hang from a level bar: its silver is laid square to it.
const caps = {
  lobed3: 'vikingLobes', disc: 'vikingDisc', wheel: 'vikingWheel', ornate: 'vikingOrnate', writhen: 'longSpiral',
  scentStopper: 'stopperCap', fishtail: 'tail', brazilNut: 'nutCap', pyramid: 'estocPyramid', lobed5: 'lobed5',
} as const;
export function vikingCap({ archetype, form, pommel: { style } }: SwordConfig) {
  if (archetype !== 'vikingSword') return;
  if (form === 'hersirH' && style === 'pyramid') return 'pyramid';
  if (form === 'jarlThree' && style === 'lobed3') return 'vikingThree';
  if (form === 'frankishFive' && style === 'lobed5') return 'vikingFrankish';
  return caps[style];
}

/** The Frankish hilt is cast in one pale bronze. A cross or a pommel chosen later is cast in it too. */
export const paleBronze = ({ archetype, form, finish }: SwordConfig) =>
  archetype === 'vikingSword' && form === 'frankishFive' && finish.hardwareTone === 'bronze';

export function vikingBinding({ archetype, grip, finish }: SwordConfig) {
  if (archetype === 'vikingSword' && finish.gripMaterial === 'leather' && grip.length === 'short'
      && !grip.cm && (!grip.shape || grip.shape === 'straight')) return 'binding';
}
