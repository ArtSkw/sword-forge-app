import type { SwordConfig } from '../store/configStore';
import { fittedCap, CAP_HALF } from './hilt';
import { bastardParts, BASTARD_CAP } from './bastardHilt';
import { greatCapHalf, greatParts } from './greatsword';
import { falchionParts } from './falchion';
import { gripLengthM } from './hiltSize';
import { sectionArea, takesFuller } from '../presets/bladeSections';
import { bladeSpec, halfWidths } from './bladeSpec';

// Approximate mass and point of balance from the sword's parameters, for the historical account.
// A coarse physical model (steel blade with distal taper and fuller + typical fittings), not CAD.

const WIDTH_PER_HALF = 2.8 / 0.014 / 2;   // cm of real blade width per metre of model half-width (narrow = 2.8 cm)
const FULLER_CUT = { none: 0, single: 0.12, double: 0.15, decorative: 0.1 } as const;
const GUARD_G = { vikingBar: 190, vikingCurved: 190, longBar: 160, bowtie: 170, curvedDown: 150, roundCross: 165, recurved: 160, flatBroad: 190, arched: 140, longQuillons: 420, scottish: 380 } as const;
// Viking pommels include their upper guard.
const POMMEL_G = { brazilNut: 260, disc: 190, wheel: 230, scentStopper: 210, fishtail: 245, ornate: 250, pyramid: 230, lobed3: 310, lobed5: 260, writhen: 240 } as const;
const GRIP_G = { wood: 45, leather: 55, cord: 60, wire: 90 } as const;
const STEEL = 7.85; // g/cm³
// The falchions' measured blades carry more stock than the plain section reckons. The Grosses Messer weighs 3.95 kg
// whole (Kunsthistorisches Museum A 173, khm.at/en/object/372127, which lists no scabbard). The Conyers is quoted at
// about 1.3 kg on collectors' forums only. Thorpe's 904 g (Norfolk HER 9645) needs no correction.
const FALCHION_STOCK: Partial<Record<string, number>> = { cleaver: 1.55, messer: 3.7 };
// The Messer is that stout as a two-handed sword: on a one-handed grip (cm) its outline keeps the plain section.
const TWO_HANDS = 20;
// The Messer's own hilt, weighed from its models as steel and wood: the bar, the lug and a hollow cap in g, the scales
// with their leather in g per cm of grip. Its flat tang carries on the blade's stock at this share of the root's width.
const MESSER = { bar: 360, nagel: 45, cap: 110, scales: 3, tang: 0.75 };

export function swordPhysics(config: SwordConfig) {
  const spec = bladeSpec(config), L = spec.length * 100;
  const grip = gripLengthM(config) * 100;
  // Calibrated on a lens section ~0.6 cm thick at the base. Other sections scale by their real area and
  // thickness; blades past ~90 cm are thicker at the forte (two-handers run 7–9 mm).
  const fill = 0.62 * sectionArea(spec.section, spec.archetype) * (spec.halfThick / 0.005);
  const forte = 1 + Math.max(0, (L - 90) / 45);
  const fullerCut = !takesFuller(spec.section) ? 0 : spec.singleEdged ? (config.blade.fuller === 'none' ? 0 : 0.04) : FULLER_CUT[config.blade.fuller];
  const big = config.archetype === 'greatsword', before = config.blade.legacySize;   // a blade from an older link keeps its old weight
  const falchion = before ? {} : falchionParts(config);
  // The measured two-handers keep their thickness further out: Cleveland 1916.1509 weighs 2.2 kg, Wallace A474 2.9 kg.
  const kept = before ? 1 : big ? (config.blade.profile === 'zweihander' ? 1 : 1.4)
    : spec.outline === 'messer' && grip <= TWO_HANDS ? 1 : FALCHION_STOCK[spec.outline ?? ''] ?? 1;
  const n = 60;
  const perCm = (w: number, t: number) => w * (0.6 - 0.42 * t) * forte * fill * kept * (1 - fullerCut) * STEEL;
  let mass = 0, moment = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, hw = halfWidths(spec, t);
    const dm = perCm((hw.spine + hw.edge) * WIDTH_PER_HALF, t) * (L / n);
    mass += dm; moment += dm * t * L;
  }
  if (spec.ricasso?.cover === 'leather') mass += spec.ricasso.t * L * 6;   // wood and leather over the ricasso, ~6 g/cm
  const gripG = falchion.knife ? grip * (MESSER.scales + MESSER.tang * perCm(spec.halfWidth * 2 * WIDTH_PER_HALF, 0))
    : GRIP_G[config.finish.gripMaterial] * (grip / 11.2) + grip * 1.5 * 0.55 * STEEL * 0.8; // grip + tang
  const pommelG = falchion.knife ? MESSER.cap : POMMEL_G[config.pommel.style];
  // Two-hander hilts are far heavier: long quillons, side rings, a big pommel.
  const guardG = falchion.cross === 'messer' ? MESSER.bar : GUARD_G[config.guard.style] * (big && config.guard.style !== 'longQuillons' && config.guard.style !== 'scottish' ? 1.8 : 1), pommelBig = pommelG * (big ? 1.6 : 1);
  mass += guardG + gripG + pommelBig + (falchion.knife ? MESSER.nagel : 0);
  const cap = config.archetype === 'longsword' ? fittedCap(config) : undefined;
  const late = bastardParts(config).cap, great = greatParts(config);
  moment += -(grip / 2) * gripG - (grip + (late && late !== 'writhen' ? BASTARD_CAP[late].centre * 100 : great ? greatCapHalf(great.cap, config.pommel.style) * 100 : cap ? CAP_HALF[cap] * 100 : 1.8)) * pommelBig;
  return { massKg: mass / 1000, bladeCm: Math.round(L), balanceCm: moment / mass };
}
