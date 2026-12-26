import { falchionParts } from '../../lib/falchion';
import { FalchionGrip, FalchionMetal, KnifeHilt } from './Falchion';
import { useFalchion, useEarlyHilts, useFittings, useLobes } from './fittings';
import { useLayoutEffect } from 'react';
import { useConfigStore } from '../../store/configStore';
import { getSwordLayout } from './swordLayout';
import { getSwordMaterialRecipes } from '../../presets/materialRecipes';
import { Blade } from './Blade';
import { bladeSpec } from '../../lib/bladeSpec';
import { armingCap, hiltSpec, silverWire, wearsModelledLongBar } from '../../lib/hilt';
import { currentForm } from '../../lib/forms';
import { DEFAULT_GRIP_SHAPE, inlayOffered } from '../../presets/forge';
import { POMMEL_HALF_HEIGHTS, POMMEL_SCALE } from '../../presets/pommelProfiles';
import { fitToBlade, guardDef } from '../../presets/guardShapes';
import { ferruleHalfHeight, getGripDetailRecipe } from '../../presets/archetypeDetails';
import { bladeDepthAt } from './bladeFace';
import { setSurfaceAge, setSurfaceFinish } from './surface';
import { Crossguard } from './Crossguard';
import { Grip, GRIP_FLATTEN } from './Grip';
import { gripEndReach } from './gripForm';
import { HiltDetails } from './HiltDetails';
import { Pommel } from './Pommel';
import { MesserHilt } from './MesserHilt';
import { Beat } from './Beat';

// `only` (dev part studio): draw one part alone, for rendering the part cards.
export type SwordPart = 'blade' | 'guard' | 'grip' | 'pommel';
export function Sword({ only }: { only?: SwordPart } = {}) {
  const show = (p: SwordPart) => !only || only === p;
  const requested = useConfigStore((s) => s.config);
  const { config, falchion } = useFalchion(requested);
  const spec = bladeSpec(config);
  const hilt = hiltSpec(config);
  const messer = config.archetype === 'falchion' && config.grip.hilt === 'messer';
  // Every surface shader reads the sword's age from one shared uniform (set before the frame renders).
  useLayoutEffect(() => { setSurfaceAge(config.finish.age); }, [config.finish.age]);
  // …and the blade's finish character (sword type × steel) from shared uniforms, so no program is rebuilt.
  useLayoutEffect(() => { setSurfaceFinish(config, spec.length); }, [config, spec.length]);
  const { gripLen, bladeY, guardY, gripY, pommelY, pommelHalfH } = getSwordLayout(config);
  const gripTopY = gripY + gripLen / 2;
  const gripBottomY = gripY - gripLen / 2;
  const fittings = useFittings(config.archetype);
  const arming = fittings && 'wheel' in fittings ? fittings : undefined;
  const viking = fittings && 'bar' in fittings ? fittings : undefined;
  const swiss = fittings && 'quillons' in fittings ? fittings : undefined;
  const lobed5 = useLobes(config.archetype === 'vikingSword' && config.pommel.style === 'lobed5');
  const round = config.guard.style === 'roundCross' && hilt.terminal === 'knob' && !config.guard.cm && !config.guard.mm
    && !hilt.rings && !hilt.ecusson ? swiss?.quillons : undefined;
  const parts = falchionParts(config);
  const forgedBar = parts.cross && falchion[parts.cross];
  const disc = parts.disc && falchion[parts.disc];
  const handle = parts.handle && falchion[parts.handle];
  const early = useEarlyHilts(config);
  const bar = config.guard.style === 'longBar' && wearsModelledLongBar(config);
  const capName = armingCap(config);
  const cross = config.guard.style === 'vikingBar' && hilt.terminal === 'plain' ? viking?.bar
    : bar === 'cross' ? arming?.cross : bar ? early[bar] : round;
  const style = config.pommel.style;
  const cap = capName ? early[capName] : style === 'writhen' ? swiss?.writhen : style === 'pyramid' ? viking?.pyramid : style === 'lobed5' && viking ? lobed5 : undefined;
  const wheel = style === 'wheel' ? arming?.wheel : undefined;
  const shape = config.grip.shape ?? DEFAULT_GRIP_SHAPE[config.archetype];
  const hide = config.finish.gripMaterial !== 'leather' ? undefined
    : shape === 'waisted' ? swiss?.waist : shape === 'straight' ? viking?.binding : shape === 'swell' ? arming?.grip : undefined;
  // The grip's ends sit inside the ferrules, clear of their chamfered outer faces (no edge lies flush with one).
  // A grip with no collar at the top runs on into the cross, halfway to its centre line, so it seats with no seam.
  const gripInset = only ? 0 : ferruleHalfHeight(config.archetype) * 0.5;
  const bareTop = !only && !messer && !!config.guard.mm?.holdsGrip;
  // …and the cross's centre covers that grip end as it covers the blade (fitToBlade): the most the grip reaches there.
  const gripEnd = bareTop ? { x: gripEndReach(config.archetype, 'top') * (getGripDetailRecipe(config.archetype).sectionX ?? 1), z: gripEndReach(config.archetype, 'top') * GRIP_FLATTEN } : undefined;
  const gripTop = forgedBar || cross ? gripTopY + (only ? 0 : 0.00055) : bareTop ? (gripTopY + guardY) / 2 : gripTopY - gripInset;
  // The uncollared wheel curves away under the wider wooden and wire grips.
  const sink = hide ? 0.001 : 0.0058;
  const capInset = style === 'writhen' ? 0.00025 : 0.0016;
  const depth = style === 'disc' || style === 'wheel' || style === 'ornate' ? .0052 : style === 'scentStopper' ? .002 : .0008;
  const gripBottom = disc && !only ? gripBottomY - depth : cap && !only ? gripBottomY - capInset : wheel && !only ? gripBottomY - sink : gripBottomY + gripInset;

  const { age, steelFinish } = config.finish;
  // Wood keeps its grain colour, unless a Form names one (black horn).
  const form = currentForm(config);
  const materials = getSwordMaterialRecipes(config.archetype, config.finish, config.finish.gripMaterial === 'wood' && form?.grip === 'wood' && form.gripColor && config.finish.gripColor.toLowerCase() === form.gripColor.toLowerCase() ? form.gripColor : undefined);
  // Viking wire inlay, on iron fittings only (the pattern itself reaches the shader as a uniform). An inlaid guard is
  // decorated by its inlay: an engraving chosen before rests until the inlay is taken off.
  const inlaid = inlayOffered(config) && !!config.guard.wire;
  const gripMetal = { silver: silverWire(config), color: materials.hardware.color, roughness: materials.hardware.roughness, tone: (config.finish.hardwareTone === 'brass' || config.finish.hardwareTone === 'bronze' ? 'copper' : 'iron') as 'iron' | 'copper' };

  return (
    <group userData={{ config }}>
      {/* A single-edged blade turns its edge to face the same way as the curved guards and the swell. */}
      {show('blade') && <group position={[0, bladeY, 0]} rotation={[0, spec.singleEdged ? Math.PI : 0, 0]}>
        <Beat scope={config.archetype} k={`${config.blade.profile}|${spec.section}|${spec.ricasso?.cover ?? ''}|${spec.flame}`}>
          <Blade spec={spec} color={materials.blade.color} steelFinish={steelFinish} age={age} ecusson={hilt.ecusson} />
        </Beat>
      </group>}
      {show('guard') && <Beat scope={config.archetype} k={`${config.guard.style}|${hilt.terminal}|${hilt.rings}|${hilt.ecusson}`}>
      {forgedBar && parts.cross ? <FalchionMetal part={parts.cross} geo={forgedBar} config={config} materials={materials} y={guardY} /> :
      <Crossguard
        cross={cross}
        bar={bar || undefined}
        cm={config.guard.cm}
        mm={config.guard.mm}
        inlaid={inlaid}
        {...hilt}
        engraved={config.guard.engraved && !inlaid}
        tone={config.finish.hardwareTone}
        archetype={config.archetype}
        style={config.guard.style}
        color={materials.hardware.color}
        emissive={materials.hardware.emissive}
        emissiveIntensity={materials.hardware.emissiveIntensity}
        roughness={materials.hardware.roughness}
        position={[0, guardY, 0]}
        blade={spec}
        gripEnd={gripEnd}
      />}
      </Beat>}
      {!only && !((cross || forgedBar) && (wheel || cap || disc || messer)) && <HiltDetails
        ferrules={!messer}
        topFerrule={!bareTop && !cross && !forgedBar}
        bottomFerrule={!wheel && !cap && !disc}
        shape={shape}
        wrap={materials.grip.material}
        tone={config.finish.hardwareTone}
        archetype={config.archetype}
        color={materials.hardware.color}
        emissive={materials.hardware.emissive}
        emissiveIntensity={materials.hardware.emissiveIntensity}
        roughness={materials.hardware.roughness}
        guard={cross || forgedBar ? { ...guardDef(config.guard.style, config.archetype), blockless: true } : fitToBlade(guardDef(config.guard.style, config.archetype, config.guard.cm, config.guard.mm), bladeDepthAt(spec, 0))}
        guardY={guardY}
        gripTopY={gripTopY}
        gripBottomY={gripBottomY}
      />}
      {(!only || only === 'grip') && (messer ? (
        falchion.scales ? <KnifeHilt parts={falchion} config={config} materials={materials} top={gripTopY} bottom={gripBottomY} guardY={guardY} /> :
        <MesserHilt
          gripTopY={gripTopY}
          gripBottomY={gripBottomY}
          guardY={guardY}
          cap={config.grip.cap ?? 'beak'}
          material={materials.grip.material}
          color={materials.grip.color}
          roughness={materials.grip.roughness}
          metal={gripMetal}
        />
      ) : (
      <Beat scope={config.archetype} k={`${config.finish.gripMaterial}|${config.grip.shape ?? ''}`} soft={config.finish.gripMaterial !== 'wire'}>
      {handle && parts.handle && parts.handle !== 'scales' ? (
        <FalchionGrip part={parts.handle} geo={handle} materials={materials} lengthScale={(gripTop - gripBottom) / .11} y={(gripTop + gripBottom) / 2} />
      ) : <Grip
        hide={hide}
        narrowSeat={!!cap && (!!capName || style === 'lobed5' || style === 'writhen')}
        archetype={config.archetype}
        length={gripTop - gripBottom}
        shape={shape}
        material={materials.grip.material}
        color={materials.grip.color}
        roughness={materials.grip.roughness}
        metal={gripMetal}
        position={[0, (gripTop + gripBottom) / 2, 0]}
      />}
      </Beat>
      ))}
{!messer && show('pommel') && (
      <Beat scope={config.archetype} k={config.pommel.style}>
      {disc && parts.disc ? <FalchionMetal part={parts.disc} geo={disc} config={config} materials={materials} y={pommelY} /> :
      <Pommel
        fitted={wheel ?? cap}
        cap={capName}
        archetype={config.archetype}
        engraved={config.pommel.engraved}
        scale={POMMEL_SCALE[config.archetype] ?? 1}
        enamel={config.pommel.enamel}
        inlaid={inlaid}
        tone={config.finish.hardwareTone}
        style={config.pommel.style}
        color={materials.hardware.color}
        emissive={materials.hardware.emissive}
        emissiveIntensity={materials.hardware.emissiveIntensity}
        roughness={materials.hardware.roughness}
        position={[0, (capName && !cap) || parts.disc ? pommelY + pommelHalfH - POMMEL_HALF_HEIGHTS[style] : pommelY, 0]}
      />}
      </Beat>
      )}
    </group>
  );
}
