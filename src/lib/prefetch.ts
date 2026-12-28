import type { ArchetypeKey, SwordConfig } from '../store/configStore';

// Lightweight UI-to-scene prefetch bridge (no three.js import, so the entry chunk stays lean).
// Scene.tsx registers the 3D fitting prefetchers once the scene chunk loads.
type ArchetypePrefetcher = (key: ArchetypeKey) => void;
type FormPrefetcher = (config: SwordConfig, formId: string) => void;
let archetypePrefetcher: ArchetypePrefetcher | null = null;
let formPrefetcher: FormPrefetcher | null = null;

export function setArchetypePrefetcher(fn: ArchetypePrefetcher | null) {
  archetypePrefetcher = fn;
}

export function setFormPrefetcher(fn: FormPrefetcher | null) {
  formPrefetcher = fn;
}

/** Warms the initial Form's 3D fittings for a sword type (called on card hover/focus). */
export function prefetchArchetype(key: ArchetypeKey) {
  archetypePrefetcher?.(key);
}

/** Warms a specific Form's 3D fittings for the current sword type (called on Form list hover/focus). */
export function prefetchForm(config: SwordConfig, formId: string) {
  formPrefetcher?.(config, formId);
}

const warmedImages = new Set<string>();

/** Pre-fetches and decodes UI images in the background so cards and the scroll appear without pop-in. */
export function prefetchImages(urls: string[]) {
  if (typeof window === 'undefined') return;
  for (const url of urls) {
    if (warmedImages.has(url)) continue;
    warmedImages.add(url);
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  }
}

const BASE = import.meta.env.BASE_URL;
const SCROLL_IMAGES = [
  `${BASE}scroll/parchment.webp`,
  `${BASE}scroll/roller.webp`,
  `${BASE}scroll/edge-l.svg`,
  `${BASE}scroll/edge-r.svg`,
];

/** Warms the Historical Scroll's parchment and roller artwork once the user is in the forge. */
export function prefetchScrollArt() {
  prefetchImages(SCROLL_IMAGES);
}
