import type { SwordConfig } from '../store/configStore';
import { hiltSpec } from './hilt';

export const estocSeats = {
  hooks: { height: .006, depth: .01085 },
  square: { height: .0046, depth: .00948 },
  dragons: { height: .007, depth: .01185 },
};
export const estocCaps = { trumpet: .026, cone: .0285, pear: .0195 };
export const estocGrips = { saddleHide: .248, gothicHide: .166, sleeve: .083, core: .166 };

export function estocParts(config: SwordConfig) {
  if (config.archetype !== 'estoc') return {};
  const { guard, grip, pommel, form, finish } = config;
  const { terminal } = hiltSpec(config);
  const bar = guard.mm ? undefined
    : (form ?? 'saddle') === 'saddle' && guard.style === 'longBar' && terminal === 'hooked' && guard.cm === 26.2 ? 'hooks'
    : form === 'gothicStiff' && guard.style === 'longBar' && terminal === 'plain' && guard.cm === 20.7 ? 'square'
    : form === 'hungarian' && guard.style === 'arched' && terminal === 'plain' && guard.cm === 11.5 ? 'dragons' : undefined;
  const cap = pommel.style !== 'scentStopper' ? undefined
    : form === 'hungarian' ? 'pear' : form === 'gothicStiff' ? 'cone' : 'trumpet';
  const wrap = grip.shape && grip.shape !== 'straight' ? undefined
    : finish.gripMaterial === 'wire' && form === 'hungarian' ? 'sleeve'
    : finish.gripMaterial !== 'leather' ? undefined
    : form === 'gothicStiff' ? 'gothicHide' : form !== 'hungarian' ? 'saddleHide' : undefined;
  return { bar, cap, wrap } as const;
}

export const estocCounters = {
  disc: 'estocDisc', wheel: 'estocWheel', ornate: 'estocOrnate', fishtail: 'tail', brazilNut: 'nut',
  writhen: 'twist', lobed3: 'three', lobed5: 'five', pyramid: 'estocPyramid',
} as const;
export type EstocCounter = typeof estocCounters[keyof typeof estocCounters];

export const estocFiles = {
  estocDisc: 'estoc-disc', estocWheel: 'estoc-wheel', estocOrnate: 'estoc-ornate',
  tail: 'estoc-fishtail', nut: 'estoc-nut', twist: 'estoc-twist', three: 'estoc-three',
  five: 'estoc-five', estocPyramid: 'estoc-pyramid', core: 'estoc-core',
  hooks: 'estoc-hooks', trumpet: 'estoc-cap', saddleHide: 'estoc-hide',
  square: 'estoc-square', cone: 'estoc-cone', gothicHide: 'estoc-binding',
  dragons: 'estoc-dragons', pear: 'estoc-pear', sleeve: 'estoc-sleeve',
  plain: 'estoc-plain', flared: 'estoc-flared', hooked: 'estoc-hooked', knob: 'estoc-knob',
  finial: 'estoc-finial', quatrefoil: 'estoc-quatrefoil', ring: 'estoc-ring', leaf: 'estoc-leaf',
};
export type EstocPart = keyof typeof estocFiles;

export function estocChoice(config: SwordConfig) {
  const { bar, cap, wrap: original } = estocParts(config);
  const estoc = config.archetype === 'estoc';
  const stock = estoc && !bar ? hiltSpec(config).terminal : undefined;
  const leaf = estoc && config.guard.ecusson ? 'leaf' : undefined;
  const ring = estoc && config.guard.rings ? 'ring' : undefined;
  const wrap = original ?? (estoc ? 'core' : undefined);
  const counter = estoc && config.pommel.style !== 'scentStopper' ? estocCounters[config.pommel.style] : undefined;
  const parts: EstocPart[] = [];
  for (const part of [bar, cap, wrap, stock, leaf, ring, counter] as const) if (part) parts.push(part);
  return { bar, cap, wrap, stock, leaf, ring, counter, parts } as const;
}
