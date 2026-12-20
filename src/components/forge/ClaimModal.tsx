import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnvilIcon, Cancel01Icon, Download01Icon, Tick01Icon } from '@hugeicons/core-free-icons';
import { useConfigStore, type SwordConfig } from '../../store/configStore';
import { useViewportSize } from '../../hooks/useViewportSize';
import { encodeSwordUrl } from '../../lib/shareUrl';
import { playCling } from '../../lib/audio';
import { claimCamera, type ScreenRect } from '../../lib/claimCamera';
import { currentForm } from '../../lib/forms';
import { SWORD_TYPES } from '../../presets/swordTypes';
import { getKeepsakeScene, setLiveKeepsakeMood } from '../../lib/keepsakeSource';
import {
  KEEPSAKES,
  PHONE_KEEPSAKES,
  RESOLUTION_LABEL,
  eraWindow,
  triggerDownload,
  type KeepsakeId,
  type KeepsakeMeta,
  type RenderProgress,
  type RenderedKeepsake,
  type RenderedSet,
} from '../../lib/keepsakeMeta';

// Claim: "Through the Smith's Eye". The screen becomes a viewfinder on the live sword, framed as each keepsake will
// be (Close Study, Wallpaper, Armory Card). One strike forges the set: the camera flies from shot to shot, each
// image resolves where it stands and drops into the contact strip, and the finished set is laid out lit.
// Pieces move by transform only; the camera keeps step with them (lib/claimCamera, same curve and duration).

type Phase = 'choose' | 'forging' | 'done';
type Show = 'live' | 'still' | 'image';
type Rect = ScreenRect;
type Renderer = typeof import('../../lib/keepsakeRenderer');

const ORDER: KeepsakeId[] = ['study', 'wallpaper', 'card'];
const META = Object.fromEntries(KEEPSAKES.map((k) => [k.id, k])) as Record<KeepsakeId, KeepsakeMeta>;
const SHORT: Record<KeepsakeId, string> = { study: 'Study', wallpaper: 'Wallpaper', card: 'Card' };
/** The widest a landscape title may run, as a share of the frame (keepsakeRenderer's TITLE_HARD_MAX; kept here so the dialog needs no three) */
const TITLE_HARD_MAX = 0.225;
/** Minimum travel of each keepsake's span of the bar (ms): the bar and the reveal wait for it. */
const DUR: Record<KeepsakeId, number> = { study: 2800, wallpaper: 2500, card: 2200 };
const FLIGHT_MS = 900;
const REFRAME_MS = 620; // the Close Study settling around a new name
/** The camera's way home on close; the frame opens out with it (forge.css, .claim[data-state=closed] .cl-mask i). */
const CLOSE_MS = 700;
const BASE = import.meta.env.BASE_URL;
const DPR = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
const ALL_LIVE: Record<KeepsakeId, Show> = { study: 'live', wallpaper: 'live', card: 'live' };

/**
 * The viewfinder's corner, drawn for the top left with the frame's corner at 0,0: a quatrefoil stud on the corner,
 * and a graver's stroke along each edge, heavy at the stud and running out to nothing.
 */
const CORNER = (
  <svg width="1" height="1" focusable="false">
    <path d="M0 -.9 40 -.15 40 .15 0 .9ZM-.9 0-.15 40 .15 40 .9 0Z" />
    <g className="foil"><circle cy="-2.9" r="2.1" /><circle cx="2.9" r="2.1" /><circle cy="2.9" r="2.1" /><circle cx="-2.9" r="2.1" /></g>
    <circle className="eye" r="2.4" />
    <circle r="1" />
  </svg>
);

/** The sword's own name, which the plate starts with (the person may rename it, or clear it for no title). */
const swordName = (config: SwordConfig) => currentForm(config)?.name || SWORD_TYPES[config.archetype].name;

/** Focus back where Claim was opened from; a closed menu's item gives way to the button that opens the menu. */
function returnFocus(opener: Element | null) {
  const usable = (el: Element | null): el is HTMLElement =>
    el instanceof HTMLElement && el.isConnected && !el.closest('[inert]') && el.offsetParent !== null;
  const el = [opener, ...document.querySelectorAll('[data-claim-return]')].find(usable);
  if (!el) return;
  // The trigger has the focus again without its tooltip: nobody asked for it.
  el.dataset.quietFocus = '';
  el.focus({ preventScroll: true });
  delete el.dataset.quietFocus;
}

const abortError = () => new DOMException('Aborted', 'AbortError');
const isAbort = (e: unknown) => (e as DOMException)?.name === 'AbortError';
const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
  });
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

let lastSound = { name: '', at: 0 };
function snd(name: string, playbackRate: number, volume: number) {
  // StrictMode mounts twice in development; one ring is enough.
  const now = performance.now();
  if (lastSound.name === name && now - lastSound.at < 90) return;
  lastSound = { name, at: now };
  playCling(`${BASE}sounds/${name}.mp3`, { playbackRate, filterType: 'allpass', filterFreq: 1000, volume });
}

// ─── Geometry (drawn for 1440 × 900 and 390 × 844) ────────────────────────────────────────────────────────────

const fitIn = (ar: number, b: Rect, v: 'center' | 'bottom' = 'center'): Rect => {
  let w = b.w, h = w / ar;
  if (h > b.h) { h = b.h; w = h * ar; }
  return { x: b.x + (b.w - w) / 2, y: v === 'bottom' ? b.y + b.h - h : b.y + (b.h - h) / 2, w, h };
};
const about = (r: Rect, f: number): Rect => ({ x: r.x - (r.w * f - r.w) / 2, y: r.y - (r.h * f - r.h) / 2, w: r.w * f, h: r.h * f });

type Geo = {
  P: boolean; W: number; H: number;
  vf: Rect; vfSet: Rect; strip: { y: number; h: number };
  segs: number; sb: { x: number; y: number; w: number }; line: number; links: number;
  title: number; set: Rect; solo: Rect; labels: number;
};

function layout(W: number, H: number): Geo {
  if (W < 700) {
    const w = W - 40;
    return {
      P: true, W, H,
      vf: { x: 20, y: 54, w, h: H - 274 }, vfSet: { x: 20, y: 54, w, h: H - 324 }, strip: { y: H - 258, h: 36 },
      segs: H - 210, sb: { x: 20, y: H - 162, w }, line: H - 92, links: H - 60,
      title: 56, set: { x: 28, y: 158, w: W - 56, h: H - 399 }, solo: { x: 30, y: 158, w: W - 60, h: H - 399 }, labels: 0,
    };
  }
  // The viewfinder is a 16:9 box under the top margin; the tabs, the bar and the line stack under it.
  const pad = Math.min(68, Math.max(24, H * 0.0756));
  let vh = Math.max(180, H - 50 - 206 - pad);
  const vw = Math.min(W - 96, vh * 16 / 9);
  vh = vw * 9 / 16;
  const T = 50 + vh, sw = vw * 0.9023, sh = vh * 0.9028, sbw = Math.min(600, W - 40), soloW = Math.min(960, W - 160);
  return {
    P: false, W, H,
    vf: { x: (W - vw) / 2, y: 50, w: vw, h: vh }, vfSet: { x: (W - sw) / 2, y: 50, w: sw, h: sh }, strip: { y: 50 + sh + 16, h: 44 },
    segs: T + 18, sb: { x: (W - sbw) / 2, y: T + 76, w: sbw }, line: T + 150, links: T + 186,
    title: 52, set: { x: W * 0.062, y: 176, w: W * 0.876, h: T - 202 }, solo: { x: (W - soloW) / 2, y: 172, w: soloW, h: T - 198 }, labels: T - 6,
  };
}

/** The finished set. Row (desktop): wings low, the card high, on one ledge. Altar (phone): wallpaper and card above, the study below. */
function arrangeSet(b: Rect, P: boolean): Record<KeepsakeId, Rect> & { ledge: number[] } {
  const ar = (k: KeepsakeId) => META[k].aspect;
  if (!P) {
    const hC = b.h, hF = hC * 0.6, wS = hF * ar('study'), wC = hC * ar('card'), wW = hF * ar('wallpaper'), gap = b.w > 900 ? 64 : 18;
    const f = Math.min(1, b.w / (wS + wC + wW + 2 * gap)), bot = b.y + b.h;
    let x = b.x + (b.w - (wS + wC + wW + 2 * gap) * f) / 2;
    const study = { x, y: bot - hF * f, w: wS * f, h: hF * f }; x += (wS + gap) * f;
    const card = { x, y: bot - hC * f, w: wC * f, h: hC * f }; x += (wC + gap) * f;
    const wallpaper = { x, y: bot - hF * f, w: wW * f, h: hF * f };
    return { study, card, wallpaper, ledge: [bot] };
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
    ledge: [y + hT, y + hT + g * f + hS],
  };
}

function slotRects(G: Geo): Record<KeepsakeId, Rect> {
  const h = G.strip.h, gap = 10, ws = ORDER.map((k) => h * META[k].aspect);
  let x = (G.W - ws.reduce((a, b) => a + b, 0) - gap * (ORDER.length - 1)) / 2;
  const out = {} as Record<KeepsakeId, Rect>;
  ORDER.forEach((k, i) => { out[k] = { x, y: G.strip.y, w: ws[i], h }; x += ws[i] + gap; });
  return out;
}

/** Where the camera's frame falls for a piece shown at `r`: the whole piece, or the card's chamber. */
function shotRect(k: KeepsakeId, r: Rect): Rect {
  if (k !== 'card') return r;
  const [x, y, w, h] = eraWindow('chamber', r.w, r.h);
  return { x: r.x + x, y: r.y + y, w, h };
}

// ─── Embers: forge fire rising behind the set (one canvas, capped, still under reduced motion) ──────────────

function makeEmbers(c: HTMLCanvasElement, W: number, H: number, N: number, still: boolean, hearth: HTMLElement | null) {
  const x = c.getContext('2d')!, dpr = DPR;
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

function useEmbers(canvas: RefObject<HTMLCanvasElement | null>, hearth: RefObject<HTMLElement | null>, level: number, W: number, H: number, P: boolean, still: boolean) {
  const engine = useRef<ReturnType<typeof makeEmbers> | null>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const e = makeEmbers(canvas.current, W, H, P ? 36 : 64, still, hearth.current);
    engine.current = e;
    return () => { e.stop(); engine.current = null; };
  }, [canvas, hearth, W, H, P, still]);
  useEffect(() => { engine.current?.set(level); }, [level, W, H, P, still]);
}

// ─── The plate on a keepsake: the name, typeset where the renderer will set it, and editable there ─────────

let measureCtx: CanvasRenderingContext2D | null = null;
function trackedWidth(text: string, px: number) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return 0;
  measureCtx.font = `500 ${px}px "Cinzel", serif`;
  const chars = [...text];
  return chars.reduce((s, ch) => s + measureCtx!.measureText(ch).width, 0) + Math.max(0, chars.length - 1) * px * 0.14;
}

function textWidth(text: string, px: number) {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return 0;
  measureCtx.font = `400 ${px}px "Alegreya", serif`;
  return measureCtx.measureText(text).width;
}

function Plate({ k, b, name, sub, editable, exact, onName, onEnter, onEdit }: {
  k: KeepsakeId; b: Rect; name: string; sub: string; editable: boolean;
  /** At rest the type is set at the file's own proportions, however small; it grows to a readable size while edited. */
  exact: boolean;
  onName: (v: string) => void; onEnter: () => void;
  /** The name takes or loses the focus. */
  onEdit: (on: boolean) => void;
}) {
  // The same rules as the renderer's title plate (keepsakeRenderer drawTitlePlate), in the piece's own pixels.
  const portrait = META[k].aspect < 1, unit = Math.min(b.w, b.h);
  const basePx = portrait ? b.h * 0.017 : unit * 0.031;
  const subPx = portrait ? basePx * 0.52 : unit * 0.0155;
  const padX = b.w * (portrait ? 0.07 : 0.048);
  const ySub = portrait ? b.h * 0.86 : b.h - padX;
  const maxW = b.w * (portrait ? 0.34 : 0.2);
  const clean = name.replace(/\s+/g, ' ').trim().toUpperCase();
  const at = (t: string) => trackedWidth(t, basePx);
  // One line if it fits at 72 % or more; otherwise two, broken at the space nearest the middle (as the file has it).
  let lines = clean ? [clean] : [];
  if (clean && at(clean) * 0.72 > maxW && clean.includes(' ')) {
    const spaces = [...clean].map((ch, i) => (ch === ' ' ? i : -1)).filter((i) => i > 0);
    const cut = spaces.reduce((best, i) => (Math.abs(i - clean.length / 2) < Math.abs(best - clean.length / 2) ? i : best), spaces[0]);
    lines = [clean.slice(0, cut), clean.slice(cut + 1)];
  }
  const wide = lines.length ? Math.max(...lines.map(at)) : 0;
  let titlePx = wide > maxW ? Math.max(basePx * 0.72, (basePx * maxW) / wide) : basePx;
  // As the file: a name that cannot break shrinks as far as it takes to stay short of the Close Study's pommel.
  const hardMax = b.w * TITLE_HARD_MAX, capped = !portrait && (wide * titlePx) / basePx > hardMax;
  if (capped) titlePx = (basePx * hardMax) / wide;
  const two = lines.length === 2;
  // Small previews keep the type readable (11 and 10 px at least). On the portrait Wallpaper the block stays within
  // 30 % of the frame's width, as the file's does, so it keeps clear of the blade beside it.
  const fit = b.w * 0.3;
  const shrink = (px: number, w: number) => (portrait && w > fit ? (px * fit) / w : px);
  // Capped, it rests at the file's size and grows to a readable one while it is edited (as on a phone, see `exact`).
  const tPx = Math.max(11, capped ? basePx * 0.72 : titlePx), sPx = Math.max(10, subPx);
  // A small landscape preview would set its type larger than the file does, and so wider than the plate the Close
  // Study's camera frames around (which is taken to reach a fifth of the width at least): it rests at the file's size.
  const reach = (t: number, sb: number) => Math.max(0, ...lines.map((l) => trackedWidth(l, t)), clean ? textWidth(sub, sb) : 0);
  const floored = !portrait && reach(tPx, sPx) > Math.max(reach(titlePx, subPx), b.w * (0.2 - 0.048)) + b.w * 0.006;
  const style = {
    left: padX,
    bottom: b.h - ySub - subPx * 0.3,
    '--t': `${shrink(tPx, lines.length ? Math.max(...lines.map((l) => trackedWidth(l, tPx))) : 0)}px`,
    '--sub': `${shrink(sPx, textWidth(sub, sPx))}px`,
    '--t0': `${titlePx}px`,
    '--sub0': `${subPx}px`,
    '--rule': `${unit * 0.085}px`,
    '--shadow': `${Math.max(4, unit * 0.016)}px`,
  } as CSSProperties;
  return (
    <div className="cl-plate" style={style} data-empty={!clean || undefined} data-exact={exact || capped || floored || undefined}>
      <span className="cl-ph" aria-hidden="true">Type to rename · clear for no title</span>
      <i className="cl-pr" />
      <label className="cl-nmw" data-v={name || 'No title'} data-two={two || undefined} data-l={two ? (at(lines[0]) > at(lines[1]) ? lines[0] : lines[1]) : undefined}>
        {two && <span className="cl-nm2" aria-hidden="true">{lines[0]}<br />{lines[1]}</span>}
        <input
          className="cl-nm"
          size={1}
          value={name}
          maxLength={40}
          spellCheck={false}
          autoComplete="off"
          placeholder="No title"
          aria-label="Name on the keepsakes (clear it for no title)"
          aria-hidden={!editable || undefined}
          tabIndex={editable ? 0 : -1}
          readOnly={!editable}
          onChange={(e) => onName(e.target.value)}
          onFocus={() => onEdit(true)}
          onBlur={() => onEdit(false)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); onEnter(); } }}
        />
      </label>
      <span className="cl-psub">{sub}</span>
    </div>
  );
}

// ─── The dialog ────────────────────────────────────────────────────────────────────────────────────────────

export function ClaimModal() {
  const claiming = useConfigStore((s) => s.claiming);
  return claiming ? <ClaimDialog /> : null;
}

function ClaimDialog() {
  const setClaiming = useConfigStore((s) => s.setClaiming);
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const setBladeName = useConfigStore((s) => s.setBladeName);
  const { width: W, height: H } = useViewportSize();
  const G = useMemo(() => layout(W, H), [W, H]);
  const P = G.P;

  const [RM] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shareFiles] = useState(() => {
    try {
      return PHONE_KEEPSAKES && !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'k.png', { type: 'image/png' })] });
    } catch { return false; }
  });
  const [canShare] = useState(() => typeof navigator.share === 'function');
  const [underHost] = useState(() => document.getElementById('claim-under'));
  const [opener] = useState(() => document.activeElement);
  // The name on the keepsakes: the sword's own until the person renames it; empty means no title.
  const [plate, setPlate] = useState(() => bladeName || swordName(config));

  const [R, setR] = useState<Renderer | null>(null);
  const [phase, setPhase] = useState<Phase>('choose');
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [sel, setSel] = useState<KeepsakeId>('study');
  const [editing, setEditing] = useState(false);
  const [idx, setIdx] = useState(0);
  const [doneN, setDoneN] = useState(0);
  const [inspect, setInspect] = useState<KeepsakeId | ''>('');
  const [shows, setShows] = useState<Record<KeepsakeId, Show>>(ALL_LIVE);
  const [items, setItems] = useState<Partial<Record<KeepsakeId, RenderedKeepsake>>>({});
  const [result, setResult] = useState<RenderedSet | null>(null);
  const [barMode, setBarMode] = useState(false);
  const [quenched, setQuenched] = useState(false);
  const [lit, setLit] = useState(0);
  const [hot, setHot] = useState<KeepsakeId | ''>('');
  const [verb, setVerb] = useState('');
  const [saved, setSaved] = useState<0 | 1 | 2>(0);
  const [allHover, setAllHover] = useState(false);
  const [toast, setToast] = useState('');
  const [announce, setAnnounce] = useState('');
  const [error, setError] = useState('');

  const rootRef = useRef<HTMLDivElement>(null);
  const embersRef = useRef<HTMLCanvasElement>(null);
  const hearthRef = useRef<HTMLDivElement>(null);
  const flareRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<HTMLSpanElement>(null);
  const headRef = useRef<HTMLElement>(null);
  const platesRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Partial<Record<KeepsakeId, HTMLButtonElement | null>>>({});
  const pfRefs = useRef<Partial<Record<KeepsakeId, HTMLDivElement | null>>>({});
  const underRefs = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement | null>>>({});
  const frontRefs = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement | null>>>({});
  const stillRefs = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement | null>>>({});
  const pvRefs = useRef<Partial<Record<KeepsakeId, HTMLDivElement | null>>>({});
  const darkRefs = useRef<Partial<Record<KeepsakeId, HTMLElement | null>>>({});
  const heatRefs = useRef<Partial<Record<KeepsakeId, HTMLElement | null>>>({});

  const alive = useRef(true);
  const busy = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  /** The flight home after close: the keepsake's light hands back to the forge's along it, and is cleared when it lands. */
  const homeFlight = useRef<Promise<void> | null>(null);
  /** Set in the same task as the close, before React re-renders: every flow checks it before it moves anything. */
  const closingRef = useRef(false);
  const focusCta = useRef(false);
  const urls = useRef<string[]>([]);
  const real = useRef(0);
  const item = useRef<{ i: number; id: KeepsakeId; t0: number; v2: boolean } | null>(null);
  const tickTimer = useRef(0);
  const toastTimer = useRef(0);
  const savedTimer = useRef(0);
  const pvMounted = useRef<Partial<Record<KeepsakeId, boolean>>>({});
  const idxRef = useRef(0);

  // The pieces' own size: their frame in the viewfinder. Every other place is a scale of it.
  const base = useMemo(() => Object.fromEntries(ORDER.map((k) => [k, fitIn(META[k].aspect, G.vf)])) as Record<KeepsakeId, Rect>, [G]);
  const SET = useMemo(() => arrangeSet(G.set, P), [G, P]);
  const slots = useMemo(() => slotRects(G), [G]);
  const vr = useCallback((k: KeepsakeId, forging: boolean) => fitIn(META[k].aspect, forging ? G.vfSet : G.vf), [G]);

  const title = R ? R.fileTitle(config, plate) : '';
  const subtitle = R ? R.subtitleOf(config) : '';
  const cur: KeepsakeId = phase === 'forging' ? ORDER[idx] : phase === 'done' ? (inspect || 'card') : sel;
  const live = entered && !closing && (phase === 'choose' || phase === 'forging');
  // The keepsake in the frame and the one before it: a change to or from the card is staged differently (forge.css).
  const [trail, setTrail] = useState({ cur, prev: cur });
  if (trail.cur !== cur) setTrail({ cur, prev: trail.cur });
  const fact = `3 keepsakes · ${RESOLUTION_LABEL} · ${shareFiles ? 'to Photos' : 'one .zip'}`;

  // Latest values for the flows and the key handler (they run outside React's render).
  const S = useRef({ phase, sel, inspect, G, config, bladeName, plate, result, title, vr });
  useLayoutEffect(() => { S.current = { phase, sel, inspect, G, config, bladeName, plate, result, title, vr }; });

  // ── Camera ──
  /** While the name is edited: where its plate ends and begins in the Close Study's frame (fractions), as typed. */
  const editBox = useRef<{ right: number; top: number } | null>(null);
  const flyToShot = useCallback((k: KeepsakeId, rect: Rect, ms: number) => {
    const handle = getKeepsakeScene(), group = handle?.getSwordGroup();
    const mod = R;
    if (!mod || !group || closingRef.current) return Promise.resolve();
    const [fw, fh] = mod.shotFrame(k);
    const shot = mod.shotFor(k, S.current.config, group, fw, fh, S.current.plate, S.current.phase === 'choose' ? editBox.current : null);
    setLiveKeepsakeMood(shot.mood);
    const fly = claimCamera.flyTo(mod.poseLookingAt(shot.camPos, shot.target, shot.up, shot.fov, shotRect(k, rect)), ms);
    // A hidden tab stops the frames that move the camera; never wait on it longer than the flight.
    return Promise.race([fly, sleep(ms + 400)]);
  }, [R]);

  // Open: take the camera, load the renderer, fly to the first shot.
  useEffect(() => {
    alive.current = true;
    claimCamera.begin();
    snd('strike-finish', 0.92, 0.14);
    import('../../lib/keepsakeRenderer').then((m) => { if (alive.current) setR(m); });
    const ownUrls = urls.current;
    return () => {
      alive.current = false;
      abortRef.current?.abort();
      clearInterval(tickTimer.current);
      clearTimeout(toastTimer.current);
      clearTimeout(savedTimer.current);
      const back = homeFlight.current;
      if (back) void back.then(() => { if (!claimCamera.isActive()) setLiveKeepsakeMood(null); });
      else setLiveKeepsakeMood(null);
      if (claimCamera.isActive() && !claimCamera.isReturning()) claimCamera.goHome(0);
      for (const u of ownUrls) URL.revokeObjectURL(u);
      ownUrls.length = 0;
    };
  }, []);

  // The Close Study makes room for the name's plate: as the file sets it at rest, as it is typed while it is edited
  // (one line, at a readable size). It re-aims as the name takes and loses the focus, and once typing rests.
  const framedFor = useRef({ plate, editing });
  useEffect(() => {
    const was = framedFor.current;
    if (was.plate === plate && was.editing === editing) return;
    // Focus: once the type has grown (forge.css, .cl-plate). Blur: at once. Typing: when it rests.
    const timer = setTimeout(async () => {
      framedFor.current = { plate, editing };
      await R?.loadPlateFonts(plate); // the plate is measured in the name's own glyphs
      const s = S.current;
      if (!R || !alive.current || closingRef.current || s.plate !== plate || s.phase !== 'choose' || busy.current) return;
      const pf = pfRefs.current.study, input = pf?.querySelector('.cl-nm'), rule = pf?.querySelector('.cl-pr');
      if (editing && pf && input && rule && document.activeElement === input) {
        const f = pf.getBoundingClientRect();
        editBox.current = { right: (input.getBoundingClientRect().right - f.left) / f.width, top: (rule.getBoundingClientRect().top - f.top) / f.height };
      }
      if (s.sel === 'study') flyToShot('study', s.vr('study', false), RM ? 0 : REFRAME_MS);
    }, was.editing !== editing ? (editing ? 180 : 0) : 400);
    return () => clearTimeout(timer);
  }, [plate, editing, R, RM, flyToShot]);

  // A new screen size: the frame is re-aimed at once.
  const lastG = useRef(G);
  useEffect(() => {
    if (lastG.current === G) return;
    lastG.current = G;
    const s = S.current;
    if (!R || closingRef.current || s.phase === 'done' || busy.current) return;
    flyToShot(s.sel, s.vr(s.sel, false), 0);
  }, [G, R, flyToShot]);

  // ── What surrounds the live sword: backdrop under it, embers, vignette (and the card's frame) over it ──
  useEffect(() => {
    if (!R) return;
    let cancelled = false;
    (async () => {
      await R.loadKeepsakeFonts();
      const bg = await R.loadForgeBg();
      for (const k of [S.current.sel, ...ORDER.filter((o) => o !== S.current.sel)]) {
        if (cancelled) return;
        const b = base[k], w = Math.round(b.w * DPR), h = Math.round(b.h * DPR);
        const under = underRefs.current[k], front = frontRefs.current[k];
        if (under) {
          under.width = w; under.height = h;
          const ctx = under.getContext('2d')!;
          if (k === 'card') {
            const [cx, cy, cw, ch] = eraWindow('chamber', w, h);
            ctx.save(); ctx.translate(cx, cy);
            R.drawKeepsakeBackdrop('card', ctx, cw, ch, config, bg);
            ctx.restore();
          } else R.drawKeepsakeBackdrop(k, ctx, w, h, config, bg);
        }
        if (front && k !== 'card') {
          front.width = w; front.height = h;
          R.drawKeepsakeFront(k, front.getContext('2d')!, w, h, config, '');
        }
        await nextFrame();
      }
    })();
    return () => { cancelled = true; };
  }, [R, base, config]);

  // The card's frame and plaque over the live sword (its chamber left clear); the plaque follows the name.
  useEffect(() => {
    const canvas = frontRefs.current.card;
    if (!R || !canvas) return;
    let raf = 0, cancelled = false;
    R.loadKeepsakeFonts(plate).then(() => {
      if (cancelled) return;
      raf = requestAnimationFrame(() => {
        const b = base.card, w = Math.round(b.w * DPR), h = Math.round(b.h * DPR);
        canvas.width = w; canvas.height = h;
        R.drawCardPlate(canvas.getContext('2d')!, w, h, config, plate, { clearChamber: true });
      });
    });
    return () => { cancelled = true; cancelAnimationFrame(raf); };
  }, [R, base, config, plate]);

  useEmbers(embersRef, hearthRef, closing ? 0 : phase === 'done' ? 1 : 0.32, W, H, P, RM);

  // The plate's width sets how far it stretches into the bar.
  useLayoutEffect(() => {
    const p = platesRef.current, sb = p?.parentElement;
    if (!p || !sb) return;
    sb.style.setProperty('--widen', ((G.sb.w - 28) / Math.max(1, p.offsetWidth)).toFixed(3));
  });

  // Enter once the renderer is here (it aims the shot): the frame closes in from the screen's edges in the same
  // beat as the camera flies into it, both on --ease-io over FLIGHT_MS. Focus goes to the selected shot's tab.
  useEffect(() => {
    if (!R) return;
    let id = 0, gone = false, flown = false;
    // The Close Study is framed around the name's plate, measured in its own type: that is loaded first (briefly).
    // Type that lands after the wait re-aims the Study once it is here.
    const fonts = R.loadPlateFonts(S.current.plate).then(() => {
      const s = S.current;
      if (!flown || gone || closingRef.current || s.phase !== 'choose' || s.sel !== 'study' || busy.current) return;
      flyToShot('study', s.vr('study', false), RM ? 0 : REFRAME_MS);
    });
    void Promise.race([fonts, sleep(600)]).then(() => {
      if (gone) return;
      id = requestAnimationFrame(() => {
        id = requestAnimationFrame(() => {
          if (closingRef.current) return;
          flushSync(() => setEntered(true));
          const s = S.current;
          flown = true;
          flyToShot(s.sel, s.vr(s.sel, false), RM ? 0 : FLIGHT_MS);
          tabRefs.current.study?.focus({ preventScroll: true });
        });
      });
    });
    return () => { gone = true; cancelAnimationFrame(id); };
  }, [R, RM, flyToShot]);

  // After Stop forging (or a failed strike) the strike button has the focus again, once it is back.
  useEffect(() => {
    if (!focusCta.current || phase !== 'choose' || barMode) return;
    focusCta.current = false;
    ctaRef.current?.focus({ preventScroll: true });
  }, [phase, barMode]);

  // ── Bar ──
  const setBar = useCallback((p: number, ms = 180, ease = 'linear') => {
    const f = fillRef.current, s = sparkRef.current, t = trackRef.current;
    if (!f || !s || !t) return;
    const tr = ms ? `transform ${ms}ms ${ease}` : 'none';
    f.style.transition = tr;
    s.style.transition = tr;
    f.style.transform = `translateX(${(p - 1) * 100}%)`;
    s.style.transform = `translateX(${p * Math.max(0, t.clientWidth - 2)}px)`;
    t.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  }, []);

  const flareHead = useCallback(() => {
    if (RM) return;
    headRef.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.9)', offset: 0.4 }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,0,0,1)' });
  }, [RM]);

  /** How far the picture has cooled into finished metal, 0..1, in steps as the samples land (opacity layers only). */
  const cook = useCallback((k: KeepsakeId, q: number) => {
    const d = darkRefs.current[k], h = heatRefs.current[k];
    if (d) d.style.opacity = q >= 1 ? '0' : (0.58 * (1 - q)).toFixed(2);
    if (h) h.style.opacity = q >= 1 ? '0' : (0.35 + (1 - q) * 0.65).toFixed(2);
  }, []);

  /** The bar between samples: the real progress, never ahead of the span's minimum travel. */
  const step = useCallback(() => {
    const it = item.current;
    if (!it) return;
    const t = (performance.now() - it.t0) / DUR[it.id];
    const local = Math.min(real.current, t, 1);
    setBar((it.i + local) / ORDER.length);
    cook(it.id, Math.min(0.97, 0.16 + (Math.floor(local * 14) / 14) * 0.84));
    const v = META[it.id].verbs[1];
    if (!it.v2 && v && local > 0.56) { it.v2 = true; setVerb(v); }
  }, [setBar, cook]);
  const startTick = () => { clearInterval(tickTimer.current); step(); tickTimer.current = window.setInterval(step, 160); };
  const stopTick = () => { clearInterval(tickTimer.current); item.current = null; };

  /** The live frame, frozen where it stands: the backdrop and the sword as the canvas shows them now. */
  const freeze = (k: KeepsakeId, rect: Rect) => {
    const handle = getKeepsakeScene(), still = stillRefs.current[k], under = underRefs.current[k];
    if (!handle || !still) return;
    const b = base[k], w = Math.round(b.w * DPR), h = Math.round(b.h * DPR);
    still.width = w; still.height = h;
    const ctx = still.getContext('2d')!;
    if (under && under.width) ctx.drawImage(under, 0, 0, w, h);
    handle.gl.render(handle.scene, handle.camera);
    const el = handle.gl.domElement, cr = el.getBoundingClientRect(), pr = el.width / Math.max(1, cr.width);
    const s = shotRect(k, rect), sx = w / rect.w;
    ctx.drawImage(el, (s.x - cr.left) * pr, (s.y - cr.top) * pr, s.w * pr, s.h * pr, (s.x - rect.x) * sx, (s.y - rect.y) * sx, s.w * sx, s.h * sx);
  };

  const showToast = (text: string) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  };

  const clearRenders = () => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.length = 0;
    setItems({});
    setResult(null);
    pvMounted.current = {};
    for (const k of ORDER) {
      pvRefs.current[k]?.replaceChildren();
      const piece = pfRefs.current[k]?.parentElement;
      if (piece) delete piece.dataset.baked;
      const st = stillRefs.current[k];
      if (st) st.width = 0;
      cook(k, 1);
    }
  };

  // ── Flows ──
  const select = (k: KeepsakeId) => {
    const s = S.current;
    if (busy.current || closingRef.current) return;
    if (s.phase === 'choose') {
      if (k === s.sel) return;
      setSel(k);
      snd('strike-finish', 1.04, 0.13);
      flyToShot(k, s.vr(k, false), RM ? 0 : FLIGHT_MS);
      return;
    }
    if (s.phase === 'done') {
      setInspect(k === s.inspect ? '' : k);
      snd('strike-finish', 1.04, 0.13);
    }
  };

  const strike = async () => {
    const s = S.current;
    if (s.phase !== 'choose' || busy.current || closingRef.current || !R) return;
    busy.current = true;
    (document.activeElement as HTMLElement | null)?.blur?.();
    setError('');
    if (!RM) flareRef.current?.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.16 }, { opacity: 0 }], { duration: 760, easing: 'ease-out' });
    setTimeout(() => snd('strike-steel', 1, 0.3), 16);
    navigator.vibrate?.(12);
    clearRenders();
    setShows(ALL_LIVE);
    setPhase('forging'); setIdx(0); idxRef.current = 0; setDoneN(0); setLit(0); setQuenched(false); setBarMode(true); setAllHover(false);
    setVerb(META.study.verbs[0]);
    setBar(0, 0);
    setAnnounce(`Forging the keepsakes of ${s.title}.`);
    const ac = new AbortController();
    abortRef.current = ac;
    const sig = ac.signal, n = ORDER.length;
    for (const k of ORDER) cook(k, 0.16);
    try {
      const set = await R.renderKeepsakeSet({
        config: s.config,
        bladeName: s.plate,
        signal: sig,
        previewPx: Math.round(Math.max(base.study.w, base.wallpaper.h, base.card.h) * DPR),
        paceMs: (id) => DUR[id] * 0.92,
        onProgress: (p: RenderProgress) => {
          real.current = p.progress;
          if (p.id !== 'card' && p.previewCanvas && p.progress > 0 && !pvMounted.current[p.id]) {
            pvMounted.current[p.id] = true;
            pvRefs.current[p.id]?.replaceChildren(p.previewCanvas);
          }
          // The finished preview has the title and finish painted in: drop the live overlays in this same frame.
          const piece = pfRefs.current[p.id]?.parentElement;
          if (p.id !== 'card' && p.progress >= 1 && piece) piece.dataset.baked = '';
        },
        beforeItem: async (i, id) => {
          idxRef.current = i;
          setIdx(i);
          const rect = S.current.vr(id, true);
          await Promise.all([flyToShot(id, rect, RM ? 0 : FLIGHT_MS), i === 0 ? sleep(RM ? 200 : 700, sig) : undefined]);
          // A cut (reduced motion) reaches the canvas on the scene's next frame: the still is taken after it.
          if (RM) { await nextFrame(); await nextFrame(); }
          if (sig.aborted) throw abortError();
          freeze(id, rect);
          const pf = pfRefs.current[id];
          if (pf) pf.parentElement!.dataset.show = 'still'; // before the live canvas hides, in this same task
          setShows((v) => ({ ...v, [id]: 'still' }));
          real.current = 0;
          item.current = { i, id, t0: performance.now(), v2: false };
          startTick();
        },
        afterItem: async (i, rendered) => {
          const it = item.current;
          urls.current.push(rendered.previewUrl);
          if (it) {
            const remain = it.t0 + DUR[rendered.id] - performance.now();
            if (remain > 0) await sleep(remain, sig);
          }
          stopTick();
          setBar((i + 1) / n, 200, 'cubic-bezier(.2,0,0,1)');
          const img = new Image();
          img.src = rendered.previewUrl;
          await img.decode().catch(() => undefined);
          if (sig.aborted) throw abortError();
          // Completion beat: the image is whole; the head flares, the frame runs hot then cools to gold.
          cook(rendered.id, 1);
          setItems((v) => ({ ...v, [rendered.id]: rendered }));
          setShows((v) => ({ ...v, [rendered.id]: 'image' }));
          flareHead();
          setHot(rendered.id);
          setTimeout(() => setHot(''), 330);
          if (i < n - 1) {
            setLit(i + 1);
            setTimeout(() => snd('strike-fitting', 1 + i * 0.06, 0.24), 16);
            await sleep(RM ? 200 : 380, sig);
            setDoneN(i + 1);
            setVerb(META[ORDER[i + 1]].verbs[0]);
          }
        },
      });
      // Quench: molten becomes finished metal.
      setQuenched(true);
      setVerb('Forged.');
      setTimeout(() => snd('reforge', 1, 0.34), 16);
      await sleep(RM ? 250 : 760, sig);
      urls.current = [...new Set([...urls.current, ...set.items.map((x) => x.previewUrl)])];
      setResult(set);
      setDoneN(n); setPhase('done'); setInspect(''); setSaved(0); setBarMode(false);
      setAnnounce(`${S.current.title} is yours.`);
      for (const k of ORDER) { pvRefs.current[k]?.replaceChildren(); const st = stillRefs.current[k]; if (st) st.width = 0; }
      // The set is made: from here a close is a close, not a cancel.
      abortRef.current = null;
      await sleep(RM ? 250 : 820);
      busy.current = false;
      if (!alive.current || closingRef.current) return;
      // Under the chapel, now opaque, the camera and the light go back to the forge's own, so the close only fades.
      setLiveKeepsakeMood(null);
      const home = claimCamera.getHome();
      if (home) claimCamera.flyTo(home, 0, 0);
      // The set is struck: the card settles into its place.
      const card = pfRefs.current.card, sc = Number(card?.parentElement?.style.getPropertyValue('--s')) || 1;
      if (!RM) card?.animate([{ transform: 'none' }, { transform: `translateY(${(-4 / sc).toFixed(2)}px)`, offset: 0.3 }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.2, 0, 0, 1)' });
      setTimeout(() => snd('strike-fitting', 0.82, 0.3), 16);
      saveRef.current?.focus({ preventScroll: true });
    } catch (e) {
      stopTick();
      busy.current = false;
      if (!alive.current || closingRef.current) return;
      const at = ORDER[idxRef.current];
      setBar(0, 240, 'cubic-bezier(.4,0,1,1)');
      if (!isAbort(e)) {
        console.error(e);
        setError('The forge went cold before the set was done. Strike again.');
      }
      await sleep(240);
      if (!alive.current || closingRef.current) return;
      clearRenders();
      setShows(ALL_LIVE);
      setPhase('choose'); setBarMode(false); setQuenched(false); setDoneN(0); setLit(0); setSel(at); setVerb('');
      setAnnounce('');
      focusCta.current = true;
      flyToShot(at, S.current.vr(at, false), RM ? 0 : FLIGHT_MS);
    } finally {
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    abortRef.current?.abort();
    setClosing(true);
    homeFlight.current = claimCamera.goHome(RM ? 0 : CLOSE_MS);
    setTimeout(() => {
      setClaiming(false);
      requestAnimationFrame(() => returnFocus(opener));
    }, RM ? 160 : 420);
  };

  const save = async () => {
    const set = S.current.result;
    if (!set) return;
    if (shareFiles) {
      // The share sheet takes the three images (Photos); if it cannot, the zip downloads.
      const files = set.items.map((it) => new File([it.blob], it.filename, { type: 'image/png' }));
      try {
        await navigator.share({ files, title: S.current.title });
      } catch (e) {
        if (isAbort(e)) return;
        triggerDownload(set.zip, set.zipName);
      }
    } else triggerDownload(set.zip, set.zipName);
    snd('strike-finish', 1.1, 0.16);
    setSaved(1);
    clearTimeout(savedTimer.current);
    savedTimer.current = window.setTimeout(() => setSaved(2), 1600);
  };

  const copyLink = async () => {
    const url = encodeSwordUrl(S.current.config, S.current.bladeName);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    snd('strike-finish', 1.08, 0.12);
    showToast('Link copied. It opens this exact sword.');
  };

  const share = async () => {
    const s = S.current, url = encodeSwordUrl(s.config, s.bladeName);
    const data: ShareData = { title: `${s.title} · Gustav’s Forge`, url };
    const card = s.result?.items.find((it) => it.id === 'card');
    if (card) {
      const f = new File([card.blob], card.filename, { type: 'image/png' });
      if (navigator.canShare?.({ ...data, files: [f] })) data.files = [f];
    }
    try { await navigator.share(data); } catch { /* dismissed */ }
  };

  // Keys: Escape steps back (inspect, then a render, then the dialog); arrows move between shots; Tab stays inside.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    keys.current = (e: KeyboardEvent) => {
      const s = S.current, t = e.target as HTMLElement | null, typing = t?.tagName === 'INPUT';
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (typing) { t!.blur(); return; }
        if (s.phase === 'done' && s.inspect) select(s.inspect);
        else if (s.phase === 'forging') cancel();
        else close();
        return;
      }
      if (e.key === 'Tab') {
        const root = rootRef.current;
        if (!root) return;
        const list = [...root.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]')].filter((x) => !x.closest('[inert]') && x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled);
        if (!list.length) return;
        const i = list.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (i <= 0 ? list[list.length - 1] : list[i - 1]) : (i < 0 || i === list.length - 1 ? list[0] : list[i + 1]);
        e.preventDefault();
        next.focus();
        return;
      }
      if (typing || s.phase !== 'choose') return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const k = ORDER[(ORDER.indexOf(s.sel) + (e.key === 'ArrowRight' ? 1 : ORDER.length - 1)) % ORDER.length];
        select(k);
        if (t?.getAttribute('role') === 'tab') tabRefs.current[k]?.focus();
      }
    };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', on, true);
    return () => removeEventListener('keydown', on, true);
  }, []);

  // ── Where every keepsake stands ──
  type Place = { r: Rect; o: number; z: number; lit?: boolean; pick?: boolean; editable?: boolean };
  const place = (k: KeepsakeId): Place => {
    const i = ORDER.indexOf(k);
    if (phase === 'choose') return k === sel ? { r: vr(k, false), o: 1, z: 2, editable: true } : { r: vr(k, false), o: 0, z: 2 };
    if (phase === 'forging') {
      if (i === idx && doneN <= i) return { r: vr(k, true), o: 1, z: 2 };
      if (i < doneN) return { r: slots[k], o: 1, z: 3 };
      return { r: vr(k, true), o: 0, z: 2 };
    }
    if (inspect) return k === inspect ? { r: fitIn(META[k].aspect, G.solo, P ? 'center' : 'bottom'), o: 1, z: 4, lit: true, pick: true } : { r: about(SET[k], 0.96), o: 0, z: 2 };
    return { r: SET[k], o: 1, z: 2, lit: true, pick: true };
  };
  const places = Object.fromEntries(ORDER.map((k) => [k, place(k)])) as Record<KeepsakeId, Place>;
  const hole = live ? places[cur].r : null;
  const stateAttr = closing || !entered ? 'closed' : phase;

  // The mask: four panels around the frame's hole, moved by transform only. Before it opens and as it closes the
  // hole is the whole screen: the frame closes in from the edges with the camera, and opens out with it.
  const FULL: Rect = { x: 0, y: 0, w: W, h: H };
  const hr = hole ?? (!entered || closing ? FULL : places[cur].r);
  const maskPanels: CSSProperties[] = [
    { transform: `translate3d(0, ${hr.y - H}px, 0)` },
    { transform: `translate3d(0, ${hr.y + hr.h}px, 0)` },
    { transform: `translate3d(${hr.x - W}px, ${hr.y}px, 0) scaleY(${hr.h / H})` },
    { transform: `translate3d(${hr.x + hr.w}px, ${hr.y}px, 0) scaleY(${hr.h / H})` },
  ];

  // The frame: one gilt line and its four corner mounts on the hole's edge, moving with it.
  const frameParts: CSSProperties[] = [
    { transform: `translate3d(${hr.x - 1}px, ${hr.y - 1}px, 0) scaleX(${(hr.w + 2) / W})` },
    { transform: `translate3d(${hr.x - 1}px, ${hr.y + hr.h}px, 0) scaleX(${(hr.w + 2) / W})` },
    { transform: `translate3d(${hr.x - 1}px, ${hr.y}px, 0) scaleY(${hr.h / H})` },
    { transform: `translate3d(${hr.x + hr.w}px, ${hr.y}px, 0) scaleY(${hr.h / H})` },
    { transform: `translate3d(${hr.x}px, ${hr.y}px, 0)` },
    { transform: `translate3d(${hr.x + hr.w}px, ${hr.y}px, 0)` },
    { transform: `translate3d(${hr.x}px, ${hr.y + hr.h}px, 0)` },
    { transform: `translate3d(${hr.x + hr.w}px, ${hr.y + hr.h}px, 0)` },
  ];
  const frameOn = live && !(phase === 'forging' && doneN > idx);
  // The card's mat: plain vellum between the hole and the camera's frame (the card's chamber). Both edges move with
  // the flight, so on the way to the card it closes in onto the sword, and on the way back it opens out to nothing.
  const matOn = live && shows[cur] !== 'image';
  const mi = matOn ? shotRect(cur, hr) : hr;
  const ring = (r: Rect) => `${r.x}px ${r.y}px, ${r.x + r.w}px ${r.y}px, ${r.x + r.w}px ${r.y + r.h}px, ${r.x}px ${r.y + r.h}px, ${r.x}px ${r.y}px`;
  const matStyle: CSSProperties = { clipPath: `polygon(evenodd, ${ring(hr)}, ${ring(mi)})`, opacity: matOn ? 1 : 0 };
  // A change to or from the card is staged (the outgoing dress lifts off, the frame and the mat move, the incoming
  // dress inks in at the end); between the Study and the Wallpaper the two cross-fade.
  const staged = live && (trail.cur === 'card' || trail.prev === 'card') ? (trail.cur === 'card' ? 'in' : 'out') : undefined;

  const segW = G.sb.w - 28;
  const activeSeg = phase === 'choose' ? ORDER.indexOf(sel) : phase === 'forging' ? idx : -1;
  const segAll = allHover && phase === 'choose';
  const tabline = {
    '--tx': `${segAll ? segW / 2 : ((activeSeg + 0.5) * segW) / ORDER.length}px`,
    '--sx': segAll ? ((segW * 0.9) / 100).toFixed(3) : P ? '0.6' : '0.88',
  } as CSSProperties;

  // The button is as wide as its longest label, so it keeps its size as they change.
  const saveLabels = shareFiles ? ['Save keepsakes', 'Saved', 'Save again'] : ['Download keepsakes', 'Downloaded', 'Download again'];
  const pieceStyle = (k: KeepsakeId, p: Place): CSSProperties => {
    const b = base[k], s = p.r.w / b.w;
    return { width: b.w, height: b.h, transform: `translate3d(${p.r.x}px, ${p.r.y}px, 0) scale(${s})`, opacity: p.o, zIndex: p.z, '--s': s.toFixed(4) } as CSSProperties;
  };

  const under = underHost && createPortal(
    <div className="cl-underlay" data-state={stateAttr} data-staged={staged} aria-hidden="true">
      {ORDER.map((k) => {
        // Each backdrop stays in the viewfinder (it never follows its picture down to the strip).
        const on = live && k === cur, r = phase === 'done' ? places[k].r : vr(k, phase === 'forging');
        return (
          <div key={k} className="cl-under" data-k={k} data-on={on || undefined} style={{ ...pieceStyle(k, { r, o: 1, z: on ? 1 : 0 }), opacity: on ? 1 : 0 }}>
            <canvas ref={(c) => { underRefs.current[k] = c; }} />
          </div>
        );
      })}
    </div>,
    underHost,
  );

  return (
    <div
      ref={rootRef}
      className="claim"
      data-state={stateAttr}
      data-dev={P ? 'phone' : 'desktop'}
      data-inspect={inspect}
      data-staged={staged}
      role="dialog"
      aria-modal="true"
      aria-label="Keep this sword"
    >
      {under}
      <div className="cl-mask" data-on={(live && !!hole) || undefined} style={{ opacity: !live ? 0 : phase === 'forging' ? 0.87 : 0.8 }} aria-hidden="true">
        {maskPanels.map((st, i) => <i key={i} style={{ ...st, width: W, height: H }} />)}
      </div>
      <div className="cl-mat" style={matStyle} aria-hidden="true" />
      <div className="cl-chapel" aria-hidden="true" />
      <div className="cl-hearth" ref={hearthRef} aria-hidden="true"><i /></div>
      <canvas className="cl-embers" ref={embersRef} style={{ width: W, height: H }} aria-hidden="true" />

      {/* The finished set stands on a ledge; on desktop each keepsake is named under it. */}
      {(phase === 'done' ? (inspect ? [places[inspect].r.y + places[inspect].r.h] : SET.ledge) : []).map((y, i) => (
        <i key={i} className="cl-ledge" style={{ left: G.set.x - 20, top: y, width: G.set.w + 40 }} aria-hidden="true" />
      ))}
      {!P && ORDER.map((k) => {
        const p = places[k], on = phase === 'done' && !closing && p.o > 0;
        return (
          <div key={k} className="cl-label" style={{ transform: `translate3d(${p.r.x + p.r.w / 2}px, ${G.labels}px, 0)`, opacity: on ? 1 : 0 }} aria-hidden={!on}>
            <span><b>{META[k].name}</b><em>{META[k].caption}</em></span>
          </div>
        );
      })}

      <div id="claim-stage" className="cl-stage">
        {ORDER.map((k) => {
          const p = places[k], pick = !!p.pick && !closing;
          const cls = `cl-piece${p.lit ? ' lit' : ''}${pick ? ' pick' : ''}${p.editable ? ' editable' : ''}${hot === k ? ' hotframe' : ''}${phase === 'forging' && ORDER.indexOf(k) < doneN ? ' docked' : ''}`;
          return (
            <div
              key={k}
              className={cls}
              data-k={k}
              data-ar={k === 'card' ? 'card' : META[k].aspect > 1 ? 'wide' : 'tall'}
              data-show={shows[k]}
              data-in={p.o > 0 || undefined}
              style={pieceStyle(k, p)}
              inert={!p.o || closing || undefined}
              role={pick ? 'button' : undefined}
              tabIndex={pick ? 0 : undefined}
              aria-label={pick ? (inspect === k ? `Back to the set from the ${META[k].name}` : `Look at the ${META[k].name}`) : undefined}
              onClick={pick ? () => select(k) : undefined}
              onKeyDown={pick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(k); } } : undefined}
            >
              <div className="cl-pf" ref={(el) => { pfRefs.current[k] = el; }}>
                <div className="cl-cook">
                  <canvas className="cl-still" ref={(c) => { stillRefs.current[k] = c; }} />
                  <div className="cl-pv" ref={(el) => { pvRefs.current[k] = el; }} />
                  <i className="cl-dark" ref={(el) => { darkRefs.current[k] = el; }} />
                </div>
                <canvas className="cl-front" ref={(c) => { frontRefs.current[k] = c; }} />
                {k !== 'card' && R && (
                  <Plate k={k} b={base[k]} name={plate} sub={subtitle} editable={!!p.editable && !closing} exact={P && META[k].aspect > 1}
                    onName={(v) => { setPlate(v); setBladeName(v); }} onEnter={() => snd('strike-finish', 1, 0.16)}
                    onEdit={(on) => { if (!on) editBox.current = null; if (k === 'study') setEditing(on); }} />
                )}
                {items[k] && <img src={items[k]!.previewUrl} alt={`${META[k].name} of ${title}`} draggable={false} />}
                <i className="cl-heat" ref={(el) => { heatRefs.current[k] = el; }} />
              </div>
              <span className="cl-dims" data-on={(live && phase === 'choose') || undefined} data-off={p.r.w < 160 || undefined} aria-hidden="true"><span>{META[k].width} × {META[k].height}</span></span>
            </div>
          );
        })}
        {/* The viewfinder's frame: one line and a gilt mount at each corner, on the edge of the hole and moving with
            it from keepsake to keepsake. Worn while the frame is the viewfinder, shed as the picture docks. */}
        <div className="cl-frame" data-on={frameOn || undefined} data-hot={phase === 'forging' || undefined} data-flash={!!hot || undefined} aria-hidden="true">
          {frameParts.map((st, i) => i < 4
            ? <i key={i} className={i < 2 ? 'h' : 'v'} style={st} />
            : <i key={i} className={['tl', 'tr', 'bl', 'br'][i - 4]} style={st}><b>{CORNER}</b></i>)}
        </div>
      </div>

      <div className="cl-flare" ref={flareRef} aria-hidden="true" />

      <div className="cl-title" data-on={(phase === 'done' && !closing) || undefined} data-long={title.length > 20 || undefined} style={{ top: G.title }}>
        <h2 className="cl-name">{title}</h2>
        <div className="cl-rule" aria-hidden="true" />
        <p className="cl-sub"><span className="cl-yours">is yours.</span></p>
      </div>

      <div className="cl-strip ui in-forging" style={{ top: G.strip.y, height: G.strip.h }} aria-hidden="true">
        {ORDER.map((k, i) => (
          <i key={k} className="cl-slot" data-active={(phase === 'forging' && i === idx && doneN <= i) || undefined} data-full={i < doneN || undefined}
            style={{ width: G.strip.h * META[k].aspect, height: G.strip.h }} />
        ))}
      </div>

      <div className="cl-segs ui in-choose in-forging" role="tablist" aria-label="Keepsakes" style={{ left: G.sb.x + 14, top: G.segs - 7, width: segW, '--d': '420ms' } as CSSProperties}
        inert={phase !== 'choose' || closing || undefined}>
        {ORDER.map((k, i) => {
          const state = phase === 'choose' ? (k === sel || segAll ? 'on' : '') : phase === 'forging' ? (i === idx && doneN <= i ? 'on' : i < doneN ? 'done' : '') : '';
          return (
            <button
              key={k}
              ref={(el) => { tabRefs.current[k] = el; }}
              type="button"
              role="tab"
              className={state}
              aria-selected={k === sel}
              aria-controls="claim-stage"
              tabIndex={k === sel ? 0 : -1}
              onClick={() => select(k)}
              onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && k === sel) { e.preventDefault(); strike(); } }}
            >
              {P ? SHORT[k] : META[k].name}
            </button>
          );
        })}
        <i className="cl-tabline" data-show={(phase !== 'done' && activeSeg >= 0 && !(phase === 'forging' && doneN > idx)) || undefined} style={tabline} />
      </div>

      <div className={`cl-sb ui in-choose in-forging in-done${quenched ? ' quenched' : ''}${barMode && !quenched ? ' running' : ''}`}
        data-mode={barMode ? 'bar' : undefined} style={{ left: G.sb.x, top: G.sb.y, width: G.sb.w, '--d': '600ms' } as CSSProperties}>
        <i className="cl-dia l" aria-hidden="true" />
        <i className="cl-dia r" aria-hidden="true" />
        <div className="cl-track" ref={trackRef} role="progressbar" aria-label="Forging the keepsakes" aria-valuemin={0} aria-valuemax={100} aria-hidden={!barMode}>
          <div className="cl-glow" />
          <div className="cl-clip"><div className="cl-fill" ref={fillRef} /></div>
          {ORDER.slice(1).map((k, i) => <i key={k} className="cl-notch" data-lit={lit > i || undefined} style={{ left: `${((i + 1) / ORDER.length) * 100}%` }} />)}
          <span className="cl-spark" ref={sparkRef}><b ref={headRef}><i /></b></span>
        </div>
        <div className="cl-plates" ref={platesRef} inert={barMode || closing || undefined}>
          {phase === 'done' ? (
            <button ref={saveRef} type="button" className={`cl-btn${saved === 2 ? ' quiet' : ''}`} onClick={save}>
              <HugeiconsIcon icon={saved === 1 ? Tick01Icon : Download01Icon} strokeWidth={1.4} />
              <span className="cl-lbl">{saveLabels.map((l, i) => <span key={l} data-on={i === saved || undefined} aria-hidden={i !== saved || undefined}>{l}</span>)}</span>
            </button>
          ) : (
            <button ref={ctaRef} type="button" className="cl-btn" onClick={strike} disabled={!R || phase !== 'choose'}
              onPointerEnter={() => setAllHover(true)} onPointerLeave={() => setAllHover(false)} onFocus={() => setAllHover(true)} onBlur={() => setAllHover(false)}>
              <HugeiconsIcon icon={AnvilIcon} strokeWidth={1.4} />
              <span>Forge my keepsakes</span>
            </button>
          )}
        </div>
      </div>

      <p className="cl-line" style={{ top: G.line }}>
        <span className="cl-meta ui in-choose" style={{ '--d': '680ms' } as CSSProperties}>{error || fact}</span>
        <span className="cl-verb ui in-forging"><span key={verb} className="cl-swap">{verb}</span></span>
        <span className="cl-meta ui in-done" style={{ '--d': '500ms' } as CSSProperties}>{fact}</span>
      </p>

      <div className="cl-links ui in-done" style={{ top: G.links, '--d': '420ms' } as CSSProperties} inert={phase !== 'done' || closing || undefined}>
        {/* The two links keep their place; "Back to the set" comes and goes beside them. */}
        <span className="cl-linkset">
          <button type="button" className="cl-link cl-back" data-on={!!inspect || undefined} tabIndex={inspect ? 0 : -1} aria-hidden={!inspect || undefined} onClick={() => inspect && select(inspect)}>Back to the set</button>
          {canShare && <button type="button" className="cl-link" onClick={share}>Share</button>}
          <button type="button" className="cl-link" onClick={copyLink}>Copy link</button>
        </span>
      </div>

      <button type="button" className="cl-x" onClick={phase === 'forging' ? cancel : close} aria-label={phase === 'forging' ? 'Stop forging' : 'Close'}>
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
      </button>

      <div className="cl-toast" data-on={!!toast || undefined} role="status">{toast}</div>
      <p className="cl-sr" aria-live="polite">{announce}</p>
    </div>
  );
}
