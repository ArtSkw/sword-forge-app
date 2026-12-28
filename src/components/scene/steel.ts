import * as THREE from 'three';
import { typeConfig, type ArchetypeKey, type SteelFinish } from '../../store/configStore';
import { getBladePhysicalRecipe } from '../../presets/materialRecipes';
import { offersPatternWelded } from '../../presets/finishCharacter';
import { surface } from './surface';

// The steel's look comes from the shared surface shader: the finish layer (texture-driven, set per sword
// type through uniforms) under the age layers.
// One steel material per finish, made once and never disposed: each keeps its own program (clearcoat on
// Polished, the core map on pattern-welded), so switching the finish, the type or the age never compiles
// once the program is built. Only the Swiss profile has its own grind among the bastard sword blades.
const STEEL = new Map<string, THREE.MeshPhysicalMaterial>();
const key = (finish: SteelFinish, type: ArchetypeKey, swiss: boolean) =>
  `${finish}-${swiss ? 'swiss' : type}`;
const FINISHES: SteelFinish[] = ['polished', 'satin', 'patternWelded'];

export function steelMaterial(finish: SteelFinish, archetype: ArchetypeKey, swiss = false): THREE.MeshPhysicalMaterial {
  const id = key(finish, archetype, swiss);
  if (!STEEL.has(id)) {
    const estoc = archetype === 'estoc', bastard = archetype === 'bastardSword', great = archetype === 'greatsword', hero = archetype === 'longsword' || estoc || great || (bastard && !swiss), arming = archetype === 'armingSword';
    const wear = surface('blade', undefined, undefined, { hero, arming, swiss, viking: archetype === 'vikingSword', falchion: archetype === 'falchion', estoc, bastard, great, pattern: finish === 'patternWelded' });
    const m = new THREE.MeshPhysicalMaterial({ metalness: 1, anisotropyRotation: Math.PI / 2 });
    m.onBeforeCompile = wear.props.onBeforeCompile;
    m.customProgramCacheKey = wear.props.customProgramCacheKey;
    STEEL.set(id, m);
  }
  return STEEL.get(id)!;
}

// Sets the material's age- and type-dependent values (none of them changes the program).
export function updateSteel(finish: SteelFinish, color: string, age: number, archetype: ArchetypeKey, swiss = false) {
  const m = steelMaterial(finish, archetype, swiss), phys = getBladePhysicalRecipe(age, finish, archetype);
  m.color.set(color);
  m.transparent = false; m.opacity = 1;   // a sword left during its fade-in keeps nothing of it
  m.roughness = phys.roughness;
  m.clearcoat = phys.clearcoat;
  m.clearcoatRoughness = phys.clearcoatRoughness;
  m.anisotropy = phys.anisotropy;
}

/** The opening Form's blade steel material for a sword type, configured for program warming. */
export function openingSteel(type: ArchetypeKey): THREE.MeshPhysicalMaterial {
  const cfg = typeConfig(type);
  const swiss = type === 'bastardSword' && cfg.blade.profile === 'fullered';
  const f = cfg.finish.steelFinish;
  const m = steelMaterial(f, type, swiss), phys = getBladePhysicalRecipe(0, f, type);
  m.clearcoat = phys.clearcoat;
  m.anisotropy = phys.anisotropy;
  return m;
}

/** The steels not made yet (`first`'s before the others), made now with the values that decide their program (clearcoat, anisotropy), for warming. */
export function unmadeSteels(first: ArchetypeKey): THREE.MeshPhysicalMaterial[] {
  const materials: THREE.MeshPhysicalMaterial[] = [];
  const types: ArchetypeKey[] = ['falchion', 'estoc', 'longsword', 'bastardSword', 'greatsword', 'armingSword', 'vikingSword'];
  for (const type of types.sort((a, b) => Number(b === first) - Number(a === first))) for (const swiss of type === 'bastardSword' ? [true, false] : [false]) for (const f of FINISHES) {
    if ((f === 'patternWelded' && !offersPatternWelded(type)) || STEEL.has(key(f, type, swiss))) continue;
    const m = steelMaterial(f, type, swiss), phys = getBladePhysicalRecipe(0, f, type);
    m.clearcoat = phys.clearcoat;
    m.anisotropy = phys.anisotropy;
    materials.push(m);
  }
  return materials;
}
