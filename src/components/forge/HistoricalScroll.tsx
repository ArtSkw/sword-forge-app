import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { useConfigStore, type SwordConfig } from '../../store/configStore';
import { SWORD_TYPES } from '../../presets/swordTypes';
import { ACCOUNT, ageLabel, DYES, FITTINGS, GRIPS, GUARDS, MESSER_CAPS, POMMELS, STEELS } from '../../presets/forge';
import { currentForm, currentProfile, gripAsMade } from '../../lib/forms';
import { swordPhysics } from '../../lib/physics';
import { playScroll } from '../../lib/audio';
import { sanitizeBladeName } from '../../lib/shareUrl';
import { partWords } from './choices';

const UNROLL_MS = 650;
const ROLL_MS = 340;
// Closing: the sheet rolls up and, before it is done, the rolled scroll lifts away, so the rollers
// are gone by the time the overview (title, sword types) fades back in.
const LIFT_AT = 0.45, LIFT_MS = 200;
const easeOut = (k: number) => 1 - (1 - k) ** 4;
const easeIn = (k: number) => k ** 2.4;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Painted rollers, vellum and deckled edges (see .scroll in forge.css), served from public/scroll.
const BASE = import.meta.env.BASE_URL;
const SCROLL_ART = {
  '--roller': `url(${BASE}scroll/roller.webp)`, '--paper': `url(${BASE}scroll/parchment.webp)`,
  '--edge-l': `url(${BASE}scroll/edge-l.svg)`, '--edge-r': `url(${BASE}scroll/edge-r.svg)`,
} as CSSProperties;

const nameOf = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id;
const noteOf = (list: { id: string; note: string }[], id: string) => list.find((x) => x.id === id)?.note ?? '';

function ScrollContent({ config, bladeName, onClose }: { config: SwordConfig; bladeName: string; onClose: () => void }) {
  const content = useMemo(() => {
    const acc = ACCOUNT[config.archetype], preset = SWORD_TYPES[config.archetype];
    const pattern = currentProfile(config), form = currentForm(config);
    const ph = swordPhysics(config);
    const feel = ph.balanceCm < 11 ? 'lively in the hand, quick to recover after a blow' : ph.balanceCm < 15 ? 'well balanced, neither sluggish nor flighty' : pattern?.id === 'xva' ? 'blade-heavy, with its weight far forward' : 'blade-heavy, made for strong cuts';
    const asMade = !!form && gripAsMade(config, form), { gripMaterial, gripColor } = config.finish;
    // Wire and bare wood show no dye, except the wood a Form colours itself.
    const dye = gripMaterial === 'leather' || gripMaterial === 'cord' || asMade ? DYES.find((d) => d.color && d.color === gripColor.toLowerCase()) : undefined;
    const gripNote = typeof form?.gripNote === 'string' ? form.gripNote : form?.gripNote?.[asMade ? 0 : 1];
    return { acc, preset, pattern, form, ph, feel, dye, gripNote };
  }, [config]);

  const { acc, pattern, form, ph, feel, dye, gripNote } = content;
  const guard = partWords(config, 'guard', config.guard.style), pommel = partWords(config, 'pommel', config.pommel.style), grip = partWords(config, 'grip', config.finish.gripMaterial);
  const cap = config.grip.hilt === 'messer' ? MESSER_CAPS.find((c) => c.id === (config.grip.cap ?? 'beak')) : undefined;   // a knife hilt has a cap instead of a pommel
  const custom = sanitizeBladeName(bladeName);

  return (
    <>
      <button className="close seal" aria-label="Close" data-tip="Close" data-tip-body="Back to the forge (Esc)" onClick={onClose}>
        <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={2} />
      </button>
      <h2>{custom || acc.title}</h2>
      <div className="era">{custom ? `${acc.title} · ` : ''}{form ? `${form.name} · ${form.era}` : content.preset.description}</div>
      <div className="orn"><i /></div>
      <p className="lead">{acc.lead}</p>
      {form && <><h3>This form</h3><p>{form.story}{gripNote && ` ${gripNote}`}</p>
        <p className="after">{form.anchorUrl ? <a href={form.anchorUrl} target="_blank" rel="noreferrer">{form.anchor}</a> : form.anchor}</p></>}
      {pattern && <><h3>This blade · {pattern.name}</h3><p>{pattern.story}</p></>}
      <h3>In the hand</h3>
      <p>This sword weighs about {ph.massKg.toFixed(2)}&nbsp;kg, with {ph.bladeCm}&nbsp;cm of blade. Its point of balance lies some {Math.round(ph.balanceCm)}&nbsp;cm in front of the guard. It feels {feel}.</p>
      <h3>How it was fought</h3>
      <p>{acc.fighting}</p>
      <h3>Its fittings</h3>
      <dl>
        <dt>Guard</dt><dd>{guard?.name ?? nameOf(GUARDS, config.guard.style)}. {guard?.note ?? noteOf(GUARDS, config.guard.style)}</dd>
        <dt>Grip</dt><dd>{grip?.name ?? nameOf(GRIPS, config.finish.gripMaterial)}{dye && !grip?.name ? `, dyed ${dye.name.toLowerCase()}` : ''}. {grip?.note ?? noteOf(GRIPS, config.finish.gripMaterial)}</dd>
        <dt>{cap ? 'Cap' : 'Pommel'}</dt><dd>{cap?.name ?? pommel?.name ?? nameOf(POMMELS, config.pommel.style)}. {cap?.note ?? pommel?.note ?? noteOf(POMMELS, config.pommel.style)}</dd>
        <dt>Steel</dt><dd>{nameOf(STEELS, config.finish.steelFinish)}, {nameOf(FITTINGS, config.finish.hardwareTone).toLowerCase()} fittings, {ageLabel(config.finish.age).stop.name.toLowerCase()}. {noteOf(STEELS, config.finish.steelFinish)}</dd>
      </dl>
      <div className="foot">Weight and balance are estimates, reckoned from this sword’s model.</div>
    </>
  );
}

export function HistoricalScroll() {
  const reading = useConfigStore((s) => s.reading);
  const setReading = useConfigStore((s) => s.setReading);
  // Only subscribe to sword changes while the scroll is actually open, so editing or scrubbing age
  // never re-renders the hidden scroll or recomputes swordPhysics in the background.
  const liveConfig = useConfigStore((s) => (s.reading ? s.config : null));
  const liveBladeName = useConfigStore((s) => (s.reading ? s.bladeName : null));
  const [shown, setShown] = useState<{ config: SwordConfig; bladeName: string } | null>(null);
  if (liveConfig && (shown?.config !== liveConfig || shown?.bladeName !== liveBladeName)) {
    setShown({ config: liveConfig, bladeName: liveBladeName ?? '' });
  }

  const scrollRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const rodRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  // 0 = rolled up, 1 = open. Uses a counter-translated overflow clip (clip shifts up, inner sheet
  // shifts down by the same pixels, lower rod tracks clip, backdrop shadow scales in Y): pure GPU
  // compositor transforms with zero per-frame clip-path repaint or drop-shadow re-blur.
  const progress = useRef(0);
  const stopTween = useRef<(() => void) | null>(null);
  useEffect(() => () => stopTween.current?.(), []);

  useLayoutEffect(() => {
    const sc = scrollRef.current, clip = clipRef.current, sheet = sheetRef.current, rod = rodRef.current, shadow = shadowRef.current;
    if (!sc || !clip || !sheet || !rod || !shadow) return;
    if (reading === opened.current) return;
    opened.current = reading;
    stopTween.current?.();
    sc.getAnimations().forEach((a) => a.cancel());
    if (reading) {
      sc.classList.add('open');
      sheet.scrollTop = 0;
      sheet.querySelector<HTMLButtonElement>('.close')?.focus({ preventScroll: true });
    }
    const h = sheet.offsetHeight, from = progress.current, to = reading ? 1 : 0;
    const ms = reduceMotion() ? 1 : (reading ? UNROLL_MS : ROLL_MS) * Math.max(0.3, Math.abs(to - from));
    const ease = reading ? easeOut : easeIn;
    const setMotion = (moving: boolean) => {
      const wc = moving ? 'transform' : '';
      clip.style.willChange = wc;
      sheet.style.willChange = wc;
      rod.style.willChange = wc;
      shadow.style.willChange = wc;
    };
    const apply = (p: number) => {
      progress.current = p;
      const offset = (1 - p) * h;
      if (p >= 1) {
        clip.style.transform = '';
        sheet.style.transform = '';
        rod.style.transform = '';
        shadow.style.transform = '';
      } else {
        clip.style.transform = `translate3d(0, ${-offset}px, 0)`;
        sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
        rod.style.transform = `translate3d(0, ${-offset}px, 0)`;
        shadow.style.transform = `scaleY(${p})`;
      }
    };
    setMotion(true);
    apply(from);
    const t0 = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      apply(from + (to - from) * ease(k));
      if (k < 1) {
        raf = requestAnimationFrame(frame);
      } else {
        setMotion(false);
      }
    };
    raf = requestAnimationFrame(frame);
    stopTween.current = () => { cancelAnimationFrame(raf); setMotion(false); };
    if (!reading) {
      sc.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate3d(0, -14px, 0)' }], { duration: reduceMotion() ? 1 : LIFT_MS, delay: ms * LIFT_AT, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' })
        .onfinish = () => { if (!opened.current) sc.classList.remove('open'); };
    }
    playScroll(reading);
  }, [reading]);

  return (
    <>
      <div className="scroll-veil" aria-hidden="true" onClick={() => setReading(false)} />
      <div className="scroll" ref={scrollRef} inert={!reading} style={SCROLL_ART}>
        <div className="scroll-shadow" ref={shadowRef} aria-hidden="true" />
        <div className="rod" />
        <div className="sheet-clip" ref={clipRef}>
          <div className="sheet" ref={sheetRef} role="dialog" aria-label="History & use">
            {shown && <ScrollContent config={shown.config} bladeName={shown.bladeName} onClose={() => setReading(false)} />}
          </div>
        </div>
        <div className="rod" ref={rodRef} />
      </div>
    </>
  );
}
