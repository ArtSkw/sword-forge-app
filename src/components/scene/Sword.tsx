import { falchionHilt, fittingsReady, greatHilt, useEarlyHilts, useFittings } from './fittings';
import { bastardParts, BASTARD_CAP } from '../../lib/bastardHilt';
import { estocChoice } from '../../lib/estoc';
import { GREAT_CAP } from '../../lib/greatsword';
import { falchionParts, isFormCross } from '../../lib/falchion';
import { paleBronze, vikingCap, vikingEnd, vikingGuard } from '../../lib/vikingHilt';
import { useLayoutEffect } from 'react';
import { useConfigStore } from '../../store/configStore';
import { getSwordLayout } from './swordLayout';
import { getSwordMaterialRecipes } from '../../presets/materialRecipes';
import { Blade } from './Blade';
import { bladeSpec } from '../../lib/bladeSpec';
import { armingBar, fittedCap, longswordBar, hiltSpec, silverWire } from '../../lib/hilt';
import { greatShape, currentForm } from '../../lib/forms';
import { DEFAULT_GRIP_SHAPE, inlayOffered } from '../../presets/forge';
import { POMMEL_HALF_HEIGHTS, POMMEL_SCALE } from '../../presets/pommelProfiles';
import { fitToBlade, guardDef } from '../../presets/guardShapes';
import { ferruleHalfHeight, getGripDetailRecipe } from '../../presets/archetypeDetails';
import { bladeDepthAt } from './bladeFace';
import { setSurfaceAge, setSurfaceFinish } from './surface';
import { Crossguard } from './Crossguard';
import { FalchionGrip, FalchionMetal, KnifeHilt } from './Falchion';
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
  const { config, early } = useEarlyHilts(useConfigStore((s) => s.config));
  const great = greatHilt(config, early);
  const falchion = falchionHilt(config, early), parts = falchionParts(config);
  const forgedBar = parts.cross && falchion?.[parts.cross], disc = parts.disc && falchion?.[parts.disc], handle = parts.handle && falchion?.[parts.handle];
  const spec = bladeSpec(config);
  const hilt = hiltSpec(config);
  const messer = config.archetype === 'falchion' && config.grip.hilt === 'messer';
  // Every surface shader reads the sword's age from one shared uniform (set before the frame renders).
  useLayoutEffect(() => { setSurfaceAge(config.finish.age); }, [config.finish.age]);
  // …and the blade's finish character (sword type × steel) from shared uniforms, so no program is rebuilt.
  useLayoutEffect(() => { setSurfaceFinish(config, spec.length, spec.longRunout); }, [config, spec.length, spec.longRunout]);
  const { gripLen, bladeY, guardY, gripY, pommelY, pommelHalfH } = getSwordLayout(config, !!great);
  const gripTopY = gripY + gripLen / 2;
  const gripBottomY = gripY - gripLen / 2;
  const arming = useFittings(config);
  const hand = bastardParts(config);
  const lateBar = hand.bar === 'quillons' ? undefined : hand.bar;
  const lateCap = hand.cap === 'writhen' ? undefined : hand.cap;
  const binding = hand.wrap === 'waist' || hand.wrap === 'raisedCord' ? undefined : hand.wrap;
  const estoc = estocChoice(config), estocCross = estoc.bar ?? estoc.stock;
  const armingCross = armingBar(config);
  const northernBar = vikingGuard(config), end = vikingEnd(config), northernCap = vikingCap(config);
  const bar = armingCross ?? northernBar ?? longswordBar(config);
  const capName = estoc.cap ?? estoc.counter ?? northernCap ?? fittedCap(config);
  const cross = great ? great.cross : hand.stock ? early[hand.stock] : lateBar ? early[lateBar] : estocCross ? early[estocCross]
    : end ? early[end] : bar === 'cross' ? arming?.cross : bar ? early[bar] : early.quillons;
  const style = config.pommel.style;
  const cap = great ? great.pommel : lateCap ? early[lateCap] : capName ? early[capName] : armingCross && style !== 'wheel' && style !== 'brazilNut' ? early[style === 'pyramid' ? 'armingPyramid' : style]
    : style === 'writhen' ? early.writhen : undefined;
  const wheel = style === 'wheel' ? arming?.wheel : undefined;
  const shape = config.grip.shape ?? greatShape(config) ?? DEFAULT_GRIP_SHAPE[config.archetype];
  const hide = great ? great.binding : binding ? early[binding] : estoc.wrap ? early[estoc.wrap] : config.finish.gripMaterial !== 'leather' ? undefined
    : shape === 'waisted' ? early.waist : shape === 'straight' ? early.binding : shape === 'swell' ? arming?.grip : undefined;
  // The grip's ends sit inside the ferrules, clear of their chamfered outer faces (no edge lies flush with one).
  // A grip with no collar at the top runs on into the cross, halfway to its centre line, so it seats with no seam.
  const gripInset = only ? 0 : ferruleHalfHeight(config.archetype) * 0.5;
  const bareTop = !only && !messer && (config.archetype === 'vikingSword' || !!config.guard.mm?.holdsGrip);
  // …and the cross's centre covers that grip end as it covers the blade (fitToBlade): the most the grip reaches there.
  const gripEnd = bareTop ? { x: gripEndReach(config.archetype, 'top') * (getGripDetailRecipe(config.archetype).sectionX ?? 1), z: gripEndReach(config.archetype, 'top') * GRIP_FLATTEN } : undefined;
  const tucked = (estoc.stock && config.finish.gripMaterial === 'leather' && (config.guard.style === 'curvedDown' || config.guard.style === 'arched'))
    || (hand.stock && config.guard.style === 'roundCross' && binding === 'hookedGrip');
  // Timber enters a free cross of the falchion: how deep its end sits above the metal's underside.
  const shaved = !messer && forgedBar && !isFormCross(parts.cross) && config.finish.gripMaterial === 'wood' ? config.guard.style === 'roundCross' ? .0055 : .0011 : undefined;
  const gripTop = cross || forgedBar ? gripTopY + (only ? 0 : end ? .0021 : shaved ? .0017 : great ? .00137 : tucked ? .003 : bar === 'bowBlank' ? .0014 : .00055) : bareTop ? (gripTopY + guardY) / 2 : gripTopY - gripInset;
  // The uncollared wheel curves away under the wider wooden and wire grips.
  const sink = hide ? 0.001 : .0028;
  const wheelSeat = lateCap === 'ornateCap' || capName === 'longDisc' || capName === 'longOrnate' || capName === 'longWheel';
  // The saddle of the estoc's round pommels sits outside the rim.
  const saddled = estoc.counter && (style === 'wheel' || style === 'disc' || style === 'ornate');
  const roundCap = great?.cap === 'greatWheel' || great?.cap === 'greatDisc' || great?.cap === 'greatOrnate';
  const faceOn = northernCap === 'vikingDisc' || northernCap === 'vikingWheel' || northernCap === 'vikingOrnate';
  const neck = northernCap === 'longSpiral' ? .69 : northernCap === 'stopperCap' ? .79 : northernCap === 'tail' ? .83 : 1;
  const capInset = great ? roundCap ? .00175 : great.cap === 'nutCap' ? .0033 : great.cap === 'threeCap' || great.cap === 'fiveCap' ? .0013 : .00077
    : northernCap === 'nutCap' ? .0044 : northernCap ? faceOn ? hide ? .00555 : .0065 : .0016
    : lateCap === 'raisedCap' || lateCap === 'nutCap' ? .0034
    : lateCap === 'estocDisc' || lateCap === 'estocWheel' ? .00065
    : lateCap === 'ornateCap' ? .0002   // The foot is as wide as the leather only at its very top.
    : lateCap === 'longSpiral' ? .0016
    : saddled ? -.00185 : style === 'writhen' ? .00025 : capName === 'longDisc' ? .0014
    : capName === 'longOrnate' && config.finish.gripMaterial === 'wood' ? .0054 : wheelSeat ? .0022
    : armingCross && capName ? .0024 : armingCross && (style === 'disc' || style === 'ornate') ? .0038 : .0016;
  const discSeat = parts.disc === 'beasts' && handle ? .00295 : parts.disc === 'arms' || parts.disc === 'beasts' ? .0052
    : parts.disc === 'estocDisc' || parts.disc === 'estocWheel' ? .00065
    : parts.disc === 'ornateCap' ? .0002 : parts.disc === 'nutCap' ? .0034 : .0008;
  const stockDisc = parts.disc !== 'arms' && parts.disc !== 'beasts' && parts.disc !== 'falchionTwist' && parts.disc;
  const discY = stockDisc ? pommelY + pommelHalfH - BASTARD_CAP[stockDisc].centre : pommelY;
  const gripBottom = disc && !only ? gripBottomY - discSeat : cap && !only ? gripBottomY - capInset : wheel && !only ? gripBottomY - sink : gripBottomY + gripInset;

  const capCentre = lateCap && cap ? BASTARD_CAP[lateCap].centre : POMMEL_HALF_HEIGHTS[style];
  const capY = lateCap || parts.disc || (capName && !cap) ? pommelY + pommelHalfH - capCentre : pommelY;

  const { age, steelFinish } = config.finish;
  // Wood keeps its grain colour, unless a Form names one (black horn).
  const form = currentForm(config);
  const gripTint = config.finish.gripMaterial === 'wood' && form?.grip === 'wood' && form.gripColor
    && config.finish.gripColor.toLowerCase() === form.gripColor.toLowerCase() ? form.gripColor : undefined;
  const horn = config.archetype === 'longsword' && form?.id === 'milanese' && !!gripTint;
  const materials = getSwordMaterialRecipes(config.archetype, config.finish, gripTint);
  // The drawn wire and the built stand-ins beside the pale castings.
  if (paleBronze(config)) materials.hardware.color = '#a27e55';
  // Viking wire inlay, on iron fittings only (the pattern itself reaches the shader as a uniform). An inlaid guard is
  // decorated by its inlay: an engraving chosen before rests until the inlay is taken off.
  const inlaid = inlayOffered(config) && !!config.guard.wire;
  // The drawn wire takes the warm tone of the gilt fittings.
  const wireColor = (config.archetype === 'longsword' || config.archetype === 'bastardSword' || config.archetype === 'falchion' || config.archetype === 'vikingSword') && config.finish.hardwareTone === 'gilt' ? '#d9af68' : materials.hardware.color;
  const gripMetal = { silver: silverWire(config), color: wireColor, roughness: materials.hardware.roughness, tone: (config.finish.hardwareTone === 'brass' || config.finish.hardwareTone === 'bronze' ? 'copper' : 'iron') as 'iron' | 'copper' };

  return (
    <group userData={{ swordConfig: config, fittingsReady: fittingsReady(config) }}>
      {/* A single-edged blade turns its edge to face the same way as the curved guards and the swell. */}
      {show('blade') && <group position={[0, bladeY, 0]} rotation={[0, spec.singleEdged ? Math.PI : 0, 0]}>
        <Beat scope={config.archetype} k={`${config.blade.profile}|${spec.section}|${spec.ricasso?.cover ?? ''}|${spec.flame}`}>
          <Blade spec={spec} sleeve={great?.sleeve} color={materials.blade.color} steelFinish={steelFinish} age={age} ecusson={hilt.ecusson} />
        </Beat>
      </group>}
      {show('guard') && <Beat scope={config.archetype} k={`${config.guard.style}|${hilt.terminal}|${hilt.rings}|${hilt.ecusson}`}>
      {forgedBar && parts.cross ? <FalchionMetal part={parts.cross} geo={forgedBar} config={config} materials={materials} y={guardY} /> :
      <Crossguard
        cross={cross}
        bar={bar}
        lateBar={lateBar}
        estocBar={estoc.bar}
        bow={cross && early.halfRing}
        greatBar={great?.bar}
        greatBow={great?.ring}
        piercing={great?.piercing}
        leaf={early.leaf ?? (cross && early.halfLeaf)}
        ring={early.ring}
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
        falchion?.nagel ? <KnifeHilt parts={falchion} metal={gripMetal} tooled={parts.handle === 'scales'} config={config} materials={materials} top={gripTopY} bottom={gripBottomY} guardY={guardY} /> :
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
      {handle && parts.handle && parts.handle !== 'scales' && parts.disc ? (
        <FalchionGrip part={parts.handle} disc={parts.disc} shaved={parts.handle === 'ash' ? shaved : undefined} geo={handle} materials={materials} lengthScale={(gripTop - gripBottom) / .11} y={(gripTop + gripBottom) / 2} />
      ) : <Grip
        ash={!!disc && materials.grip.material === 'wood'}
        shaved={shaved}
        hide={hide}
        binding={binding}
        raisedCord={hand.wrap === 'raisedCord'}
        estocWrap={estoc.wrap}
        greatGrip={great?.hide}
        horn={horn}
        wheelSeat={!!disc && (style === 'disc' || style === 'wheel' || style === 'ornate') || !!cap && (roundCap || wheelSeat || lateCap === 'estocDisc' || lateCap === 'estocWheel')}
        straightFoot={!!disc && (style === 'brazilNut' || style === 'ornate' || style === 'lobed3' || style === 'pyramid')}
        tailSeat={!!cap && capName === 'castillonTail'}
        slimNeck={!!disc && style === 'writhen' || !!cap && (lateCap === 'longSpiral' || lateCap === 'bluedCap' || capName === 'longDisc' || capName === 'longSpiral' || capName === 'lobed5')}
        rolled={config.archetype === 'vikingSword' && (config.form === 'jarlThree' || config.form === 'gicelin')}
        roundSeat={faceOn ? !!cap : !!forgedBar || !!cross && (config.archetype === 'longsword' || lateBar === 'longBar')}
        slimBar={!!cross && !!armingCross && armingCross !== 'cross'}
        slender={silverWire(config) && !wheel}
        smallNeck={!!armingCross && !!cap && style === 'writhen'}
        footScale={northernCap ? neck : wheel && !hide ? .76 : armingCross && cap && (style === 'disc' || style === 'fishtail' || style === 'ornate' || style === 'lobed5') ? .76 : 1}
        capInset={northernCap && cap && !only ? capInset : 0}
        narrowSeat={!!disc || !!wheel || !!cap && (!!great || !!lateCap || !!armingCross || !!capName || style === 'lobed5' || style === 'writhen')}
        archetype={config.archetype === 'falchion' ? 'bastardSword' : config.archetype}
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
      {disc && parts.disc ? <FalchionMetal part={parts.disc} geo={disc} config={config} materials={materials} y={discY} /> :
      <Pommel
        fitted={wheel ?? cap}
        cap={great?.cap ?? lateCap ?? capName}
        archetype={config.archetype}
        engraved={config.pommel.engraved}
        scale={great && great.cap in GREAT_CAP ? 1 : POMMEL_SCALE[config.archetype] ?? 1}
        enamel={config.pommel.enamel}
        inlaid={inlaid}
        tone={config.finish.hardwareTone}
        style={config.pommel.style}
        color={materials.hardware.color}
        emissive={materials.hardware.emissive}
        emissiveIntensity={materials.hardware.emissiveIntensity}
        roughness={materials.hardware.roughness}
        position={[0, capY, 0]}
      />}
      </Beat>
      )}
    </group>
  );
}
