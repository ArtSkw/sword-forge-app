import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import { AnvilIcon, Cancel01Icon, Download01Icon, Tick01Icon } from '@hugeicons/core-free-icons';
import { useConfigStore, type SwordConfig } from '../../store/configStore';
import { useViewportSize } from '../../hooks/useViewportSize';
import { encodeSwordUrl } from '../../lib/shareUrl';
import { playCling } from '../../lib/audio';
import { claimCamera, CLAIM_CUT, type ScreenRect } from '../../lib/claimCamera';
import { currentForm } from '../../lib/forms';
import { SWORD_TYPES } from '../../presets/swordTypes';
import { getKeepsakeScene, setLiveKeepsakeMood } from '../../lib/keepsakeSource';
import {
  KEEPSAKE_EXT,
  KEEPSAKE_MIME,
  KEEPSAKES,
  PHONE_KEEPSAKES,
  RESOLUTION_LABEL,
  eraWindow,
  type KeepsakeId,
  type KeepsakeMeta,
  type RenderProgress,
  type RenderedKeepsake,
  type RenderedSet,
} from '../../lib/keepsakeMeta';

// Claim: "Through the Smith's Eye". The screen becomes a viewfinder on the live sword, framed as each keepsake will
// be (Close Study, Wallpaper, Armory Card). One strike forges the set: the camera flies from shot to shot, each
// image resolves where it stands and gives way to the next shot (its thumbnail develops in the strip), and the finished
// set is laid out lit.
// Pieces move by transform only; the camera keeps step with them (lib/claimCamera, same curve and duration).

type Phase = 'choose' | 'forging' | 'done';
type Show = 'live' | 'still' | 'image';
type Rect = ScreenRect;
type Renderer = typeof import('../../lib/keepsakeRenderer');

const ORDER: KeepsakeId[] = ['study', 'wallpaper', 'card'];
/** The finished set as it is read, left to right and then down (keepsakeRenderer's arrangeSet): the arrows' order. */
const SEEN = (P: boolean): KeepsakeId[] => (P ? ['wallpaper', 'card', 'study'] : ['study', 'card', 'wallpaper']);
const META = Object.fromEntries(KEEPSAKES.map((k) => [k.id, k])) as Record<KeepsakeId, KeepsakeMeta>;
const SHORT: Record<KeepsakeId, string> = { study: 'Study', wallpaper: 'Wallpaper', card: 'Card' };
/** The widest a landscape title may run, as a share of the frame (keepsakeRenderer's TITLE_HARD_MAX; kept here so the dialog needs no three) */
const TITLE_HARD_MAX = 0.225;
/** The widest the name runs while it is edited at a readable size (a landscape frame): the Close Study's hilt can still step clear of it */
const EDIT_MAX = 0.4;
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
const shift = (r: Rect, x: number): Rect => ({ ...r, x: r.x + x });

type Geo = {
  P: boolean; W: number; H: number;
  vf: Rect; vfSet: Rect; strip: { y: number; h: number };
  segs: number; sb: { x: number; y: number; w: number }; line: number; links: number;
  done: { sb: number; line: number; links: number };
  title: number; set: Rect; solo: Rect; labels: number;
  /** A phone on its side: the picture on the left, everything else in this column on the right */
  side?: { x: number; w: number };
};

/** The finished set in a row, for the row's height: the card, and the other two at 0.6 of it (keepsakeRenderer.arrangeSet) */
const ROW_ASPECT = 0.6 * META.study.aspect + META.card.aspect + 0.6 * META.wallpaper.aspect;

/** A phone on its side has no height for the picture and the controls under it: they stand side by side. */
function sideLayout(W: number, H: number): Geo {
  const edge = 24, w = Math.min(320, Math.max(272, W * 0.36)), side = { x: W - edge - w, w };
  const pic: Rect = { x: edge, y: 20, w: side.x - 2 * edge, h: H - 40 };
  const mid = H / 2, top = mid - 76, sb = top + 58;          // tabs 44, button 56 and a line of 20, in the middle
  const doneSb = mid - 8;                                     // the title hangs over it, the line and links under it
  const gap = pic.w > 900 ? 64 : 18, rowH = Math.min(H - 72, (pic.w - 2 * gap) / ROW_ASPECT);
  return {
    P: false, W, H, side,
    vf: pic, vfSet: pic, strip: { y: sb + 108, h: 32 },
    segs: top + 7, sb: { x: side.x, y: sb, w }, line: sb + 74, links: sb + 108,
    done: { sb: doneSb, line: doneSb + 74, links: doneSb + 108 },
    title: H - doneSb + 20, set: { ...pic, y: (H - rowH) / 2, h: rowH }, solo: pic, labels: 0,
  };
}

function layout(W: number, H: number): Geo {
  if (W >= 560 && H <= 500 && W > H) return sideLayout(W, H);
  if (W < 700) {
    const w = W - 40;
    const set: Rect = { x: 28, y: 158, w: W - 56, h: H - 399 };
    // Exact height of the phone altar (matches keepsakeRenderer.arrangeSet): bring the title down closer to the keepsakes
    // while keeping the bottom action wrapper anchored at the bottom.
    const g = 12, arT = META.wallpaper.aspect + META.card.aspect;
    const hT = (set.w - g) / arT, hS = set.w / META.study.aspect;
    const f = Math.min(1, Math.max(0, set.h) / (hT + g + hS));
    const setTop = set.y + (set.h - (hT * f + g * f + hS * f));
    const title = Math.max(56, Math.round(setTop - 76 - 52));
    const soloY = Math.max(158, title + 112);
    const solo: Rect = { x: 52, y: soloY, w: W - 104, h: Math.max(180, set.y + set.h - soloY) };
    return {
      P: true, W, H,
      vf: { x: 20, y: 54, w, h: H - 274 }, vfSet: { x: 20, y: 54, w, h: H - 324 }, strip: { y: H - 258, h: 36 },
      segs: H - 210, sb: { x: 20, y: H - 162, w }, line: H - 92, links: H - 60,
      done: { sb: H - 162, line: H - 92, links: H - 60 },
      title, set, solo, labels: 0,
    };
  }
  // The viewfinder is a 16:9 box; the tabs, the bar and the line stack under it, centred vertically as one block.
  const pad = Math.min(68, Math.max(24, H * 0.0756));
  let vh = Math.max(180, H - 50 - 206 - pad);
  const vw = Math.min(W - 96, vh * 16 / 9);
  vh = vw * 9 / 16;
  // Choose stack height is vh + 168 (tabs + CTA button + subtext line): split remaining height evenly top & bottom.
  const top = Math.max(44, Math.round((H - vh - 168) / 2));
  const T = top + vh, sw = vw * 0.9023, sh = vh * 0.9028, sbw = Math.min(600, W - 40), soloW = Math.min(960, W - 160);

  // Finished set (done): size from the actual 3-piece row width (matches keepsakeRenderer.arrangeSet) and centre the
  // entire composition vertically (title → 50 px → keepsakes → labels → 44 px → button/subtext/links) with equal top & bottom.
  const setW = W * 0.876, setGap = setW > 900 ? 64 : 18;
  const maxCardH = Math.max(160, Math.min(540, H - 366 - 88));
  const cardH = Math.max(160, Math.min(maxCardH, (setW - 2 * setGap) / ROW_ASPECT));
  const doneH = 86 + 50 + cardH + 54 + 44 + 132;
  const donePad = Math.max(36, Math.round((H - doneH) / 2));
  const title = donePad - 8;
  const cardTop = title + 94 + 50;
  const cardBot = cardTop + cardH;
  const labels = Math.round(cardBot + 20);
  const doneSb = Math.round(cardBot + 54 + 44);
  return {
    P: false, W, H,
    vf: { x: (W - vw) / 2, y: top, w: vw, h: vh }, vfSet: { x: (W - sw) / 2, y: top, w: sw, h: sh }, strip: { y: top + sh + 16, h: 44 },
    segs: T + 18, sb: { x: (W - sbw) / 2, y: T + 76, w: sbw }, line: T + 150, links: T + 186,
    done: { sb: doneSb, line: doneSb + 74, links: doneSb + 110 },
    title, set: { x: W * 0.062, y: cardTop, w: setW, h: cardH }, solo: { x: (W - soloW) / 2, y: cardTop, w: soloW, h: cardH }, labels,
  };
}

/** Where the camera's frame falls for a piece shown at `r`: the whole piece, or the card's chamber. */
function shotRect(k: KeepsakeId, r: Rect): Rect {
  if (k !== 'card') return r;
  const [x, y, w, h] = eraWindow('chamber', r.w, r.h);
  return { x: r.x + x, y: r.y + y, w, h };
}

// ─── Embers: forge fire rising behind the set (the renderer's makeEmbers, here once it has loaded) ──────────

function useEmbers(make: Renderer['makeEmbers'] | undefined, canvas: RefObject<HTMLCanvasElement | null>, hearth: RefObject<HTMLElement | null>, level: number, W: number, H: number, P: boolean, still: boolean) {
  const engine = useRef<ReturnType<Renderer['makeEmbers']> | null>(null);
  useEffect(() => {
    if (!canvas.current || !make) return;
    const e = make(canvas.current, W, H, P ? 36 : 64, still, hearth.current, DPR);
    engine.current = e;
    return () => { e.stop(); engine.current = null; };
  }, [make, canvas, hearth, W, H, P, still]);
  useEffect(() => { engine.current?.set(level); }, [make, level, W, H, P, still]);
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
  // The field shows the name as the file breaks it: the space at the break stands as a line break (one character for
  // one, so the caret keeps its place) and goes back to a space in the name itself.
  let shown = name;
  if (two) {
    const words = [...name.matchAll(/\S+/g)], last = words[lines[0].split(' ').length - 1];
    const cut = last ? last.index + last[0].length : -1;
    if (cut > 0 && cut < name.length) shown = `${name.slice(0, cut)}\n${name.slice(cut + 1)}`;
  }
  const field = useRef<HTMLTextAreaElement>(null), caret = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = field.current, c = caret.current;
    caret.current = null;
    if (el && c && document.activeElement === el) el.setSelectionRange(c[0], c[1]);
  }, [shown]);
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
  // Grown to a readable size while it is edited, it still ends short of where the Close Study can clear it; two
  // lines stay the file's two lines, set as large as that width allows.
  const editMax = b.w * (portrait ? 0.34 : EDIT_MAX), wideEdit = two ? Math.max(...lines.map((l) => trackedWidth(l, tPx))) : 0;
  const tEdit = wideEdit > editMax * 0.96 ? (tPx * editMax * 0.96) / wideEdit : tPx;
  const style = {
    left: padX,
    bottom: b.h - ySub - subPx * 0.3,
    '--t': `${shrink(tEdit, lines.length ? Math.max(...lines.map((l) => trackedWidth(l, tEdit))) : 0)}px`,
    '--sub': `${shrink(sPx, textWidth(sub, sPx))}px`,
    '--t0': `${titlePx}px`,
    '--sub0': `${subPx}px`,
    '--rule': `${unit * 0.085}px`,
    '--shadow': `${Math.max(4, unit * 0.016)}px`,
    '--mw': `${editMax}px`,
  } as CSSProperties;
  return (
    <div className="cl-plate" style={style} data-empty={!clean || undefined} data-exact={exact || capped || floored || undefined}>
      <span className="cl-ph" aria-hidden="true">Type to rename · clear for no title</span>
      <i className="cl-pr" />
      <label className="cl-nmw" data-v={shown || 'No title'} data-two={two || undefined}>
        <textarea
          ref={field}
          className="cl-nm"
          rows={1}
          cols={1}
          value={shown}
          maxLength={40}
          spellCheck={false}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="No title"
          aria-label="Name on the keepsakes (clear it for no title)"
          aria-multiline="false"
          aria-hidden={!editable || undefined}
          tabIndex={editable ? 0 : -1}
          readOnly={!editable}
          onChange={(e) => { caret.current = [e.target.selectionStart, e.target.selectionEnd]; onName(e.target.value.replace(/[\r\n]+/g, ' ')); }}
          onFocus={() => onEdit(true)}
          onBlur={() => onEdit(false)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); e.currentTarget.blur(); onEnter(); } }}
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
  const setCovered = useConfigStore((s) => s.setCovered);
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const setBladeName = useConfigStore((s) => s.setBladeName);
  const { width: W, height: H } = useViewportSize();
  const G = useMemo(() => layout(W, H), [W, H]);
  const P = G.P, compact = P || !!G.side;
  /** On a phone's side the lines that otherwise run across the screen keep to the column. */
  const column: CSSProperties = G.side ? { left: G.side.x, width: G.side.w } : {};

  const [RM] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shareFiles] = useState(() => {
    try {
      return PHONE_KEEPSAKES && !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], `k.${KEEPSAKE_EXT}`, { type: KEEPSAKE_MIME })] });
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
  const navRefs = useRef<Partial<Record<-1 | 1, HTMLButtonElement | null>>>({});
  const pfRefs = useRef<Partial<Record<KeepsakeId, HTMLDivElement | null>>>({});
  const underRefs = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement | null>>>({});
  const frontRefs = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement | null>>>({});
  const matRef = useRef<HTMLCanvasElement>(null);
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
  /** The renderer's live previews (one per keepsake), let go of once the finished images stand in for them */
  const pvCanvases = useRef<Partial<Record<KeepsakeId, HTMLCanvasElement>>>({});
  const idxRef = useRef(0);
  /** When a keepsake was last opened from the set */
  const openedAt = useRef(0);

  // The pieces' own size: their frame in the viewfinder. Every other place is a scale of it.
  const base = useMemo(() => Object.fromEntries(ORDER.map((k) => [k, fitIn(META[k].aspect, G.vf)])) as Record<KeepsakeId, Rect>, [G]);
  // The finished set's places (the renderer's arrangeSet: it is here long before the set is)
  const SET = useMemo(() => R?.arrangeSet(G.set, P), [R, G, P]);
  const vr = useCallback((k: KeepsakeId, forging: boolean) => fitIn(META[k].aspect, forging ? G.vfSet : G.vf), [G]);

  const title = R ? R.fileTitle(config, plate) : '';
  const subtitle = R ? R.subtitleOf(config) : '';
  const cur: KeepsakeId = phase === 'forging' ? ORDER[idx] : phase === 'done' ? (inspect || 'card') : sel;
  const live = entered && !closing && (phase === 'choose' || phase === 'forging');
  // The keepsake in the frame and the one before it: a change to or from the card is staged differently (forge.css).
  const [trail, setTrail] = useState({ cur, prev: cur });
  if (trail.cur !== cur) setTrail({ cur, prev: trail.cur });
  // The keepsake looked at and the one before it ('' is the set): opening, going back and stepping move differently.
  const [look, setLook] = useState<{ at: KeepsakeId | ''; from: KeepsakeId | '' }>({ at: '', from: '' });
  if (look.at !== inspect) setLook({ at: inspect, from: look.at });
  const fact = `3 keepsakes · ${RESOLUTION_LABEL} · ${shareFiles ? 'to Photos' : 'one .zip'}`;

  // Latest values for the flows and the key handler (they run outside React's render).
  const S = useRef({ phase, sel, inspect, G, config, bladeName, plate, result, title, vr });
  useLayoutEffect(() => { S.current = { phase, sel, inspect, G, config, bladeName, plate, result, title, vr }; });

  // ── Camera ──
  /** While the name is edited: where its plate ends and begins in the Close Study's frame (fractions), as typed. */
  const editBox = useRef<{ right: number; top: number } | null>(null);
  const dip = useRef<Animation | null>(null);
  /** The live picture dips out and comes back (dark until `back` ms), or with no `back` just comes back; from however dark it is now. */
  const dipLive = useCallback((back?: number) => {
    const el = getKeepsakeScene()?.gl.domElement;
    if (!el) return;
    const from = +getComputedStyle(el).opacity, c = CLAIM_CUT, d = (back ?? 0) + c.rise;
    dip.current?.cancel();
    dip.current = back ? el.animate([
      { opacity: from, easing: 'cubic-bezier(.4, 0, 1, 1)' },
      { opacity: 0, offset: c.out / d },
      { opacity: 0, offset: back / d, easing: 'cubic-bezier(.2, 0, 0, 1)' },
      { opacity: 1 },
    ], d) : from < 1 ? el.animate([{ opacity: from }, { opacity: 1 }], 120) : null;
  }, []);
  const flyToShot = useCallback((k: KeepsakeId, rect: Rect, ms: number) => {
    const handle = getKeepsakeScene(), group = handle?.getSwordGroup();
    const mod = R;
    if (!mod || !group || closingRef.current) return Promise.resolve();
    const [fw, fh] = mod.shotFrame(k);
    const shot = mod.shotFor(k, S.current.config, group, fw, fh, S.current.plate, S.current.phase === 'choose' ? editBox.current : null);
    setLiveKeepsakeMood(shot.mood);
    // Between shots that stand the sword opposite ways up the camera cuts instead of rolling over (claimCamera): the
    // live picture dips out around the cut and comes back in the new pose, inside the frame that is still moving.
    // Leaving the card it comes back a little later, once the window has opened past the card's plaque.
    const fly = claimCamera.flyTo(mod.poseLookingAt(shot.camPos, shot.target, shot.up, shot.fov, shotRect(k, rect)), ms, 1,
      () => dipLive(CLAIM_CUT.back + (k === 'card' ? 0 : 180)));
    // A hidden tab stops the frames that move the camera; never wait on it longer than the flight.
    return Promise.race([fly, sleep(ms + 400)]);
  }, [R, dipLive]);

  // Open: take the camera, load the renderer, fly to the first shot.
  useEffect(() => {
    alive.current = true;
    claimCamera.begin();
    snd('strike-finish', 0.92, 0.14);
    import('../../lib/keepsakeRenderer').then((m) => { if (alive.current) setR(m); });
    const ownUrls = urls.current;
    return () => {
      alive.current = false;
      useConfigStore.getState().setCovered(false);
      dip.current?.cancel();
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
  // (at a readable size, on as many lines as it takes). It re-aims as the name takes and loses the focus, and once typing rests.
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
  // Paint the active shot immediately so the 900 ms opening flight has no CPU spike; defer the other two
  // until the flight lands (or paint immediately if the user switches tabs early).
  const bgRef = useRef<HTMLImageElement | null>(null);
  const bgReadyRef = useRef(false);
  const paintedRef = useRef<Set<KeepsakeId>>(new Set());
  const paintShot = useCallback((k: KeepsakeId) => {
    if (!R || paintedRef.current.has(k)) return;
    paintedRef.current.add(k);
    const b = base[k], w = Math.round(b.w * DPR), h = Math.round(b.h * DPR);
    const under = underRefs.current[k], front = frontRefs.current[k], bg = bgRef.current;
    if (under) {
      under.width = w; under.height = h;
      const ctx = under.getContext('2d')!;
      if (k === 'card') {
        const [cx, cy, cw, ch] = eraWindow('chamber', w, h);
        ctx.save(); ctx.translate(cx, cy);
        R.drawKeepsakeBackdrop('card', ctx, cw, ch, config, bg);
        ctx.restore();
        const mat = matRef.current;
        if (mat) {
          mat.width = w; mat.height = h;
          mat.getContext('2d')!.drawImage(under, 0, 0);
        }
      } else R.drawKeepsakeBackdrop(k, ctx, w, h, config, bg);
    }
    if (front && k !== 'card') {
      front.width = w; front.height = h;
      R.drawKeepsakeFront(k, front.getContext('2d')!, w, h, config, '');
    }
  }, [R, base, config]);

  useEffect(() => {
    if (!R) return;
    paintedRef.current = new Set();
    bgReadyRef.current = false;
    let cancelled = false;
    let deferTimer = 0;
    const idleHandles: number[] = [];
    const ric = globalThis.requestIdleCallback as ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    const cic = globalThis.cancelIdleCallback as ((id: number) => void) | undefined;
    const scheduleIdle = (fn: () => void) => {
      if (ric) idleHandles.push(ric(fn, { timeout: 600 }));
      else idleHandles.push(globalThis.setTimeout(fn, 16));
    };
    (async () => {
      await R.loadKeepsakeFonts();
      bgRef.current = await R.loadForgeBg();
      if (cancelled) return;
      bgReadyRef.current = true;
      const first = S.current.sel;
      paintShot(first);
      const rest = ORDER.filter((o) => o !== first);
      deferTimer = window.setTimeout(() => {
        if (cancelled) return;
        let idxRest = 0;
        const next = () => {
          if (cancelled || idxRest >= rest.length) return;
          paintShot(rest[idxRest++]);
          if (idxRest < rest.length) scheduleIdle(next);
        };
        scheduleIdle(next);
      }, RM ? 0 : FLIGHT_MS + 60);
    })();
    return () => {
      cancelled = true;
      clearTimeout(deferTimer);
      for (const h of idleHandles) {
        if (cic) cic(h);
        else clearTimeout(h);
      }
    };
  }, [R, base, config, RM, paintShot]);

  // If the user clicks another tab before the deferred idle paint ran, paint it immediately.
  useEffect(() => {
    if (R && bgReadyRef.current) paintShot(cur);
  }, [R, cur, paintShot]);

  // The card's frame and plaque over the live sword (its chamber left clear); the plaque follows the name.
  // While typing on another tab, debounce slightly so keystrokes stay effortless; on the card tab itself, update at once.
  useEffect(() => {
    const canvas = frontRefs.current.card;
    if (!R || !canvas) return;
    let raf = 0, cancelled = false;
    const draw = () => {
      R.loadKeepsakeFonts(plate).then(() => {
        if (cancelled) return;
        raf = requestAnimationFrame(() => {
          const b = base.card, w = Math.round(b.w * DPR), h = Math.round(b.h * DPR);
          canvas.width = w; canvas.height = h;
          R.drawCardPlate(canvas.getContext('2d')!, w, h, config, plate, { clearChamber: true });
        });
      });
    };
    const delay = cur === 'card' ? 0 : 180;
    const timer = delay ? window.setTimeout(draw, delay) : (draw(), 0);
    return () => { cancelled = true; clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [R, base, config, plate, cur]);

  useEmbers(R?.makeEmbers, embersRef, hearthRef, closing ? 0 : phase === 'done' ? 1 : 0.32, W, H, P, RM);

  // Opened from the set, a keepsake's arrows come out of its frame as it lands and nudge once the way they lead.
  // From one keepsake to the next they stay where they are.
  useLayoutEffect(() => {
    if (!look.at || look.from || RM) return;
    for (const d of [-1, 1] as const) {
      const el = navRefs.current[d];
      if (!el) continue;
      for (const a of el.getAnimations({ subtree: true })) a.cancel();
      el.animate([{ opacity: 0, transform: `translateX(${-10 * d}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 560, delay: 380, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
      el.firstElementChild?.animate([{ transform: 'none' }, { transform: 'translateX(4px)', offset: 0.4 }, { transform: 'none' }],
        { duration: 760, delay: 1000, easing: 'cubic-bezier(.65, 0, .35, 1)' });
    }
  }, [look, RM]);

  // The set is laid out: the card settles from the viewfinder into its place, and the other two come out from beside
  // it into theirs (forge.css fades them in).
  useLayoutEffect(() => {
    const { G: g, vr: at } = S.current, set = R?.arrangeSet(g.set, g.P);
    if (phase !== 'done' || !set || RM) return;
    const mid = (q: Rect) => [q.x + q.w / 2, q.y + q.h / 2], [cx, cy] = mid(set.card);
    for (const k of ORDER) {
      if (k === 'card') continue;
      const [x, y] = mid(set[k]), f = (g.P ? 22 : 44) / Math.hypot(cx - x, cy - y) / (set[k].w / at(k, false).w);
      pfRefs.current[k]?.animate([{ transform: `translate(${(cx - x) * f}px, ${(cy - y) * f}px)` }, { transform: 'none' }],
        { duration: 680, delay: 120, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'backwards' });
    }
  }, [phase, R, RM]);

  // The plate's width sets how far it stretches into the bar (re-measured only when its size or label can change).
  useLayoutEffect(() => {
    const p = platesRef.current, sb = p?.parentElement;
    if (!p || !sb) return;
    sb.style.setProperty('--widen', ((G.sb.w - 28) / Math.max(1, p.offsetWidth)).toFixed(3));
  }, [G.sb.w, phase, shareFiles, saved]);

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

  /** Takes the live previews out of the pieces and frees their pixels. */
  const dropPreviews = () => {
    for (const k of ORDER) {
      pvRefs.current[k]?.replaceChildren();
      const c = pvCanvases.current[k];
      if (c) { c.width = 0; c.height = 0; }
    }
    pvCanvases.current = {};
  };

  const clearRenders = () => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current.length = 0;
    setItems({});
    setResult(null);
    pvMounted.current = {};
    dropPreviews();
    for (const k of ORDER) {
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
      const back = k === s.inspect, a = document.activeElement;
      if (!s.inspect) openedAt.current = performance.now();
      // Going back in the middle of a step: the one still fading out returns from nothing, not with a jump to its place.
      if (back) for (const o of ORDER) {
        const el = pfRefs.current[o]?.parentElement;
        if (o !== k && el && +getComputedStyle(el).opacity > 0.01) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 460, delay: 140, fill: 'backwards' });
      }
      setInspect(back ? '' : k);
      setAnnounce(back ? 'All three keepsakes.' : '');
      snd('strike-finish', 1.04, 0.13);
      // The focus stays with the keepsakes: a piece or an arrow about to be hidden hands it to the piece now in view.
      if (a?.classList.contains('cl-piece') || (back && a?.closest('.cl-nav'))) {
        requestAnimationFrame(() => (pfRefs.current[k]?.parentElement as HTMLElement | null)?.focus({ preventScroll: true }));
      }
    }
  };
  /** Looking at one keepsake: the next one to its left or right in the set, if there is one (the set does not wrap,
      so each slides in from the side where it stands). The arrow that runs out hands the focus to the other. */
  const stepTo = (d: -1 | 1) => {
    const s = S.current, seen = SEEN(s.G.P), i = s.inspect ? seen.indexOf(s.inspect) + d : -1;
    // While one opens, the others are still fading out in the set (forge.css, data-move=hold).
    if (s.phase !== 'done' || i < 0 || i >= seen.length || performance.now() - openedAt.current < 340) return;
    select(seen[i]);
    setAnnounce(`${META[seen[i]].name}.`);
    const end = i === 0 || i === seen.length - 1;
    if (end && document.activeElement === navRefs.current[d]) navRefs.current[d === 1 ? -1 : 1]?.focus({ preventScroll: true });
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
        // The previews stand in for the files in the dialog: as large as a piece is in the viewfinder, or in the inspect
        // view at the screen's own density (up to 3×), whichever is larger.
        previewPx: Math.round(Math.max(Math.max(base.study.w, base.wallpaper.h, base.card.h) * DPR, Math.max(G.solo.w, G.solo.h) * Math.min(3, window.devicePixelRatio || 1))),
        paceMs: (id) => DUR[id] * 0.92,
        onProgress: (p: RenderProgress) => {
          real.current = p.progress;
          if (p.previewCanvas) pvCanvases.current[p.id] = p.previewCanvas;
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
          // A cut (reduced motion) reaches the canvas on the scene's next frame: the still is taken after it (the
          // piece that holds it is whole at once, forge.css).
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
          // Bound decode() so a backgrounded Chromium tab can never stall between keepsakes.
          await Promise.race([img.decode(), sleep(250, sig)]).catch(() => undefined);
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
      // The card's picture covers the live sword: that goes now, or its tip would show over the card as it settles.
      dip.current?.cancel();
      dip.current = getKeepsakeScene()?.gl.domElement.animate([{ opacity: 0 }, { opacity: 0 }], 1000) ?? null;
      setDoneN(n); setPhase('done'); setInspect(''); setSaved(0); setBarMode(false);
      setAnnounce(`${S.current.title} is yours.`);
      dropPreviews();
      for (const k of ORDER) { const st = stillRefs.current[k]; if (st) st.width = 0; }
      // The set is made: from here a close is a close, not a cancel.
      abortRef.current = null;
      await sleep(RM ? 250 : 820);
      busy.current = false;
      if (!alive.current || closingRef.current) return;
      // Under the chapel, now opaque, the camera and the light go back to the forge's own, so the close only fades.
      setLiveKeepsakeMood(null);
      const home = claimCamera.getHome();
      if (home) claimCamera.flyTo(home, 0, 0);
      // Once the scene has drawn the forge's own view (the next frame), it stops: nothing of it shows under the chapel.
      // close() starts it again first thing.
      void nextFrame().then(nextFrame).then(() => { if (alive.current && !closingRef.current) setCovered(true); });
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
    setCovered(false); // the scene runs again before anything moves or fades
    abortRef.current?.abort();
    setClosing(true);
    dipLive(); // a cut under way: the picture is back at once, for the flight home
    homeFlight.current = claimCamera.goHome(RM ? 0 : CLOSE_MS);
    setTimeout(() => {
      setClaiming(false);
      requestAnimationFrame(() => returnFocus(opener));
    }, RM ? 160 : 420);
  };

  const save = async () => {
    const set = S.current.result;
    if (!set) return;
    // The zip is built here, on the click (a few ms for three JPEGs): the anchor's click after the await still
    // downloads (a download needs no user activation; Safari 15+ honours `download` on a script's click).
    const download = async () => R?.triggerDownload(await set.zip(), set.zipName);
    if (shareFiles) {
      // The share sheet takes the three images (Photos); if it cannot, the zip downloads. share() is called before any
      // await, inside the click's activation.
      const files = set.items.map((it) => new File([it.blob], it.filename, { type: KEEPSAKE_MIME }));
      try {
        await navigator.share({ files, title: S.current.title });
      } catch (e) {
        if (isAbort(e)) return;
        await download();
      }
    } else await download();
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
      const f = new File([card.blob], card.filename, { type: KEEPSAKE_MIME });
      if (navigator.canShare?.({ ...data, files: [f] })) data.files = [f];
    }
    try { await navigator.share(data); } catch { /* dismissed */ }
  };

  // Keys: Escape steps back (inspect, then a render, then the dialog); arrows move between shots, or between the
  // keepsakes looked at one by one; Tab stays inside.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  useLayoutEffect(() => {
    keys.current = (e: KeyboardEvent) => {
      const s = S.current, t = e.target as HTMLElement | null, typing = t?.tagName === 'TEXTAREA';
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
        const list = [...root.querySelectorAll<HTMLElement>('button, textarea, [tabindex="0"]')].filter((x) => !x.closest('[inert]') && x.tabIndex >= 0 && !(x as HTMLButtonElement).disabled);
        if (!list.length) return;
        const i = list.indexOf(document.activeElement as HTMLElement);
        const next = e.shiftKey ? (i <= 0 ? list[list.length - 1] : list[i - 1]) : (i < 0 || i === list.length - 1 ? list[0] : list[i + 1]);
        e.preventDefault();
        next.focus();
        return;
      }
      if (s.phase === 'done' && s.inspect && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        stepTo(e.key === 'ArrowRight' ? 1 : -1);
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
  /** How a piece of the finished set gets to its place (forge.css): it flies there, fades out where it is and only then
      moves, fades in where it already stands, or slides beside the one it changes places with. */
  type Move = 'fly' | 'hold' | 'seat' | 'slide';
  type Place = { r: Rect; o: number; z: number; move?: Move; lit?: boolean; pick?: boolean; editable?: boolean };
  const solo = (k: KeepsakeId) => fitIn(META[k].aspect, G.solo, compact ? 'center' : 'bottom');
  const travel = RM ? 0 : Math.min(140, W * 0.13);
  const place = (k: KeepsakeId): Place => {
    const i = ORDER.indexOf(k);
    if (phase === 'choose') return k === sel ? { r: vr(k, false), o: 1, z: 2, editable: true } : { r: vr(k, false), o: 0, z: 2 };
    if (phase === 'forging') return { r: vr(k, true), o: i === idx ? 1 : 0, z: i < idx ? 3 : 2 };
    if (inspect) {
      if (k === inspect) return { r: solo(k), o: 1, z: 4, move: look.from ? 'slide' : 'fly', lit: true, pick: true };
      // The others wait beside it, each on its own side, for the arrows to bring them in.
      const seen = SEEN(P);
      return { r: shift(solo(k), seen.indexOf(k) < seen.indexOf(inspect) ? -travel : travel), o: 0, z: 2, move: look.from ? 'slide' : 'hold' };
    }
    const flies = k === (look.from || 'card');
    return { r: SET![k], o: 1, z: flies ? 3 : 2, move: flies ? 'fly' : 'seat', lit: true, pick: true };
  };
  const places = Object.fromEntries(ORDER.map((k) => [k, place(k)])) as Record<KeepsakeId, Place>;
  const hole = live ? places[cur].r : null;
  const stateAttr = closing || !entered ? 'closed' : phase;

  // The mask: four panels around the frame's hole, moved by transform only. Before it opens and as it closes the
  // hole is the whole screen: the frame closes in from the edges with the camera, and opens out with it.
  const FULL: Rect = { x: 0, y: 0, w: W, h: H };
  const hr = hole ?? (!entered || closing ? FULL : places[cur].r);
  // Where the panels meet they stand on whole pixels: between two of them a part of one shows as a hairline.
  const mTop = Math.round(hr.y), mEnd = Math.round(hr.y + hr.h), mScale = (mEnd - mTop) / H;
  const maskPanels: CSSProperties[] = [
    { transform: `translate3d(0, ${mTop - H}px, 0)` },
    { transform: `translate3d(0, ${mEnd}px, 0)` },
    { transform: `translate3d(${hr.x - W}px, ${mTop}px, 0) scaleY(${mScale})` },
    { transform: `translate3d(${hr.x + hr.w}px, ${mTop}px, 0) scaleY(${mScale})` },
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
  // Where the card's chamber lies outside the hole (a tall card after a wide picture) the mask would darken it until
  // the hole arrived: the chamber's backdrop is laid there again, over the mask, so the card comes and goes whole.
  const matAt = vr('card', phase === 'forging');
  const ring = (r: Rect) => `${r.x}px ${r.y}px, ${r.x + r.w}px ${r.y}px, ${r.x + r.w}px ${r.y + r.h}px, ${r.x}px ${r.y + r.h}px, ${r.x}px ${r.y}px`;
  const matStyle: CSSProperties = { clipPath: `polygon(evenodd, 0 0, ${W}px 0, ${W}px ${H}px, 0 ${H}px, 0 0, ${ring(hr)})` };
  // Under the sword: what fills the hole moves by transform, exactly with the mask; the backdrops are clipped a little
  // outside it using inset() so Chromium/WebKit animate the clip on the compositor instead of polygon() repaints.
  const holeStyle: CSSProperties = { width: W, height: H, transform: `translate3d(${hr.x}px, ${hr.y}px, 0) scale(${hr.w / W}, ${hr.h / H})` };
  const roomy: Rect = { x: hr.x - 12, y: hr.y - 12, w: hr.w + 24, h: hr.h + 24 };
  const roomyInset = `inset(${roomy.y}px ${W - roomy.x - roomy.w}px ${H - roomy.y - roomy.h}px ${roomy.x}px)`;
  // A change to or from the card goes through the dark, on the flight's clock (forge.css).
  const staged = live && (trail.cur === 'card' || trail.prev === 'card') ? (trail.cur === 'card' ? 'in' : 'out') : undefined;

  const segW = G.sb.w - 28;
  const activeSeg = phase === 'choose' ? ORDER.indexOf(sel) : phase === 'forging' ? idx : -1;
  const segAll = allHover && phase === 'choose';
  const tabline = {
    '--tx': `${segAll ? segW / 2 : ((activeSeg + 0.5) * segW) / ORDER.length}px`,
    '--sx': segAll ? ((segW * 0.9) / 100).toFixed(3) : compact ? '0.6' : '0.88',
  } as CSSProperties;

  // The button is as wide as its longest label, so it keeps its size as they change.
  const saveLabels = shareFiles ? ['Save keepsakes', 'Saved', 'Save again'] : ['Download keepsakes', 'Downloaded', 'Download again'];
  const pieceStyle = (k: KeepsakeId, p: Place): CSSProperties => {
    const b = base[k], s = p.r.w / b.w;
    return { width: b.w, height: b.h, transform: `translate3d(${p.r.x}px, ${p.r.y}px, 0) scale(${s})`, opacity: p.o, zIndex: p.z, '--s': s.toFixed(4) } as CSSProperties;
  };
  /** The hole over the next shot, in this finished picture's own pixels: the frame closes over it as it moves on. */
  const clipTo = (k: KeepsakeId): CSSProperties => {
    const next = ORDER[ORDER.indexOf(k) + 1];
    if (phase !== 'forging' || !next) return {};
    const a = vr(k, true), h = vr(next, true), s = a.w / base[k].w;
    const px = [h.y - a.y, a.x + a.w - h.x - h.w, a.y + a.h - h.y - h.h, h.x - a.x].map((v) => `${(v / s).toFixed(1)}px`);
    return { '--clip': `inset(${px.join(' ')})` } as CSSProperties;
  };

  const under = underHost && createPortal(
    <div className="cl-underlay" data-state={stateAttr} style={{ clipPath: roomyInset }} aria-hidden="true">
      {/* Under them all, the chamber's dark: where the hole, on its way from one shape to another, passes beyond both
          keepsakes' backdrops it finds that, not the bare forge. Not on the way in, when the forge itself is the picture. */}
      <div className="cl-floor" data-on={(live && trail.cur !== trail.prev) || undefined} style={holeStyle} />
      {ORDER.map((k) => {
        // Each backdrop stays in the viewfinder (it goes with the hole, not with its picture).
        const on = live && k === cur, r = phase === 'done' ? places[k].r : vr(k, phase === 'forging');
        return (
          <div key={k} className="cl-under" data-k={k} data-on={on || undefined} data-staged={staged} style={{ ...pieceStyle(k, { r, o: 1, z: k === 'card' && staged ? 3 : on ? 1 : 0 }), opacity: on ? 1 : 0 }}>
            <canvas ref={(c) => { underRefs.current[k] = c; }} />
          </div>
        );
      })}
      {/* The forge's light lowered over the picture in the hole, under the card and the sword */}
      <div className="cl-dusk" data-on={(live && cur === 'card') || undefined} style={holeStyle} />
    </div>,
    underHost,
  );

  return (
    <div
      ref={rootRef}
      className="claim"
      data-state={stateAttr}
      data-dev={compact ? 'phone' : 'desktop'}
      data-side={G.side ? '' : undefined}
      data-inspect={inspect}
      role="dialog"
      aria-modal="true"
      aria-label="Keep this sword"
    >
      {under}
      <div className="cl-mask" data-on={(live && !!hole) || undefined} style={{ opacity: !live ? 0 : phase === 'forging' ? 0.87 : 0.8 }} aria-hidden="true">
        {maskPanels.map((st, i) => <i key={i} style={{ ...st, width: W, height: H }} />)}
      </div>
      <div className="cl-mat" data-on={(live && cur === 'card') || undefined} data-staged={staged} style={matStyle} aria-hidden="true">
        <canvas ref={matRef} style={{ width: base.card.w, height: base.card.h, transform: `translate3d(${matAt.x}px, ${matAt.y}px, 0) scale(${matAt.w / base.card.w})` }} />
      </div>
      <div className="cl-chapel" aria-hidden="true" />
      <div className="cl-hearth" ref={hearthRef} aria-hidden="true"><i /></div>
      <canvas className="cl-embers" ref={embersRef} style={{ width: W, height: H }} aria-hidden="true" />

      {/* On desktop each keepsake of the finished set is named under it. */}
      {!compact && ORDER.map((k) => {
        const p = places[k], on = phase === 'done' && !closing && p.o > 0;
        return (
          <div key={k} className="cl-label" data-move={p.move} style={{ transform: `translate3d(${p.r.x + p.r.w / 2}px, ${G.labels}px, 0)`, opacity: on ? 1 : 0 }} aria-hidden={!on}>
            <span><b>{META[k].name}</b><em>{META[k].caption}</em></span>
          </div>
        );
      })}

      <div id="claim-stage" className="cl-stage">
        {ORDER.map((k) => {
          const p = places[k], pick = !!p.pick && !closing;
          const cls = `cl-piece${p.lit ? ' lit' : ''}${pick ? ' pick' : ''}${p.editable ? ' editable' : ''}${phase === 'forging' && ORDER.indexOf(k) < idx ? ' past' : ''}`;
          return (
            <div
              key={k}
              className={cls}
              data-k={k}
              data-ar={k === 'card' ? 'card' : META[k].aspect > 1 ? 'wide' : 'tall'}
              data-show={shows[k]}
              data-in={p.o > 0 || undefined}
              data-staged={staged}
              data-move={p.move}
              style={{ ...pieceStyle(k, p), ...clipTo(k) }}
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
                  <Plate k={k} b={base[k]} name={plate} sub={subtitle} editable={!!p.editable && !closing} exact={compact && META[k].aspect > 1}
                    onName={(v) => { setPlate(v); setBladeName(v); }} onEnter={() => snd('strike-finish', 1, 0.16)}
                    onEdit={(on) => { if (!on) editBox.current = null; if (k === 'study') setEditing(on); }} />
                )}
                {items[k] && <img src={items[k]!.previewUrl} alt={`${META[k].name} of ${title}`} decoding="async" draggable={false} />}
                <i className="cl-heat" ref={(el) => { heatRefs.current[k] = el; }} />
              </div>
              <span className="cl-dims" data-on={(live && phase === 'choose') || undefined} data-off={p.r.w < 160 || undefined} aria-hidden="true"><span>{META[k].width} × {META[k].height}</span></span>
            </div>
          );
        })}
        {/* The viewfinder's frame: one line and a gilt mount at each corner, on the edge of the hole and moving with
            it from keepsake to keepsake. Worn while the frame is the viewfinder. */}
        <div className="cl-frame" data-on={live || undefined} data-hot={phase === 'forging' || undefined} data-flash={!!hot || undefined} aria-hidden="true">
          {frameParts.map((st, i) => i < 4
            ? <i key={i} className={i < 2 ? 'h' : 'v'} style={st} />
            : <i key={i} className={['tl', 'tr', 'bl', 'br'][i - 4]} style={st}><b>{CORNER}</b></i>)}
        </div>
      </div>

      {/* Looking at one keepsake: an arrow on each side, level with its middle, to the next one in the set on that side.
          They keep clear of the widest keepsake and hold their place from one to the next, so a click can be repeated;
          clicking the keepsake brings the set back. */}
      {([-1, 1] as const).map((d) => {
        const at = look.at || look.from || 'card', wide = solo('study'), r = solo(at);
        const inset = G.side ? 52 : 0;   // on a phone's side the picture takes the whole width: they stand on its edges
        const seen = SEEN(P), k = seen[seen.indexOf(at) + d], on = phase === 'done' && !!inspect && !closing && !!k;
        return (
          <div key={d} className="cl-nav" data-d={d < 0 ? 'prev' : 'next'} data-on={on || undefined} inert={!on || undefined}
            style={{ transform: `translate3d(${(d < 0 ? wide.x : wide.x + wide.w) - d * inset}px, ${r.y + r.h / 2}px, 0)` }}>
            <button ref={(el) => { navRefs.current[d] = el; }} type="button" onClick={() => stepTo(d)}
              aria-label={k ? `${d < 0 ? 'Previous' : 'Next'}: ${META[k].name}` : undefined}>
              <span className="cl-nav-in" aria-hidden="true">
                <svg viewBox="0 0 14 30">
                  <linearGradient id={`cl-ink${d}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="30">
                    <stop stopColor="currentColor" stopOpacity=".3" /><stop offset=".5" stopColor="currentColor" /><stop offset="1" stopColor="currentColor" stopOpacity=".3" />
                  </linearGradient>
                  <path d="M1.5 1.5 12.5 15 1.5 28.5" stroke={`url(#cl-ink${d})`} />
                </svg>
              </span>
            </button>
          </div>
        );
      })}

      <div className="cl-flare" ref={flareRef} aria-hidden="true" />

      <div className="cl-title" data-on={(phase === 'done' && !closing) || undefined} data-long={title.length > 20 || undefined} style={{ ...column, [G.side ? 'bottom' : 'top']: G.title }}>
        <h2 className="cl-name">{title}</h2>
        <div className="cl-rule" aria-hidden="true" />
        <p className="cl-sub"><span className="cl-yours">is yours.</span></p>
      </div>

      <div className="cl-strip ui in-forging" style={{ ...column, top: G.strip.y, height: G.strip.h }} aria-hidden="true">
        {ORDER.map((k, i) => (
          <i key={k} className="cl-slot" data-active={(phase === 'forging' && i === idx && !items[k]) || undefined} data-full={!!items[k] || undefined}
            style={{ width: G.strip.h * META[k].aspect, height: G.strip.h }}>
            {items[k] && <img src={items[k]!.previewUrl} alt="" decoding="async" draggable={false} />}
          </i>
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
              {compact ? SHORT[k] : META[k].name}
            </button>
          );
        })}
        <i className="cl-tabline" data-show={(phase !== 'done' && activeSeg >= 0) || undefined} style={tabline} />
      </div>

      <div className={`cl-sb ui in-choose in-forging in-done${quenched ? ' quenched' : ''}${barMode && !quenched ? ' running' : ''}`}
        data-mode={barMode ? 'bar' : undefined} style={{ left: G.sb.x, top: phase === 'done' ? G.done.sb : G.sb.y, width: G.sb.w, '--d': '600ms' } as CSSProperties}>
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

      <p className="cl-line" style={{ ...column, top: phase === 'done' ? G.done.line : G.line }}>
        <span className="cl-meta ui in-choose" style={{ '--d': '680ms' } as CSSProperties}>{error || fact}</span>
        <span className="cl-verb ui in-forging"><span key={verb} className="cl-swap">{verb}</span></span>
        <span className="cl-meta ui in-done" style={{ '--d': '500ms' } as CSSProperties}>{fact}</span>
      </p>

      <div className="cl-links ui in-done" style={{ ...column, top: G.done.links, '--d': '420ms' } as CSSProperties} inert={phase !== 'done' || closing || undefined}>
        {canShare && <button type="button" className="cl-link" onClick={share}>Share</button>}
        <button type="button" className="cl-link" onClick={copyLink}>Copy link</button>
      </div>

      <button type="button" className="cl-x" onClick={phase === 'forging' ? cancel : close} aria-label={phase === 'forging' ? 'Stop forging' : 'Close'}>
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={1.5} />
      </button>

      <div className="cl-toast" data-on={!!toast || undefined} role="status">{toast}</div>
      <p className="cl-sr" aria-live="polite">{announce}</p>
    </div>
  );
}
