import * as THREE from 'three';
import { getKeepsakeScene, syncKeepsakeLighting, type KeepsakeMood } from './keepsakeSource';
import { getSwordLayout } from '../components/scene/swordLayout';
import { fittingsSettled } from '../components/scene/fittings';
import { bladeSpec, halfWidths } from './bladeSpec';
import { currentForm, matchesForm } from './forms';
import { swordPhysics } from './physics';
import { smithVerdict } from './verdict';
import { sanitizeBladeName } from './shareUrl';
import { buildZip, type ZipEntry } from './zip';
import { LOW_TIER } from './tier';
import { plateShift } from './forgeFire';
import { drawEraFrame, type EraId } from './eraFrame';
import { paintBlurred } from './softBlur';
import { SWORD_TYPES } from '../presets/swordTypes';
import { useConfigStore, type ArchetypeKey, type SwordConfig } from '../store/configStore';
import {
  ERA_FRAME_GEO,
  KEEPSAKE_EXT,
  KEEPSAKE_MIME,
  KEEPSAKES,
  PHONE_KEEPSAKES,
  eraWindow,
  keepsakeSize,
  type KeepsakeId,
  type RenderOptions,
  type RenderedKeepsake,
  type RenderedSet,
} from './keepsakeMeta';
import type { ClaimPose, ScreenRect } from './claimCamera';

// The three keepsakes: Close Study (a macro of the cross and blade root), Wallpaper (the whole sword for a desktop,
// the point-down hilt at a phone's own size) and the Armory Card. The sword is always our own 3D render, taken
// from the live scene's renderer; the light, haze, embers and type around it are drawn here.

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // Vogel spiral disk

/** Claim's live camera for a shot: looking from `position` at `target`, `up` its vertical, its frame filling `rect`. */
export function poseLookingAt(position: THREE.Vector3, target: THREE.Vector3, up: THREE.Vector3, fov: number, rect: ScreenRect): ClaimPose {
  const m = new THREE.Matrix4().lookAt(position, target, up);
  return { position: position.clone(), quaternion: new THREE.Quaternion().setFromRotationMatrix(m), fov, rect: { ...rect }, target: target.clone() };
}
const BASE = import.meta.env.BASE_URL;

// Yield to the browser between samples: paces with requestAnimationFrame when visible, and falls back to a short
// timer if the tab is hidden mid-render so forging never stalls.
const nextFrame = () =>
  new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    requestAnimationFrame(done);
    setTimeout(done, 32);
  });

const abortError = () => new DOMException('Aborted', 'AbortError');

const ERA_BY_ARCHETYPE: Record<ArchetypeKey, EraId> = {
  vikingSword: 'viking',
  armingSword: 'medieval',
  falchion: 'medieval',
  longsword: 'gothic',
  bastardSword: 'gothic',
  estoc: 'renaissance',
  greatsword: 'renaissance',
};

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'sword';
}

/** The sword's name for files: the name on the plate, else its Form's, else its type's. */
export function fileTitle(config: SwordConfig, bladeName: string): string {
  return sanitizeBladeName(bladeName) || currentForm(config)?.name || SWORD_TYPES[config.archetype].name;
}

/** The line under the name on a keepsake: the type, and the Form's era if it has one. */
export function subtitleOf(config: SwordConfig): string {
  const preset = SWORD_TYPES[config.archetype];
  const form = currentForm(config);
  return form ? `${preset.name} · ${form.era}` : preset.name;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configSeed(config: SwordConfig, salt: number): number {
  const s = `${config.archetype}|${config.form ?? ''}|${config.blade.profile ?? ''}|${config.guard.style}|${config.pommel.style}|${salt}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let cachedBg: HTMLImageElement | null = null;
export async function loadForgeBg(): Promise<HTMLImageElement | null> {
  if (cachedBg && cachedBg.complete && cachedBg.naturalWidth > 0) return cachedBg;
  const img = await loadImage(`${BASE}background.webp`);
  if (img) cachedBg = img;
  return img;
}

/** Every face the keepsakes set type in, loaded before any text is drawn or measured on a canvas (`text`: the name, whose glyphs may live in another subset of the face). */
export async function loadKeepsakeFonts(text?: string) {
  if (!document.fonts) return;
  const faces = ['500 40px "Cinzel"', '600 40px "Cinzel"', '400 20px "Alegreya"', '500 20px "Alegreya"', 'italic 400 20px "Alegreya"'];
  await Promise.all(faces.map((f) => document.fonts.load(f, text ? `${text}${text.toUpperCase()}A` : undefined))).catch(() => undefined);
}

/** The two faces of a title plate, which the Close Study is framed around: enough to measure it. */
export async function loadPlateFonts(text?: string) {
  if (!document.fonts) return;
  await Promise.all(['500 40px "Cinzel"', '400 20px "Alegreya"'].map((f) => document.fonts.load(f, text ? `${text}${text.toUpperCase()}A` : undefined))).catch(() => undefined);
}

function clampSize(gl: THREE.WebGLRenderer, w: number, h: number): [number, number] {
  const raw = gl.getContext();
  const maxRb = (raw.getParameter(raw.MAX_RENDERBUFFER_SIZE) as number) || 4096;
  const maxVp = raw.getParameter(raw.MAX_VIEWPORT_DIMS) as Int32Array | number[] | undefined;
  const maxW = Math.min(maxRb, maxVp?.[0] ?? 4096);
  const maxH = Math.min(maxRb, maxVp?.[1] ?? 4096);
  const scale = Math.min(1, maxW / w, maxH / h);
  return [Math.round(w * scale), Math.round(h * scale)];
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

// ─── Backdrops ────────────────────────────────────────────────────────────────────────────────────────────────

/** Close Study: near black, the hearth's glow low on the left, a cool counter-glow from the windows high right. */
function drawCinemaBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.fillStyle = '#040302';
  ctx.fillRect(0, 0, W, H);
  const gx = W * 0.24, gy = H * 0.78;
  const fire = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(W, H) * 0.7);
  fire.addColorStop(0, 'rgba(186, 86, 26, 0.28)');
  fire.addColorStop(0.32, 'rgba(120, 48, 15, 0.13)');
  fire.addColorStop(0.68, 'rgba(34, 16, 8, 0.04)');
  fire.addColorStop(1, 'rgba(4, 3, 2, 0)');
  ctx.fillStyle = fire;
  ctx.fillRect(0, 0, W, H);
  const cx = W * 0.82, cy = H * 0.18;
  const cool = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.56);
  cool.addColorStop(0, 'rgba(102, 132, 170, 0.12)');
  cool.addColorStop(0.5, 'rgba(48, 64, 88, 0.04)');
  cool.addColorStop(1, 'rgba(4, 3, 2, 0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, W, H);
}

/** Wallpaper: the forge's own plate, softened, with its vignette. On a phone the top 30 % stays near black for the clock. */
function drawForgeBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, bg: HTMLImageElement | null, portrait: boolean) {
  ctx.fillStyle = '#050302';
  ctx.fillRect(0, 0, W, H);
  if (bg) {
    const blurPx = Math.round(Math.max(W, H) * 0.0085);
    const pad = blurPx * 2;
    const scale = Math.max((W + pad * 2) / bg.width, (H + pad * 2) / bg.height);
    const drawW = bg.width * scale, drawH = bg.height * scale;
    const shift = portrait ? Math.min(plateShift(W, H) * 0.85, (drawW - W) / 2) : 0;
    paintBlurred(ctx, W, H, blurPx, (g) => g.drawImage(bg, (W - drawW) / 2 + shift, (H - drawH) / 2, drawW, drawH));
  }
  ctx.save();
  const cx = W * 0.5, cy = H * (portrait ? 0.56 : 0.48), rx = W * 0.58, ry = H * 0.65;
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const radial = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  radial.addColorStop(0, 'rgba(3, 2, 1, 0.70)');
  radial.addColorStop(0.45, 'rgba(3, 2, 1, 0.50)');
  radial.addColorStop(0.75, 'rgba(3, 2, 1, 0.22)');
  radial.addColorStop(1, 'rgba(3, 2, 1, 0.06)');
  ctx.fillStyle = radial;
  ctx.fillRect(-cx / rx, -cy / ry, W / rx, H / ry);
  ctx.restore();
  const lin = ctx.createLinearGradient(0, 0, 0, H);
  if (portrait) {
    lin.addColorStop(0, 'rgba(3, 2, 1, 0.97)');
    lin.addColorStop(0.3, 'rgba(3, 2, 1, 0.9)');
    lin.addColorStop(0.5, 'rgba(3, 2, 1, 0.35)');
    lin.addColorStop(0.8, 'rgba(3, 2, 1, 0.1)');
    lin.addColorStop(1, 'rgba(3, 2, 1, 0.7)');
  } else {
    lin.addColorStop(0, 'rgba(3, 2, 1, 0.54)');
    lin.addColorStop(0.24, 'rgba(3, 2, 1, 0.04)');
    lin.addColorStop(0.74, 'rgba(3, 2, 1, 0.04)');
    lin.addColorStop(1, 'rgba(3, 2, 1, 0.66)');
  }
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, W, H);
}

// ─── Cinematic pass: haze, shafts, embers ─────────────────────────────────────────────────────────────────────

/** Value noise on a lattice x lattice grid, smoothly interpolated and wrapped. */
function vnoise(rand: () => number, n: number) {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  const at = (x: number, y: number) => g[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

/** Behind the sword: a drifting haze, thicker low and toward the hearth, and two faint shafts of window light. */
function drawCineAtmosphere(ctx: CanvasRenderingContext2D, W: number, H: number, seed: number, portrait: boolean) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  // Capped to 200 px on the long side: immediately blurred by 0.6% of max(W,H) (~23 px at 4K), so finer cells
  // are physically erased by the Gaussian while costing ~3x more CPU noise work.
  const k = Math.min(1 / 12, 200 / Math.max(W, H));
  const hw = Math.max(8, Math.round(W * k)), hh = Math.max(8, Math.round(H * k));
  const [c, hctx] = makeCanvas(hw, hh);
  const img = hctx.createImageData(hw, hh);
  const n = vnoise(rand, 64);
  const fx = portrait ? 0.30 : 0.22, fy = portrait ? 0.84 : 0.80; // the hearth corner
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) {
    const u = x / hw, v = y / hh;
    const sx = u * 3.2 + v * 1.1, sy = v * 2.2 - u * 0.5;
    let f = 0, amp = 0.5, fr = 1;
    for (let o = 0; o < 4; o++) { f += amp * n(sx * fr * 3, sy * fr * 3); amp *= 0.5; fr *= 2.03; }
    f = Math.max(0, Math.min(1, (f - 0.38) / 0.5)); f = f * f * (3 - 2 * f);
    const d = Math.hypot((u - fx) * (portrait ? 1 : 1.4), v - fy);
    const near = Math.max(0, 1 - d / 0.95), low = Math.min(1, Math.max(0, (v - 0.12) / 0.7));
    const a = f * (0.16 + 0.5 * near * near) * (0.35 + 0.65 * low);
    const warm = near * near;
    const i = (y * hw + x) * 4;
    img.data[i] = 150 + 105 * warm; img.data[i + 1] = 138 + 12 * warm; img.data[i + 2] = 132 - 60 * warm; img.data[i + 3] = Math.round(255 * Math.min(1, a) * 0.5);
  }
  hctx.putImageData(img, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  paintBlurred(ctx, W, H, Math.round(Math.max(W, H) * 0.006), (g) => g.drawImage(c, 0, 0, W, H));
  ctx.restore();
  release(c);
  // Two soft bands of window light from the upper right, 24° off vertical. A hint, not a beam.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [cx, w, a] of [[0.70, 0.085, 0.068], [0.86, 0.05, 0.05]] as const) paintBlurred(ctx, W, H, Math.round(Math.max(W, H) * 0.012), (g) => {
    g.translate(W * cx, -H * 0.1);
    g.rotate((24 * Math.PI) / 180);
    const shaft = g.createLinearGradient(0, 0, 0, H * 1.25);
    shaft.addColorStop(0, `rgba(196, 210, 232, ${a})`);
    shaft.addColorStop(0.55, `rgba(214, 196, 170, ${a * 0.55})`);
    shaft.addColorStop(1, 'rgba(214, 196, 170, 0)');
    g.fillStyle = shaft;
    g.beginPath();
    g.moveTo(-W * w * 0.5, 0); g.lineTo(W * w * 0.5, 0); g.lineTo(W * w * 1.1, H * 1.25); g.lineTo(-W * w * 1.1, H * 1.25);
    g.closePath();
    g.fill();
  });
  ctx.restore();
}

const CINE_EMBERS = {
  far: { count: 80, r: [0.5, 2.0], alpha: [0.18, 0.6] },                  // pin-points deep in the room
  mid: { count: 48, r: [0.9, 3.6], alpha: [0.35, 1.0], streak: [5, 36] },  // sparks in the sword's plane, mostly small, a few large and hot
  near: { count: 8, r: [24, 110], alpha: [0.03, 0.085] },                 // out-of-focus discs between sword and lens
  lens: { count: 2, r: [130, 240], alpha: [0.04, 0.07] },                 // very large soft embers at the lens, kept to the edges
};
// Landscape: no sparks or discs over the title block (left 34 %, bottom 24 % of the frame).
const CINE_TITLE_KEEPOUT = { x: 0.34, y: 0.76 };

/** In front of the sword: embers at three depths rising from the hearth corner, and a breath of warm haze. */
function drawCineEmbers(ctx: CanvasRenderingContext2D, W: number, H: number, seed: number, portrait: boolean) {
  const rand = mulberry32(seed ^ 0xe3be5);
  const k = Math.min(W, H) / 1440, E = CINE_EMBERS;
  const span = (r: readonly number[]) => r[0] + rand() * (r[1] - r[0]);
  const fx = portrait ? 0.30 : 0.22, fy = portrait ? 0.90 : 0.86;
  const keptOut = (x: number, y: number) => !portrait && x < W * CINE_TITLE_KEEPOUT.x && y > H * CINE_TITLE_KEEPOUT.y;
  // A plume: t is the height above the hearth; it widens and drifts right as it rises.
  const pos = (spread: number): [number, number, number] => {
    const t = Math.pow(rand(), 0.8), side = (rand() - 0.5) * 2;
    const x = fx + t * (portrait ? 0.22 : 0.30) + side * (0.10 + t * spread);
    const y = fy - t * (portrait ? 0.86 : 0.92) + (rand() - 0.5) * 0.08;
    return [x * W, y * H, t];
  };
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < E.far.count; i++) {
    const [x, y, t] = pos(0.55), r = span(E.far.r) * k, a = span(E.far.alpha) * (1 - t * 0.55);
    if (keptOut(x, y) && r > 1.2 * k) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
    g.addColorStop(0, `rgba(255, 190, 110, ${a})`); g.addColorStop(0.5, `rgba(240, 110, 40, ${a * 0.4})`); g.addColorStop(1, 'rgba(200, 60, 10, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill();
  }
  for (let i = 0; i < E.near.count; i++) {
    const [x, y] = pos(0.75), r = (E.near.r[0] + Math.pow(rand(), 1.8) * (E.near.r[1] - E.near.r[0])) * k, a = span(E.near.alpha) * (r > 90 * k ? 0.7 : 1);
    if (keptOut(x, y)) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255, 170, 90, ${a})`); g.addColorStop(0.6, `rgba(255, 150, 70, ${a * 0.85})`); g.addColorStop(1, 'rgba(255, 150, 70, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // Lens embers: huge, very soft, at the edges, so they frame the sword and never sit on it.
  for (let i = 0; i < E.lens.count; i++) {
    const left = i % 2 === 0, r = span(E.lens.r) * k, a = span(E.lens.alpha);
    const x = (left ? 0.02 + rand() * 0.2 : 0.8 + rand() * 0.2) * W, y = (left ? 0.5 + rand() * 0.45 : 0.25 + rand() * 0.7) * H;
    if (!portrait && left && y > H * 0.7) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255, 160, 80, ${a})`); g.addColorStop(0.45, `rgba(255, 130, 55, ${a * 0.7})`); g.addColorStop(1, 'rgba(255, 110, 40, 0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < E.mid.count; i++) {
    const [x, y, t] = pos(0.38), big = Math.pow(rand(), 2.2);
    const r = (E.mid.r[0] + big * (E.mid.r[1] - E.mid.r[0])) * k, a = span(E.mid.alpha) * (1 - t * 0.35), len = span(E.mid.streak) * k * (0.4 + big * 1.2);
    if (keptOut(x, y)) continue;
    const ang = -Math.PI / 2 + 0.38 + (rand() - 0.5) * 1.1; // rising, leaning right, each with its own curl
    const hot = rand() > 0.45;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 7);
    halo.addColorStop(0, `rgba(255, 130, 50, ${a * (0.2 + big * 0.25)})`); halo.addColorStop(1, 'rgba(255, 110, 30, 0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(x, y, r * 7, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    const tr = ctx.createLinearGradient(-len, 0, r, 0);
    tr.addColorStop(0, 'rgba(255, 90, 20, 0)'); tr.addColorStop(0.7, `rgba(255, 140, 50, ${a * 0.55})`);
    tr.addColorStop(1, hot ? `rgba(255, 236, 190, ${a})` : `rgba(255, 176, 90, ${a})`);
    ctx.fillStyle = tr;
    ctx.beginPath();
    ctx.moveTo(-len, 0); ctx.quadraticCurveTo(-len * 0.3, -r, r, -r * 0.9); ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); ctx.quadraticCurveTo(-len * 0.3, r, -len, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  // A breath of warm haze over the lower left, in front of the steel, so the sword sits in the air.
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const hz = ctx.createRadialGradient(fx * W, fy * H, 0, fx * W, fy * H, Math.max(W, H) * 0.62);
  hz.addColorStop(0, 'rgba(255, 128, 48, 0.13)'); hz.addColorStop(0.45, 'rgba(190, 84, 30, 0.05)'); hz.addColorStop(1, 'rgba(120, 50, 20, 0)');
  ctx.fillStyle = hz;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, W: number, H: number, strength: number) {
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.58);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, `rgba(2, 1, 1, ${strength})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

/**
 * A photographic surface, which also breaks up 8-bit banding in the dark gradients: ±1.5/255 of luma noise per
 * pixel and a 2 % film grain about 1.5 px across. Made once as a tile of whole steps of noise, split into the steps
 * that lighten and those that darken; drawing it adds the one and subtracts the other (as getImageData's per-pixel
 * add did, clamped the same way), with no pixel read back. The tile is 510 px: a multiple of 3, so the 1.5 px grain
 * (cells 2, 1, 2, 1 px wide) wraps seamlessly; each keepsake starts the tile at its own seeded offset.
 */
const GRAIN_TILE = 510;
let grainTiles: [HTMLCanvasElement, HTMLCanvasElement] | null = null;

function makeGrainTiles(): [HTMLCanvasElement, HTMLCanvasElement] {
  const N = GRAIN_TILE, gw = N / 1.5;
  let s = 0x2f6b1d35;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const grain = new Float32Array(gw * gw);
  for (let i = 0; i < grain.length; i++) grain[i] = (rnd() - 0.5) * 2 * 255 * 0.02;
  const [up, upCtx] = makeCanvas(N, N), [down, downCtx] = makeCanvas(N, N);
  const u = upCtx.createImageData(N, N), d = downCtx.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    const row = Math.floor(y / 1.5) * gw;
    for (let x = 0; x < N; x++) {
      const n = Math.round((rnd() - 0.5) * 3 + grain[row + Math.floor(x / 1.5)]), i = (y * N + x) * 4;
      u.data[i] = u.data[i + 1] = u.data[i + 2] = Math.max(0, n);
      d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.max(0, -n);
      u.data[i + 3] = d.data[i + 3] = 255;
    }
  }
  upCtx.putImageData(u, 0, 0);
  downCtx.putImageData(d, 0, 0);
  return [up, down];
}

/** Pre-builds the shared grain tiles on idle during preload so the first export has no ~40 ms stall. */
export function warmGrain() {
  grainTiles ??= makeGrainTiles();
}

/** Lays the grain over an opaque canvas: lighten by the one tile, then darken by the other (invert, lighten, invert). */
function drawGrain(ctx: CanvasRenderingContext2D, W: number, H: number, seed: number) {
  const [up, down] = (grainTiles ??= makeGrainTiles());
  const ox = seed % GRAIN_TILE, oy = Math.floor(seed / GRAIN_TILE) % GRAIN_TILE;
  const tile = (c: HTMLCanvasElement) => {
    const p = ctx.createPattern(c, 'repeat')!;
    p.setTransform(new DOMMatrix([1, 0, 0, 1, -ox, -oy]));
    return p;
  };
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = false;
  for (const [op, fill] of [['lighter', tile(up)], ['difference', '#fff'], ['lighter', tile(down)], ['difference', '#fff']] as const) {
    ctx.globalCompositeOperation = op;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

// ─── Type ─────────────────────────────────────────────────────────────────────────────────────────────────────

function trackedWidth(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  const chars = [...text];
  return chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) + (chars.length - 1) * tracking;
}

function drawTrackedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, tracking: number, align: 'left' | 'center' | 'right' = 'left') {
  const chars = [...text];
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + (chars.length - 1) * tracking;
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + tracking;
  }
  ctx.textAlign = prevAlign;
}

/** The widest a landscape title may run, as a share of the frame (ClaimModal's Plate keeps the same number). */
const TITLE_HARD_MAX = 0.225;
/** Where the title plate's type falls: the same sums for the drawing and for the Close Study, which frames around it. */
function titleLayout(ctx: CanvasRenderingContext2D, W: number, H: number, title: string, portrait: boolean) {
  const unit = Math.min(W, H);
  const basePx = portrait ? Math.round(H * 0.017) : Math.round(unit * 0.031);
  const subPx = portrait ? Math.round(basePx * 0.52) : Math.round(unit * 0.0155);
  const padX = Math.round(W * (portrait ? 0.07 : 0.048));
  const maxW = portrait ? W * 0.34 : W * 0.2;
  const upper = title.toUpperCase();
  ctx.font = `500 ${basePx}px "Cinzel", serif`;
  const widthAt = (text: string) => trackedWidth(ctx, text, basePx * 0.14);
  // One line if it fits at 72 % or more; otherwise two, broken at the space nearest the middle.
  let lines = [upper];
  if (widthAt(upper) * 0.72 > maxW && upper.includes(' ')) {
    const spaces = [...upper].map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0);
    const cut = spaces.reduce((best, i) => (Math.abs(i - upper.length / 2) < Math.abs(best - upper.length / 2) ? i : best), spaces[0]);
    lines = [upper.slice(0, cut), upper.slice(cut + 1)];
  }
  const widest = Math.max(...lines.map(widthAt));
  let titlePx = widest > maxW ? Math.max(Math.round(basePx * 0.72), Math.floor((basePx * maxW) / widest)) : basePx;
  // A name with nowhere to break (or one very long word) still runs wide at 72 %: it is then set as small as it
  // takes to stay within TITLE_HARD_MAX of the width.
  if (!portrait && (widest * titlePx) / basePx > W * TITLE_HARD_MAX) titlePx = Math.floor((basePx * W * TITLE_HARD_MAX) / widest);
  const x = padX;
  const ySub = portrait ? Math.round(H * 0.86) : H - padX;
  const yLast = ySub - Math.round(subPx * 1.65);
  const lead = Math.round(titlePx * 1.22);
  const yFirst = yLast - lead * (lines.length - 1);
  const lineW = Math.round(unit * 0.085);
  const lineY = yFirst - Math.round(titlePx * 1.05);
  return { unit, subPx, lines, titlePx, width: (widest * titlePx) / basePx, x, ySub, lead, yFirst, lineW, lineY };
}

/**
 * The name and its subtitle. Landscape: bottom left, its bottom padding equal to its left (4.8 % of the width),
 * and a long name scaled down to stay within 20 % of the width (not below 72 %); a name still too long at 72 %
 * breaks over two lines, and one that cannot break shrinks further (TITLE_HARD_MAX). Phone: small, at the lower
 * left beside the blade (the blade runs down the middle), its subtitle at 86 % of the height, clear of the home
 * indicator.
 */
function drawTitlePlate(ctx: CanvasRenderingContext2D, W: number, H: number, title: string, subtitle: string, portrait: boolean) {
  ctx.save();
  const { unit, subPx, lines, titlePx, x, ySub, lead, yFirst, lineW, lineY } = titleLayout(ctx, W, H, title, portrait);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.45)';
  ctx.lineWidth = Math.max(1, Math.round(unit * 0.0012));
  ctx.beginPath();
  ctx.moveTo(x, lineY);
  ctx.lineTo(x + lineW, lineY);
  ctx.stroke();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
  ctx.shadowBlur = Math.round(unit * 0.016);
  ctx.fillStyle = '#E9D49A';
  ctx.font = `500 ${titlePx}px "Cinzel", serif`;
  lines.forEach((line, i) => drawTrackedText(ctx, line, x, yFirst + i * lead, titlePx * 0.14));
  ctx.shadowBlur = Math.round(unit * 0.01);
  ctx.fillStyle = 'rgba(216, 192, 138, 0.78)';
  ctx.font = `400 ${subPx}px "Alegreya", serif`;
  ctx.fillText(subtitle, x, ySub);
  ctx.restore();
}

// ─── Shots ────────────────────────────────────────────────────────────────────────────────────────────────────

type ShotSpec = {
  camPos: THREE.Vector3;
  target: THREE.Vector3;
  up: THREE.Vector3;
  fov: number;
  aperture: number;
  samples: number;
  mood: KeepsakeMood;
};

/** Local-space bounds of the meshes in the sword group, optionally sliced to [minLocalY, maxLocalY]. */
function swordLocalBounds(group: THREE.Group, maxLocalY?: number, minLocalY?: number): THREE.Box3 {
  const inv = group.matrixWorld.clone().invert();
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  const tmp = new THREE.Box3();
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    tmp.copy(mesh.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld));
    if (maxLocalY !== undefined) {
      if (tmp.min.y > maxLocalY) return;
      tmp.max.y = Math.min(tmp.max.y, maxLocalY);
    }
    if (minLocalY !== undefined) {
      if (tmp.max.y < minLocalY) return;
      tmp.min.y = Math.max(tmp.min.y, minLocalY);
    }
    box.union(tmp);
  });
  return box;
}

/** Projected half-extents of a local box along a view basis. */
function boxExtents(box: THREE.Box3, right: THREE.Vector3, up: THREE.Vector3): { hx: number; hy: number } {
  const c = box.getCenter(new THREE.Vector3());
  const p = new THREE.Vector3();
  let hx = 0, hy = 0;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
    hx = Math.max(hx, Math.abs(p.dot(right)));
    hy = Math.max(hy, Math.abs(p.dot(up)));
  }
  return { hx, hy };
}

function localToWorldShot(group: THREE.Group, local: ShotSpec): ShotSpec {
  const mw = group.matrixWorld;
  return {
    ...local,
    camPos: local.camPos.clone().applyMatrix4(mw),
    target: local.target.clone().applyMatrix4(mw),
    up: local.up.clone().transformDirection(mw).normalize(),
  };
}

function basis(viewDir: THREE.Vector3, rawUp: THREE.Vector3) {
  const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
  const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
  return { right, up };
}

/**
 * Close Study: the cross and the blade root, seen low and along the blade, the sword leaning at about 45°. The whole hilt
 * runs down to the lower left and the blade runs out of the top to the upper right. A macro: STUDY_SCALE frame heights
 * to the metre, less for a long hilt, which takes at most STUDY_HILT_MAX of the height (the cross then sits about the
 * middle). The cross is in focus. Single-edged blades are seen from their edge's side.
 *
 * The pommel's end sits at STUDY_POMMEL in the frame, low in the corner, and gives way only to what is really there:
 * its outline stays above STUDY_FLOOR, and the part of it level with the title plate stays STUDY_GAP to the right of
 * the plate as this name sets it. No title, no plate to keep clear of. `plateAs` stands in for that plate while the
 * name is edited in the live view (there it runs on one line, at a readable size); a file never takes it.
 */
function studyShot(config: SwordConfig, group: THREE.Group, W: number, H: number, title: string, plateAs?: PlateBox | null): ShotSpec {
  const layout = getSwordLayout(config);
  const spec = bladeSpec(config);
  const aspect = W / H, fov = 27, tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const side = spec.singleEdged ? -1 : 1;
  const viewDir = new THREE.Vector3(side * 0.42, -0.24, 0.875).normalize();
  const axis = new THREE.Vector3(0, 1, 0);
  const level = basis(viewDir, axis);
  // Rolled so the sword's line runs from lower left to upper right, STUDY_LEAN above the horizontal.
  const lean = THREE.MathUtils.degToRad(STUDY_LEAN), sin = Math.sin(lean), cos = Math.cos(lean);
  const right = level.right.clone().multiplyScalar(sin).addScaledVector(level.up, cos);
  const up = level.up.clone().multiplyScalar(sin).addScaledVector(level.right, -cos);
  const hilt = layout.guardY + layout.total / 2;
  const onScreen = Math.min(STUDY_SCALE * hilt, STUDY_HILT_MAX); // the hilt's length, in frame heights
  const pommel = new THREE.Vector3(0, -layout.total / 2, 0);
  const dist = (hilt * axis.dot(level.up)) / (2 * tan * onScreen);
  const frameW = 2 * dist * tan * aspect, frameH = 2 * dist * tan;
  // The pommel's outline about its end, in frame fractions: [to the right, upward] for each of its points.
  const outline = outlineFrom(group, pommel, pommel.y + layout.pommelHalfH * 2, right, up).map(([x, y]) => [x / frameW, y / frameH]);
  // (Loops, not Math.min(...): a hilt can have more points than a call takes arguments.)
  let low = 0;
  for (const [, y] of outline) low = Math.min(low, y);
  const py = Math.min(STUDY_POMMEL[1], STUDY_FLOOR + low);
  let px = STUDY_POMMEL[0];
  const plate = plateAs ?? (title ? studyPlate(W, H, title, subtitleOf(config)) : null);
  if (plate) {
    let left = 0;
    for (const [x, y] of outline) if (py - y > plate.top - STUDY_GAP * aspect) left = Math.min(left, x);
    px = Math.min(STUDY_POMMEL_MAX, Math.max(px, plate.right + STUDY_GAP - left));
  }
  // The frame's centre, in the pommel's plane across the view.
  const center = pommel.clone()
    .addScaledVector(right, (0.5 - px) * frameW)
    .addScaledVector(up, (py - 0.5) * frameH);
  const camPos = center.clone().addScaledVector(viewDir, dist);
  // Focus on the cross: the target slides along the line of sight to the cross's depth (the framing is unchanged).
  const target = center.clone().addScaledVector(viewDir, new THREE.Vector3(0, layout.guardY, 0).sub(center).dot(viewDir));
  return { camPos, target, up, fov, aperture: STUDY_APERTURE, samples: LOW_TIER ? 16 : 32, mood: 'study' };
}
const STUDY_SCALE = 2.8;
const STUDY_HILT_MAX = 0.62;
const STUDY_LEAN = 43; // degrees above the horizontal
const STUDY_APERTURE = 0.0022;
const STUDY_POMMEL = [0.28, 0.915]; // x, y in the frame (y down)
const STUDY_POMMEL_MAX = 0.5; // however long the plate, the hilt stays in the picture
const STUDY_FLOOR = 0.962; // the lowest the pommel's outline may come
const STUDY_GAP = 0.02; // between the plate and the pommel, of the frame's width (the preview underlines the name a little past its end)
const STUDY_PLATE_MIN = 0.2; // the least a plate is taken to reach: the preview sets its small type larger than the file

/** A title plate's right end and its top, as fractions of the frame. */
export type PlateBox = { right: number; top: number };

/** The Close Study's title plate for this name, as the file sets it. */
let plateCtx: CanvasRenderingContext2D | null = null;
function studyPlate(W: number, H: number, title: string, subtitle: string): PlateBox | null {
  plateCtx ??= document.createElement('canvas').getContext('2d');
  if (!plateCtx) return null;
  const t = titleLayout(plateCtx, W, H, title, false);
  plateCtx.font = `400 ${t.subPx}px "Alegreya", serif`;
  const width = Math.max(t.width, t.lineW, plateCtx.measureText(subtitle).width);
  return { right: Math.max(STUDY_PLATE_MIN, (t.x + width) / W), top: t.lineY / H };
}

/** The points of the sword's parts below `maxLocalY`, measured from `origin` along `right` and `up` (sword space). */
function outlineFrom(group: THREE.Group, origin: THREE.Vector3, maxLocalY: number, right: THREE.Vector3, up: THREE.Vector3): [number, number][] {
  const inv = group.matrixWorld.clone().invert();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  const out: [number, number][] = [];
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const at = mesh.isMesh && mesh.visible ? mesh.geometry.getAttribute('position') : null;
    if (!at) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i).applyMatrix4(m);
      if (v.y > maxLocalY) continue;
      v.sub(origin);
      out.push([v.dot(right), v.dot(up)]);
    }
  });
  return out;
}

/**
 * Wallpaper, desktop: the whole sword on the diagonal across the forge, as in the app. Every sword is the same
 * length on screen (WALL_LENGTH of the width) unless its guard would then leave the frame, and sits a little right
 * of centre and high, so the pommel keeps clear of the title.
 */
function wallpaperShot(config: SwordConfig, group: THREE.Group, W: number, H: number): ShotSpec {
  const box = swordLocalBounds(group);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const aspect = W / H, fov = 32, tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const tilt = THREE.MathUtils.degToRad(50);
  const viewDir = new THREE.Vector3(0.34, 0.09, 0.935).normalize();
  const { right, up } = basis(viewDir, new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0).normalize());
  const { hx, hy } = boxExtents(box, right, up);
  const seen = getSwordLayout(config).total * Math.sqrt(1 - viewDir.y * viewDir.y); // the sword's length across the view
  const dist = Math.max(seen / (2 * tan * aspect * WALL_LENGTH), hy / (tan * 0.97), hx / (tan * aspect * 0.95)) + size.z * 0.5;
  center.addScaledVector(right, -WALL_SHIFT[0] * 2 * dist * tan * aspect).addScaledVector(up, -WALL_SHIFT[1] * 2 * dist * tan);
  return { camPos: center.clone().addScaledVector(viewDir, dist), target: center, up, fov, aperture: 0.0005, samples: 4, mood: 'wallpaper' };
}
const WALL_LENGTH = 0.66;
const WALL_SHIFT = [0.045, 0.012]; // of the frame's width and height: right and up

/**
 * Wallpaper, phone: point down, the hilt as the subject, directly under the clock; the blade runs off the bottom.
 * Scale s = min(0.50 W / guard span, 0.30 H / hilt length, 0.14 W / blade width); pommel top at 30 % of the height.
 * fov 20, turned 18° and seen from 6° below.
 */
function phoneShot(config: SwordConfig, group: THREE.Group, W: number, H: number): ShotSpec {
  const layout = getSwordLayout(config);
  const spec = bladeSpec(config);
  const fov = 20, tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const yaw = THREE.MathUtils.degToRad(18), below = THREE.MathUtils.degToRad(6);
  const viewDir = new THREE.Vector3(Math.sin(yaw) * Math.cos(below), Math.sin(below), Math.cos(yaw) * Math.cos(below)).normalize();
  const { right } = basis(viewDir, new THREE.Vector3(0, -1, 0));
  const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
  const bladeFoot = layout.bladeY - layout.bladeLen / 2;
  const guardBox = swordLocalBounds(group, bladeFoot + 0.002, bladeFoot - 0.06);
  const guardSpan = Math.max(0.05, boxExtents(guardBox, right, up).hx * 2);
  const hiltLength = bladeFoot + layout.total / 2;
  const hw = halfWidths(spec, 0);
  const s = Math.min((0.5 * W) / guardSpan, (0.3 * H) / hiltLength, (0.14 * W) / (hw.spine + hw.edge)); // px per m
  const dist = H / (2 * tan * s);
  const pommelTop = -layout.total / 2;
  const target = new THREE.Vector3(0, pommelTop + (0.2 * H) / s, 0);
  return { camPos: target.clone().addScaledVector(viewDir, dist), target, up, fov, aperture: 0.0005, samples: 4, mood: 'phone' };
}

/** Armory Card: the whole sword upright, point up, filling 96 % of the chamber's height. */
function cardShot(group: THREE.Group, W: number, H: number): ShotSpec {
  const box = swordLocalBounds(group);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const aspect = W / H, fov = 26, tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const viewDir = new THREE.Vector3(0.38, 0.04, 0.924).normalize();
  const { right, up } = basis(viewDir, new THREE.Vector3(0, 1, 0));
  const { hx, hy } = boxExtents(box, right, up);
  const dist = Math.max(hy / (tan * 0.96), hx / (tan * aspect * 0.86)) + size.z * 0.5;
  return { camPos: center.clone().addScaledVector(viewDir, dist), target: center, up, fov, aperture: 0, samples: 1, mood: 'card' };
}

/**
 * The camera for a keepsake, in world space, for a frame W x H (the card: its chamber). `bladeName` is the name on
 * the keepsakes: the Close Study frames around its plate (`plateAs`: around the plate as it is being edited, live only).
 */
export function shotFor(id: KeepsakeId, config: SwordConfig, group: THREE.Group, W: number, H: number, bladeName = '', plateAs?: PlateBox | null): ShotSpec {
  group.updateWorldMatrix(true, true);
  const local = id === 'study' ? studyShot(config, group, W, H, sanitizeBladeName(bladeName), plateAs)
    : id === 'card' ? cardShot(group, W, H)
      : PHONE_KEEPSAKES ? phoneShot(config, group, W, H) : wallpaperShot(config, group, W, H);
  return localToWorldShot(group, local);
}

/** The frame the shot is taken for: the keepsake itself, or the card's chamber. */
export function shotFrame(id: KeepsakeId): [number, number] {
  const [W, H] = keepsakeSize(id);
  if (id !== 'card') return [W, H];
  const [, , cw, ch] = eraWindow('chamber', W, H);
  return [Math.round(cw), Math.round(ch)];
}

// ─── What surrounds the sword, shared with the live viewfinder ─────────────────────────────────────────────────

/** Behind the sword: backdrop, haze and shafts (Close Study, Wallpaper) or the card's chamber. */
export function drawKeepsakeBackdrop(id: KeepsakeId, ctx: CanvasRenderingContext2D, W: number, H: number, config: SwordConfig, bg: HTMLImageElement | null) {
  const seed = configSeed(config, id.charCodeAt(0));
  if (id === 'card') {
    drawChamber(ctx, 0, 0, W, H, ERA_BY_ARCHETYPE[config.archetype]);
    return;
  }
  const portrait = id === 'wallpaper' && PHONE_KEEPSAKES;
  if (id === 'study') drawCinemaBackdrop(ctx, W, H);
  else drawForgeBackdrop(ctx, W, H, bg, portrait);
  drawCineAtmosphere(ctx, W, H, seed, portrait);
  if (portrait) {
    // The clock's band stays near black, haze and shafts included; it clears just above the pommel.
    const top = ctx.createLinearGradient(0, 0, 0, H * 0.3);
    top.addColorStop(0, 'rgba(3, 2, 1, 0.9)');
    top.addColorStop(0.75, 'rgba(3, 2, 1, 0.6)');
    top.addColorStop(1, 'rgba(3, 2, 1, 0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, H * 0.3);
  }
}

/** In front of the sword: embers, front haze, vignette and (if named) the title. */
export function drawKeepsakeFront(id: KeepsakeId, ctx: CanvasRenderingContext2D, W: number, H: number, config: SwordConfig, bladeName: string) {
  const seed = configSeed(config, id.charCodeAt(0));
  const portrait = id === 'wallpaper' && PHONE_KEEPSAKES;
  drawCineEmbers(ctx, W, H, seed, portrait);
  drawVignette(ctx, W, H, id === 'study' ? 0.48 : 0.3);
  const title = sanitizeBladeName(bladeName);
  if (title) drawTitlePlate(ctx, W, H, title, subtitleOf(config), portrait);
}

// The tooled medallion behind the card's sword, one per era, in units of its radius: rings, petals (count, from, to,
// half-width, turned by half a step?), circles and pellets (count, distance, radius, turned?).
type Medallion = { rings: number[]; petals?: [number, number, number, number, boolean?][]; circles?: [number, number, number, boolean?][]; pellets?: [number, number, number, boolean?][] };
const MEDALLION: Record<EraId, Medallion> = {
  // Three linked rings in a pelleted border
  viking: { rings: [1, 0.9, 0.1], circles: [[3, 0.36, 0.5]], pellets: [[24, 0.95, 0.018]] },
  // A quatrefoil over a cross of long petals
  medieval: { rings: [1, 0.93, 0.14], circles: [[4, 0.43, 0.4]], petals: [[4, 0.14, 0.93, 0.1, true]] },
  // A rose window: eight lights, a foil between each pair
  gothic: { rings: [1, 0.94, 0.26, 0.2], petals: [[8, 0.26, 0.94, 0.2]], circles: [[8, 0.76, 0.1, true]], pellets: [[8, 0.5, 0.022, true]] },
  // A fine rosette of sixteen rays, eight leaves at its heart
  renaissance: { rings: [1, 0.96, 0.52, 0.1], petals: [[16, 0.52, 0.96, 0.07], [8, 0.1, 0.52, 0.11, true]], pellets: [[16, 0.74, 0.014, true]] },
};

function strokeMedallion(ctx: CanvasRenderingContext2D, m: Medallion, r: number) {
  const TAU = Math.PI * 2;
  const each = (n: number, turned: boolean | undefined, fn: (a: number) => void) => {
    for (let i = 0; i < n; i++) fn(((i + (turned ? 0.5 : 0)) / n) * TAU - Math.PI / 2);
  };
  ctx.beginPath();
  for (const k of m.rings) { ctx.moveTo(k * r, 0); ctx.arc(0, 0, k * r, 0, TAU); }
  for (const [n, from, to, wide, turned] of m.petals ?? []) each(n, turned, (a) => {
    const c = Math.cos(a), sn = Math.sin(a), mid = ((from + to) / 2) * r, w = wide * r * 2;
    ctx.moveTo(c * from * r, sn * from * r);
    ctx.quadraticCurveTo(c * mid - sn * w, sn * mid + c * w, c * to * r, sn * to * r);
    ctx.quadraticCurveTo(c * mid + sn * w, sn * mid - c * w, c * from * r, sn * from * r);
  });
  for (const [n, at, rad, turned] of m.circles ?? []) each(n, turned, (a) => {
    ctx.moveTo(Math.cos(a) * at * r + rad * r, Math.sin(a) * at * r);
    ctx.arc(Math.cos(a) * at * r, Math.sin(a) * at * r, rad * r, 0, TAU);
  });
  ctx.stroke();
  ctx.beginPath();
  for (const [n, at, rad, turned] of m.pellets ?? []) each(n, turned, (a) => {
    ctx.moveTo(Math.cos(a) * at * r + rad * r, Math.sin(a) * at * r);
    ctx.arc(Math.cos(a) * at * r, Math.sin(a) * at * r, rad * r, 0, TAU);
  });
  ctx.fill();
}

/**
 * The card's chamber: near-black vellum, mottled, with the hearth's glow low behind the hilt, a breath of window
 * light at the top, and the era's medallion tooled faintly into it behind the blade (a pressed line with a whisper
 * of gilt, brightest where the glow reaches it). All of it stays far below the sword.
 */
function drawChamber(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, era: EraId) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#060504';
  ctx.fillRect(x, y, w, h);
  // Mottle: the skin's own unevenness, warm, drawn small and scaled up soft.
  const rand = mulberry32([...era].reduce((hash, ch) => Math.imul(hash ^ ch.charCodeAt(0), 16777619), 2166136261)), n = vnoise(rand, 32);
  const mw = 96, mh = Math.max(8, Math.round((96 * h) / w));
  const [mc, mctx] = makeCanvas(mw, mh);
  const img = mctx.createImageData(mw, mh);
  for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
    const u = i / mw, v = (j / mh) * (h / w);
    const f = 0.55 * n(u * 5, v * 5) + 0.3 * n(u * 13 + 7, v * 13) + 0.15 * n(u * 29, v * 29 + 3);
    const k = (j * mw + i) * 4;
    img.data[k] = 150; img.data[k + 1] = 112; img.data[k + 2] = 76; img.data[k + 3] = Math.round(255 * 0.085 * Math.max(0, f - 0.3) / 0.7);
  }
  mctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(mc, x, y, w, h);
  release(mc);
  // The hearth, low: a pool behind the hilt that reaches up the blade.
  const gx = x + w * 0.5, gy = y + h * 0.7;
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(1, 1.25);
  const aura = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.62);
  aura.addColorStop(0, 'rgba(168, 88, 34, 0.3)');
  aura.addColorStop(0.4, 'rgba(104, 52, 22, 0.13)');
  aura.addColorStop(1, 'rgba(20, 10, 4, 0)');
  ctx.fillStyle = aura;
  ctx.fillRect(-w, -h, w * 2, h * 2);
  ctx.restore();
  const cool = ctx.createRadialGradient(x + w * 0.62, y, 0, x + w * 0.62, y, w * 0.7);
  cool.addColorStop(0, 'rgba(120, 140, 170, 0.07)');
  cool.addColorStop(1, 'rgba(60, 70, 90, 0)');
  ctx.fillStyle = cool;
  ctx.fillRect(x, y, w, h);
  // The medallion, blind-tooled: a dark pressed line, and gilt caught on its lower lip.
  const r = w * 0.34, mx = x + w * 0.5, my = y + h * 0.43, lw = Math.max(1, w * 0.0022);
  ctx.save();
  ctx.translate(mx, my);
  ctx.lineWidth = lw;
  ctx.strokeStyle = ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  strokeMedallion(ctx, MEDALLION[era], r);
  ctx.translate(0, lw * 0.9);
  ctx.lineWidth = lw * 0.8;
  const gilt = ctx.createLinearGradient(0, -r, 0, r);
  gilt.addColorStop(0, 'rgba(201, 169, 97, 0.07)');
  gilt.addColorStop(1, 'rgba(226, 172, 96, 0.15)');
  ctx.strokeStyle = ctx.fillStyle = gilt;
  strokeMedallion(ctx, MEDALLION[era], r);
  ctx.restore();
  // Dark toward the edges, so the sword stands in the middle of the light.
  const vig = ctx.createRadialGradient(gx, y + h * 0.5, w * 0.3, gx, y + h * 0.5, Math.hypot(w, h) * 0.56);
  vig.addColorStop(0, 'rgba(3, 2, 1, 0)');
  vig.addColorStop(1, 'rgba(3, 2, 1, 0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

/** The chamber's inset shadow, over the sword (6 % of the card's width, 75 % black). */
function drawChamberInset(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cardW: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const blur = cardW * 0.06, spread = cardW * 0.02;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
  ctx.shadowBlur = blur;
  ctx.lineWidth = spread * 2 + blur;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.strokeRect(x - ctx.lineWidth / 2 + spread, y - ctx.lineWidth / 2 + spread, w + ctx.lineWidth - spread * 2, h + ctx.lineWidth - spread * 2);
  ctx.restore();
}

/**
 * The card without its sword: frame, plaque type and (clearChamber) a clear chamber for a live view, or the
 * chamber's own backdrop.
 */
export function drawCardPlate(ctx: CanvasRenderingContext2D, W: number, H: number, config: SwordConfig, bladeName: string, opts: { clearChamber?: boolean } = {}) {
  drawEraFrame(ctx, W, H, ERA_BY_ARCHETYPE[config.archetype], { clearChamber: opts.clearChamber });
  if (!opts.clearChamber) drawChamber(ctx, ...eraWindow('chamber', W, H), ERA_BY_ARCHETYPE[config.archetype]);
  drawPlaque(ctx, W, H, config, bladeName);
}

/** The plaque: category, name, measures and one line of Gustav's word, centred, in hundredths of the card's width. */
function drawPlaque(ctx: CanvasRenderingContext2D, W: number, H: number, config: SwordConfig, bladeName: string) {
  const cq = W / 100;
  const [px, py, pw, ph] = eraWindow('plaque', W, H);
  ctx.save();
  const bgGrad = ctx.createRadialGradient(px + pw / 2, py, 0, px + pw / 2, py, Math.max(pw, ph) * 0.75);
  bgGrad.addColorStop(0, '#17110b');
  bgGrad.addColorStop(1, '#080605');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(px, py, pw, ph);
  drawChamberInset(ctx, px, py, pw, ph, W * 0.5);

  const preset = SWORD_TYPES[config.archetype];
  const form = currentForm(config);
  const verdict = smithVerdict(config);
  const phys = swordPhysics(config);
  const name = sanitizeBladeName(bladeName) || form?.name || preset.name;
  const kicker = [preset.name, form?.era].filter(Boolean).join(' · ').toUpperCase();
  const stats = [`${phys.massKg.toFixed(2)} kg`, `blade ${phys.bladeCm} cm`, `balances ${Math.round(phys.balanceCm)} cm from the cross`];

  // Sizes and the gaps between lines; the block is centred with 0.35 extra above.
  const K = 1.38 * cq, N = 4.3 * cq, S = 1.55 * cq, V = 1.9 * cq, gap = 1.95 * cq;
  const blockH = K + gap + N + 0.25 * cq + gap + S + gap + V;
  let y = py + (ph - blockH) / 2 + 0.35 * cq;
  const cx = px + pw / 2;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#A88B62';
  ctx.font = `600 ${K}px "Cinzel", serif`;
  drawTrackedText(ctx, kicker, cx, y, K * 0.2, 'center');
  y += K + gap;

  let nPx = N;
  ctx.font = `600 ${nPx}px "Cinzel", serif`;
  const nameW = trackedWidth(ctx, name.toUpperCase(), nPx * 0.1);
  if (nameW > pw * 0.9) { nPx = (N * pw * 0.9) / nameW; ctx.font = `600 ${nPx}px "Cinzel", serif`; }
  ctx.save();
  ctx.fillStyle = '#EED7A2';
  ctx.shadowColor = 'rgba(238, 215, 162, 0.25)';
  ctx.shadowBlur = 2 * cq;
  drawTrackedText(ctx, name.toUpperCase(), cx, y + (N - nPx) / 2, nPx * 0.1, 'center');
  ctx.restore();
  y += N + 0.25 * cq + gap;

  // The measures in Alegreya, between small gold diamonds
  ctx.font = `500 ${S}px "Alegreya", serif`;
  const dia = 0.6 * cq, sgap = 1.6 * cq;
  const widths = stats.map((s) => trackedWidth(ctx, s, S * 0.04));
  const total = widths.reduce((a, b) => a + b, 0) + (stats.length - 1) * (sgap * 2 + dia);
  let x = cx - total / 2;
  stats.forEach((s, i) => {
    ctx.fillStyle = '#D8C08A';
    drawTrackedText(ctx, s, x, y, S * 0.04, 'left');
    x += widths[i];
    if (i < stats.length - 1) {
      x += sgap;
      ctx.save();
      ctx.fillStyle = '#C9A961';
      ctx.translate(x + dia / 2, y + S * 0.52);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-dia / 2 / Math.SQRT2 * 1.2, -dia / 2 / Math.SQRT2 * 1.2, (dia / Math.SQRT2) * 1.2, (dia / Math.SQRT2) * 1.2);
      ctx.restore();
      x += dia + sgap;
    }
  });
  y += S + gap;

  // Gustav's word: one line
  ctx.fillStyle = '#D8C08A';
  ctx.font = `italic 400 ${V}px "Alegreya", serif`;
  ctx.fillText(verdict.card, cx, y);

  // Provenance, small, in the margin under the plaque
  if (form?.anchor) {
    const faithful = matchesForm(config, form);
    const source = form.anchor.replace(/^After\s+/i, '');
    const foot = `${faithful ? `After ${source}` : `In the manner of ${source}`} · Gustav’s Forge`.toUpperCase();
    const fPx = 0.95 * cq;
    ctx.font = `600 ${fPx}px "Cinzel", serif`;
    ctx.fillStyle = 'rgba(168, 139, 98, 0.72)';
    ctx.textBaseline = 'middle';
    // between the plaque's outer moulding and the band's inner rule
    const u = W / 1800, bandInner = H - (ERA_FRAME_GEO.bandIn + ERA_FRAME_GEO.bandW) * W - 13 * u;
    const footY = (py + ph + 10 * u + bandInner) / 2;
    drawTrackedText(ctx, foot, cx, footY, fPx * 0.16, 'center');
  }
  ctx.restore();
}

// ─── Rendering ────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * One exposure on the whole canvas, in the shot's own light as seen from `eye`. Both are set every time: the forge can
 * still draw a frame or two of its own after it is told to stop (R3F finishes the frames it was asked for; Firefox shows
 * it most), and each puts back Claim's viewfinder clip and the live light.
 */
function expose(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera, eye: THREE.Camera, mood: KeepsakeMood) {
  gl.setScissorTest(false);
  syncKeepsakeLighting(eye, mood);
  gl.clear(true, true, true);
  gl.render(scene, cam);
}

/**
 * Renders a shot with Vogel-disk depth of field: N jittered lens positions over an opaque backdrop, averaged in
 * buckets of four that fold into one running mean, so memory stays at three frames however many samples.
 */
async function renderAccumulatedShot(params: {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  shot: ShotSpec;
  W: number;
  H: number;
  backdropCanvas: HTMLCanvasElement;
  previewCanvas: HTMLCanvasElement;
  signal?: AbortSignal;
  paceMs?: number;
  onSample?: (k: number) => void;
}): Promise<HTMLCanvasElement> {
  const { gl, scene, shot, W, H, backdropCanvas, previewCanvas, signal, paceMs = 0, onSample } = params;
  const t0 = performance.now();
  gl.setPixelRatio(1);
  gl.setSize(W, H, false);
  gl.setClearColor(0x000000, 0);

  const cam = new THREE.PerspectiveCamera(shot.fov, W / H, 0.005, 50);
  cam.up.copy(shot.up);
  cam.position.copy(shot.camPos);
  cam.lookAt(shot.target);
  const eye = cam.clone(); // the light stays with the middle of the lens

  const forward = new THREE.Vector3().subVectors(shot.target, shot.camPos).normalize();
  const lensRight = new THREE.Vector3().crossVectors(forward, shot.up).normalize();
  const lensUp = new THREE.Vector3().crossVectors(lensRight, forward).normalize();

  const N = Math.max(1, shot.samples);
  // Adaptive time guard for very slow GPUs: always complete at least minSamples (16 desktop / 10 low-tier),
  // and on normal hardware run all N samples cleanly within paceMs.
  const minSamples = Math.min(N, LOW_TIER ? 10 : 16);
  const softDeadline = paceMs > 0 ? t0 + paceMs * 1.65 : Infinity;
  const [sample, sampleCtx] = makeCanvas(W, H);
  const [bucket, bucketCtx] = makeCanvas(W, H);
  const [out, outCtx] = makeCanvas(W, H);
  const pCtx = previewCanvas.getContext('2d')!;
  let inBucket = 0, merged = 0;

  for (let i = 0; i < N; i++) {
    if (signal?.aborted) throw abortError();
    if (N > 1 && shot.aperture > 0) {
      const r = Math.sqrt((i + 0.5) / N) * shot.aperture;
      const theta = i * GOLDEN_ANGLE;
      cam.position.copy(shot.camPos).addScaledVector(lensRight, Math.cos(theta) * r).addScaledVector(lensUp, Math.sin(theta) * r);
    } else cam.position.copy(shot.camPos);
    cam.up.copy(shot.up);
    cam.lookAt(shot.target);
    cam.updateMatrixWorld(true);
    expose(gl, scene, cam, eye, shot.mood);

    // Opaque backdrop + the sword, so out-of-focus edges feather with no alpha halo
    sampleCtx.globalAlpha = 1;
    sampleCtx.drawImage(backdropCanvas, 0, 0, W, H);
    sampleCtx.drawImage(gl.domElement, 0, 0, W, H);
    inBucket++;
    bucketCtx.globalAlpha = 1 / inBucket;
    bucketCtx.drawImage(sample, 0, 0);
    const doneEarly = i + 1 >= minSamples && i < N - 1 && performance.now() > softDeadline;
    if (inBucket === 4 || i === N - 1 || doneEarly) {
      merged += inBucket;
      outCtx.globalAlpha = inBucket / merged;
      outCtx.drawImage(bucket, 0, 0);
      inBucket = 0;
    }
    pCtx.globalAlpha = 1 / (i + 1);
    pCtx.drawImage(sample, 0, 0, previewCanvas.width, previewCanvas.height);
    onSample?.(doneEarly ? 1 : (i + 1) / N);
    if (doneEarly) break;
    await nextFrame();
    // Paced: sample i is not done before its share of paceMs, so the depth of field blooms while the bar fills.
    while (performance.now() < t0 + ((i + 1) / N) * paceMs) {
      if (signal?.aborted) throw abortError();
      await nextFrame();
    }
  }
  outCtx.globalAlpha = 1;
  release(sample, bucket);
  return out;
}

/** The sword alone on a clear ground, supersampled, for the card's chamber. */
async function renderTransparentSword(gl: THREE.WebGLRenderer, scene: THREE.Scene, shot: ShotSpec, cW: number, cH: number, signal?: AbortSignal) {
  if (signal?.aborted) throw abortError();
  const [rW, rH] = clampSize(gl, Math.round(cW * (LOW_TIER ? 1.25 : 1.75)), Math.round(cH * (LOW_TIER ? 1.25 : 1.75)));
  gl.setPixelRatio(1);
  gl.setSize(rW, rH, false);
  gl.setClearColor(0x000000, 0);
  const cam = new THREE.PerspectiveCamera(shot.fov, rW / rH, 0.005, 50);
  cam.up.copy(shot.up);
  cam.position.copy(shot.camPos);
  cam.lookAt(shot.target);
  cam.updateMatrixWorld(true);
  expose(gl, scene, cam, cam, shot.mood);
  const [out, ctx] = makeCanvas(cW, cH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gl.domElement, 0, 0, cW, cH);
  await nextFrame();
  return out;
}

/** JPEG (KEEPSAKE_MIME) at 0.92. It has no alpha: see flatten. */
const KEEPSAKE_QUALITY = 0.92;
/** The small copy shown in the dialog (thumbnails and the inspect view), sized there for the screen. */
const PREVIEW_QUALITY = 0.9;

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode the keepsake'))), KEEPSAKE_MIME, quality);
  });
}

/**
 * Every keepsake is opaque by design; this keeps it so whatever is drawn: any pixel left see-through sits on the
 * forge's near-black (the chamber's and the plaque's own), never on the encoder's black or white.
 */
function flatten(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#080605';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Lets go of a canvas's pixels now (WebKit frees canvas memory only on GC). */
function release(...canvases: HTMLCanvasElement[]) {
  for (const c of canvases) { c.width = 0; c.height = 0; }
}

const FILE_SUFFIX: Record<KeepsakeId, string> = { study: 'close-study', wallpaper: 'wallpaper', card: 'armory-card' };

async function renderOne(index: number, id: KeepsakeId, opts: RenderOptions, bg: HTMLImageElement | null): Promise<RenderedKeepsake> {
  const handle = getKeepsakeScene();
  if (!handle) throw new Error('3D forge scene is not ready yet.');
  const { gl, scene } = handle;
  const group = handle.getSwordGroup();
  const sword = group?.children.find(child => child.userData.swordConfig === opts.config);
  if (!group || !sword?.userData.fittingsReady) throw new Error('Sword geometry is not ready.');
  const [nW, nH] = keepsakeSize(id);
  const [W, H] = clampSize(gl, nW, nH);
  const seed = configSeed(opts.config, id.charCodeAt(0));

  const previewMax = opts.previewPx ?? 1200;
  const pScale = Math.min(1, previewMax / Math.max(W, H));
  const [previewCanvas, pCtx] = makeCanvas(Math.max(64, Math.round(W * pScale)), Math.max(64, Math.round(H * pScale)));
  const report = (progress: number) => {
    if (sword.parent !== group || sword.userData.swordConfig !== opts.config) throw new Error('Sword changed during exposure.');
    opts.onProgress?.({ index, id, progress, previewCanvas });
  };
  report(0);

  let out: HTMLCanvasElement;
  if (id === 'card') {
    const [card, ctx] = makeCanvas(W, H);
    out = card;
    drawCardPlate(ctx, W, H, opts.config, opts.bladeName);
    pCtx.drawImage(out, 0, 0, previewCanvas.width, previewCanvas.height);
    report(0.3);
    await nextFrame();
    const [cx, cy, cw, ch] = eraWindow('chamber', W, H).map(Math.round);
    const shot = shotFor('card', opts.config, group, cw, ch);
    const sword = await renderTransparentSword(gl, scene, shot, cw, ch, opts.signal);
    report(0.75);
    // Two shadow passes give the sword weight in the chamber: a close one and a wide soft one.
    const u = W / 2400;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx, cy, cw, ch);
    ctx.clip();
    for (const [blur, alpha] of [[90, 0.35], [18, 0.7]] as const) {
      ctx.save();
      ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
      ctx.shadowBlur = blur * u;
      ctx.shadowOffsetX = blur * u * 0.25;
      ctx.shadowOffsetY = blur * u * 0.35;
      ctx.drawImage(sword, cx, cy, cw, ch);
      ctx.restore();
    }
    ctx.drawImage(sword, cx, cy, cw, ch);
    ctx.restore();
    release(sword);
    drawChamberInset(ctx, cx, cy, cw, ch, W);
    flatten(ctx, W, H);
    drawGrain(ctx, W, H, seed);
  } else {
    const [backdrop, bCtx] = makeCanvas(W, H);
    drawKeepsakeBackdrop(id, bCtx, W, H, opts.config, bg);
    const shot = shotFor(id, opts.config, group, W, H, opts.bladeName);
    out = await renderAccumulatedShot({
      gl, scene, shot, W, H, backdropCanvas: backdrop, previewCanvas, signal: opts.signal, paceMs: opts.paceMs?.(id),
      onSample: (k) => report(k * 0.9),
    });
    release(backdrop);
    const ctx = out.getContext('2d')!;
    drawKeepsakeFront(id, ctx, W, H, opts.config, opts.bladeName);
    flatten(ctx, W, H);
    drawGrain(ctx, W, H, seed);
  }
  if (opts.signal?.aborted) throw abortError();
  pCtx.globalAlpha = 1;
  pCtx.imageSmoothingEnabled = true;
  pCtx.imageSmoothingQuality = 'high';
  pCtx.drawImage(out, 0, 0, previewCanvas.width, previewCanvas.height);
  report(1); // in the same task as the draw: the preview now carries the title and finish, which a caller may be overlaying
  // The dialog shows the preview (the file, scaled to the screen), never the full-size file: a 4K image decoded for a
  // thumbnail costs ~33 MB.
  const [blob, preview] = await Promise.all([canvasToBlob(out, KEEPSAKE_QUALITY), canvasToBlob(previewCanvas, PREVIEW_QUALITY)]);
  release(out);
  return {
    id,
    blob,
    filename: `${slugify(fileTitle(opts.config, opts.bladeName))}-${FILE_SUFFIX[id]}.${KEEPSAKE_EXT}`,
    previewUrl: URL.createObjectURL(preview),
    width: W,
    height: H,
  };
}

/** Lends the live renderer to the keepsake renderer and restores it exactly afterwards. */
async function withForgeRenderer<T>(fn: () => Promise<T>): Promise<T> {
  const handle = getKeepsakeScene();
  if (!handle) throw new Error('3D forge scene is not ready yet.');
  const { gl, scene, camera } = handle;
  const swordGroup = handle.getSwordGroup();
  const shadowGroup = handle.getShadowGroup();

  const prevSize = gl.getSize(new THREE.Vector2());
  const prevDpr = gl.getPixelRatio();
  const prevClearColor = gl.getClearColor(new THREE.Color());
  const prevClearAlpha = gl.getClearAlpha();
  const prevShadowVisible = shadowGroup ? shadowGroup.visible : true;
  const prevEnvRot = scene.environmentRotation.clone();
  const prevEnvInt = scene.environmentIntensity;

  // The sword fully opaque, even if Claim opens before the intro fade ends.
  const savedOpacity: { mat: THREE.MeshStandardMaterial; transparent: boolean; opacity: number }[] = [];
  swordGroup?.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (mat && mat.opacity < 1) {
      savedOpacity.push({ mat, transparent: mat.transparent, opacity: mat.opacity });
      mat.transparent = false;
      mat.opacity = 1;
    }
  });

  useConfigStore.getState().setExporting(true);
  await nextFrame();
  if (shadowGroup) shadowGroup.visible = false;
  // Claim's viewfinder clip is off for the shots (see expose) and back for the frame that follows them.
  const prevScissorTest = gl.getScissorTest();
  const prevScissor = gl.getScissor(new THREE.Vector4());
  try {
    return await fn();
  } finally {
    for (const s of savedOpacity) {
      s.mat.transparent = s.transparent;
      s.mat.opacity = s.opacity;
    }
    if (shadowGroup) shadowGroup.visible = prevShadowVisible;
    // Back to the canvas's size as it is now, not as it was: the window may have been resized meanwhile.
    const view = handle.getView();
    gl.setPixelRatio(view.dpr || prevDpr);
    gl.setSize(view.width || prevSize.x, view.height || prevSize.y, false);
    gl.setClearColor(prevClearColor, prevClearAlpha);
    gl.setScissor(prevScissor);
    gl.setScissorTest(prevScissorTest);
    scene.environmentRotation.copy(prevEnvRot);
    scene.environmentIntensity = prevEnvInt;
    gl.render(scene, camera);
    useConfigStore.getState().setExporting(false);
  }
}

/**
 * Renders the set: Close Study, Wallpaper, Armory Card, one after another, each in its own session on the live
 * renderer so the scene runs between them (the Claim flow flies the camera to the next shot in `beforeItem`).
 * Returns the three images, and the zip of them made on demand (on Download, not while forging).
 */
export async function renderKeepsakeSet(opts: RenderOptions): Promise<RenderedSet> {
  const [ready] = await Promise.all([fittingsSettled(opts.config, undefined, opts.signal), loadKeepsakeFonts(opts.bladeName)]);
  if (opts.signal?.aborted) throw abortError();
  if (!ready) throw new Error('Sword fittings could not be loaded.');
  const bg = await loadForgeBg();
  const items: RenderedKeepsake[] = [];
  try {
    for (let i = 0; i < KEEPSAKES.length; i++) {
      if (opts.signal?.aborted) throw abortError();
      const { id } = KEEPSAKES[i];
      await opts.beforeItem?.(i, id);
      if (opts.signal?.aborted) throw abortError();
      const res = await withForgeRenderer(() => renderOne(i, id, opts, bg));
      items.push(res);
      await opts.afterItem?.(i, res);
    }
  } catch (e) {
    for (const it of items) URL.revokeObjectURL(it.previewUrl);
    throw e;
  }
  // Made fresh on each Download and let go after it: it holds every image a second time.
  const zip = async () => {
    const entries: ZipEntry[] = await Promise.all(items.map(async (it) => ({ name: it.filename, data: new Uint8Array(await it.blob.arrayBuffer()) })));
    return buildZip(entries);
  };
  return { items, zip, zipName: `${slugify(fileTitle(opts.config, opts.bladeName))}-keepsakes.zip` };
}

/** Embers: forge fire rising behind Claim's set (one canvas, capped, still under reduced motion). */
export function makeEmbers(c: HTMLCanvasElement, W: number, H: number, N: number, still: boolean, hearth: HTMLElement | null, dpr: number) {
  const x = c.getContext('2d')!;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  let sd = 0x9e3779b9;
  const rnd = () => { sd |= 0; sd = (sd + 0x6d2b79f5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const sprite = (soft: boolean) => {
    const s = document.createElement('canvas');
    s.width = s.height = 64;
    const g = s.getContext('2d')!, gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    if (soft) { gr.addColorStop(0, 'rgba(255,170,90,.9)'); gr.addColorStop(0.6, 'rgba(255,140,60,.7)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); }
    else { gr.addColorStop(0, 'rgba(255,240,200,1)'); gr.addColorStop(0.18, 'rgba(255,190,110,.95)'); gr.addColorStop(0.45, 'rgba(240,110,40,.35)'); gr.addColorStop(1, 'rgba(200,60,10,0)'); }
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return s;
  };
  const SHARP = sprite(false), SOFT = sprite(true);
  type P = { layer: number; r: number; vy: number; a: number; x: number; y: number; ph: number; fl: number; sw: number; dr: number };
  // Far 55 %, mid 37 %, near (soft bokeh) 8 %.
  const mk = (p: P, fresh: boolean) => {
    const u = rnd();
    p.layer = u < 0.55 ? 0 : u < 0.92 ? 1 : 2;
    p.r = [1.2 + rnd() * 1.2, 2 + rnd() * 2, 9 + rnd() * 12][p.layer];
    p.vy = [8 + rnd() * 8, 15 + rnd() * 16, 26 + rnd() * 18][p.layer];
    p.a = [0.22 + rnd() * 0.3, 0.5 + rnd() * 0.4, 0.05 + rnd() * 0.06][p.layer];
    p.x = (0.5 + (rnd() - 0.5) * (0.5 + rnd() * 0.6)) * W;
    p.y = fresh ? H * (0.25 + rnd() * 0.8) : H + 10 + rnd() * 60;
    p.ph = rnd() * 6.283; p.fl = 2.5 + rnd() * 6; p.sw = 6 + rnd() * 16; p.dr = (rnd() - 0.4) * 5;
    return p;
  };
  const ps = Array.from({ length: N }, () => mk({} as P, true));
  let level = 0, target = 0, raf = 0, last = 0;
  const draw = (t: number, dt: number) => {
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    for (const p of ps) {
      p.y -= p.vy * dt;
      p.x += (Math.sin(t * 0.5 + p.ph) * p.sw * 0.35 + p.dr) * dt;
      if (p.y < H * 0.12) mk(p, false);
      // Born at the base, spent as it climbs.
      const life = Math.min(1, (H - p.y) / 90 + 0.2) * Math.pow(Math.max(0, (p.y - H * 0.12) / (H * 0.88)), 0.7);
      const a = p.a * life * (0.72 + 0.28 * Math.sin(t * p.fl + p.ph * 7)) * level;
      if (a < 0.004) continue;
      x.globalAlpha = a;
      const d = p.r * (p.layer === 2 ? 2 : 2.6);
      x.drawImage(p.layer === 2 ? SOFT : SHARP, p.x - d, p.y - d, d * 2, d * 2);
    }
  };
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    level += (target - level) * Math.min(1, dt * 1.6);
    draw(now / 1000, dt);
    raf = level < 0.01 && target === 0 ? 0 : requestAnimationFrame(loop);
    if (!raf) x.clearRect(0, 0, W, H);
  };
  const onVis = () => {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (target > 0 && !still && !raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  document.addEventListener('visibilitychange', onVis);
  return {
    set(v: number) {
      target = v;
      if (hearth) hearth.style.opacity = String(v);
      if (still) { level = v; draw(3.1, 0); return; }
      if (!raf && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop); }
    },
    stop() { cancelAnimationFrame(raf); raf = 0; document.removeEventListener('visibilitychange', onVis); },
  };
}

/** Claim's finished set. Row (desktop): wings low, the card high, bottoms aligned. Altar (phone): wallpaper and card above, the study below. */
export function arrangeSet(b: ScreenRect, P: boolean): Record<KeepsakeId, ScreenRect> {
  const ar = (k: KeepsakeId) => KEEPSAKES.find((m) => m.id === k)!.aspect;
  if (!P) {
    const hC = b.h, hF = hC * 0.6, wS = hF * ar('study'), wC = hC * ar('card'), wW = hF * ar('wallpaper'), gap = b.w > 900 ? 64 : 18;
    const f = Math.min(1, b.w / (wS + wC + wW + 2 * gap)), bot = b.y + b.h;
    let x = b.x + (b.w - (wS + wC + wW + 2 * gap) * f) / 2;
    const study = { x, y: bot - hF * f, w: wS * f, h: hF * f }; x += (wS + gap) * f;
    const card = { x, y: bot - hC * f, w: wC * f, h: hC * f }; x += (wC + gap) * f;
    const wallpaper = { x, y: bot - hF * f, w: wW * f, h: hF * f };
    return { study, card, wallpaper };
  }
  const g = 12;
  let hT = (b.w - g) / (ar('wallpaper') + ar('card')), hS = b.w / ar('study');
  const f = Math.min(1, b.h / (hT + g + hS)), w = b.w * f, x = b.x + (b.w - w) / 2;
  hT *= f; hS *= f;
  const y = b.y + (b.h - (hT + g * f + hS));
  return {
    wallpaper: { x, y, w: hT * ar('wallpaper'), h: hT },
    card: { x: x + hT * ar('wallpaper') + g * f, y, w: hT * ar('card'), h: hT },
    study: { x, y: y + hT + g * f, w, h: hS },
  };
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
