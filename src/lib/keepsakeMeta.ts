import { LOW_TIER } from './tier';
import type { SwordConfig } from '../store/configStore';

// Pure metadata & types for keepsakes (no Three.js import, so the entry bundle stays lightweight).

export type KeepsakeId = 'edge' | 'hilt' | 'forge' | 'phone' | 'card';

export type KeepsakeMeta = {
  id: KeepsakeId;
  name: string;
  badge: string;
  aspect: string;
  note: string;
  hasBokeh: boolean;
};

export const KEEPSAKES: KeepsakeMeta[] = [
  {
    id: 'edge',
    name: 'The Edge',
    badge: LOW_TIER ? '2.5K · 16:9' : '4K · 16:9',
    aspect: '16 / 9',
    note: 'Razor-sharp 3/4 study of the crossguard and fuller sweeping into soft focus.',
    hasBokeh: true,
  },
  {
    id: 'hilt',
    name: 'The Hilt',
    badge: LOW_TIER ? '2.5K · 16:9' : '4K · 16:9',
    aspect: '16 / 9',
    note: 'Complete sculpted portrait of pommel, grip, crossguard and blade root.',
    hasBokeh: true,
  },
  {
    id: 'forge',
    name: 'Full Forge',
    badge: LOW_TIER ? '2.5K · 16:9' : '4K · 16:9',
    aspect: '16 / 9',
    note: 'Full-length desktop wallpaper against the glowing medieval hearth.',
    hasBokeh: false,
  },
  {
    id: 'phone',
    name: 'Phone Lockscreen',
    badge: '9:16',
    aspect: '9 / 16',
    note: 'Heroic vertical wallpaper with clean dark space above for your clock.',
    hasBokeh: false,
  },
  {
    id: 'card',
    name: 'Armory Card',
    badge: '3:4 · Era Plate',
    aspect: '3 / 4',
    note: 'Period-framed collector’s card with upright sword, stats and smith’s verdict.',
    hasBokeh: false,
  },
];

export type RenderProgress = {
  /** 0..1 overall progress */
  progress: number;
  /** Short evocative forge stage label */
  stage: string;
  /** Optional secondary detail (e.g. "12 / 16") */
  detail?: string;
  /** Live preview canvas updated as optical bokeh samples converge */
  previewCanvas?: HTMLCanvasElement;
};

export type RenderOptions = {
  config: SwordConfig;
  bladeName: string;
  showTitle: boolean;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
};

export type RenderedKeepsake = {
  id: KeepsakeId;
  blob: Blob;
  filename: string;
  previewUrl: string;
  width: number;
  height: number;
};

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
