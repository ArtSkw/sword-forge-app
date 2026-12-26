import type { SwordConfig } from '../store/configStore';
import { hiltSpec } from './hilt';

// Distance from the grip bearing to the peen, and from the bearing to the centre
// of the disc. The French wheel includes the small cuff below its face.
export const BASTARD_CAP = {
  nutCap: { height: .027, centre: .0135 },
  tailCap: { height: .044, centre: .0216 },
  threeCap: { height: .055, centre: .0275 },
  discCap: { height: .05849, centre: .02729 },
  ornateCap: { height: .05849, centre: .02729 },
  pyramidCap: { height: .049, centre: .0245 },
  fiveCap: { height: .041, centre: .0205 },
  bluedCap: { height: .0747, centre: .03735 },
  raisedCap: { height: .0665, centre: .0305 },
  hookedCap: { height: .0625, centre: .031 },
};
const billets = {
  plain: 'plainCross', knob: 'knobCross', flared: 'flaredCross',
  hooked: 'bentCross', finial: 'finialCross', quatrefoil: 'foilCross',
} as const;
export type LateBar = typeof billets[keyof typeof billets] | 'bluedCross' | 'raisedCross' | 'hookedCross';
export const BASTARD_SPAN = { bluedCross: .248, raisedCross: .254, hookedCross: .229 };
export const barHeight = (bar: LateBar) => bar === 'bluedCross' ? .0062 : bar === 'raisedCross' ? .0075 : bar === 'hookedCross' ? .0074 : .0076;
export const BASTARD_BINDING = { bluedGrip: .228, raisedGrip: .208, hookedGrip: .136, ashGrip: .208, hideGrip: .208, wireGrip: .208 };

export function bastardCap({ archetype, form, pommel }: SwordConfig) {
  if (archetype !== 'bastardSword') return;
  if (pommel.style === 'brazilNut') return 'nutCap';
  if (pommel.style === 'fishtail') return 'tailCap';
  if (pommel.style === 'lobed3') return 'threeCap';
  if (pommel.style === 'disc') return 'discCap';
  if (pommel.style === 'ornate') return 'ornateCap';
  if (pommel.style === 'pyramid') return 'pyramidCap';
  if (pommel.style === 'lobed5') return 'fiveCap';
  if (pommel.style === 'scentStopper') return 'bluedCap';
  if (pommel.style === 'wheel') return form === 'hookedCross' ? 'hookedCap' : 'raisedCap';
}

export function bastardCross(config: SwordConfig): LateBar | undefined {
  const { archetype, guard } = config;
  if (archetype !== 'bastardSword' || guard.mm) return;
  const { terminal, ecusson, rings } = hiltSpec(config);
  if (guard.style === 'roundCross' && terminal === 'knob' && !guard.cm && !rings && !ecusson) return;
  if (guard.style === 'flatBroad' && terminal === 'plain' && !ecusson && (!guard.cm || guard.cm === 25.4)) return 'raisedCross';
  if (guard.style === 'longBar') {
    if (terminal === 'plain' && (!guard.cm || guard.cm === 24.8)) return 'bluedCross';
    if (terminal === 'hooked' && (!guard.cm || guard.cm === 22.9)) return 'hookedCross';
  }
  return billets[terminal];
}

export function bastardBinding(config: SwordConfig) {
  const { archetype, form, grip, finish, pommel } = config;
  if (archetype !== 'bastardSword') return;
  if (finish.gripMaterial === 'cord') return 'raisedGrip';
  if (finish.gripMaterial === 'wood') return 'ashGrip';
  if (finish.gripMaterial === 'wire') return 'wireGrip';
  if (!grip.shape || grip.shape === 'waisted') {
    if (form === 'blued') return 'bluedGrip';
    if (form === 'hookedCross') return 'hookedGrip';
    if ((!form || form === 'swiss') && pommel.style === 'writhen' && !bastardCross(config)) return;
  }
  return 'hideGrip';
}
