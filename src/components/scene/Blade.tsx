import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import type { SteelFinish } from '../../store/configStore';
import { RICASSO, type BladeSpec } from '../../lib/bladeSpec';
import { hookCentre } from '../../lib/greatBlade';
import { surface } from './surface';
import { steelMaterial, updateSteel } from './steel';
import { useCachedGeometry } from './geoCache';
import { bladeCacheKey, buildBladeGeometry } from './bladeGeometry';

// Leather over the ricasso: a rounded box around the blade's narrow forte, with a binding at each end.
function roundedBox(halfW: number, halfT: number, len: number): THREE.BufferGeometry {
  const r = halfT * 0.92, sh = new THREE.Shape();
  sh.moveTo(-halfW + r, -halfT);
  sh.lineTo(halfW - r, -halfT); sh.quadraticCurveTo(halfW, -halfT, halfW, -halfT + r);
  sh.lineTo(halfW, halfT - r); sh.quadraticCurveTo(halfW, halfT, halfW - r, halfT);
  sh.lineTo(-halfW + r, halfT); sh.quadraticCurveTo(-halfW, halfT, -halfW, halfT - r);
  sh.lineTo(-halfW, -halfT + r); sh.quadraticCurveTo(-halfW, -halfT, -halfW + r, -halfT);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

type BladeProps = { sleeve?: THREE.BufferGeometry; spec: BladeSpec; color: string; steelFinish: SteelFinish; age: number; ecusson?: boolean };

function useSteel(color: string, steelFinish: SteelFinish, age: number, archetype: BladeSpec['archetype'], swiss = false) {
  useLayoutEffect(() => updateSteel(steelFinish, color, age, archetype, swiss), [color, steelFinish, age, archetype, swiss]);
  return steelMaterial(steelFinish, archetype, swiss);
}

const LEATHER = { color: '#3a2416', band: '#24160d', pad: 0.0024 };

// An écusson covers the top of the ricasso, so a leather wrap starts below it (it measures 30 mm).
const ECUSSON_CLEAR = 0.03;
// The wrap ends this far below the ricasso's end, or below the hooks' roots with 0.5 mm to spare; the binding
// at each end stands 0.5 mm past the wrap, so no two faces lie flush.
const BAND = 0.006, BAND_PAST = 0.0005;

export function Blade({ sleeve, spec, color, steelFinish, age, ecusson = false }: BladeProps) {
  // The spec is rebuilt on every config change; rebuild/fetch from LRU cache only when the geometry spec differs.
  // Edge nicks are scaled on the GPU (surfNick * uBladeNicks), so scrubbing age never rebuilds the blade mesh.
  const geo = useCachedGeometry(bladeCacheKey(spec), () => buildBladeGeometry(spec));

  const ric = spec.ricasso, cover = ric?.cover;
  const rHalfW = spec.halfWidth * (spec.montante ? RICASSO.toledo : RICASSO.width), ricassoLen = ric ? ric.t * spec.length : 0;
  const centre = hookCentre(spec);
  const sleeveStart = ecusson ? .034 : .002;
  const sleeveEnd = spec.montante ? .079 : centre ? centre-.020 : ricassoLen-.033;
  const wrap = useMemo(() => {
    if (sleeve || cover !== 'leather') return null;
    const start = 0.003 + (ecusson ? ECUSSON_CLEAR : 0);
    const len = sleeveEnd - start, hw = rHalfW + LEATHER.pad, ht = spec.halfThick + LEATHER.pad;
    return { body: roundedBox(hw, ht, len), band: roundedBox(hw + 0.0012, ht + 0.0012, BAND), len, start };
  }, [sleeve, sleeveEnd, cover, rHalfW, spec.halfThick, ecusson]);
  useEffect(() => () => { wrap?.body.dispose(); wrap?.band.dispose(); }, [wrap]);

  const steel = useSteel(color, steelFinish, age, spec.archetype, spec.swiss);
  const grain = surface('leather', undefined, undefined, { fitting: sleeve ? 'cover' : undefined });
  const baseY = -spec.length / 2;
  return (
    <group>
      <mesh geometry={geo} material={steel} dispose={null} />
      {sleeve && cover === 'leather' && (
        <mesh geometry={sleeve} position={[0,baseY+(sleeveStart+sleeveEnd)/2,0]}
          scale={[(rHalfW+.003)/.021,(sleeveEnd-sleeveStart)/.25,(spec.halfThick+.003)/.00882]}>
          <meshStandardMaterial key={grain.key} {...grain.props} color="#4b3020" roughness={.475} metalness={0} />
        </mesh>
      )}
      {wrap && (
        <>
          <mesh geometry={wrap.body} position={[0, baseY + wrap.start, 0]}><meshStandardMaterial key={grain.key} {...grain.props} color={LEATHER.color} roughness={0.7} metalness={0} /></mesh>
          <mesh geometry={wrap.band} position={[0, baseY + wrap.start - 0.001, 0]}><meshStandardMaterial color={LEATHER.band} roughness={0.6} metalness={0} /></mesh>
          <mesh geometry={wrap.band} position={[0, baseY + wrap.start + wrap.len + BAND_PAST - BAND, 0]}><meshStandardMaterial color={LEATHER.band} roughness={0.6} metalness={0} /></mesh>
        </>
      )}
    </group>
  );
}
