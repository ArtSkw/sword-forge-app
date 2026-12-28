import { useEffect, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { makeEmber } from './ember';

// When a part is swapped (its key changes) it comes hot, like metal fresh from the fire, and cools (see ember).
// Nothing moves, so nothing overlaps. Leather and cord do not glow; they take a soft lift of light instead.
// Off on the first mount, on a change of sword type (`scope`), and with reduced motion.

const MS = 920, SOFT_MS = 700, RISE = 0.12, HOT_RISE = 0.05;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIFT = new THREE.Color('#fff1dc');

type Saved = { mat: THREE.MeshStandardMaterial; color: THREE.Color; intensity: number };
// Each material's own emissive, recorded once and kept until its glow is over, so a glow that restarts
// before the last one has cooled never mistakes the hot colour for the material's own.
const ORIGINAL = new WeakMap<THREE.Material, Saved>();
function own(m: THREE.MeshStandardMaterial): Saved {
  let o = ORIGINAL.get(m);
  if (!o) { o = { mat: m, color: m.emissive.clone(), intensity: m.emissiveIntensity }; ORIGINAL.set(m, o); }
  return o;
}
// Materials are three.js objects owned by the scene, changed in place each frame (not React state).
function glowTo(list: Saved[], tint: THREE.Color, peak: number, glow: number) {
  for (const s of list) {
    s.mat.emissive.copy(s.color).lerp(tint, glow);
    s.mat.emissiveIntensity = s.intensity + (peak - s.intensity) * glow;
  }
}
function release(list: Saved[]) {
  for (const s of list) { s.mat.emissive.copy(s.color); s.mat.emissiveIntensity = s.intensity; ORIGINAL.delete(s.mat); }
}

export function Beat({ k, scope, soft = false, children }: { k: string; scope: string; soft?: boolean; children: ReactNode }) {
  const group = useRef<THREE.Group>(null);
  const start = useRef<number | null>(null);
  const saved = useRef<Saved[]>([]);
  const ember = useRef<ReturnType<typeof makeEmber> | null>(null);
  const lastScope = useRef(scope), lastKey = useRef(k);
  useEffect(() => {
    const sameScope = lastScope.current === scope, changed = lastKey.current !== k;
    lastScope.current = scope; lastKey.current = k;
    // A restart keeps the materials already glowing, so all of them cool back to their own colour.
    if (sameScope && changed && !reduceMotion()) start.current = performance.now();
    // A new sword type mid-glow: put every material back as it was.
    if (!sameScope && start.current !== null) {
      release(saved.current); start.current = null; saved.current = [];
      ember.current?.clear(); ember.current = null;
    }
  }, [k, scope]);
  useEffect(() => { const list = saved, hot = ember; return () => { release(list.current); hot.current?.clear(); hot.current = null; }; }, []);
  useFrame(() => {
    const g = group.current;
    if (!g || start.current === null) return;
    if (!soft) {
      const t = (performance.now() - start.current) / MS;
      if (t >= 1) { ember.current?.clear(); ember.current = null; start.current = null; return; }
      // Hot at once, then cooling as metal does: fast at first, then a long, soft end as it darkens.
      (ember.current ??= makeEmber(g)).set(t < HOT_RISE ? 0.6 + 0.4 * (t / HOT_RISE) : (1 - (t - HOT_RISE) / (1 - HOT_RISE)) ** 1.9);
      return;
    }
    // Collect the part's materials every frame of the glow (a swap can bring new ones mid-glow).
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && 'emissive' in m && !saved.current.some((s) => s.mat === m)) saved.current.push(own(m));
    });
    const t = Math.min(1, (performance.now() - start.current) / SOFT_MS);
    // Quick rise, long smooth cooling.
    const glow = t < RISE ? t / RISE : (1 - (t - RISE) / (1 - RISE)) ** 2.2;
    if (t >= 1) { release(saved.current); start.current = null; saved.current = []; return; }
    glowTo(saved.current, LIFT, 0.12, glow);
  });
  return <group ref={group}>{children}</group>;
}
