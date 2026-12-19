import * as THREE from 'three';
import { getKeepsakeScene, syncKeepsakeLighting, type KeepsakeMood } from './keepsakeSource';
import { getSwordLayout } from '../components/scene/swordLayout';
import { bladeSpec } from './bladeSpec';
import { currentForm, matchesForm } from './forms';
import { swordPhysics } from './physics';
import { smithVerdict } from './verdict';
import { sanitizeBladeName } from './shareUrl';
import { buildZip, type ZipEntry } from './zip';
import { LOW_TIER } from './tier';
import { plateShift } from './forgeFire';
import { SWORD_TYPES } from '../presets/swordTypes';
import { ageLabel } from '../presets/forge';
import { useConfigStore, type ArchetypeKey, type SwordConfig } from '../store/configStore';
import {
  KEEPSAKES,
  type KeepsakeId,
  type RenderOptions,
  type RenderProgress,
  type RenderedKeepsake,
} from './keepsakeMeta';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5)); // ~2.399963 rad (Vogel spiral disk)
const BASE = import.meta.env.BASE_URL;

// Yield to the browser between bokeh samples: paces with requestAnimationFrame when visible,
// and falls back to a short timer if the user switches tabs mid-export so forging never stalls.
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

type EraThemeId = 'viking' | 'medieval' | 'gothic' | 'renaissance';

type BoxFrac = { top: number; bottom: number; left: number; right: number };

type EraCardTheme = {
  id: EraThemeId;
  file: string;
  /** Inner dark chamber where the upright 3D sword stands */
  chamber: BoxFrac;
  /** Lower dark plaque where title, stats & verdict sit */
  plaque: BoxFrac;
  /** Optional ivory baroque cartouche Y center for stamping the century */
  cartoucheY?: number;
  /** Subtle glow tint behind the sword inside the chamber */
  auraRgb: [number, number, number];
  /** Accent gold color harmonised with each frame's metalwork */
  gold: string;
};

const ERA_BY_ARCHETYPE: Record<ArchetypeKey, EraThemeId> = {
  vikingSword: 'viking',
  armingSword: 'medieval',
  falchion: 'medieval',
  longsword: 'gothic',
  bastardSword: 'gothic',
  estoc: 'renaissance',
  greatsword: 'renaissance',
};

const CARD_THEMES: Record<EraThemeId, EraCardTheme> = {
  viking: {
    id: 'viking',
    file: 'cards/viking.webp',
    chamber: { top: 0.078, bottom: 0.684, left: 0.095, right: 0.905 },
    plaque: { top: 0.742, bottom: 0.916, left: 0.108, right: 0.892 },
    auraRgb: [195, 118, 48],
    gold: '#E2C78C',
  },
  medieval: {
    id: 'medieval',
    file: 'cards/medieval.webp',
    chamber: { top: 0.092, bottom: 0.702, left: 0.095, right: 0.905 },
    plaque: { top: 0.756, bottom: 0.916, left: 0.108, right: 0.892 },
    auraRgb: [188, 92, 42],
    gold: '#EAD1A2',
  },
  gothic: {
    id: 'gothic',
    file: 'cards/gothic.webp',
    chamber: { top: 0.080, bottom: 0.702, left: 0.095, right: 0.905 },
    plaque: { top: 0.748, bottom: 0.916, left: 0.108, right: 0.892 },
    auraRgb: [204, 134, 62],
    gold: '#EED7A2',
  },
  renaissance: {
    id: 'renaissance',
    file: 'cards/renaissance.webp',
    chamber: { top: 0.078, bottom: 0.704, left: 0.095, right: 0.905 },
    plaque: { top: 0.758, bottom: 0.914, left: 0.112, right: 0.888 },
    auraRgb: [194, 146, 86],
    gold: '#ECD7A6',
  },
};

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'sword';
}

function displayTitle(config: SwordConfig, bladeName: string): string {
  const custom = sanitizeBladeName(bladeName);
  if (custom) return custom;
  const form = currentForm(config);
  return form?.name ?? SWORD_TYPES[config.archetype].name;
}

function toRomanCentury(year: number): string {
  const c = Math.floor((year - 1) / 100) + 1;
  const map: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let n = Math.max(1, Math.min(21, c));
  let out = '';
  for (const [v, s] of map) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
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
async function loadForgeBg(): Promise<HTMLImageElement | null> {
  if (cachedBg && cachedBg.complete && cachedBg.naturalWidth > 0) return cachedBg;
  const img = await loadImage(`${BASE}background.webp`);
  if (img) cachedBg = img;
  return img;
}

const cachedFrames = new Map<EraThemeId, HTMLImageElement>();
async function loadEraCardFrame(theme: EraCardTheme): Promise<HTMLImageElement | null> {
  const existing = cachedFrames.get(theme.id);
  if (existing && existing.complete && existing.naturalWidth > 0) return existing;
  const img = await loadImage(`${BASE}${theme.file}`);
  if (img) cachedFrames.set(theme.id, img);
  return img;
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

function dimensionsFor(id: KeepsakeId, gl: THREE.WebGLRenderer): [number, number] {
  const raw: [number, number] = LOW_TIER
    ? id === 'phone' ? [1242, 2208] : id === 'card' ? [1200, 1600] : [2560, 1440]
    : id === 'phone' ? [2160, 3840] : id === 'card' ? [1800, 2400] : [3840, 2160];
  return clampSize(gl, raw[0], raw[1]);
}

function drawCinemaBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, warmSide: 'left' | 'bottom-left') {
  ctx.fillStyle = '#040302';
  ctx.fillRect(0, 0, W, H);

  // Warm hearth aura from the forge side
  const gx = warmSide === 'left' ? W * 0.16 : W * 0.24;
  const gy = warmSide === 'left' ? H * 0.52 : H * 0.78;
  const r1 = Math.max(W, H) * 0.70;
  const fire = ctx.createRadialGradient(gx, gy, 0, gx, gy, r1);
  fire.addColorStop(0.0, 'rgba(186, 86, 26, 0.28)');
  fire.addColorStop(0.32, 'rgba(120, 48, 15, 0.13)');
  fire.addColorStop(0.68, 'rgba(34, 16, 8, 0.04)');
  fire.addColorStop(1.0, 'rgba(4, 3, 2, 0)');
  ctx.fillStyle = fire;
  ctx.fillRect(0, 0, W, H);

  // Cool silver-blue lancet counter-glow in upper right
  const cx = W * 0.82;
  const cy = H * 0.18;
  const cool = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.56);
  cool.addColorStop(0.0, 'rgba(102, 132, 170, 0.12)');
  cool.addColorStop(0.5, 'rgba(48, 64, 88, 0.04)');
  cool.addColorStop(1.0, 'rgba(4, 3, 2, 0)');
  ctx.fillStyle = cool;
  ctx.fillRect(0, 0, W, H);
}

function drawForgeBackdrop(ctx: CanvasRenderingContext2D, W: number, H: number, bg: HTMLImageElement | null, portrait: boolean) {
  ctx.fillStyle = '#050302';
  ctx.fillRect(0, 0, W, H);

  if (bg) {
    const blurPx = Math.round(Math.max(W, H) * 0.0085);
    const pad = blurPx * 2;
    const scale = Math.max((W + pad * 2) / bg.width, (H + pad * 2) / bg.height);
    const drawW = bg.width * scale;
    const drawH = bg.height * scale;
    const shift = portrait ? Math.min(plateShift(W, H) * 0.85, (drawW - W) / 2) : 0;
    ctx.save();
    ctx.filter = `blur(${blurPx}px)`;
    ctx.drawImage(bg, (W - drawW) / 2 + shift, (H - drawH) / 2, drawW, drawH);
    ctx.restore();
  }

  // Forge vignette (mirrors globals.css + screenshot.ts)
  ctx.save();
  const cx = W * 0.5;
  const cy = H * (portrait ? 0.56 : 0.48);
  const rx = W * 0.58;
  const ry = H * 0.65;
  ctx.translate(cx, cy);
  ctx.scale(rx, ry);
  const radial = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  radial.addColorStop(0.0, 'rgba(3, 2, 1, 0.70)');
  radial.addColorStop(0.45, 'rgba(3, 2, 1, 0.50)');
  radial.addColorStop(0.75, 'rgba(3, 2, 1, 0.22)');
  radial.addColorStop(1.0, 'rgba(3, 2, 1, 0.06)');
  ctx.fillStyle = radial;
  ctx.fillRect(-cx / rx, -cy / ry, W / rx, H / ry);
  ctx.restore();

  // Edge darkening & phone lockscreen top safe zone for clock legibility
  const lin = ctx.createLinearGradient(0, 0, 0, H);
  if (portrait) {
    lin.addColorStop(0.0, 'rgba(4, 3, 2, 0.88)');
    lin.addColorStop(0.24, 'rgba(4, 3, 2, 0.54)');
    lin.addColorStop(0.40, 'rgba(4, 3, 2, 0.06)');
    lin.addColorStop(0.80, 'rgba(4, 3, 2, 0.12)');
    lin.addColorStop(1.0, 'rgba(4, 3, 2, 0.78)');
  } else {
    lin.addColorStop(0.0, 'rgba(3, 2, 1, 0.54)');
    lin.addColorStop(0.24, 'rgba(3, 2, 1, 0.04)');
    lin.addColorStop(0.74, 'rgba(3, 2, 1, 0.04)');
    lin.addColorStop(1.0, 'rgba(3, 2, 1, 0.66)');
  }
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, W, H);
}

function drawEmbersOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  seed: number,
  intensity: 'cinema' | 'subtle',
  bounds?: BoxFrac,
) {
  const rand = mulberry32(seed);
  const count = intensity === 'cinema' ? 32 : 20;
  const x0 = bounds ? bounds.left * W : 0;
  const y0 = bounds ? bounds.top * H : 0;
  const bw = bounds ? (bounds.right - bounds.left) * W : W;
  const bh = bounds ? (bounds.bottom - bounds.top) * H : H;

  ctx.save();
  if (bounds) {
    ctx.beginPath();
    ctx.rect(x0, y0, bw, bh);
    ctx.clip();
  }
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < count; i++) {
    const u = bounds ? rand() : Math.pow(rand(), intensity === 'cinema' ? 1.2 : 1.45);
    const v = 0.06 + rand() * 0.88;
    const x = x0 + u * bw;
    const y = y0 + v * bh;
    const bokeh = rand() < (intensity === 'cinema' ? 0.30 : 0.20);
    const baseR = (bokeh ? 7 + rand() * 20 : 1.2 + rand() * 3.2) * (Math.min(W, H) / 1440);
    const alpha = bokeh ? 0.07 + rand() * 0.14 : 0.32 + rand() * 0.44;
    const hot = rand();
    const core = hot > 0.55 ? `rgba(255, 224, 152, ${alpha})` : `rgba(255, 146, 62, ${alpha})`;
    const mid = `rgba(232, 92, 24, ${alpha * 0.45})`;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, baseR);
    grad.addColorStop(0, core);
    grad.addColorStop(bokeh ? 0.55 : 0.35, mid);
    grad.addColorStop(1, 'rgba(200, 60, 10, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, baseR, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, W: number, H: number, strength = 0.45) {
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.58);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, `rgba(2, 1, 1, ${strength})`);
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
}

function drawSubtleTitlePlate(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  title: string,
  subtitle: string,
  align: 'bottom-left' | 'bottom-center' | 'bottom-right',
) {
  const unit = Math.min(W, H);
  const titlePx = Math.round(unit * 0.031);
  const subPx = Math.round(unit * 0.0155);
  const padX = Math.round(W * 0.048);
  const padY = Math.round(H * 0.052);

  ctx.save();
  ctx.textBaseline = 'alphabetic';
  const textAlign = align === 'bottom-center' ? 'center' : align === 'bottom-right' ? 'right' : 'left';
  ctx.textAlign = textAlign;
  const x = align === 'bottom-center' ? W * 0.5 : align === 'bottom-right' ? W - padX : padX;
  const ySub = H - padY;
  const yTitle = ySub - Math.round(subPx * 1.65);

  ctx.strokeStyle = 'rgba(201, 169, 97, 0.45)';
  ctx.lineWidth = Math.max(1, Math.round(unit * 0.0012));
  const lineW = Math.round(unit * 0.085);
  const lineY = yTitle - Math.round(titlePx * 1.05);
  ctx.beginPath();
  if (align === 'bottom-center') {
    ctx.moveTo(x - lineW / 2, lineY);
    ctx.lineTo(x + lineW / 2, lineY);
  } else if (align === 'bottom-right') {
    ctx.moveTo(x - lineW, lineY);
    ctx.lineTo(x, lineY);
  } else {
    ctx.moveTo(x, lineY);
    ctx.lineTo(x + lineW, lineY);
  }
  ctx.stroke();

  ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
  ctx.shadowBlur = Math.round(unit * 0.016);
  ctx.fillStyle = '#E9D49A';
  ctx.font = `500 ${titlePx}px "Cinzel", serif`;
  drawTrackedText(ctx, title.toUpperCase(), x, yTitle, titlePx * 0.14, textAlign);

  ctx.shadowBlur = Math.round(unit * 0.01);
  ctx.fillStyle = 'rgba(216, 192, 138, 0.78)';
  ctx.font = `400 ${subPx}px "Alegreya", serif`;
  ctx.fillText(subtitle, x, ySub);
  ctx.restore();
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right' = 'left',
) {
  const chars = [...text];
  let total = 0;
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  for (let i = 0; i < widths.length; i++) total += widths[i] + (i < widths.length - 1 ? tracking : 0);
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + tracking;
  }
  ctx.textAlign = prevAlign;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

type ShotSpec = {
  camPos: THREE.Vector3;
  target: THREE.Vector3;
  up: THREE.Vector3;
  fov: number;
  aperture: number;
  samples: number;
  mood: KeepsakeMood;
};

/** Computes a local-space bounding box of meshes inside swordGroup, optionally sliced to [minLocalY, maxLocalY]. */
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

/** Measures the exact projected screen half-extents of a local-space box from a given view basis. */
function boxExtents(box: THREE.Box3, right: THREE.Vector3, up: THREE.Vector3): { hx: number; hy: number } {
  const c = box.getCenter(new THREE.Vector3());
  const p = new THREE.Vector3();
  let hx = 0;
  let hy = 0;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
    hx = Math.max(hx, Math.abs(p.dot(right)));
    hy = Math.max(hy, Math.abs(p.dot(up)));
  }
  return { hx, hy };
}

/** Transforms a shot defined in sword-local space into world space using swordGroup.matrixWorld. */
function localToWorldShot(group: THREE.Group, local: ShotSpec): ShotSpec {
  const mw = group.matrixWorld;
  return {
    ...local,
    camPos: local.camPos.clone().applyMatrix4(mw),
    target: local.target.clone().applyMatrix4(mw),
    up: local.up.clone().transformDirection(mw).normalize(),
  };
}

function buildShot(id: KeepsakeId, config: SwordConfig, group: THREE.Group, W: number, H: number, showTitle = true): ShotSpec {
  group.updateWorldMatrix(true, true);
  const layout = getSwordLayout(config);
  const spec = bladeSpec(config);
  const aspect = W / H;
  const macroSamples = LOW_TIER ? 10 : 16;

  if (id === 'edge') {
    // Intimate sculptural 3/4 study of the crossguard shoulder & gleaming forte/fuller.
    // Fits BOTH arms of the crossguard completely inside the frame (never clipping a quillon tip),
    // while keeping the close-up drama of the steel bevels sweeping toward the upper-right.
    const edgeMinY = layout.guardY - Math.min(0.055, layout.gripLen * 0.42);
    const edgeMaxY = layout.guardY + Math.min(0.26, layout.bladeLen * 0.34);
    const edgeBox = swordLocalBounds(group, edgeMaxY, edgeMinY);
    const edgeCenter = edgeBox.getCenter(new THREE.Vector3());
    const fov = 27;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const side = spec.singleEdged ? -1 : 1;

    // Low 3/4 angle from the guard shoulder looking up along the fuller & bevels
    const viewDir = new THREE.Vector3(side * 0.42, -0.24, 0.875).normalize();
    const tilt = THREE.MathUtils.degToRad(34);
    const rawUp = new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0).normalize();
    const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
    const { hx, hy } = boxExtents(edgeBox, right, up);
    const size = edgeBox.getSize(new THREE.Vector3());
    // Fit entire crossguard span + forte with comfortable breathing room so no quillon end is ever cut
    const dist = Math.max(hy / (tan * 0.78), hx / (tan * aspect * 0.78)) + size.z * 0.55;
    const camLocal = edgeCenter.clone().addScaledVector(viewDir, dist);
    return localToWorldShot(group, {
      camPos: camLocal,
      target: edgeCenter,
      up,
      fov,
      aperture: 0.0022,
      samples: macroSamples,
      mood: 'cinema',
    });
  }

  if (id === 'hilt') {
    // Reversed dramatic perspective for rich pack variety:
    // pommel & grip rise toward the UPPER-RIGHT, complete crossguard spans cleanly across the center,
    // and the gleaming blade sweeps down toward the LOWER-LEFT (inspired by studio close-up photography).
    const hiltTopY = layout.guardY + Math.min(0.24, layout.bladeLen * 0.28);
    const hiltBox = swordLocalBounds(group, hiltTopY);
    const hiltCenter = hiltBox.getCenter(new THREE.Vector3());
    const fov = 27;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));

    // Sculptural 3/4 view from the blade-side looking back across crossguard, grip & pommel
    const viewDir = new THREE.Vector3(0.36, 0.22, 0.905).normalize();
    // Flipped orientation: +Y (blade) points LOWER-LEFT, -Y (grip & pommel) points UPPER-RIGHT
    const tilt = THREE.MathUtils.degToRad(44);
    const rawUp = new THREE.Vector3(Math.sin(tilt), -Math.cos(tilt), 0).normalize();
    const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
    const { hx, hy } = boxExtents(hiltBox, right, up);
    const size = hiltBox.getSize(new THREE.Vector3());
    const dist = Math.max(hy / (tan * 0.80), hx / (tan * aspect * 0.80)) + size.z * 0.55;

    const camLocal = hiltCenter.clone().addScaledVector(viewDir, dist);
    return localToWorldShot(group, {
      camPos: camLocal,
      target: hiltCenter,
      up,
      fov,
      aperture: 0.0018,
      samples: macroSamples,
      mood: 'hilt',
    });
  }

  // Full-sword shots ('forge', 'phone', 'card'): exact projected box extents for deliberate framing across all 7 archetypes.
  const box = swordLocalBounds(group);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  if (id === 'phone') {
    // Perfectly balanced vertical lockscreen: equal spacing above the blade tip and below the pommel
    // (measured above the bottom title plate when Title is On, or dead-centered when Clean).
    const fov = 30;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const tilt = THREE.MathUtils.degToRad(5);
    const rawUp = new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0).normalize();
    const viewDir = new THREE.Vector3(0.36, 0.04, 0.93).normalize();
    const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
    const { hx, hy } = boxExtents(box, right, up);

    // Free vertical canvas above the title hairline (~89.5% when title is shown, 100% when clean)
    const freeBand = showTitle ? 0.895 : 1.0;
    const fillY = freeBand * 0.77; // leaves equal ~10.3% top margin and ~10.3% gap above the title hairline
    const dist = Math.max(hy / (tan * fillY), hx / (tan * aspect * 0.84)) + size.z * 0.5;

    // Place the sword's exact vertical midpoint at the midpoint of the free band (y = freeBand / 2).
    // Moving the sword UP on screen means shifting the camera target slightly DOWN along `up`.
    const targetScreenY = freeBand * 0.5;
    const shiftWorld = (0.5 - targetScreenY) * 2 * (dist * tan);
    const targetLocal = center.clone().addScaledVector(up, -shiftWorld);
    const camLocal = targetLocal.clone().addScaledVector(viewDir, dist);
    return localToWorldShot(group, {
      camPos: camLocal,
      target: targetLocal,
      up,
      fov,
      aperture: 0.0005,
      samples: 4,
      mood: 'forge',
    });
  }

  if (id === 'card') {
    // Iconic upright "Ace of Swords" vertical centerpiece filling the slim era frame's spacious chamber.
    const fov = 26;
    const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const viewDir = new THREE.Vector3(0.38, 0.04, 0.924).normalize();
    const rawUp = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
    const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
    const { hx, hy } = boxExtents(box, right, up);
    const dist = Math.max(hy / (tan * 0.92), hx / (tan * aspect * 0.86)) + size.z * 0.5;
    const camLocal = center.clone().addScaledVector(viewDir, dist);
    return localToWorldShot(group, {
      camPos: camLocal,
      target: center,
      up,
      fov,
      aperture: 0,
      samples: 1,
      mood: 'card',
    });
  }

  // 'forge' — 4K 16:9 desktop hero wallpaper, slightly larger & commanding across the forge
  const fov = 32;
  const tan = Math.tan(THREE.MathUtils.degToRad(fov / 2));
  const tilt = THREE.MathUtils.degToRad(50);
  const rawUp = new THREE.Vector3(-Math.sin(tilt), Math.cos(tilt), 0).normalize();
  const viewDir = new THREE.Vector3(0.34, 0.09, 0.935).normalize();
  const right = new THREE.Vector3().crossVectors(rawUp, viewDir).normalize();
  const up = new THREE.Vector3().crossVectors(viewDir, right).normalize();
  const { hx, hy } = boxExtents(box, right, up);
  const dist = Math.max(hy / (tan * 0.90), hx / (tan * aspect * 0.88)) + size.z * 0.5;
  const camLocal = center.clone().addScaledVector(viewDir, dist);
  return localToWorldShot(group, {
    camPos: camLocal,
    target: center,
    up,
    fov,
    aperture: 0.0005,
    samples: 4,
    mood: 'forge',
  });
}

/**
 * Renders a WebGL shot with Vogel-disk optical bokeh accumulation onto a 2D canvas.
 * Uses opaque backdrop compositing + 4-frame bucket tree averaging so out-of-focus edges
 * feather cleanly with zero alpha halo and negligible 8-bit rounding error.
 */
async function renderAccumulatedShot(params: {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  shot: ShotSpec;
  W: number;
  H: number;
  backdropCanvas: HTMLCanvasElement;
  previewCanvas: HTMLCanvasElement;
  stageLabel: string;
  progressBase: number;
  progressSpan: number;
  signal?: AbortSignal;
  onProgress?: (p: RenderProgress) => void;
}): Promise<HTMLCanvasElement> {
  const { gl, scene, shot, W, H, backdropCanvas, previewCanvas, stageLabel, progressBase, progressSpan, signal, onProgress } = params;

  gl.setPixelRatio(1);
  gl.setSize(W, H, false);
  gl.setClearColor(0x000000, 0);

  const cam = new THREE.PerspectiveCamera(shot.fov, W / H, 0.02, 50);
  cam.up.copy(shot.up);
  cam.position.copy(shot.camPos);
  cam.lookAt(shot.target);
  cam.updateMatrixWorld(true);
  syncKeepsakeLighting(cam, shot.mood);

  // Camera lens plane axes for aperture jitter
  const forward = new THREE.Vector3().subVectors(shot.target, shot.camPos).normalize();
  const lensRight = new THREE.Vector3().crossVectors(forward, shot.up).normalize();
  const lensUp = new THREE.Vector3().crossVectors(lensRight, forward).normalize();

  const N = Math.max(1, shot.samples);
  const bucketSize = 4;
  const bucketCount = Math.ceil(N / bucketSize);
  const buckets: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; count: number }[] = [];
  for (let b = 0; b < bucketCount; b++) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d')!;
    buckets.push({ canvas: c, ctx, count: 0 });
  }

  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = W;
  sampleCanvas.height = H;
  const sampleCtx = sampleCanvas.getContext('2d')!;

  const pCtx = previewCanvas.getContext('2d')!;
  pCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

  for (let i = 0; i < N; i++) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    if (N > 1 && shot.aperture > 0) {
      const r = Math.sqrt((i + 0.5) / N) * shot.aperture;
      const theta = i * GOLDEN_ANGLE;
      cam.position
        .copy(shot.camPos)
        .addScaledVector(lensRight, Math.cos(theta) * r)
        .addScaledVector(lensUp, Math.sin(theta) * r);
    } else {
      cam.position.copy(shot.camPos);
    }
    cam.up.copy(shot.up);
    cam.lookAt(shot.target);
    cam.updateMatrixWorld(true);

    gl.clear(true, true, true);
    gl.render(scene, cam);

    // Composite opaque backdrop + sword sample so blurred edges feather smoothly
    sampleCtx.globalCompositeOperation = 'source-over';
    sampleCtx.globalAlpha = 1;
    sampleCtx.drawImage(backdropCanvas, 0, 0, W, H);
    sampleCtx.drawImage(gl.domElement, 0, 0, W, H);

    // Accumulate into 4-frame bucket
    const bucket = buckets[Math.floor(i / bucketSize)];
    bucket.count++;
    bucket.ctx.globalAlpha = 1 / bucket.count;
    bucket.ctx.drawImage(sampleCanvas, 0, 0);

    // Update live converging preview
    pCtx.globalAlpha = 1 / (i + 1);
    pCtx.drawImage(sampleCanvas, 0, 0, previewCanvas.width, previewCanvas.height);

    onProgress?.({
      progress: progressBase + ((i + 1) / N) * progressSpan,
      stage: stageLabel,
      detail: N > 4 ? `${i + 1} / ${N}` : undefined,
      previewCanvas,
    });

    await nextFrame();
  }

  // Merge buckets weighted by their sample count
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const outCtx = out.getContext('2d')!;
  let merged = 0;
  for (const b of buckets) {
    if (b.count === 0) continue;
    merged += b.count;
    outCtx.globalAlpha = b.count / merged;
    outCtx.drawImage(b.canvas, 0, 0);
  }
  outCtx.globalAlpha = 1;
  return out;
}

/**
 * Renders the sword transparently at 2x supersampled resolution for the Armory Card's
 * upright chamber, so the era frame's etched mandala shines crisply right behind the steel.
 */
async function renderTransparentChamberSword(params: {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  shot: ShotSpec;
  cW: number;
  cH: number;
  signal?: AbortSignal;
}): Promise<HTMLCanvasElement> {
  const { gl, scene, shot, cW, cH, signal } = params;
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  // Render at 1.5x–2x chamber resolution (clamped safely) for ultra-clean anti-aliased steel edges
  const [rW, rH] = clampSize(gl, Math.round(cW * (LOW_TIER ? 1.25 : 1.75)), Math.round(cH * (LOW_TIER ? 1.25 : 1.75)));
  gl.setPixelRatio(1);
  gl.setSize(rW, rH, false);
  gl.setClearColor(0x000000, 0);

  const cam = new THREE.PerspectiveCamera(shot.fov, rW / rH, 0.02, 50);
  cam.up.copy(shot.up);
  cam.position.copy(shot.camPos);
  cam.lookAt(shot.target);
  cam.updateMatrixWorld(true);
  syncKeepsakeLighting(cam, shot.mood);

  gl.clear(true, true, true);
  gl.render(scene, cam);

  const out = document.createElement('canvas');
  out.width = cW;
  out.height = cH;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gl.domElement, 0, 0, cW, cH);
  await nextFrame();
  return out;
}

/** Composes the period-framed Armory Card: bespoke era frame + backlit upright 3D sword + engraved lower plaque. */
function composeEraArmoryCard(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  config: SwordConfig,
  bladeName: string,
  theme: EraCardTheme,
  frameImg: HTMLImageElement | null,
  swordCanvas: HTMLCanvasElement,
  seed: number,
) {
  const unit = Math.min(W, H);
  const title = displayTitle(config, bladeName);
  const preset = SWORD_TYPES[config.archetype];
  const form = currentForm(config);
  const altered = form ? !matchesForm(config, form) : true;
  const ph = swordPhysics(config);
  const verdict = smithVerdict(config);
  const ageStop = ageLabel(config.finish.age).stop.name;
  const centuryRoman = form ? toRomanCentury(Math.round((form.years[0] + form.years[1]) / 2)) : '';

  // 1. Base bespoke era card plate (aged ivory card stock + ornate sculpted frame + faint central mandala)
  ctx.save();
  if (frameImg) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(frameImg, 0, 0, W, H);
  } else {
    ctx.fillStyle = '#0c0907';
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Subtle backlit forge aura inside the upper chamber behind the upright sword
  const ch = theme.chamber;
  const chX = Math.round(ch.left * W);
  const chY = Math.round(ch.top * H);
  const chW = Math.round((ch.right - ch.left) * W);
  const chH = Math.round((ch.bottom - ch.top) * H);
  const [ar, ag, ab] = theme.auraRgb;

  ctx.save();
  ctx.beginPath();
  ctx.rect(chX, chY, chW, chH);
  ctx.clip();
  ctx.globalCompositeOperation = 'screen';
  const aura = ctx.createRadialGradient(
    chX + chW * 0.5,
    chY + chH * 0.52,
    0,
    chX + chW * 0.5,
    chY + chH * 0.52,
    Math.max(chW, chH) * 0.52,
  );
  aura.addColorStop(0.0, `rgba(${ar}, ${ag}, ${ab}, 0.22)`);
  aura.addColorStop(0.45, `rgba(${ar}, ${ag}, ${ab}, 0.08)`);
  aura.addColorStop(1.0, `rgba(${ar}, ${ag}, ${ab}, 0)`);
  ctx.fillStyle = aura;
  ctx.fillRect(chX, chY, chW, chH);
  ctx.restore();

  // Soft embers inside the chamber behind the steel
  drawEmbersOverlay(ctx, W, H, seed, 'subtle', ch);

  // 3. Draw the razor-sharp upright 3D sword dead-center in the chamber with a subtle depth shadow
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = Math.round(unit * 0.022);
  ctx.shadowOffsetX = Math.round(unit * 0.008);
  ctx.shadowOffsetY = Math.round(unit * 0.010);
  ctx.drawImage(swordCanvas, chX, chY, chW, chH);
  ctx.restore();

  // 4. Optional century stamp inside the Renaissance ivory cartouche
  if (theme.cartoucheY && centuryRoman) {
    ctx.save();
    ctx.fillStyle = '#3b2c1d';
    ctx.font = `600 ${Math.round(unit * 0.017)}px "Cinzel", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawTrackedText(ctx, `${centuryRoman} C.`, W * 0.5, H * theme.cartoucheY, unit * 0.0025, 'center');
    ctx.restore();
  }

  // 5. Engrave generous, high-legibility typography inside the spacious lower dark plaque
  const pl = theme.plaque;
  const plX = pl.left * W;
  const plY = pl.top * H;
  const plW = (pl.right - pl.left) * W;
  const plH = (pl.bottom - pl.top) * H;
  const cx = W * 0.5;

  const plPad = Math.round(unit * 0.022);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Kicker: Archetype · Era · Smith Stamp
  const kickerPx = Math.round(unit * 0.0155);
  ctx.fillStyle = '#C4A676';
  ctx.font = `600 ${kickerPx}px "Cinzel", serif`;
  const kicker = `${preset.name.toUpperCase()}${form ? `  ·  ${form.era.toUpperCase()}` : ''}  ·  ${verdict.stamp.toUpperCase()}`;
  drawTrackedText(ctx, kicker, cx, plY + plH * 0.19, kickerPx * 0.11, 'center');

  // Hero Blade Name — bold, unmistakable, auto-sized for long custom names
  const titlePx = Math.round(unit * (title.length > 22 ? 0.032 : title.length > 15 ? 0.039 : 0.046));
  ctx.fillStyle = theme.gold;
  ctx.font = `600 ${titlePx}px "Cinzel", serif`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowBlur = Math.round(unit * 0.012);
  drawTrackedText(ctx, title.toUpperCase(), cx, plY + plH * 0.46, titlePx * 0.10, 'center');
  ctx.shadowBlur = 0;

  // Clean, larger engraved stat strip separated by gold diamonds
  const statPx = Math.round(unit * 0.0185);
  ctx.fillStyle = '#EAD5A6';
  ctx.font = `500 ${statPx}px "JetBrains Mono", monospace`;
  const statLine = `${ph.massKg.toFixed(2)} kg   ◆   ${ph.bladeCm} cm   ◆   PoB ${Math.round(ph.balanceCm)} cm   ◆   ${ageStop}`;
  ctx.fillText(statLine, cx, plY + plH * 0.67, plW - plPad * 2);

  // Thin breathing rule above the concise single-line verdict
  const ruleY = plY + plH * 0.74;
  ctx.strokeStyle = 'rgba(201, 169, 97, 0.28)';
  ctx.lineWidth = Math.max(1, Math.round(unit * 0.001));
  ctx.beginPath();
  ctx.moveTo(plX + plW * 0.14, ruleY);
  ctx.lineTo(plX + plW * 0.86, ruleY);
  ctx.stroke();

  // Concise, tailored single-line smith's note — crisp and effortless to read
  const notePx = Math.round(unit * 0.020);
  ctx.fillStyle = '#EFE3C8';
  ctx.font = `italic 400 ${notePx}px "Alegreya", serif`;
  const lines = wrapText(ctx, verdict.shortNote, plW - plPad * 2.5).slice(0, 2);
  const noteStart = lines.length === 1 ? plY + plH * 0.89 : plY + plH * 0.85;
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, noteStart + idx * Math.round(notePx * 1.18));
  });
  ctx.restore();

  // 6. Subtle dark-sepia ink collector markings inside the slim outer ivory card margin
  ctx.save();
  ctx.fillStyle = 'rgba(58, 44, 30, 0.76)';
  ctx.textBaseline = 'middle';
  const marginFootPx = Math.round(unit * 0.0108);
  ctx.font = `600 ${marginFootPx}px "Cinzel", serif`;
  const footerText = form
    ? `GUSTAV’S FORGE  ·  ${form.name.toUpperCase()}${altered ? ' (CUSTOM)' : ''}  ·  ${form.anchor.toUpperCase()}`
    : 'FORGED IN GUSTAV’S FORGE';
  drawTrackedText(ctx, footerText, W * 0.5, H * 0.985, marginFootPx * 0.10, 'center');

  if (centuryRoman) {
    const idxPx = Math.round(unit * 0.0112);
    ctx.font = `600 ${idxPx}px "Cinzel", serif`;
    drawTrackedText(ctx, `ANNO · ${centuryRoman} C.`, W * 0.5, H * 0.016, idxPx * 0.14, 'center');
  }
  ctx.restore();
  ctx.restore();
}

async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG'))), 'image/png');
  });
}

async function renderOneInternal(
  id: KeepsakeId,
  opts: RenderOptions,
  bg: HTMLImageElement | null,
  progressBase: number,
  progressSpan: number,
  packPrefix?: string,
): Promise<{ canvas: HTMLCanvasElement; filename: string; width: number; height: number }> {
  const handle = getKeepsakeScene();
  if (!handle) throw new Error('3D forge scene is not ready yet.');
  const { gl, scene } = handle;
  const swordGroup = handle.getSwordGroup();
  if (!swordGroup) throw new Error('Sword geometry is not ready.');

  const [W, H] = dimensionsFor(id, gl);
  const title = displayTitle(opts.config, opts.bladeName);
  const preset = SWORD_TYPES[opts.config.archetype];
  const form = currentForm(opts.config);
  const subtitle = form ? `${preset.name} · ${form.era}` : preset.name;
  const seed = configSeed(opts.config, id.charCodeAt(0));

  // Small preview canvas updated live during convergence
  const previewMax = 560;
  const pScale = Math.min(previewMax / W, previewMax / H);
  const previewCanvas = document.createElement('canvas');
  previewCanvas.width = Math.max(160, Math.round(W * pScale));
  previewCanvas.height = Math.max(160, Math.round(H * pScale));

  const prefix = packPrefix ? `${packPrefix} · ` : '';
  opts.onProgress?.({
    progress: progressBase,
    stage: `${prefix}Framing the steel…`,
    previewCanvas,
  });

  if (id === 'card') {
    const theme = CARD_THEMES[ERA_BY_ARCHETYPE[opts.config.archetype]];
    opts.onProgress?.({
      progress: progressBase + progressSpan * 0.15,
      stage: `${prefix}Preparing the ${theme.id} plate…`,
      previewCanvas,
    });
    const frameImg = await loadEraCardFrame(theme);
    const chW = Math.round((theme.chamber.right - theme.chamber.left) * W);
    const chH = Math.round((theme.chamber.bottom - theme.chamber.top) * H);

    opts.onProgress?.({
      progress: progressBase + progressSpan * 0.42,
      stage: `${prefix}Casting the upright blade…`,
      previewCanvas,
    });
    const cardShot = buildShot('card', opts.config, swordGroup, chW, chH);
    const swordCanvas = await renderTransparentChamberSword({
      gl,
      scene,
      shot: cardShot,
      cW: chW,
      cH: chH,
      signal: opts.signal,
    });

    opts.onProgress?.({
      progress: progressBase + progressSpan * 0.80,
      stage: `${prefix}Gilding & inscribing the card…`,
      previewCanvas,
    });
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const ctx = out.getContext('2d')!;
    composeEraArmoryCard(ctx, W, H, opts.config, opts.bladeName, theme, frameImg, swordCanvas, seed);

    const pCtx = previewCanvas.getContext('2d')!;
    pCtx.globalAlpha = 1;
    pCtx.drawImage(out, 0, 0, previewCanvas.width, previewCanvas.height);
    opts.onProgress?.({
      progress: progressBase + progressSpan * 0.96,
      stage: `${prefix}Sealing the plate…`,
      previewCanvas,
    });
    await nextFrame();
    return { canvas: out, filename: `${slugify(title)}-armory-card.png`, width: W, height: H };
  }

  const backdrop = document.createElement('canvas');
  backdrop.width = W;
  backdrop.height = H;
  const bCtx = backdrop.getContext('2d')!;
  if (id === 'edge') drawCinemaBackdrop(bCtx, W, H, 'bottom-left');
  else if (id === 'hilt') drawCinemaBackdrop(bCtx, W, H, 'left');
  else drawForgeBackdrop(bCtx, W, H, bg, id === 'phone');

  const shot = buildShot(id, opts.config, swordGroup, W, H, opts.showTitle);
  const mainCanvas = await renderAccumulatedShot({
    gl,
    scene,
    shot,
    W,
    H,
    backdropCanvas: backdrop,
    previewCanvas,
    stageLabel: `${prefix}${shot.samples > 4 ? 'Catching the firelight…' : 'Polishing the frame…'}`,
    progressBase,
    progressSpan: progressSpan * 0.88,
    signal: opts.signal,
    onProgress: opts.onProgress,
  });

  const ctx = mainCanvas.getContext('2d')!;
  opts.onProgress?.({
    progress: progressBase + progressSpan * 0.92,
    stage: `${prefix}Stamping the finish…`,
    previewCanvas,
  });
  drawEmbersOverlay(ctx, W, H, seed, id === 'edge' || id === 'hilt' ? 'cinema' : 'subtle');
  drawVignette(ctx, W, H, id === 'edge' || id === 'hilt' ? 0.48 : 0.30);
  if (opts.showTitle) {
    // On 'hilt', the blade sweeps into the lower-left, so the title sits cleanly in the bottom-right.
    const align = id === 'phone' ? 'bottom-center' : id === 'hilt' ? 'bottom-right' : 'bottom-left';
    drawSubtleTitlePlate(ctx, W, H, title, subtitle, align);
  }

  const pCtx = previewCanvas.getContext('2d')!;
  pCtx.globalAlpha = 1;
  pCtx.drawImage(mainCanvas, 0, 0, previewCanvas.width, previewCanvas.height);

  const slug = slugify(title);
  const suffix = id === 'edge' ? 'the-edge-4k'
    : id === 'hilt' ? 'the-hilt-4k'
      : id === 'forge' ? 'full-forge-4k'
        : 'lockscreen';

  return { canvas: mainCanvas, filename: `${slug}-${suffix}.png`, width: W, height: H };
}

/** Runs an exclusive offscreen render session on the live WebGLRenderer and guarantees clean restoration. */
async function withForgeRenderer<T>(fn: (bg: HTMLImageElement | null) => Promise<T>): Promise<T> {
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

  // Ensure the sword is fully opaque even if Claim opens before the intro fade finishes.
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

  try {
    await document.fonts?.ready;
    const bg = await loadForgeBg();
    return await fn(bg);
  } finally {
    for (const s of savedOpacity) {
      s.mat.transparent = s.transparent;
      s.mat.opacity = s.opacity;
    }
    if (shadowGroup) shadowGroup.visible = prevShadowVisible;
    gl.setPixelRatio(prevDpr);
    gl.setSize(prevSize.x, prevSize.y, false);
    gl.setClearColor(prevClearColor, prevClearAlpha);
    scene.environmentRotation.copy(prevEnvRot);
    scene.environmentIntensity = prevEnvInt;
    syncKeepsakeLighting(camera, 'forge');
    gl.render(scene, camera);
    useConfigStore.getState().setExporting(false);
  }
}

/** Renders a single keepsake PNG at full quality with live progress and optical bokeh. */
export async function renderKeepsake(id: KeepsakeId, opts: RenderOptions): Promise<RenderedKeepsake> {
  return withForgeRenderer(async (bg) => {
    const res = await renderOneInternal(id, opts, bg, 0, 0.96);
    opts.onProgress?.({ progress: 0.98, stage: 'Tempering the image…' });
    const blob = await canvasToBlob(res.canvas);
    const previewUrl = URL.createObjectURL(blob);
    opts.onProgress?.({ progress: 1, stage: 'Forged.' });
    return { id, blob, filename: res.filename, previewUrl, width: res.width, height: res.height };
  });
}

/** Renders all 5 keepsakes sequentially into a single zero-dependency ZIP archive. */
export async function renderFullPack(opts: RenderOptions): Promise<{ blob: Blob; filename: string; previewUrl: string }> {
  return withForgeRenderer(async (bg) => {
    const entries: ZipEntry[] = [];
    let heroPreviewUrl = '';
    const total = KEEPSAKES.length;

    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const k = KEEPSAKES[i];
      const base = (i / total) * 0.94;
      const span = (1 / total) * 0.94;
      const res = await renderOneInternal(k.id, opts, bg, base, span, `${i + 1} of ${total} · ${k.name}`);
      const blob = await canvasToBlob(res.canvas);
      const buf = new Uint8Array(await blob.arrayBuffer());
      entries.push({ name: res.filename, data: buf });
      if (k.id === 'card') heroPreviewUrl = URL.createObjectURL(blob);
    }

    opts.onProgress?.({ progress: 0.97, stage: 'Sealing the pack…' });
    await nextFrame();
    const zipBlob = buildZip(entries);
    const slug = slugify(displayTitle(opts.config, opts.bladeName));
    opts.onProgress?.({ progress: 1, stage: 'Forged.' });
    return { blob: zipBlob, filename: `${slug}-forge-pack.zip`, previewUrl: heroPreviewUrl };
  });
}
