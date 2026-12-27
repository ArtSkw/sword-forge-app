import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LOW_TIER } from '../../lib/tier';
import type { ArchetypeKey, HardwareTone, GripMaterial, GripShape } from '../../store/configStore';
import { finerMetal, surface } from './surface';
import { HILT_DETAIL_RECIPES, ferruleHalfHeight, getGripDetailRecipe, guardBlock } from '../../presets/archetypeDetails';
import type { GuardDef } from '../../presets/guardShapes';
import { roundCorners, turnedGeometry } from './turned';
import { GRIP_FLATTEN } from './Grip';
import { gripEndReach, wrappedEnd } from './gripForm';

// The metal between the parts: a block where the guard sits on the blade, and a turned ferrule at each
// end of the grip (a chamfer, a bead and a lip), oval like the grip itself. All solids, no loose rings.

type HiltDetailsProps = {
  tone: HardwareTone;
  archetype: ArchetypeKey;
  color: string;
  emissive: string;
  emissiveIntensity: number;
  roughness: number;
  guard: GuardDef;      // the cross on this sword (fitted to the blade): the block is sized against its section
  guardY: number;
  shape: GripShape;
  wrap: GripMaterial;
  gripTopY: number;
  gripBottomY: number;
  ferrules?: boolean;   // false for the Messer, whose scales run to the cap
  bottomFerrule?: boolean;
  topFerrule?: boolean; // false where the grip runs straight into the cross
};

// [radius, y] for a ferrule of half-height h and outer radius r; closed at both ends.
const MOUTH = 0.9;   // the ends are chamfered to this share of the radius
const ferrule = (r: number, h: number): [number, number][] => [
  [0, -h], [r * MOUTH, -h], [r, -h * 0.55], [r + 0.0007, -h * 0.12], [r + 0.0007, h * 0.12], [r, h * 0.55], [r * MOUTH, h], [0, h],
];
// A ferrule closes over the grip with this much to spare, even at its chamfered mouth, whatever the grip's
// shape and wrap (the grip's own ends sit inside the ferrules: see Sword).
const FERRULE_CLEAR = 0.0003;
const ferruleRadius = (archetype: ArchetypeKey, end: 'top' | 'bottom', own: number) =>
  Math.max(own, (gripEndReach(archetype, end) + FERRULE_CLEAR) / MOUTH);
// Open ferrule with a rolled lip, a chased line and a dark seat. Work in
// mm measured from the mouth, then turn the section in ascending Y order.
function fittedCollar(radius: number, h: number, top: boolean, wire: boolean) {
  // On bare wood the pommel neck sets the minimum width of the rolled lip.
  const bore = top ? radius : Math.max(radius, 0.01215);
  const r = (bore + FERRULE_CLEAR) * 1000 + 0.8;
  // Turn the lip inward over the valleys of the last wire turn.
  const mouth = r - (wire ? 1.68 : .8);
  const seat = 2000 * h;
  const profile: [number, number][] = [
    [0, 2.5], [mouth, 2.5], [mouth, 0.3], [mouth + 0.3, 0], [r + 0.3, 0.2],
    [r + 0.5, 0.8], [r + 0.3, 1.4], [r, 1.7], [r, 1.95],
    [r, 4.17], [r - 0.22, 4.45], [r, 4.73],
    [r, seat - 1.2], [r, seat - 0.4], [r - 0.4, seat], [0, seat],
  ];
  const section = roundCorners(top ? profile : profile.reverse(), 0.15, LOW_TIER ? 1 : 2);
  const pts = section.map(([x, y]) => new THREE.Vector2(x / 1000, (top ? 1 : -1) * (y / 1000 - h)));
  const geo = new THREE.LatheGeometry(pts, LOW_TIER ? 64 : 128);
  const uv = geo.getAttribute('uv'), count = uv.count;
  const edge = new Float32Array(count), recess = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const [x, y] = section[i % section.length];
    const groove = Math.abs(y - 4.45);
    edge[i] = THREE.MathUtils.smoothstep(x - r, 0, 0.45);
    recess[i] = Math.max(1 - THREE.MathUtils.smoothstep(groove, 0.08, 0.32),
      0.8 * THREE.MathUtils.smoothstep(y, seat - 1.2, seat - 0.45),
      y < 3 ? 1 - THREE.MathUtils.smoothstep(x - r, -0.75, -0.22) : 0);
    uv.setXY(i, uv.getX(i) * 2 * Math.PI * radius, y / 1000);
  }
  geo.setAttribute('surfEdge', new THREE.BufferAttribute(edge, 1));
  geo.setAttribute('surfRecess', new THREE.BufferAttribute(recess, 1));
  return geo.scale(1, 1, GRIP_FLATTEN);
}

// The guard's central block: a short barrel with chamfered ends, from `bottom` below the cross's centre line
// to h above it (the same depth of chamfer at both ends).
const block = (r: number, h: number, bottom: number): [number, number][] => [[0, -bottom], [r * 0.88, -bottom], [r, -bottom + h * 0.55], [r, h * 0.45], [r * 0.88, h], [0, h]];

export function HiltDetails({ ferrules = true, topFerrule = true, bottomFerrule = true, shape, wrap, tone, archetype, color, emissive, emissiveIntensity, roughness, guard, guardY, gripTopY, gripBottomY }: HiltDetailsProps) {
  // Brass and bronze age to a brown-green patina, iron and steel to rust.
  // Turned parts are cleaner than the forged guard: the tone's marks at × 0.7.
  const hero = archetype === 'longsword';
  const metal = tone === 'brass' || tone === 'bronze' ? 'copper' : 'iron';
  const fit = surface(metal, undefined, undefined, finerMetal(archetype) ? { hero: true, bastard: archetype === 'bastardSword' } : { quiet: true });
  const r = HILT_DETAIL_RECIPES[archetype], h = ferruleHalfHeight(archetype);
  const b = guardBlock(archetype, guard);
  // Oval like the grip, and as broad as the grip across the blade's plane (the Viking grip).
  const sectionX = getGripDetailRecipe(archetype).sectionX ?? 1;
  const length = gripTopY - gripBottomY - h;
  const top = hero ? wrappedEnd(archetype, 'top', length, 1.5 * h, shape, wrap) : ferruleRadius(archetype, 'top', r.topSpacerRadiusBottom);
  const bottom = hero ? wrappedEnd(archetype, 'bottom', length, 1.5 * h, shape, wrap) : ferruleRadius(archetype, 'bottom', r.bottomSpacerRadiusTop);
  const geos = useMemo(() => ({
    block: b.shown ? turnedGeometry(block(b.radius, b.halfHeight, b.bottom), { flatten: b.flatten, segments: 64 }) : null,
    top: hero ? fittedCollar(top, h, true, wrap === 'wire') : turnedGeometry(ferrule(top, h), { flatten: GRIP_FLATTEN, segments: 64, bevel: 0.0004 }),
    bottom: hero ? fittedCollar(bottom, h, false, wrap === 'wire') : turnedGeometry(ferrule(bottom, h), { flatten: GRIP_FLATTEN, segments: 64, bevel: 0.0004 }),
  }), [hero, top, bottom, h, wrap, b.shown, b.radius, b.halfHeight, b.bottom, b.flatten]);
  useEffect(() => () => Object.values(geos).forEach((g) => g?.dispose()), [geos]);
  const material = (s: typeof fit) => <meshStandardMaterial key={s.key} {...s.props} color={color} metalness={1} roughness={roughness} emissive={emissive} emissiveIntensity={emissiveIntensity} />;
  return (
    <>
      {geos.block && <mesh geometry={geos.block} position={[0, guardY, 0]}>{material(fit)}</mesh>}
      {ferrules && topFerrule && <mesh geometry={geos.top} position={[0, gripTopY - h, 0]} scale={[sectionX, 1, 1]}>{material(fit)}</mesh>}
      {ferrules && bottomFerrule && <mesh geometry={geos.bottom} position={[0, gripBottomY + h, 0]} scale={[sectionX, 1, 1]}>{material(fit)}</mesh>}
    </>
  );
}
