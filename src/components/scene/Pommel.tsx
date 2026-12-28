import { dressCap } from './vikingFittings';
import { wheelNeck } from './bastardFit';
import type { BASTARD_CAP } from '../../lib/bastardHilt';
import type { estocCaps, EstocCounter } from '../../lib/estoc';
import type { GreatCap } from '../../lib/greatsword';
import type { vikingCap } from '../../lib/vikingHilt';
import type { BufferGeometry } from 'three';
import type { CAP_HALF } from '../../lib/hilt';
import { isGreatFitting } from './fittings';
import { figPommel } from './heroPommel';
import type { ArchetypeKey, HardwareTone, PommelStyle } from '../../store/configStore';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { engraveUniforms, fittingUniforms, setFaceEngraving, setFittingUniforms, finerMetal, surface } from './surface';
import { MEDALLION_RADIUS } from '../../presets/engravings';
import { POMMEL_FORM, POMMEL_HALF_HEIGHTS } from '../../presets/pommelProfiles';
import { pommelGeometry } from './pommelGeometry';

export { POMMEL_HALF_HEIGHTS };


type PommelProps = {
  fitted?: BufferGeometry;
  cap?: keyof typeof BASTARD_CAP | keyof typeof estocCaps | EstocCounter | GreatCap | keyof typeof CAP_HALF | ReturnType<typeof vikingCap>;
  archetype: ArchetypeKey;
  tone: HardwareTone;
  engraved?: boolean;
  enamel?: 'azure' | 'gules';
  inlaid?: boolean;   // a Viking pommel's upper guard and cap are inlaid like the guard
  style: PommelStyle;
  scale?: number;
  color: string;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  position: [number, number, number];
};

export function Pommel({ fitted, cap, archetype, tone, engraved, enamel, inlaid, style, scale = 1, color, emissive, emissiveIntensity, roughness, position }: PommelProps) {
  // Brass and bronze age to a brown-green patina, iron and steel to rust.
  const metal = tone === 'brass' || tone === 'bronze' ? 'copper' : 'iron';
  const form = POMMEL_FORM[style];
  const viking = form.axis === 'viking';
  // The face's own engraving and fitting uniforms: switching pommels within the same shader keeps the material mounted.
  const eng = useMemo(() => engraveUniforms('face'), []);
  const bodyBag = useMemo(() => fittingUniforms(), []);
  const face = fitted && cap === 'raisedCap' ? .018 : fitted && cap === 'hookedCap' ? .0112 : cap === 'vikingDisc' ? .0144 : MEDALLION_RADIUS[style as keyof typeof MEDALLION_RADIUS];
  const radius = engraved ? face ?? null : null;
  useLayoutEffect(() => setFaceEngraving(eng, radius, enamel, tone === 'darkIron'), [eng, radius, enamel, tone]);
  const hero = archetype === 'longsword' && style === 'scentStopper';
  const fitting = fitted && archetype === 'armingSword' && style === 'pyramid' ? 'armingPyramid' : fitted && cap ? cap : fitted && style !== 'brazilNut' ? style : undefined;
  // The ribs of the writhen pommel are its ornament: the silver stays on the cross.
  const wire = inlaid && (viking || fitting) && fitting !== 'longSpiral' ? 'pommel' : undefined;
  const stock = archetype === 'greatsword' && fitting && !isGreatFitting(fitting);
  const bastardBody = archetype === 'bastardSword' || !!stock && metal === 'iron';
  const greatBody = archetype === 'greatsword' && !!fitting;
  const north = archetype === 'vikingSword';
  const bodyEng = wire && !face ? undefined : eng;
  const body = surface(metal, bodyEng, wire, { hero: !fitting && !wire && finerMetal(archetype), fitting, bastard: bastardBody, great: greatBody, north, fittingBag: bodyBag });
  useLayoutEffect(() => {
    setFittingUniforms(bodyBag, metal, { fitting, bastard: bastardBody, great: greatBody, north }, bodyEng);
  }, [bodyBag, metal, fitting, bastardBody, greatBody, north, bodyEng]);

  // Only the procedural geometries belong to this mount. The loaded mesh is shared.
  const geo = useMemo(() => {
    if (fitted && archetype === 'vikingSword') return dressCap(fitted, cap);
    if (fitted && archetype === 'bastardSword' && (cap === 'estocDisc' || cap === 'estocWheel')) return wheelNeck(fitted);
    return fitted ?? (hero ? figPommel() : pommelGeometry(style, archetype === 'bastardSword', archetype === 'greatsword' || archetype === 'falchion' || archetype === 'vikingSword'));
  }, [fitted, hero, style, archetype, cap]);
  useEffect(() => () => { if (geo !== fitted) geo.dispose(); }, [fitted, geo]);

  const metalProps = { color, metalness: 1, emissive, emissiveIntensity };

  return (
    <group position={position} scale={scale}>
      <mesh geometry={geo} scale={fitted && archetype === 'vikingSword' && cap === 'stopperCap' ? [.9, 26 / 33, .92] : 1}>
        <meshStandardMaterial key={body.key} {...body.props} {...metalProps} roughness={roughness} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
      </mesh>
    </group>
  );
}
