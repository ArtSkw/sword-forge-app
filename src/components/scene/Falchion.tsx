import { type ComponentProps, useLayoutEffect, useMemo } from 'react';
import { MathUtils, type BufferGeometry, type Texture } from 'three';
import type { GuardTerminal, SwordConfig } from '../../store/configStore';
import type { SwordMaterialRecipes } from '../../presets/materialRecipes';
import { ENGRAVE_ROWS, GUARD_ENGRAVINGS } from '../../presets/engravings';
import { engraveUniforms, fittingUniforms, setFaceEngraving, setFittingUniforms, setGuardEngraving, surface } from './surface';
import { incisions, isFalchionFitting } from './fittings';
import { fitSkin, wheelNeck } from './bastardFit';
import { Grip } from './Grip';
import { hiltSpec } from '../../lib/hilt';
import { falchionParts, type falchionFiles, type FalchionDisc } from '../../lib/falchion';
import { bendBar, lobedCap, seatGrip, shaveTimber } from './falchionBar';

type Parts = Partial<Record<keyof typeof falchionFiles, BufferGeometry>>;
type Assembly = { config: SwordConfig; materials: SwordMaterialRecipes };
type Cover = 'ash' | 'hide' | 'scales';
type Metal = Exclude<keyof Parts, Cover> | GuardTerminal | FalchionDisc;
type Placement = { x?: number; y: number; z?: number; lengthScale?: number };

function setCutMap(eng: ReturnType<typeof engraveUniforms>, cuts: Texture) {
  eng.uEngMap.value = cuts;
}

export function FalchionMetal({ part, geo, config, materials, x = 0, y, z = 0, lengthScale = 1 }: Assembly & Placement & { part: Metal; geo: BufferGeometry }) {
  const tone = config.finish.hardwareTone;
  // The pierced bar is iron beside the Norwich brass, whatever pommel the sword takes. A knife hilt's lug is forged onto it.
  const norwich = tone === 'brass' && (part === 'pierced' || part === 'nagel' && falchionParts(config).cross === 'pierced');
  const copper = tone === 'bronze' || (tone === 'brass' && !norwich);
  const wheel = part === 'estocWheel' || part === 'ornateCap' || part === 'estocDisc';
  const face = wheel || part === 'arms' || part === 'beasts';
  const { style, terminal, cm, mm } = config.guard;
  const end = hiltSpec(config).terminal;
  const stock = part === end || part === 'knob' && end === 'quatrefoil';
  const geometry = useMemo(() => stock ? bendBar(geo, { style, terminal, cm, mm }, end)
    : part === 'threeCap' || part === 'fiveCap' ? lobedCap(geo, part === 'fiveCap')
    : part === 'estocWheel' || part === 'estocDisc' ? wheelNeck(geo) : geo, [stock, geo, end, style, terminal, cm, mm, part]);
  useLayoutEffect(() => () => { if (geometry !== geo) geometry.dispose(); }, [geometry, geo]);
  const guard = stock || part === 'conyers' || part === 'pierced' || part === 'messer';
  const cap = wheel || !guard && !isFalchionFitting(part);
  const eng = useMemo(() => engraveUniforms(cap ? 'face' : 'guard'), [cap]);
  const enamel = config.pommel.enamel;
  const engraved = face ? config.pommel.engraved : guard && config.guard.engraved;
  useLayoutEffect(() => {
    const cuts = incisions[part];
    if (wheel) {
      const radius = part === 'estocDisc' ? .014 : part === 'estocWheel' ? .0098 : .0092;
      setFaceEngraving(eng, engraved ? radius : null, enamel, tone === 'darkIron');
      if (engraved) eng.uEngOn.value.set(3, +(tone === 'darkIron'), 0, 3);
    } else if (engraved && cuts) {
      setCutMap(eng, cuts);
      eng.uEngOn.value.set(3, +(tone === 'darkIron'), 0, part === 'arms' ? 1 : part === 'beasts' ? 2 : 0);
      eng.uEngA.value.set(0, +(face && !!enamel), 0, 0);
      if (enamel === 'azure') eng.uEngB.value.set(.001, .009, .093, 0);
      else eng.uEngB.value.set(.073, .00145, .00105, 0);
    } else {
      const { row, aspect } = GUARD_ENGRAVINGS.falchion.left;
      const height = stock ? .0077 : .0094;
      const arm = { row, centre: stock ? style === 'roundCross' ? .048 : .039 : part === 'messer' ? .062 : .045, length: height * aspect, height };
      setGuardEngraving(eng, engraved && guard ? { left: arm, right: arm, text: false, relief: false, rows: ENGRAVE_ROWS } : null, tone === 'darkIron');
    }
  }, [eng, engraved, guard, stock, face, wheel, enamel, part, tone, style]);
  const wearId = stock ? style + (end === 'quatrefoil' ? '-quatrefoil' : '') : undefined;
  const kind = copper ? 'copper' : 'iron';
  const metalBag = useMemo(() => fittingUniforms(), []);
  useLayoutEffect(() => {
    setFittingUniforms(metalBag, kind, { fitting: part, falchion: true, wearId }, eng);
  }, [metalBag, kind, part, wearId, eng]);
  const finish = surface(kind, eng, undefined, { fitting: part, falchion: true, wearId, fittingBag: metalBag });
  const { color, roughness } = materials.hardware;
  const metal = norwich ? '#92969a' : color;
  const polish = norwich ? .054 : tone === 'steel' && isFalchionFitting(part) ? .139 : .06;
  return (
    <mesh geometry={geometry} position={[x, y, z]} scale={[1, lengthScale, z < 0 ? -1 : 1]}>
      <meshStandardMaterial key={finish.key} {...finish.props} color={metal} metalness={1} roughness={roughness - polish} />
    </mesh>
  );
}

export function FalchionGrip({ part, geo, materials, disc, shaved, y, lengthScale }: Placement & { part: Cover; disc?: FalchionDisc; shaved?: number; geo: BufferGeometry; materials: SwordMaterialRecipes }) {
  const { color, roughness } = materials.grip;
  const gripBag = useMemo(() => fittingUniforms(), []);
  useLayoutEffect(() => {
    setFittingUniforms(gripBag, 'leather', { fitting: part });
  }, [gripBag, part]);
  const finish = surface('leather', undefined, undefined, { fitting: part, fittingBag: gripBag });
  const geometry = useMemo(() => {
    const seated = disc ? seatGrip(geo, disc) : geo;
    return shaved ? shaveTimber(seated, shaved, true) : seated;
  }, [geo, disc, shaved]);
  useLayoutEffect(() => () => { if (geometry !== geo) geometry.dispose(); }, [geometry, geo]);
  const tint = part === 'ash' ? '#422815' : color;
  const gloss = part === 'ash' ? .495 : roughness - (part === 'scales' ? .148 : .045);
  return (
    <mesh geometry={geometry} position={[0, y, 0]} scale={[1, lengthScale ?? 1, 1]}>
      <meshStandardMaterial key={finish.key} {...finish.props} color={tint} metalness={0} roughness={gloss} />
    </mesh>
  );
}

// Plain timber shares the knife's section and stud holes. The feather
// tooling belongs only to the tooled hide.
function BareScales({ geo, y, lengthScale, materials }: Placement & { geo: BufferGeometry; materials: SwordMaterialRecipes }) {
  const wood = surface('leather', undefined, undefined, { fitting: 'ash', wearId: 'timber' });
  const geometry = useMemo(() => fitSkin(geo, p => {
    p.z *= 1 - .2 * MathUtils.smoothstep(p.y, .1, .135);
  }), [geo]);
  useLayoutEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} position={[0, y, 0]} scale={[1, lengthScale ?? 1, 1]}>
    <meshStandardMaterial {...wood.props} color={materials.grip.color} metalness={0} roughness={.38} />
  </mesh>;
}

export function KnifeHilt({ parts, top, bottom, guardY, metal, tooled, ...assembly }: Assembly & { parts: Parts; metal: ComponentProps<typeof Grip>['metal']; tooled: boolean; top: number; bottom: number; guardY: number }) {
  const { grip } = assembly.materials;
  const cap = assembly.config.grip.cap ?? 'beak';
  const length = top - bottom + .001;
  const placement = { y: (top + bottom) / 2, lengthScale: length / .27 };
  return <>
    {tooled ? <FalchionGrip part="scales" geo={parts.scales!} materials={assembly.materials} {...placement} />
      : grip.material === 'wood' ? <BareScales geo={parts.scales!} materials={assembly.materials} {...placement} />
      : <Grip archetype="bastardSword" length={length + .0009} shape="straight" position={[0, placement.y + .00045, 0]}
          slimBar={false} footScale={1} capInset={0} smallNeck={false} slender={false} horn={false} narrowSeat={false} roundSeat material={grip.material} color={grip.color} roughness={grip.roughness}
          metal={metal} />}
    {grip.material === 'wood' && <FalchionMetal part="tang" geo={parts.tang!} {...assembly} {...placement} />}
    <FalchionMetal part={cap} geo={parts[cap]!} {...assembly} y={bottom - .0131} />
    <FalchionMetal part="nagel" geo={parts.nagel!} {...assembly} y={guardY} />
    {grip.material === 'wood' && [.2, .5, .8].flatMap(t => [1, -1].map(side => (
      <FalchionMetal key={t * side} part="stud" geo={parts.stud!} {...assembly} y={placement.y + (t - .5) * length} z={side * (.01135 - .00162 * t)} />
    )))}
  </>;
}
