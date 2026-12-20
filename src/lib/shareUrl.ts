import { SWORD_TYPES } from '../presets/swordTypes';
import { applyForm, formsOf } from './forms';
import type { ArchetypeKey, SwordConfig } from '../store/configStore';

// Stateless sword sharing: the sword is 100% parametric, so its full diff against its archetype's
// default (plus its optional custom blade name) fits inside the URL hash (#s=...) with no backend.

const HASH_PREFIX = 's=';
const MAX_NAME_LEN = 40;

type SharedPayload = {
  v: 1;
  a: ArchetypeKey;
  f?: string;
  n?: string;
  b?: Partial<SwordConfig['blade']>;
  g?: Partial<SwordConfig['guard']>;
  r?: Partial<SwordConfig['grip']>;
  p?: Partial<SwordConfig['pommel']>;
  x?: Partial<SwordConfig['finish']>;
};

function toBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string | null {
  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function diffGroup<T extends Record<string, unknown>>(cur: T, base: T): Partial<T> | undefined {
  const out: Record<string, unknown> = {};
  let any = false;
  const keys = new Set([...Object.keys(cur), ...Object.keys(base)]);
  for (const k of keys) {
    if (JSON.stringify(cur[k]) !== JSON.stringify(base[k])) {
      // Explicit null marks a field cleared back to undefined when base had a value.
      out[k] = cur[k] === undefined ? null : cur[k];
      any = true;
    }
  }
  return any ? (out as Partial<T>) : undefined;
}

function mergeGroup<T extends Record<string, unknown>>(base: T, patch?: Partial<T>): T {
  if (!patch || typeof patch !== 'object') return base;
  const next: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete next[k];
    else next[k] = v;
  }
  return next as T;
}

function baseFor(archetype: ArchetypeKey, formId?: string): SwordConfig {
  const raw: SwordConfig = { archetype, ...SWORD_TYPES[archetype].defaults };
  const forms = formsOf(raw);
  const form = (formId ? forms.find((f) => f.id === formId) : undefined) ?? forms[0];
  return form ? applyForm(raw, form) : raw;
}

export function sanitizeBladeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LEN);
}

/** Encodes a sword config and optional custom name into a shareable URL on the current origin/path. */
export function encodeSwordUrl(config: SwordConfig, bladeName = ''): string {
  const base = baseFor(config.archetype, config.form);
  const payload: SharedPayload = { v: 1, a: config.archetype };
  if (config.form && config.form !== formsOf(base)[0]?.id) payload.f = config.form;
  const cleanName = sanitizeBladeName(bladeName);
  if (cleanName) payload.n = cleanName;
  const b = diffGroup(config.blade, base.blade);
  const g = diffGroup(config.guard, base.guard);
  const r = diffGroup(config.grip, base.grip);
  const p = diffGroup(config.pommel, base.pommel);
  const x = diffGroup(config.finish, base.finish);
  if (b) payload.b = b;
  if (g) payload.g = g;
  if (r) payload.r = r;
  if (p) payload.p = p;
  if (x) payload.x = x;

  const encoded = toBase64Url(JSON.stringify(payload));
  const url = new URL(window.location.href);
  url.hash = `${HASH_PREFIX}${encoded}`;
  return url.toString();
}

/** Reads a shared sword from the current URL hash, returning null if none or invalid. */
export function decodeSwordFromUrl(): { config: SwordConfig; bladeName: string } | null {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const raw = fromBase64Url(hash.slice(HASH_PREFIX.length));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<SharedPayload>;
    if (!data || typeof data.a !== 'string' || !Object.hasOwn(SWORD_TYPES, data.a)) return null;
    const arch = data.a as ArchetypeKey;
    const base = baseFor(arch, typeof data.f === 'string' ? data.f : undefined);
    const config: SwordConfig = {
      ...base,
      blade: mergeGroup(base.blade, data.b),
      guard: mergeGroup(base.guard, data.g),
      grip: mergeGroup(base.grip, data.r),
      pommel: mergeGroup(base.pommel, data.p),
      finish: mergeGroup(base.finish, data.x),
    };
    // Clamp numeric age in case the link was hand-edited.
    if (typeof config.finish.age !== 'number' || Number.isNaN(config.finish.age)) config.finish.age = base.finish.age;
    config.finish.age = Math.max(0, Math.min(1, config.finish.age));
    const bladeName = typeof data.n === 'string' ? sanitizeBladeName(data.n) : '';
    return { config, bladeName };
  } catch {
    return null;
  }
}
