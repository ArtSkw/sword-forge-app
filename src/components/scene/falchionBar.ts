import { MathUtils, type BufferGeometry } from 'three';
import type { GuardTerminal, SwordConfig } from '../../store/configStore';
import type { FalchionDisc } from '../../lib/falchion';
import { guardDef } from '../../presets/guardShapes';
import { estocBar } from './estocForge';
import { fitSkin } from './bastardFit';

export function bendBar(stock: BufferGeometry, guard: SwordConfig['guard'], end: GuardTerminal) {
  const { style, cm, mm } = guard;
  const def = guardDef(style, 'falchion', cm, mm);
  return estocBar(stock, style, end, def, .00965, 'falchion');
}

// The named grips have broad feet that disappear into their own round
// pommels. Plane only the part that enters a free fitting's smaller neck.
export function seatGrip(geo: BufferGeometry, disc: FalchionDisc) {
  if (disc === 'arms' || disc === 'beasts') return geo;
  const rim = disc === 'estocWheel' || disc === 'ornateCap';
  return fitSkin(geo, p => {
    const end = 1 - MathUtils.smoothstep(p.y, -.053, -.025);
    p.x *= 1 - (rim ? .3 : .14) * end;
    p.z *= 1 - (rim ? .32 : .11) * end;
  });
}
