import { type ComponentType, type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowReloadHorizontalIcon, ArrowRight01Icon, Download01Icon, InformationCircleIcon, MoreHorizontalIcon, ScrollTextIcon, VolumeHighIcon, VolumeMute02Icon } from '@hugeicons/core-free-icons';
import './forge.css';
import { typeConfig, useConfigStore, type ArchetypeKey, type SwordConfig } from '../../store/configStore';
import { SWORD_TYPES, SWORD_TYPE_ORDER } from '../../presets/swordTypes';
import { ARCHETYPE_ERA, STATIONS, ageLabel, type StationId } from '../../presets/forge';
import { currentForm, formsOf, matchesForm } from '../../lib/forms';
import { anchors, interaction, onAnchors } from '../../lib/anchors';
import { audioState, playCling, playStrike, type StrikeVoice } from '../../lib/audio';
import { prefetchArchetype, prefetchForm, prefetchImages } from '../../lib/prefetch';
import { sanitizeBladeName } from '../../lib/shareUrl';
import { useStationChoices, type Choice, type StationChoices } from './choices';
import { archetypePartArtUrls } from './partArtNames';
import { HistoricalScroll } from './HistoricalScroll';
import { loadClaim, preloadClaim } from '../../lib/keepsakeMeta';
import { AgeSlider } from './AgeSlider';

// Cached JSON of each type's opening config so ResetButton/MoreMenu never re-run typeConfig() on every Age tick.
const DEFAULT_JSON: Partial<Record<ArchetypeKey, string>> = {};
function isAtDefault(config: SwordConfig, bladeName: string) {
  if (bladeName) return false;
  const def = (DEFAULT_JSON[config.archetype] ??= JSON.stringify(typeConfig(config.archetype)));
  return JSON.stringify(config) === def;
}

// Claim ("Keep this sword") loads on demand: preloadClaim fetches it as the pointer or the focus reaches its button,
// or the More menu opens, so it is here by the click. openClaim opens it once its code is here (at once after a
// preload), so the dialog mounts in the same render as `claiming`, with no Suspense fallback. If the person moved on
// while the code loaded (a station or the reading opened), Claim stays shut; if it cannot load, a note says so and the
// next click tries again.
let ClaimModal: ComponentType | null = null;
const openClaim = (then?: () => void) => {
  const before = useConfigStore.getState();
  const from = [before.station, before.reading];
  before.setNotice('');
  loadClaim().then((m) => {
    ClaimModal = m.ClaimModal;
    const now = useConfigStore.getState();
    if (now.station !== from[0] || now.reading !== from[1]) return;
    now.setClaiming(true);
    then?.();
  }, () => useConfigStore.getState().setNotice('The keepsakes did not load. Check your connection and try again.'));
};

const NOTICE_MS = 5000;
function Notice() {
  const notice = useConfigStore((s) => s.notice), setNotice = useConfigStore((s) => s.setNotice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, setNotice]);
  return <div className="notice" role="status">{notice && <span>{notice}</span>}</div>;
}

const ageName = (age: number) => { const l = ageLabel(age); return l.between ? `${l.between[0]} → ${l.between[1]}` : l.stop.name; };
const BASE = import.meta.env.BASE_URL;
// Each sword type's own short blade sound (ElevenLabs sound effects, chosen by the author).
const typeSound = (k: ArchetypeKey) =>
  playCling(`${BASE}sounds/type-${k}.mp3`, { playbackRate: 0.98 + Math.random() * 0.04, filterType: 'allpass', filterFreq: 1000, volume: 0.3 });
const SHORT_NAMES: Record<ArchetypeKey, string> = { armingSword: 'Arming', longsword: 'Longsword', bastardSword: 'Bastard', vikingSword: 'Viking', falchion: 'Falchion', estoc: 'Estoc', greatsword: 'Greatsword' };
const RING_REACH = 90;   // px from the sword's line within which the rings appear
const RING_DWELL = 160;  // ms the pointer must rest near the sword before the rings appear
const RING_GRACE = 380;  // ms they linger after the pointer leaves, so brushing past doesn't flicker
const TIP_DELAY = 450;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const icon = (svg: IconSvgElement) => <HugeiconsIcon icon={svg} size={16} strokeWidth={1.5} />;
const ICONS = {
  scroll: icon(ScrollTextIcon), reset: icon(ArrowReloadHorizontalIcon), sound: icon(VolumeHighIcon), muted: icon(VolumeMute02Icon),
  claim: icon(Download01Icon), more: icon(MoreHorizontalIcon), prev: icon(ArrowLeft01Icon), next: icon(ArrowRight01Icon),
  info: <HugeiconsIcon icon={InformationCircleIcon} size={18} strokeWidth={1.5} />,
};

// True while the forge moves keyboard focus itself (focusin fires synchronously inside focus()).
let autoFocusing = false;

// One strike per change, voiced by the station (and, in the grip, by its material).
function strikeFor(station: StationId | null, material?: string): StrikeVoice {
  if (station === 'grip') return material === 'wood' ? 'wood' : material === 'wire' ? 'fitting' : 'leather';
  if (station === 'guard' || station === 'pommel') return 'fitting';
  if (station === 'finish') return 'soft';
  return 'steel';
}
const forgeSound = (voice: StrikeVoice = 'reforge') => playStrike(voice);

// ── Tooltips: styled, delayed, shared by every element with data-tip ──────────
// Usage: data-tip="Title" (+ optional data-tip-body="One line"). Shows above the element, or below it near the top edge.
// The text is read from the element on every render, so a label that changes (Copied, Sound off) stays true.
// Tips are a hover aid: a mouse resting on an element, or keyboard focus. A tap or a click is an action, so it
// closes the tip and the element stays quiet until the pointer leaves it. On touch only the "i" badges answer a tap
// (their note has no other place on screen).
function Tooltip({ mode }: { mode: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ el: HTMLElement; x: number; top: number; bottom: number } | null>(null);
  const hideRef = useRef<() => void>(() => {});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, current: HTMLElement | null = null, quiet: HTMLElement | null = null;
    const tipOf = (t: EventTarget | null, sel = '.forge [data-tip]') => (t instanceof Element ? t.closest<HTMLElement>(sel) : null);
    const usable = (el: HTMLElement) => el.isConnected && !el.closest('[inert]');
    const show = (el: HTMLElement, delay: number) => {
      clearTimeout(timer); current = el;
      timer = setTimeout(() => {
        if (!usable(el)) return;
        const r = el.getBoundingClientRect();
        el.setAttribute('aria-describedby', 'forge-tip');
        setTip({ el, x: r.left + r.width / 2, top: r.top, bottom: r.bottom });
      }, delay);
    };
    const hide = () => { clearTimeout(timer); current?.removeAttribute('aria-describedby'); current = null; setTip(null); };
    hideRef.current = hide;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;   // a finger "hovers" only as it taps
      const el = tipOf(e.target);
      if (el !== quiet) quiet = null;
      if (el && el !== current && el !== quiet) show(el, TIP_DELAY); else if (!el && current) hide();
    };
    const focus = (e: FocusEvent) => { const el = tipOf(e.target); if (el && el.matches(':focus-visible') && !autoFocusing && !('quietFocus' in el.dataset)) show(el, 0); };
    const down = (e: PointerEvent) => {
      hide();
      if (e.pointerType === 'mouse') { quiet = tipOf(e.target); return; }
      const badge = tipOf(e.target, '.forge .badge[data-tip]');
      if (badge) show(badge, 0);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    // Only the element that showed the tip closes it on losing focus (a tap moving focus elsewhere must not).
    const blur = (e: FocusEvent) => { if (current && e.target instanceof Node && current.contains(e.target)) hide(); };
    addEventListener('pointerover', over); addEventListener('focusin', focus); addEventListener('focusout', blur);
    // A swipe that starts on a badge becomes a scroll (pointercancel): the note must not stay behind as the badge moves.
    addEventListener('pointerdown', down); addEventListener('pointercancel', hide); addEventListener('keydown', key); addEventListener('wheel', hide, { passive: true });
    return () => { hide(); removeEventListener('pointerover', over); removeEventListener('focusin', focus); removeEventListener('focusout', blur); removeEventListener('pointerdown', down); removeEventListener('pointercancel', hide); removeEventListener('keydown', key); removeEventListener('wheel', hide); };
  }, []);
  // Switching between overview, edit and reading moves everything: drop the tooltip.
  useEffect(() => { hideRef.current(); }, [mode]);
  // Keep the tooltip on screen once its width is known.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !tip) return;
    const w = el.offsetWidth, x = Math.max(12 + w / 2, Math.min(innerWidth - 12 - w / 2, tip.x));
    const below = tip.top - 10 - el.offsetHeight < 12;
    el.dataset.place = below ? 'below' : 'above';
    el.style.left = `${x}px`; el.style.top = `${below ? tip.bottom + 10 : tip.top - 10}px`;
    // The arrow keeps pointing at the element when the box is pushed in from a screen edge.
    el.style.setProperty('--arrow-x', `${Math.max(-(w / 2 - 12), Math.min(w / 2 - 12, tip.x - x))}px`);
  });
  const title = tip?.el.dataset.tip, body = tip?.el.dataset.tipBody;
  return tip ? (
    <div ref={ref} id="forge-tip" className="tooltip glass dense" role="tooltip">
      <b>{title}</b>{body && <span>{body}</span>}
    </div>
  ) : null;
}

// ── Hotspots: appear while the pointer is over the sword; a name only on the ring you point at ──
function Hotspots({ hidden, onOpen }: { hidden: boolean; onOpen: (id: StationId) => void }) {
  const rings = useRef<Partial<Record<StationId, HTMLButtonElement | null>>>({});
  const layer = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  const timing = useRef({ nearSince: 0, farSince: 0 });
  useEffect(() => {
    const el = layer.current;
    if (hidden) {
      shown.current = false; interaction.rings = false;
      if (el) el.dataset.show = 'false';
      return;
    }
    const off = onAnchors(() => {
      // Distance from the pointer to the sword's line (finish → pommel, extended to the tip side).
      const a = anchors.finish, b = anchors.pommel, px = interaction.pointerX, py = interaction.pointerY;
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
      const t = Math.max(-0.25, Math.min(1.05, ((px - a.x) * dx + (py - a.y) * dy) / len2));
      const near = Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy)) < RING_REACH;
      const now = performance.now(), tm = timing.current;
      const allowed = !interaction.dragging && now > interaction.zoomUntil && anchors.pommel.visible;
      if (!allowed) tm.nearSince = 0;   // after a drag or zoom the dwell starts over
      else if (near) { tm.farSince = 0; tm.nearSince ||= now; } else { tm.nearSince = 0; tm.farSince ||= now; }
      const wants = now < interaction.touchUntil || (shown.current ? !tm.farSince || now - tm.farSince < RING_GRACE : near && now - tm.nearSince >= RING_DWELL);
      const show = allowed && wants;
      if (layer.current && show !== shown.current) { shown.current = show; interaction.rings = show; layer.current.dataset.show = String(show); }
      for (const { id } of STATIONS) {
        const ring = rings.current[id], p = anchors[id];
        if (ring) ring.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`;
      }
    });
    return () => {
      off();
      shown.current = false; interaction.rings = false;
      if (el) el.dataset.show = 'false';
    };
  }, [hidden]);
  return (
    <div className="hots" ref={layer} data-show="false">
      {STATIONS.map((s) => (
        <button key={s.id} ref={(el) => { rings.current[s.id] = el; }} className="hot" aria-label={`Work on the ${s.name.toLowerCase()}`} onClick={() => onOpen(s.id)}>
          <i /><span className="hlabel glass dense">{s.name}</span>
        </button>
      ))}
    </div>
  );
}

// ── Chooser: the variant row at the bottom centre (replaces the sword types in edit mode) ──
function Chooser({ station, choices }: { station: StationId; choices: StationChoices }) {
  const now = choices.cards.filter((c) => c.period), rest = choices.cards.filter((c) => !c.period);
  // One extra option is simply shown; more open as their own set with a way back.
  const grouped = rest.length > 1;
  const selectedInRest = rest.some((c) => c.selected);
  const [view, setView] = useState({ rest: grouped && selectedInRest, flip: false });
  const showRest = view.rest;
  // Follow the selection into whichever set holds it (↑/↓ keys).
  const selId = choices.cards.find((c) => c.selected)?.id;
  const [prevSel, setPrevSel] = useState(selId);
  if (prevSel !== selId) { setPrevSel(selId); if (grouped && selectedInRest !== showRest) setView({ rest: selectedInRest, flip: true }); }
  const rowRef = useRef<HTMLDivElement>(null);
  const items: (Choice | 'more' | 'back')[] = !grouped ? [...now, ...rest] : showRest ? ['back', ...rest] : [...now, 'more'];

  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || reduceMotion()) return;
    const els = [...row.children] as HTMLElement[];
    els.forEach((el, k) => el.animate(view.flip
      ? [{ opacity: 0, transform: 'translate3d(12px, 0, 0)' }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 0, transform: 'translate3d(0, 14px, 0) scale(.95)' }, { opacity: 1, transform: 'none' }],
    { duration: view.flip ? 200 : 260, delay: (view.flip ? 0 : 60) + k * 20, easing: 'cubic-bezier(.2,.85,.25,1.04)', fill: 'backwards' }));
  }, [view]);

  // On a step to the next part the row it replaces fades out where it stood instead of vanishing (wide screens).
  // The ghost drops backdrop-filter so the GPU never blurs two overlapping rows mid-camera-glide.
  useLayoutEffect(() => {
    const row = rowRef.current, born = performance.now();
    return () => {
      if (!row?.matches('.edit-layer > .chooser') || reduceMotion() || performance.now() - born < 200) return;   // (< 200 ms: StrictMode's trial unmount)
      if (getComputedStyle(row.parentElement!).opacity !== '1') return;   // the panels are only opening
      const ghost = row.cloneNode(true) as HTMLElement;
      ghost.classList.add('ghost');
      ghost.inert = true; ghost.style.pointerEvents = 'none';
      row.parentElement!.append(ghost);
      const end = () => ghost.remove();
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished.then(end, end);
    };
  }, []);

  const toggle = (on: boolean) => setView({ rest: on, flip: true });   // navigation: silent
  return (
    <div className="chooser" ref={rowRef}>
      {items.map((it) => {
        if (it === 'more') return (
          <button key="more" className="item more" onClick={() => toggle(true)} data-tip="Other ages" data-tip-body={`${rest.length} ${station === 'grip' ? 'materials' : 'forms'} from other ages`}>
            <div className="card glass"><span className="count">+{rest.length}</span></div>
            <span className="nm">Other ages</span>
          </button>
        );
        if (it === 'back') return (
          <button key="back" className="item back" onClick={() => toggle(false)} data-tip="Back" data-tip-body="Forms of this sword's own age">
            <div className="card glass">{ICONS.prev}</div>
            <span className="nm">Back</span>
          </button>
        );
        return (
          <button key={it.id} className="item" aria-pressed={it.selected} data-tip={it.name} data-tip-body={it.note} onClick={() => { if (!it.selected || (station === 'grip' && it.id === 'wire' && useConfigStore.getState().config.finish.legacyGoldWire)) { it.apply(); forgeSound(strikeFor(station, station === 'grip' ? it.id : undefined)); } }}>
            <div className="card glass">
              {it.art}
              {it.off && <span className="badge" data-tip={it.off.title} data-tip-body={it.off.body} aria-hidden="true">{ICONS.info}</span>}
            </div>
            <span className="nm">{it.name}</span>
            {it.off && <span className="sr">{`${it.off.title}. ${it.off.body}`}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ── Inspector: properties of the chosen part, on the right (Figma / Framer pattern) ──
function Inspector({ station, choices, embedded = false }: { station: StationId; choices: StationChoices; embedded?: boolean }) {
  const sel = choices.cards.find((c) => c.selected);
  const name = STATIONS.find((s) => s.id === station)?.name ?? '';
  // Reset scroll cleanly on station switch without animating layout height during the 3D camera glide.
  const pane = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (pane.current && !embedded) pane.current.scrollTop = 0;
  }, [station, embedded]);
  return (
    <aside ref={pane} className={embedded ? 'inspector embedded' : 'inspector glass pane'} aria-label={`${name} properties`}>
      <div key={station} className="insp-body">
      <div className="insp-head">
        <span className="insp-kicker">{name}</span>
        <h2>{sel?.name}</h2>
        {sel?.era && <span className="insp-era">{sel.era}</span>}
      </div>
      <p className="insp-note">{choices.note}</p>
      {sel?.anchor && <p className="insp-after">After {sel.anchorUrl ? <a href={sel.anchorUrl} target="_blank" rel="noreferrer">{sel.anchor}</a> : sel.anchor}</p>}
      {choices.rows.map((row) => (
        <section key={row.label} className="insp-group">
          <div className="insp-row"><span>{row.label}</span><b>{row.kind === 'age' ? ageName(row.value ?? 0) : row.items.find((x) => x.selected)?.name}</b></div>
          {row.kind === 'age' && row.set && <AgeSlider value={row.value ?? 0} onChange={row.set} />}
          {row.kind !== 'age' && <div className={row.kind === 'dots' ? 'insp-swatches' : row.kind === 'list' ? 'insp-seg insp-list' : 'insp-seg'}>
            {row.items.map((it) => row.kind === 'dots'
              ? <button key={it.id} className="dot" aria-label={it.name} aria-pressed={it.selected} data-tip={it.name} style={{ background: it.swatch }} onClick={() => { if (!it.selected) { it.apply(); forgeSound(strikeFor(station, useConfigStore.getState().config.finish.gripMaterial)); } }} />
              : <button key={it.id} className="seg" aria-pressed={it.selected} onClick={() => { if (!it.selected) { it.apply(); forgeSound(strikeFor(station)); } }}>{it.name}
                  {it.off && <span className="badge" data-tip={it.off.title} data-tip-body={it.off.body} aria-hidden="true">{ICONS.info}</span>}</button>)}
          </div>}
        </section>
      ))}
      </div>
    </aside>
  );
}

// ── Phones: one sheet at the bottom. Folded it is only the part's name between its two steps; dragged (or
// tapped) open it adds the part's variants and, under them, its note and every option, scrolling if they do
// not fit. Its height follows its content, and is published so the camera frames the sword in the space above it.
// One MediaQueryList per query, made once (a new one per snapshot would be wasted work on every render).
const queries = new Map<string, MediaQueryList>();
const mq = (q: string) => { let m = queries.get(q); if (!m) { m = matchMedia(q); queries.set(q, m); } return m; };
const useMedia = (q: string) => useSyncExternalStore(
  (cb) => { const m = mq(q); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
  () => mq(q).matches, () => false);
// Phones edit in the sheet, upright (≤ 700 px wide) or on their side (≤ 500 px tall, docked right; see forge.css).
const usePhone = () => useMedia('(max-width: 700px), (max-height: 500px) and (orientation: landscape)');
const useNarrow = () => useMedia('(max-width: 1179px)');

function PhoneSheet({ station, choices, onStep, opens }: { station: StationId; choices: StationChoices; onStep: (d: number) => void; opens: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null), topRef = useRef<HTMLDivElement>(null), moreInnerRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; id: number } | null>(null);
  const setSheetPx = useConfigStore((s) => s.setSheetPx);
  // Compute the settled target height synchronously when opening/closing or switching parts so the 3D camera
  // starts gliding in the same frame as the sheet, instead of waiting for the CSS transition + debounce.
  useLayoutEffect(() => {
    const el = ref.current, top = topRef.current, inner = moreInnerRef.current;
    if (!el || !top) return;
    const folded = Math.round(top.offsetHeight);
    if (!open || !inner) {
      setSheetPx(folded);
      return;
    }
    const maxH = Math.min(Math.round((el.parentElement?.clientHeight ?? innerHeight) * 0.66), 560);
    setSheetPx(Math.min(maxH, Math.round(folded + inner.scrollHeight)));
  }, [open, station, setSheetPx]);
  // Keep ResizeObserver for viewport resizes / orientation changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => setSheetPx(Math.round(el.offsetHeight)), 180); });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(t); };
  }, [setSheetPx]);
  const i = STATIONS.findIndex((s) => s.id === station);
  const prev = STATIONS[(i + STATIONS.length - 1) % STATIONS.length], next = STATIONS[(i + 1) % STATIONS.length];
  // Drag the top of the sheet: up opens, down closes, horizontal swipe steps prev/next part, tap toggles.
  const onStepBtn = (e: React.SyntheticEvent) => e.target instanceof Element && !!e.target.closest('.step');
  // A drag that ends with no click (a finger moved far) must not swallow the next tap: each press starts clean.
  const down = (e: React.PointerEvent) => { if (onStepBtn(e)) return; dragged.current = false; drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); };
  // A drag sets the state from its direction and swallows the click that follows; a plain tap, a key or a
  // screen reader's activation all arrive as the click, which toggles.
  const dragged = useRef(false);
  const up = (e: React.PointerEvent) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      dragged.current = true;
      onStep(dx < 0 ? 1 : -1);
      return;
    }
    dragged.current = Math.abs(dy) >= 8;
    if (dragged.current) setOpen(dy < 0);
  };
  const click = (e: React.MouseEvent) => { if (onStepBtn(e)) return; if (dragged.current) { dragged.current = false; return; } setOpen(!open); };
  // Folding hides the options under `inert`: focus inside them moves to the handle instead of dropping to the page.
  useEffect(() => {
    const el = ref.current, a = document.activeElement;
    if (open || !el || !a || !el.querySelector('.ps-more')?.contains(a)) return;
    autoFocusing = true; el.querySelector<HTMLElement>('.ps-handle')?.focus({ preventScroll: true }); autoFocusing = false;
  }, [open]);
  // The handle is the keyboard and screen-reader control; the name beside it is a larger target for a finger.
  return (
    <div className="psheet glass pane" ref={ref} data-open={open}>
      <div className="ps-top" ref={topRef} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onClick={click}>
        <button className="ps-handle" aria-expanded={open} aria-controls="forge-sheet-more" aria-label={open ? 'Hide the options' : 'Show the options'}>
          <i className="grab" />
        </button>
        <div className="ps-head">
          <button className="step" onClick={() => onStep(-1)} aria-label={`Previous part: ${prev.name}`}>{ICONS.prev}<span>{prev.name}</span></button>
          <b>{STATIONS[i].name}</b>
          <button className="step" onClick={() => onStep(1)} aria-label={`Next part: ${next.name}`}><span>{next.name}</span>{ICONS.next}</button>
        </div>
      </div>
      <div className="ps-more" id="forge-sheet-more" inert={!open}>
        <div ref={moreInnerRef}>
          <Chooser key={`${station}-${opens}`} station={station} choices={choices} />
          <div className="ps-scroll"><Inspector station={station} choices={choices} embedded /></div>
        </div>
      </div>
    </div>
  );
}

// ── Form switcher: the subtitle under the sword's name. Arrows step through the type's Forms; the name
// opens the list. "Your variant" shows once any part has been changed from the Form.
function FormSwitcher() {
  const config = useConfigStore((s) => s.config);
  const setForm = useConfigStore((s) => s.setForm);
  const open = useConfigStore((s) => s.formsOpen);
  const setOpen = useConfigStore((s) => s.setFormsOpen);
  const ref = useRef<HTMLDivElement>(null), nameRef = useRef<HTMLButtonElement>(null), listRef = useRef<HTMLDivElement>(null);
  const forms = formsOf(config), form = currentForm(config);
  // Focus goes back to the name without its tooltip, which would repeat the list folding away under it.
  const close = useCallback(() => {
    setOpen(false);
    autoFocusing = true;
    nameRef.current?.focus({ preventScroll: true });
    autoFocusing = false;
  }, [setOpen]);
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    // While the list is open it owns the keyboard: ↑/↓ move, Esc closes; nothing reaches the forge's shortcuts.
    const keys = (e: KeyboardEvent) => {
      const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      } else if (['ArrowLeft', 'ArrowRight', 'h', 'H'].includes(e.key)) e.stopPropagation();
    };
    addEventListener('pointerdown', away); addEventListener('keydown', keys, true);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', keys, true); };
  }, [open, setOpen, close]);
  if (!form) return null;
  const i = forms.indexOf(form);
  const altered = !matchesForm(config, form);
  const pick = (id: string, fromList: boolean) => {
    if (id !== form.id || altered) { setForm(id); forgeSound(); }
    if (fromList) close();
  };
  const step = (d: number) => pick(forms[(i + d + forms.length) % forms.length].id, false);
  return (
    <div className="formsw" ref={ref}>
      {forms.length > 1 && <button className="fs-step" aria-label="Previous form" onClick={() => step(-1)}>{ICONS.prev}</button>}
      <button ref={nameRef} className="fs-name" aria-expanded={open} aria-controls="forge-forms" onClick={() => setOpen(!open)}
        data-tip={form.name} data-tip-body={`${form.note} ${form.anchor}.`}>
        <span>{form.name}</span><span className="fs-era">{form.era}</span>{altered && <span className="fs-alt">your variant</span>}
      </button>
      {forms.length > 1 && <button className="fs-step" aria-label="Next form" onClick={() => step(1)}>{ICONS.next}</button>}
      {/* Always mounted, so it can unfold from the name and fold back into it; inert while closed. */}
      <div id="forge-forms" ref={listRef} className="fs-list glass pane" role="group" aria-label="Forms" data-open={open} inert={!open}>
          {forms.map((f, n) => (
            <button key={f.id} aria-current={f.id === form.id} onPointerEnter={() => prefetchForm(config, f.id)} onFocus={() => prefetchForm(config, f.id)} onClick={() => pick(f.id, true)} style={{ '--i': n } as React.CSSProperties}>
              <b>{f.name}</b><span className="fs-era">{f.era}</span>
              <span className="fs-note">{f.note}</span>
              <span className="fs-anchor">{f.anchor}</span>
            </button>
          ))}
      </div>
    </div>
  );
}

// ── Phones: the overview's actions (back to default, sound, screenshot) folded into one menu button.
// The menu unfolds from the button, like the Form list; Esc or a tap outside closes it.
function MoreMenu({ muted }: { muted: boolean }) {
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const resetSword = useConfigStore((s) => s.resetSword);
  const atDefault = useMemo(() => isAtDefault(config, bladeName), [config, bladeName]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null), btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus({ preventScroll: true }); } };
    addEventListener('pointerdown', away); addEventListener('keydown', keys, true);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', keys, true); };
  }, [open]);
  const act = (fn: () => void) => () => { fn(); setOpen(false); };
  return (
    <div className="more phone-only" ref={ref} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <button ref={btn} className="btn icon" aria-label="More actions" aria-controls="forge-more" aria-expanded={open} data-claim-return onClick={() => { if (!open) preloadClaim(); setOpen(!open); }}>{ICONS.more}</button>
      <div id="forge-more" className="more-list glass pane" data-open={open} inert={!open}>
        <button aria-disabled={atDefault} onClick={act(() => { if (!atDefault) { resetSword(); forgeSound(); } })}>{ICONS.reset}<span>Back to default</span></button>
        <button onClick={act(() => audioState.toggle())}>{muted ? ICONS.muted : ICONS.sound}<span>{muted ? 'Sound off' : 'Sound on'}</span></button>
        <button onClick={() => openClaim(() => setOpen(false))}>{ICONS.claim}<span>Keep this sword</span></button>
      </div>
    </div>
  );
}

// ── Back to default: the type as it first opens, and the camera back to its first view.
// Disabled (with a tooltip saying why) until something has been changed.
function ResetButton() {
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const resetSword = useConfigStore((s) => s.resetSword);
  const atDefault = useMemo(() => isAtDefault(config, bladeName), [config, bladeName]);
  return (
    <button className="btn icon" aria-label="Back to default" aria-disabled={atDefault} data-tip="Back to default" data-tip-body={atDefault ? 'Nothing to reset: this sword is as it first opens' : 'Undo every change to this sword and return to the first view'}
      onClick={() => { if (!atDefault) { resetSword(); forgeSound(); } }}>{ICONS.reset}</button>
  );
}

// ── Nav: previous · part · next (pips jump directly to any station) ──
function Nav({ station, onStep, onOpen }: { station: StationId | null; onStep: (d: number) => void; onOpen: (id: StationId) => void }) {
  const i = station ? STATIONS.findIndex((s) => s.id === station) : 0;
  const prev = STATIONS[(i + STATIONS.length - 1) % STATIONS.length], next = STATIONS[(i + 1) % STATIONS.length];
  return (
    <div className="nav" inert={!station}>
      <div className="navbar glass">
        <button className="step" onClick={() => onStep(-1)} aria-label={`Previous part: ${prev.name}`}>{ICONS.prev}<span>{prev.name}</span></button>
        <div className="cur">
          <b>{station ? STATIONS[i].name : ''}</b>
          <div className="pips" role="group" aria-label="Jump to part">
            {STATIONS.map((s, k) => (
              <button key={s.id} type="button" className={k === i ? 'on' : ''} aria-label={s.name} aria-current={k === i ? 'step' : undefined} data-tip={s.name} onClick={() => onOpen(s.id)} />
            ))}
          </div>
        </div>
        <button className="step" onClick={() => onStep(1)} aria-label={`Next part: ${next.name}`}><span>{next.name}</span>{ICONS.next}</button>
      </div>
    </div>
  );
}

export function ForgeUI() {
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const station = useConfigStore((s) => s.station);
  const reading = useConfigStore((s) => s.reading);
  const claiming = useConfigStore((s) => s.claiming);
  const setStation = useConfigStore((s) => s.setStation);
  const setReading = useConfigStore((s) => s.setReading);
  const setArchetype = useConfigStore((s) => s.setArchetype);
  // The last station stays rendered while the edit panels fade out after Done.
  const [last, setLast] = useState<StationId | null>(station);
  if (station && station !== last) setLast(station);
  // Each fresh open (from the overview) remounts the panels, so they enter anew.
  const [prevStation, setPrevStation] = useState(station);
  const [opens, setOpens] = useState(0);
  if (station !== prevStation) { if (station && !prevStation) setOpens((n) => n + 1); setPrevStation(station); }
  const shown = station ?? last;
  const choices = useStationChoices(shown);
  const [muted, setMuted] = useState(audioState.muted);
  useEffect(() => { const off = audioState.subscribe(setMuted); return () => { off(); }; }, []);

  const open = (id: StationId | null) => setStation(id);   // moving between parts is silent
  const step = (d: number) => {
    const i = station ? STATIONS.findIndex((s) => s.id === station) : -1;
    open(STATIONS[(i + d + STATIONS.length) % STATIONS.length].id);
  };

  // Pointer position for the hotspot reveal; wheel zoom hides the rings for a moment.
  useEffect(() => {
    // Mouse: rings follow the pointer. Touch/pen: a tap on the scene without a drag shows them for a few seconds
    // (a tap on a card, a button or a panel is about that control, not the sword).
    let tap: { x: number; y: number } | null = null;
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { interaction.pointerX = e.clientX; interaction.pointerY = e.clientY; } };
    const onControl = (t: EventTarget | null) => t instanceof Element && !!t.closest('.forge button, .forge .glass, .forge a');
    const down = (e: PointerEvent) => { if (e.pointerType === 'mouse') move(e); else tap = onControl(e.target) ? null : { x: e.clientX, y: e.clientY }; };
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || !tap) return;
      if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) interaction.touchUntil = performance.now() + 4000;
      tap = null;
    };
    const leave = (e: PointerEvent) => { if (e.pointerType === 'mouse') { interaction.pointerX = -1e4; interaction.pointerY = -1e4; } };
    const wheel = () => { interaction.zoomUntil = performance.now() + 500; };
    addEventListener('pointermove', move); addEventListener('pointerdown', down); addEventListener('pointerup', up); document.addEventListener('pointerleave', leave); addEventListener('wheel', wheel, { passive: true });
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerdown', down); removeEventListener('pointerup', up); document.removeEventListener('pointerleave', leave); removeEventListener('wheel', wheel); };
  }, []);

  // When a group goes inert under the keyboard focus, move focus to where the work continues.
  useEffect(() => {
    const a = document.activeElement;
    if (a && a !== document.body && !a.closest('[inert]')) return;
    // On phones the variants wait in the folded sheet, so focus goes to the sheet's handle.
    const q = (s: string) => document.querySelector<HTMLElement>(s);
    const el = station ? q('.forge .ps-handle') ?? q('.forge .chooser .item[aria-pressed="true"]') ?? q('.forge .chooser .item')
      : reading ? null : q('.forge .tcard[aria-pressed="true"]');
    // Moving focus for the user shouldn't pop a tooltip (the inspector already says the same).
    if (el) { autoFocusing = true; el.focus({ preventScroll: true }); autoFocusing = false; }
  }, [station, reading]);

  // Keyboard: ←/→ parts, ↑/↓ variants, Esc back, H History & use (no modifiers, no auto-repeat bursts)
  const live = useRef({ station, reading, claiming, choices, step, open, setReading });
  useLayoutEffect(() => { live.current = { station, reading, claiming, choices, step, open, setReading }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest('input, textarea, [role="slider"]')) return;
      const L = live.current;
      if (L.claiming) return;
      if (e.key === 'Escape') { if (L.reading) L.setReading(false); else L.open(null); return; }
      if (e.repeat) return;
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !L.reading) L.step(e.key === 'ArrowRight' ? 1 : -1);
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && L.station && L.choices) {
        const list = L.choices.cards, i = list.findIndex((c) => c.selected), n = list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length];
        e.preventDefault(); if (n && !n.selected) { n.apply(); forgeSound(strikeFor(L.station, L.station === 'grip' ? n.id : undefined)); }
      } else if (e.key.toLowerCase() === 'h') L.setReading(!L.reading);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // Warm the active sword's part card pictures in idle so opening any station shows artwork immediately.
  useEffect(() => {
    const urls = archetypePartArtUrls(config);
    if ('requestIdleCallback' in window) {
      const id = requestIdleCallback(() => prefetchImages(urls), { timeout: 1200 });
      return () => cancelIdleCallback(id);
    }
    const t = setTimeout(() => prefetchImages(urls), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.archetype, config.form]);

  const phone = usePhone(), narrow = useNarrow();
  const preset = SWORD_TYPES[config.archetype];
  const customTitle = sanitizeBladeName(bladeName);
  const mode = `forge${station ? ' focus' : ''}${reading ? ' reading' : ''}${claiming ? ' claiming' : ''}`;
  const overviewOff = !!station || reading || claiming;

  return (
    <div className={mode} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', '--grain': `url(${BASE}textures/glass-grain.webp)` } as CSSProperties}>
      <div style={{ pointerEvents: 'auto' }}>
        <header className="title fade hide-focus hide-reading hide-claiming" inert={overviewOff}>
          <h1>{customTitle || preset.name}</h1>
          <FormSwitcher />
        </header>
        <div inert={overviewOff}><Hotspots hidden={overviewOff} onOpen={open} /></div>

        <div className="edit-layer" inert={!station}>
          {shown && choices && (phone
            ? <PhoneSheet key={`${config.archetype}-${opens}`} station={shown} choices={choices} onStep={step} opens={opens} />
            : <>
              <Chooser key={`${shown}-${config.archetype}-${opens}`} station={shown} choices={choices} />
              <Inspector key={`i-${opens}`} station={shown} choices={choices} />
            </>
          )}
        </div>
        {!phone && <Nav station={station} onStep={step} onOpen={open} />}

        <div className="arch fade hide-focus hide-reading hide-claiming" inert={overviewOff}>
          {SWORD_TYPE_ORDER.map((k) => (
            <button key={k} className="tcard glass" aria-pressed={config.archetype === k} aria-label={SWORD_TYPES[k].name}
              data-tip={SWORD_TYPES[k].name} data-tip-body={`${ARCHETYPE_ERA[k]} · ${SWORD_TYPES[k].description}`}
              onPointerEnter={() => prefetchArchetype(k)} onFocus={() => prefetchArchetype(k)}
              onClick={() => { if (k !== config.archetype) setArchetype(k); typeSound(k); }}>
              <img src={`${BASE}type-cards/${k}.webp`} alt="" />
              <span className="plate">{SHORT_NAMES[k]}</span>
            </button>
          ))}
        </div>
        <div className="corner-l fade hide-focus hide-claiming" inert={!!station || claiming || (reading && narrow)}>
          <button className="btn history" aria-label={reading ? 'Close' : 'History & use'} onClick={() => setReading(!reading)} data-tip={reading ? 'Close' : 'History & use'} data-tip-body={reading ? 'Back to the forge (Esc)' : 'Where this sword comes from, how it was fought and how it handles (H)'}>
            {ICONS.scroll}<span>{reading ? 'Close' : 'History & use'}</span>
          </button>
        </div>
        <div className="corner-r fade hide-focus hide-reading hide-claiming" inert={overviewOff}>
          <span className="wide-only"><ResetButton /></span>
          <button className="btn icon wide-only" aria-label={muted ? 'Unmute' : 'Mute'} data-tip={muted ? 'Sound off' : 'Sound on'} data-tip-body="Forge ambience, music and the clang of the anvil" onClick={() => audioState.toggle()}>{muted ? ICONS.muted : ICONS.sound}</button>
          <button className="btn primary wide-only" aria-label="Keep this sword" data-claim-return data-tip="Keep this sword" data-tip-body="Three keepsakes of this sword: a close study, a wallpaper and its Armory Card" onPointerEnter={preloadClaim} onFocus={preloadClaim} onClick={() => openClaim()}>{ICONS.claim}<span>Keep this sword</span></button>
          <MoreMenu muted={muted} />
        </div>
        <div className="corner-r focus-only" inert={!station}>
          <ResetButton />
          <button className="btn primary" onClick={() => open(null)} data-tip="Done" data-tip-body="Back to the whole sword (Esc)">Done</button>
        </div>
        <HistoricalScroll />
        {claiming && ClaimModal && <ClaimModal />}
        <Notice />
        <Tooltip mode={mode} />
      </div>
    </div>
  );
}
