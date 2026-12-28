import { useEffect, useMemo } from 'react';
import type * as THREE from 'three';

// Bounded ref-counted LRU cache for procedurally generated or deformed BufferGeometries.
// Comparing variants back and forth (A -> B -> C -> A) becomes 0 ms instead of rebuilding meshes on CPU,
// while ref-counting guarantees an active geometry is never disposed on eviction.
const MAX_ENTRIES = 32;

type Entry = { geo: THREE.BufferGeometry; refs: number };
const cache = new Map<string, Entry>();

function touch(key: string, entry: Entry) {
  cache.delete(key);
  cache.set(key, entry);
}

function evict() {
  if (cache.size <= MAX_ENTRIES) return;
  for (const [k, entry] of cache) {
    if (cache.size <= MAX_ENTRIES) break;
    if (entry.refs > 0) continue;
    cache.delete(k);
    entry.geo.dispose();
  }
}

/** Pre-populates a geometry in the cache ahead of first render (used during EntryScreen for all 7 opening blades). */
export function warmCachedGeometry(key: string, build: () => THREE.BufferGeometry) {
  if (cache.has(key)) return;
  cache.set(key, { geo: build(), refs: 0 });
  evict();
}

/**
 * Returns a cached BufferGeometry for `key` (or builds it once via `build`).
 * If `build()` returns `shared` (an unmodified loaded GLB owned by fittings.ts), it bypasses the cache
 * and is never disposed here.
 */
export function useCachedGeometry(
  key: string,
  build: () => THREE.BufferGeometry,
  shared?: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const { geo, cached } = useMemo(() => {
    const hit = cache.get(key);
    if (hit) {
      touch(key, hit);
      return { geo: hit.geo, cached: true };
    }
    const built = build();
    if (built === shared) return { geo: built, cached: false };
    cache.set(key, { geo: built, refs: 0 });
    return { geo: built, cached: true };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (!cached) return;
    const entry = cache.get(key);
    if (entry) {
      entry.refs++;
      touch(key, entry);
    }
    return () => {
      const cur = cache.get(key);
      if (cur) {
        cur.refs = Math.max(0, cur.refs - 1);
        evict();
      }
    };
  }, [key, cached]);

  return geo;
}
