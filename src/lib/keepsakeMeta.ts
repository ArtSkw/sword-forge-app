import { LOW_TIER } from './tier';
import type { SwordConfig } from '../store/configStore';

// Pure metadata & types for keepsakes (no Three.js import, so the entry bundle stays lightweight).

export type KeepsakeId = 'study' | 'wallpaper' | 'card';

// A phone gets its Wallpaper at its own screen's shape and size (the point-down hilt under the clock); everything
// else gets the 16:9 desktop composition.
export const PHONE_KEEPSAKES = typeof window !== 'undefined'
  && matchMedia('(pointer: coarse)').matches
  && Math.min(screen.width, screen.height) < 600;

/** The phone's screen in device pixels, portrait, its long side held to 2796 (the largest current phone). */
function phoneScreen(): [number, number] {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = Math.min(screen.width, screen.height) * dpr, h = Math.max(screen.width, screen.height) * dpr;
  const k = Math.min(1, 2796 / h);
  return [Math.round(w * k), Math.round(h * k)];
}

/** The size each keepsake is made at (before the GPU's own limit, see keepsakeRenderer). */
export function keepsakeSize(id: KeepsakeId): [number, number] {
  if (id === 'card') return LOW_TIER ? [1800, 2400] : [2400, 3200];
  if (id === 'wallpaper' && PHONE_KEEPSAKES) return phoneScreen();
  return LOW_TIER ? [2560, 1440] : [3840, 2160];
}

/** The Armory Card's frame, in fractions of the card: [left, top, right, bottom] of its windows, and its band. */
export const ERA_FRAME_GEO = {
  chamber: [0.131, 0.099, 0.869, 0.658] as const,
  plaque: [0.131, 0.738, 0.869, 0.902] as const,
  bandIn: 0.046,
  bandW: 0.033,
  dividerH: 0.0135,
};

/** Pixel rect of a window of the card's frame: [x, y, w, h]. */
export function eraWindow(which: 'chamber' | 'plaque', W: number, H: number): [number, number, number, number] {
  const [l, t, r, b] = ERA_FRAME_GEO[which];
  return [l * W, t * H, (r - l) * W, (b - t) * H];
}

export type KeepsakeMeta = {
  id: KeepsakeId;
  name: string;
  /** Under the shot, on the plate */
  caption: string;
  /** The stage verbs while it is forged, each held at least 900 ms */
  verbs: string[];
  /** width / height */
  aspect: number;
  width: number;
  height: number;
};

function meta(id: KeepsakeId, name: string, caption: string, verbs: string[]): KeepsakeMeta {
  const [width, height] = keepsakeSize(id);
  return { id, name, caption, verbs, aspect: width / height, width, height };
}

export const KEEPSAKES: KeepsakeMeta[] = [
  meta('study', 'Close Study', 'The cross, by firelight', ['Catching the firelight…', 'Stamping the finish…']),
  meta('wallpaper', 'Wallpaper', PHONE_KEEPSAKES ? 'The hilt, under your clock' : 'The whole sword, for your screen', ['Catching the firelight…', 'Stamping the finish…']),
  meta('card', 'Armory Card', 'Its measure, and Gustav’s word', ['Setting the plate…']),
];

/** The keepsakes' file format: JPEG at 0.92, no alpha. */
export const KEEPSAKE_MIME = 'image/jpeg';
export const KEEPSAKE_EXT = 'jpg';

/** "4K" only where it is true: low-tier devices make the set at 2560 px. */
export const RESOLUTION_LABEL = LOW_TIER ? '2.5K' : '4K';

export type RenderProgress = {
  /** Which keepsake of the set, 0-based */
  index: number;
  id: KeepsakeId;
  /** 0..1 within this keepsake */
  progress: number;
  /** Live preview, updated as the depth-of-field samples converge */
  previewCanvas?: HTMLCanvasElement;
};

export type RenderedKeepsake = {
  id: KeepsakeId;
  /** The file (JPEG) */
  blob: Blob;
  filename: string;
  /** A small copy of the file for the dialog (sized by RenderOptions.previewPx), not the file itself */
  previewUrl: string;
  width: number;
  height: number;
};

export type RenderOptions = {
  config: SwordConfig;
  bladeName: string;
  /** Size of the live preview canvas's long side in px */
  previewPx?: number;
  signal?: AbortSignal;
  /** Spread a keepsake's depth-of-field samples over at least this long (ms), so the image resolves as the bar fills */
  paceMs?: (id: KeepsakeId) => number;
  onProgress?: (p: RenderProgress) => void;
  /** Awaited before each keepsake, while the live scene runs (the Claim flow flies the camera to the next shot) */
  beforeItem?: (index: number, id: KeepsakeId) => Promise<void>;
  /** Awaited after each keepsake, before the next starts (the Claim flow's beat at each boundary) */
  afterItem?: (index: number, rendered: RenderedKeepsake) => Promise<void>;
};

export type RenderedSet = {
  items: RenderedKeepsake[];
  /** The zip of the three images, built when it is asked for (on Download), not while forging */
  zip: () => Promise<Blob>;
  zipName: string;
};

let dialogChunk: Promise<typeof import('../components/forge/ClaimModal')> | null = null;
/** The Claim dialog's code: one fetch, shared by the preload, the lazy component and the buttons that open it. */
export function loadClaimDialog() {
  return (dialogChunk ??= import('../components/forge/ClaimModal').catch((e) => { dialogChunk = null; throw e; }));
}

/** What Claim cannot open without: the dialog and the renderer that takes its pictures. */
export async function loadClaim() {
  const [dialog] = await Promise.all([loadClaimDialog(), import('./keepsakeRenderer')]);
  return dialog;
}

/**
 * The dialog's and the renderer's code, the title plate's type and the forge's backdrop, fetched ahead (as the pointer
 * or the focus reaches "Keep this sword", or the More menu opens), so Claim opens at once.
 */
export function preloadClaim() {
  void loadClaimDialog().catch(() => undefined);
  void import('./keepsakeRenderer').then((m) => {
    void Promise.all([m.loadPlateFonts(), m.loadForgeBg()]).catch(() => undefined);
    const warm = () => m.warmGrain();
    const ric = globalThis.requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    if (ric) ric(warm, { timeout: 1200 });
    else setTimeout(warm, 200);
  }).catch(() => undefined);
}
