import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Archive02Icon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Download01Icon,
  Link01Icon,
  Tick01Icon,
} from '@hugeicons/core-free-icons';
import { useConfigStore } from '../../store/configStore';
import { SWORD_TYPES } from '../../presets/swordTypes';
import { currentForm } from '../../lib/forms';
import { swordPhysics } from '../../lib/physics';
import { smithVerdict } from '../../lib/verdict';
import { encodeSwordUrl, sanitizeBladeName } from '../../lib/shareUrl';
import { playStrike } from '../../lib/audio';
import {
  KEEPSAKES,
  triggerDownload,
  type KeepsakeId,
  type RenderProgress,
} from '../../lib/keepsakeMeta';

type Phase = 'choose' | 'forging' | 'done';

type FinishedResult = {
  kind: KeepsakeId | 'pack';
  label: string;
  blob: Blob;
  filename: string;
  previewUrl: string;
  dimensions?: string;
};

/** Minimalist golden composition icon showing each keepsake's aspect ratio & framing. */
function KeepsakeGlyph({ id }: { id: KeepsakeId }) {
  if (id === 'edge') {
    return (
      <svg viewBox="0 0 48 30" className="ck-glyph" aria-hidden="true">
        <rect x="1.5" y="1.5" width="45" height="27" rx="2.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <path d="M9 24 L39 7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M13 21.5 L35 9" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1" />
        <path d="M11 16 L18 25" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="38" cy="21" r="2.2" fill="currentColor" fillOpacity="0.35" />
      </svg>
    );
  }
  if (id === 'hilt') {
    return (
      <svg viewBox="0 0 48 30" className="ck-glyph" aria-hidden="true">
        <rect x="1.5" y="1.5" width="45" height="27" rx="2.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <path d="M14 23 L26 11" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M17 9 L31 23" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="11.5" cy="25.5" r="2.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <circle cx="35" cy="9" r="3" fill="currentColor" fillOpacity="0.22" />
      </svg>
    );
  }
  if (id === 'forge') {
    return (
      <svg viewBox="0 0 48 30" className="ck-glyph" aria-hidden="true">
        <rect x="1.5" y="1.5" width="45" height="27" rx="2.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <path d="M10 23 L38 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M13 17 L18 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="6" y1="24" x2="14" y2="24" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
      </svg>
    );
  }
  if (id === 'phone') {
    return (
      <svg viewBox="0 0 24 36" className="ck-glyph tall" aria-hidden="true">
        <rect x="2" y="1.5" width="20" height="33" rx="3" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
        <line x1="8" y1="7" x2="16" y2="7" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M10 30 L14.5 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M7.5 24.5 L14.5 26" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 30 36" className="ck-glyph card" aria-hidden="true">
      <rect x="1.5" y="1.5" width="27" height="33" rx="2.5" fill="none" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.2" />
      <path d="M6 21 L20 10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="22" cy="9.5" r="3.6" fill="none" stroke="currentColor" strokeOpacity="0.7" strokeWidth="1.1" />
      <line x1="5" y1="25.5" x2="25" y2="25.5" stroke="currentColor" strokeOpacity="0.4" strokeWidth="1" />
      <line x1="6" y1="29" x2="20" y2="29" stroke="currentColor" strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="6" y1="31.5" x2="24" y2="31.5" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

export function ClaimModal() {
  const claiming = useConfigStore((s) => s.claiming);
  if (!claiming) return null;
  return <ClaimDialog />;
}

function ClaimDialog() {
  const setClaiming = useConfigStore((s) => s.setClaiming);
  const config = useConfigStore((s) => s.config);
  const bladeName = useConfigStore((s) => s.bladeName);
  const setBladeName = useConfigStore((s) => s.setBladeName);

  const [selected, setSelected] = useState<KeepsakeId>('edge');
  const [showTitle, setShowTitle] = useState(true);
  const [phase, setPhase] = useState<Phase>('choose');
  const [progress, setProgress] = useState<RenderProgress>({ progress: 0, stage: 'Heating the hearth…' });
  const [result, setResult] = useState<FinishedResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultUrlRef = useRef<string | null>(null);

  const form = currentForm(config);
  const preset = SWORD_TYPES[config.archetype];
  const fallbackName = form?.name ?? preset.name;
  const verdict = useMemo(() => smithVerdict(config), [config]);
  const ph = useMemo(() => swordPhysics(config), [config]);

  const clearResult = useCallback(() => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
  }, []);

  const handleClose = useCallback(() => {
    if (phase === 'forging') {
      abortRef.current?.abort();
      abortRef.current = null;
      setPhase('choose');
      return;
    }
    setClaiming(false);
  }, [phase, setClaiming]);

  useEffect(() => {
    const id = requestAnimationFrame(() => closeBtnRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose();
      }
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, [handleClose]);

  const paintLivePreview = useCallback((src?: HTMLCanvasElement) => {
    const dst = liveCanvasRef.current;
    if (!src || !dst) return;
    if (dst.width !== src.width || dst.height !== src.height) {
      dst.width = src.width;
      dst.height = src.height;
    }
    const ctx = dst.getContext('2d');
    if (ctx) {
      ctx.globalAlpha = 1;
      ctx.drawImage(src, 0, 0);
    }
  }, []);

  const startSingle = async () => {
    clearResult();
    setError(null);
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase('forging');
    setProgress({ progress: 0.02, stage: 'Framing the steel…' });
    const meta = KEEPSAKES.find((k) => k.id === selected)!;

    try {
      const { renderKeepsake } = await import('../../lib/keepsakeRenderer');
      const rendered = await renderKeepsake(selected, {
        config,
        bladeName,
        showTitle,
        signal: ac.signal,
        onProgress: (p) => {
          setProgress(p);
          paintLivePreview(p.previewCanvas);
        },
      });
      resultUrlRef.current = rendered.previewUrl;
      setResult({
        kind: selected,
        label: meta.name,
        blob: rendered.blob,
        filename: rendered.filename,
        previewUrl: rendered.previewUrl,
        dimensions: `${rendered.width} × ${rendered.height}`,
      });
      setPhase('done');
      playStrike('steel');
      triggerDownload(rendered.blob, rendered.filename);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setPhase('choose');
      } else {
        setError('Could not finish rendering this keepsake. Please try again.');
        setPhase('choose');
      }
    } finally {
      abortRef.current = null;
    }
  };

  const startPack = async () => {
    clearResult();
    setError(null);
    const ac = new AbortController();
    abortRef.current = ac;
    setPhase('forging');
    setProgress({ progress: 0.01, stage: 'Preparing all 5 keepsakes…' });

    try {
      const { renderFullPack } = await import('../../lib/keepsakeRenderer');
      const pack = await renderFullPack({
        config,
        bladeName,
        showTitle,
        signal: ac.signal,
        onProgress: (p) => {
          setProgress(p);
          paintLivePreview(p.previewCanvas);
        },
      });
      resultUrlRef.current = pack.previewUrl;
      setResult({
        kind: 'pack',
        label: 'Full Keepsake Pack (5 files)',
        blob: pack.blob,
        filename: pack.filename,
        previewUrl: pack.previewUrl,
        dimensions: '4K Macros · Full Forge · Phone · Armory Card',
      });
      setPhase('done');
      playStrike('reforge');
      triggerDownload(pack.blob, pack.filename);
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') {
        setPhase('choose');
      } else {
        setError('Could not finish packing all keepsakes. Try forging one shot at a time.');
        setPhase('choose');
      }
    } finally {
      abortRef.current = null;
    }
  };

  const handleCopyLink = async () => {
    const url = encodeSwordUrl(config, bladeName);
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
      document.body.removeChild(ta);
    }
    playStrike('soft');
    setCopied(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopied(false), 2400);
  };

  const pct = Math.min(100, Math.max(0, Math.round(progress.progress * 100)));
  const titleShown = sanitizeBladeName(bladeName) || fallbackName;

  return (
    <div
      className="claim-veil"
      onClick={(e) => {
        if (e.target === e.currentTarget && phase !== 'forging') handleClose();
      }}
    >
      <div className="claim glass pane" role="dialog" aria-modal="true" aria-label="Claim your sword">
        <div className="claim-head">
          <div>
            <span className="insp-kicker">KEEPSAKES</span>
            <h2>Claim Your Sword</h2>
          </div>
          <button
            ref={closeBtnRef}
            className="claim-close"
            aria-label={phase === 'forging' ? 'Cancel forging' : 'Close'}
            onClick={handleClose}
          >
            <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={1.7} />
          </button>
        </div>

        {phase === 'choose' && (
          <div className="claim-body">
            {/* Naming + inscription toggle */}
            <div className="claim-name-row">
              <label className="claim-field">
                <span>Name your blade</span>
                <input
                  type="text"
                  maxLength={40}
                  value={bladeName}
                  placeholder={fallbackName}
                  onChange={(e) => setBladeName(e.target.value)}
                />
              </label>
              {selected !== 'card' && (
                <button
                  type="button"
                  className="seg claim-toggle"
                  aria-pressed={showTitle}
                  onClick={() => setShowTitle((v) => !v)}
                  data-tip="Title on wallpaper"
                  data-tip-body={showTitle ? 'Inscribes the sword’s name softly in the corner' : 'Clean wallpaper with no text'}
                >
                  {showTitle ? 'Title: On' : 'Title: Clean'}
                </button>
              )}
            </div>

            {/* Smith's appraisal preview ribbon */}
            <div className="claim-verdict">
              <span className="cv-stamp">{verdict.stamp}</span>
              <span className="cv-stats">
                {ph.massKg.toFixed(2)} kg · {ph.bladeCm} cm · PoB {Math.round(ph.balanceCm)} cm
              </span>
            </div>

            {/* Keepsake grid */}
            <div className="claim-grid" role="radiogroup" aria-label="Choose a keepsake">
              {KEEPSAKES.map((k) => {
                const active = selected === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className="ck-card"
                    onClick={() => {
                      if (!active) {
                        setSelected(k.id);
                        playStrike('soft');
                      }
                    }}
                  >
                    <div className="ck-top">
                      <KeepsakeGlyph id={k.id} />
                      <span className="ck-badge">{k.badge}</span>
                    </div>
                    <b>{k.name}</b>
                    <span className="ck-note">{k.note}</span>
                  </button>
                );
              })}
            </div>

            {error && <p className="claim-err" role="alert">{error}</p>}

            <div className="claim-foot">
              <button
                type="button"
                className="btn claim-link"
                onClick={handleCopyLink}
                data-tip="Shareable sword link"
                data-tip-body="Copies a link that opens this exact sword in 3D — no account or server needed"
              >
                <HugeiconsIcon icon={copied ? Tick01Icon : Link01Icon} size={16} strokeWidth={1.6} />
                <span>{copied ? 'Link copied' : 'Copy sword link'}</span>
              </button>

              <div className="claim-acts">
                <button
                  type="button"
                  className="btn"
                  onClick={startPack}
                  data-tip="Download all 5 keepsakes"
                  data-tip-body="Renders every angle, lockscreen and Armory Card into a single .zip pack"
                >
                  <HugeiconsIcon icon={Archive02Icon} size={16} strokeWidth={1.6} />
                  <span>Full pack (.zip)</span>
                </button>
                <button type="button" className="btn primary" onClick={startSingle}>
                  <HugeiconsIcon icon={Download01Icon} size={16} strokeWidth={1.6} />
                  <span>Forge &amp; Download</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'forging' && (
          <div className="claim-stage" aria-live="polite">
            <div className="forge-preview-wrap">
              <div className="forge-preview-frame">
                <canvas ref={liveCanvasRef} className="forge-preview-canvas" />
                <span className="fp-glow" aria-hidden="true" />
              </div>
              <div className="forge-title-echo">{titleShown}</div>
            </div>

            <div className="forge-bar-wrap">
              <div className="forge-bar-meta">
                <span className="fb-stage">{progress.stage}</span>
                <span className="fb-pct">
                  {progress.detail ? `${progress.detail} · ` : ''}{pct}%
                </span>
              </div>
              <div className="forge-bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <i className="fb-dia" aria-hidden="true" />
                <div className="fb-track">
                  <div className="fb-fill" style={{ width: `${pct}%` }}>
                    <span className="fb-spark" aria-hidden="true" />
                  </div>
                </div>
                <i className="fb-dia" aria-hidden="true" />
              </div>
            </div>

            <div className="claim-stage-foot">
              <button type="button" className="btn" onClick={handleClose}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {phase === 'done' && result && (
          <div className="claim-done">
            <div className="done-preview">
              {result.previewUrl && <img src={result.previewUrl} alt={`${titleShown} — ${result.label}`} />}
            </div>

            <div className="done-status">
              <HugeiconsIcon icon={CheckmarkCircle02Icon} size={18} strokeWidth={1.7} />
              <div>
                <b>{result.label} — Forged</b>
                <span>{result.filename}{result.dimensions ? ` · ${result.dimensions}` : ''}</span>
              </div>
            </div>

            <div className="claim-foot">
              <button type="button" className="btn claim-link" onClick={handleCopyLink}>
                <HugeiconsIcon icon={copied ? Tick01Icon : Link01Icon} size={16} strokeWidth={1.6} />
                <span>{copied ? 'Link copied' : 'Copy sword link'}</span>
              </button>

              <div className="claim-acts">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setPhase('choose')}
                >
                  Forge another
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => triggerDownload(result.blob, result.filename)}
                >
                  <HugeiconsIcon icon={Download01Icon} size={16} strokeWidth={1.6} />
                  <span>Download again</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
