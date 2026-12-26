import { useLayoutEffect, useMemo } from 'react';
import { Float32BufferAttribute, type BufferGeometry, type Texture } from 'three';
import type { SwordConfig } from '../../store/configStore';
import type { SwordMaterialRecipes } from '../../presets/materialRecipes';
import { ENGRAVE_ROWS, GUARD_ENGRAVINGS } from '../../presets/engravings';
import { engraveUniforms, setFaceEngraving, setGuardEngraving, surface } from './surface';
import { incisions } from './fittings';
import { guardDef } from '../../presets/guardShapes';
import type { FalchionSet as Parts } from './falchionLoad';
import { bendBar } from './falchionBar';

type Assembly = { config: SwordConfig; materials: SwordMaterialRecipes };
type Grip = 'ash' | 'hide' | 'scales' | 'cord' | 'wire';
type Metal = Exclude<keyof Parts, Grip>;
type Placement = { x?: number; y: number; z?: number; lengthScale?: number };

function setCutMap(eng: ReturnType<typeof engraveUniforms>, cuts: Texture) {
  eng.uEngMap.value = cuts;
}

export function FalchionMetal({ part, geo, config, materials, x = 0, y, z = 0, lengthScale = 1 }: Assembly & Placement & { part: Metal; geo: BufferGeometry }) {
  const tone = config.finish.hardwareTone;
  const copper = tone === 'bronze' || (tone === 'brass' && part !== 'pierced');
  const wheel = part === 'raisedWheel' || part === 'ornateWheel';
  const face = wheel || part === 'arms' || part === 'beasts';
  const stock = part.startsWith('bar');
  const { style, cm, mm } = config.guard;
  const geometry = useMemo(() => stock ? bendBar(geo, guardDef(style, 'falchion', cm, mm)) : geo, [stock, geo, style, cm, mm]);
  useLayoutEffect(() => () => { if (stock) geometry.dispose(); }, [stock, geometry]);
  const guard = stock || part === 'conyers' || part === 'pierced' || part === 'messer';
  const eng = useMemo(() => engraveUniforms(wheel ? 'face' : 'guard'), [wheel]);
  const enamel = config.pommel.enamel;
  const engraved = face ? config.pommel.engraved : guard && config.guard.engraved;
  useLayoutEffect(() => {
    const cuts = incisions[part];
    if (wheel) {
      const radius = part === 'raisedWheel' ? .0098 : .0092;
      setFaceEngraving(eng, engraved ? radius : null, enamel, tone === 'darkIron');
      if (engraved) eng.uEngOn.value.set(3, +(tone === 'darkIron'), 0, 3);
    } else if (engraved && cuts) {
      setCutMap(eng, cuts);
      eng.uEngOn.value.set(3, +(tone === 'darkIron'), 0, part === 'arms' ? 1 : part === 'beasts' ? 2 : 0);
      eng.uEngA.value.set(0, +(face && !!enamel), 0, 0);
      if (enamel === 'azure') eng.uEngB.value.set(.001, .009, .093, 0);
      else eng.uEngB.value.set(.137, .0023, .0011, 0);
    } else {
      const { row, aspect } = GUARD_ENGRAVINGS.falchion.left;
      const height = stock ? .0086 : .0094;
      const arm = { row, centre: stock ? .032 : part === 'messer' ? .062 : .045, length: height * aspect, height };
      setGuardEngraving(eng, engraved && guard ? { left: arm, right: arm, text: false, relief: false, rows: ENGRAVE_ROWS } : null, tone === 'darkIron');
    }
  }, [eng, engraved, guard, stock, face, wheel, enamel, part, tone]);
  const finish = surface(copper ? 'copper' : 'iron', eng, undefined, { fitting: part });
  const { color, roughness } = materials.hardware;
  // The pierced bar is iron, even with the Norwich brass pommel.
  const metal = tone === 'brass' ? (part === 'pierced' ? '#92969a' : '#d1b975') : tone === 'bronze' ? '#d48a62' : tone === 'darkIron' ? '#76736f' : color;
  return (
    <mesh geometry={geometry} position={[x, y, z]} scale={[1, lengthScale, z < 0 ? -1 : 1]}>
      <meshStandardMaterial key={finish.key + part} {...finish.props} color={metal} metalness={1} roughness={roughness - (tone === 'steel' ? .139 : tone === 'bronze' ? .118 : .054)} />
    </mesh>
  );
}

export function FalchionGrip({ part, geo, materials, y, lengthScale }: Placement & { part: Grip; geo: BufferGeometry; materials: SwordMaterialRecipes }) {
  const { material, color, roughness } = materials.grip;
  const wood = material === 'wood', wire = material === 'wire';
  const wrap = material === 'cord' || wire;
  const fitting = wrap ? material : wood ? 'ash' : part;
  const finish = surface('leather', undefined, undefined, { fitting });
  const repeat = wrap ? (lengthScale ?? 1) * (part === 'scales' ? .27 : .11) / .11 : 1;
  const geometry = useMemo(() => {
    if (repeat === 1) return geo;
    const shell = geo.clone(), uv = geo.getAttribute('uv');
    const chart = new Float32BufferAttribute(new Float32Array(2 * uv.count), 2);
    for (let i = 0; i < uv.count; i++) chart.setXY(i, uv.getX(i), uv.getY(i) * repeat);
    shell.setAttribute('uv', chart);
    return shell;
  }, [geo, repeat]);
  useLayoutEffect(() => () => { if (geometry !== geo) geometry.dispose(); }, [geometry, geo]);
  const tint = wire ? materials.hardware.color : wood ? '#522d12' : color;
  const gloss = wire ? materials.hardware.roughness + .094 : wood ? .495 : wrap ? roughness : roughness - (part === 'scales' ? .148 : .045);
  return (
    <mesh geometry={geometry} position={[0, y, 0]} scale={[1, lengthScale ?? 1, 1]}>
      <meshStandardMaterial key={finish.key + fitting} {...finish.props} color={tint} metalness={wire ? .91 : 0} roughness={gloss} />
    </mesh>
  );
}

export function KnifeHilt({ parts, top, bottom, guardY, ...assembly }: Assembly & { parts: Parts; top: number; bottom: number; guardY: number }) {
  const cap = assembly.config.grip.cap ?? 'beak';
  const length = top - bottom + .001;
  const placement = { y: (top + bottom) / 2, lengthScale: length / .27 };
  return <>
    <FalchionGrip part="scales" geo={parts.scales!} materials={assembly.materials} {...placement} />
    <FalchionMetal part="tang" geo={parts.tang!} {...assembly} {...placement} />
    <FalchionMetal part={cap} geo={parts[cap]!} {...assembly} y={bottom - .0131} />
    <FalchionMetal part="nagel" geo={parts.nagel!} {...assembly} y={guardY} />
    {assembly.materials.grip.material === 'wood' && [.2, .5, .8].flatMap(t => [1, -1].map(side => (
      <FalchionMetal key={t * side} part="stud" geo={parts.stud!} {...assembly} y={placement.y + (t - .5) * length} z={side * (.01135 - .00162 * t)} />
    )))}
  </>;
}
