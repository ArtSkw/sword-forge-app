import { SWORD_TYPES } from '../presets/swordTypes';
import { BLADE_PROFILES, FORMS } from '../presets/catalogue';
import {
  FITTINGS, GRIP_SHAPES, GRIP_SHAPE_OFFERED, GRIPS, INLAYS, MESSER_CAPS, POMMELS, RICASSO_CHOICES, SECTION_CHOICES, STEELS, TERMINALS,
} from '../presets/forge';
import { GUARDS_BY_TYPE } from '../presets/guardShapes';
import { offersPatternWelded } from '../presets/finishCharacter';
import { HILT_OPTIONS, silverWire } from './hilt';
import { applyForm, currentForm, currentProfile, formsOf, profileBlade } from './forms';
import { bladeSpec, halfWidths, profileSpec } from './bladeSpec';
import { carryEngraving, falchionParts } from './falchion';
import { greatParts } from './greatsword';
import { estocParts } from './estoc';
import { vikingBinding, vikingCap, vikingGuard } from './vikingHilt';
import { bastardParts } from './bastardHilt';
import type { ArchetypeKey, SwordConfig } from '../store/configStore';

// Stateless sword sharing: the sword is 100% parametric, so its full diff against its archetype's
// default (plus its optional custom blade name) fits inside the URL hash (#s=...) with no backend.
// A link is outside input: every value it carries is checked against what the forge can make (SCHEMA, below).

const HASH_PREFIX = 's=';
const MAX_NAME_LEN = 40;
// The version each type writes in its links, 3 where none is given. Bump it when a Form of the type changes.
const LINK_VERSION: Partial<Record<ArchetypeKey, number>> = { armingSword: 4, longsword: 6, bastardSword: 4, estoc: 5, greatsword: 5, falchion: 4, vikingSword: 5 };
// Forms given a grip colour of their own, and the version that did it: an earlier link that names no colour keeps the
// type's natural one, as it was shown then.
const GRIP_COLOUR_SINCE: Partial<Record<ArchetypeKey, Record<string, number>>> = {
  armingSword: { whittlesea: 4 }, longsword: { castillon: 5, italianGothic: 6 }, estoc: { gothicStiff: 5 },
  greatsword: { gothic: 4, earlyTwoHander: 4 },
};

type Group = 'blade' | 'guard' | 'grip' | 'pommel' | 'finish';

type SharedPayload = {
  v: number;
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

// ─── What a link may set ──────────────────────────────────────────────────────────────────────────────────────
// Each field's check returns the value to keep, or undefined when the link's value is not one the forge offers on
// this type (the field then keeps the type's default). Ids come from the presets; numbers the forge only takes from
// its catalogue are clamped to the catalogue's range, so a hand-edited link always builds a finite, renderable sword.

type Check = (v: unknown, a: ArchetypeKey) => unknown;
type Field = { check: Check; required?: boolean };

const uniq = <T,>(xs: (T | undefined)[]) => [...new Set(xs.filter((x): x is T => x !== undefined))];
const profiles = (a: ArchetypeKey) => BLADE_PROFILES[a] ?? [];
const forms = (a: ArchetypeKey) => FORMS[a] ?? [];
const oneOf = (ids: (a: ArchetypeKey) => readonly unknown[]): Check => (v, a) => (ids(a).includes(v) ? v : undefined);
const flag = (offered: (a: ArchetypeKey) => boolean): Check => (v, a) => (typeof v === 'boolean' && offered(a) ? v : undefined);
const range = (xs: number[]): [number, number] => [Math.min(...xs), Math.max(...xs)];
const clampTo = ([lo, hi]: [number, number]) => (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

const GUARD_CM = range([40, ...Object.values(FORMS).flat().flatMap((f) => (f.guardCm === undefined ? [] : [f.guardCm]))]);
const GRIP_CM = range([...Object.values(FORMS).flat().flatMap((f) => (f.gripCm === undefined ? [] : [f.gripCm])), ...Object.values(SWORD_TYPES).map((t) => t.gripCm)]);
const GUARD_MM = range(Object.values(FORMS).flat().flatMap((f) => (f.guardMm ? [...f.guardMm.high, ...f.guardMm.deep, ...(f.guardMm.point === undefined ? [] : [f.guardMm.point])] : [])));

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const mmNum = clampTo(GUARD_MM);
const mmPair = (v: unknown) => {
  if (!Array.isArray(v) || v.length !== 2) return undefined;
  const p = v.map(mmNum);
  return p.every((x) => x !== undefined) ? (p as [number, number]) : undefined;
};

/** A blade shape is a profile's own: it must be one of this type's profiles' shapes (the copy kept is the profile's). */
const bladeShape: Check = (v, a) => {
  if (!isRecord(v)) return undefined;
  const same = (s: Record<string, unknown>) => Object.keys(s).length === Object.keys(v).length && Object.keys(s).every((k) => Object.hasOwn(v, k) && v[k] === s[k]);
  const hit = profiles(a).find((p) => p.shape && same(p.shape))?.shape;
  return hit ? { ...hit } : undefined;
};

/** A measured cross section: [centre, ends] in mm for its height and depth, an optional point and holdsGrip. */
const guardMm: Check = (v) => {
  if (!isRecord(v)) return undefined;
  const high = mmPair(v.high), deep = mmPair(v.deep);
  if (!high || !deep) return undefined;
  const out: Record<string, unknown> = { high, deep };
  if (v.point !== undefined) { const p = mmNum(v.point); if (p === undefined) return undefined; out.point = p; }
  if (v.holdsGrip !== undefined) { if (typeof v.holdsGrip !== 'boolean') return undefined; out.holdsGrip = v.holdsGrip; }
  return out;
};

const SCHEMA: Record<Group, Record<string, Field>> = {
  blade: {
    length: { required: true, check: oneOf((a) => uniq([SWORD_TYPES[a].defaults.blade.length, ...profiles(a).map((p) => p.length)])) },
    width: { required: true, check: oneOf((a) => uniq([SWORD_TYPES[a].defaults.blade.width, ...profiles(a).map((p) => p.width)])) },
    fuller: { required: true, check: oneOf((a) => uniq([SWORD_TYPES[a].defaults.blade.fuller, ...profiles(a).map((p) => p.fuller)])) },
    profile: { check: oneOf((a) => profiles(a).map((p) => p.id)) },
    shape: { check: bladeShape },
    // Offered only on the types whose sections changed with the period (with each profile's own, as the UI does).
    section: { check: oneOf((a) => (SECTION_CHOICES[a] ? uniq([...SECTION_CHOICES[a]!, SWORD_TYPES[a].section, ...profiles(a).map((p) => p.section)]) : [])) },
    ricasso: { check: oneOf((a) => (a === 'greatsword' ? RICASSO_CHOICES.map((r) => r.id) : [])) },
    flame: { check: flag((a) => a === 'greatsword') },
    legacySize: { check: oneOf((a) => (a === 'greatsword' || a === 'falchion' ? [true] : [])) },
  },
  guard: {
    style: { required: true, check: oneOf((a) => GUARDS_BY_TYPE[a]) },
    engraved: { check: flag(() => true) },
    terminal: { check: oneOf((a) => (HILT_OPTIONS[a].terminals ? TERMINALS.map((t) => t.id) : uniq(forms(a).map((f) => f.terminal)))) },
    ecusson: { check: flag((a) => HILT_OPTIONS[a].ecusson || forms(a).some((f) => f.ecusson !== undefined)) },
    rings: { check: oneOf((a) => (HILT_OPTIONS[a].rings ? [1, 2] : uniq(forms(a).map((f) => f.rings)))) },
    wire: { check: oneOf((a) => (a === 'vikingSword' ? INLAYS.flatMap((w) => (w.id === 'none' ? [] : [w.id])) : uniq(forms(a).map((f) => f.wire)))) },
    cm: { check: clampTo(GUARD_CM) },
    mm: { check: guardMm },
  },
  grip: {
    length: { required: true, check: oneOf(() => ['short', 'long']) },
    shape: { check: oneOf((a) => (GRIP_SHAPE_OFFERED.includes(a) ? GRIP_SHAPES.map((g) => g.id) : [])) },
    hilt: { check: oneOf((a) => (a === 'falchion' ? ['messer'] : [])) },
    cap: { check: oneOf((a) => (a === 'falchion' ? MESSER_CAPS.map((m) => m.id) : [])) },
    cm: { check: clampTo(GRIP_CM) },
  },
  pommel: {
    style: { required: true, check: oneOf(() => POMMELS.map((p) => p.id)) },
    engraved: { check: flag(() => true) },
    enamel: { check: oneOf(() => ['azure', 'gules']) },
  },
  finish: {
    age: { required: true, check: clampTo([0, 1]) },
    steelFinish: { required: true, check: oneOf((a) => uniq([...STEELS.filter((s) => s.id !== 'patternWelded' || offersPatternWelded(a)).map((s) => s.id), ...forms(a).map((f) => f.steel)])) },
    hardwareTone: { required: true, check: oneOf(() => FITTINGS.map((f) => f.id)) },
    gripMaterial: { required: true, check: oneOf(() => GRIPS.map((g) => g.id)) },
    legacyGoldWire: { check: oneOf((a) => a === 'armingSword' ? [true] : []) },
    gripColor: { required: true, check: (v) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : undefined) },
  },
};

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** The base group with the link's valid changes on it: unknown keys are dropped, a bad value keeps the base's. */
function mergeGroup<T extends object>(group: Group, archetype: ArchetypeKey, base: T, patch: unknown): T {
  if (!isRecord(patch)) return base;
  const fields = SCHEMA[group];
  const next = { ...base } as Record<string, unknown>;
  for (const k of Object.keys(patch)) {
    if (UNSAFE_KEYS.has(k) || !Object.hasOwn(fields, k)) continue;
    const v = patch[k], field = fields[k];
    if (v === null) {
      if (!field.required) delete next[k];
      continue;
    }
    const ok = field.check(v, archetype);
    if (ok !== undefined) next[k] = ok;
  }
  return next as T;
}

function baseFor(archetype: ArchetypeKey, formId?: string): SwordConfig {
  const raw: SwordConfig = { archetype, ...SWORD_TYPES[archetype].defaults };
  const forms = formsOf(raw);
  const form = (formId ? forms.find((f) => f.id === formId) : undefined) ?? forms[0];
  // The original falchions left both faces plain. Keep that base for decoding
  // and write the new decoration explicitly so older readers see it too.
  if (archetype === 'falchion' && form) return applyForm(raw, { ...form, fittings: form.id === 'grossesMesser' ? 'darkIron' : form.fittings, engravedGuard: undefined, engravedPommel: undefined, enamel: undefined });
  return form ? applyForm(raw, form) : raw;
}

export function sanitizeBladeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LEN);
}

/** The hash (without '#') that carries a sword config and its optional custom name. */
export function encodeSwordHash(config: SwordConfig, bladeName = ''): string {
  const base = baseFor(config.archetype, config.form);
  const payload: SharedPayload = { v: LINK_VERSION[config.archetype] ?? 3, a: config.archetype };
  if (config.form && config.form !== formsOf(base)[0]?.id) payload.f = config.form;
  // Omitted f identifies the first Form in earlier links. An explicitly
  // unnamed sword keeps the plain fittings even at the same dimensions.
  if (config.archetype === 'falchion' && !config.form) payload.f = '';
  const cleanName = sanitizeBladeName(bladeName);
  if (cleanName) payload.n = cleanName;
  const b = diffGroup(config.blade, base.blade);
  const g = diffGroup(config.guard, base.guard);
  const r = diffGroup(config.grip, base.grip);
  const p = diffGroup(config.pommel, base.pommel);
  let x = diffGroup(config.finish, base.finish);
  // Always written for these Forms: a page cached from before the change still has their earlier colour.
  if (GRIP_COLOUR_SINCE[config.archetype]?.[base.form ?? '']) x = { ...x, gripColor: config.finish.gripColor };
  if (b) payload.b = b;
  if (g) payload.g = g;
  if (r) payload.r = r;
  if (p) payload.p = p;
  if (x) payload.x = x;
  return `${HASH_PREFIX}${toBase64Url(JSON.stringify(payload))}`;
}

/** Encodes a sword config and optional custom name into a shareable URL on the current origin/path. */
export function encodeSwordUrl(config: SwordConfig, bladeName = ''): string {
  const url = new URL(window.location.href);
  url.hash = encodeSwordHash(config, bladeName);
  return url.toString();
}

/** Reads a shared sword from a URL hash ('#s=…' or 's=…'), returning null if none or invalid. */
export function decodeSwordHash(hashIn: string): { config: SwordConfig; bladeName: string } | null {
  const hash = hashIn.replace(/^#/, '');
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const raw = fromBase64Url(hash.slice(HASH_PREFIX.length));
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.a !== 'string' || !Object.hasOwn(SWORD_TYPES, data.a)) return null;
    const arch = data.a as ArchetypeKey;
    const version = typeof data.v === 'number' ? data.v : 1;
    const base = baseFor(arch, typeof data.f === 'string' ? data.f : undefined);
    if (version < (GRIP_COLOUR_SINCE[arch]?.[base.form ?? ''] ?? 0)) base.finish = { ...base.finish, gripColor: SWORD_TYPES[arch].defaults.finish.gripColor };
    const config: SwordConfig = {
      ...base,
      blade: mergeGroup('blade', arch, base.blade, data.b),
      guard: mergeGroup('guard', arch, base.guard, data.g),
      grip: mergeGroup('grip', arch, base.grip, data.r),
      pommel: mergeGroup('pommel', arch, base.pommel, data.p),
      finish: mergeGroup('finish', arch, base.finish, data.x),
    };
    if (arch === 'falchion' && data.f === '') config.form = undefined;
    // Links made before v 2 left the Swiss writhen sword's fittings out: they were dark iron then.
    if (version < 2 && arch === 'bastardSword' && config.form === 'swiss' && !(isRecord(data.x) && 'hardwareTone' in data.x)) config.finish = { ...config.finish, hardwareTone: 'darkIron' };
    // The Imperial used a disc until v3. An explicit pommel always takes precedence.
    if (version < 3 && arch === 'armingSword' && config.form === 'imperial' && !(isRecord(data.p) && 'style' in data.p)) {
      config.pommel = { ...config.pommel, style: 'disc' };
    }
    // Gicelin used the stock span through v3, then a short bowed bar in v4.
    if (version < 5 && arch === 'vikingSword' && config.form === 'gicelin' && !(isRecord(data.g) && 'cm' in data.g)) {
      config.guard = { ...config.guard, cm: version === 4 ? 14.2 : undefined };
    }
    // The earlier Montante carried a single bow under its cross.
    if (version < 5 && arch === 'greatsword' && config.form === 'montante' && !(isRecord(data.g) && 'rings' in data.g)) {
      config.guard = { ...config.guard, rings: 1 };
    }
    // Greatswords used the same red dye on both early Forms. Preserve the old
    // blades, spans and hand lengths unless the link supplies or clears them.
    if (version < 4 && arch === 'greatsword') {
      const toledo = config.form === 'montante';
      config.blade = { ...config.blade, legacySize: true };
      if (!(isRecord(data.r) && 'shape' in data.r)) config.grip = { ...config.grip, shape: 'twoStage' };
      if (!(isRecord(data.g) && 'cm' in data.g)) config.guard = { ...config.guard, cm: toledo ? 40 : undefined };
      if (!toledo) {
        if (!(isRecord(data.r) && 'cm' in data.r)) config.grip = { ...config.grip, cm: config.form === 'gothic' ? 28 : 27 };
        if (!(isRecord(data.x) && 'gripColor' in data.x)) config.finish = { ...config.finish, gripColor: '#4A1118' };
      }
    }
    // The falchions' blades were measured again: an older link keeps the outline it was made with.
    if (version < 4 && arch === 'falchion') config.blade = { ...config.blade, legacySize: true };
    // Older hand-and-a-half swords used the type's standard span and grip
    // except for the long Cleveland grip and the measured Met cross.
    if (version < 4 && arch === 'bastardSword' && config.form !== 'swiss') {
      if (!(isRecord(data.r) && 'cm' in data.r)) config.grip = { ...config.grip, cm: config.form === 'blued' ? 30.5 : undefined };
      if (config.form !== 'raisedWheel' && !(isRecord(data.g) && 'cm' in data.g)) config.guard = { ...config.guard, cm: undefined };
    }
    // Earlier estocs measured the wood alone and carried different crosses.
    if (version < 4 && arch === 'estoc') {
      const saddle = config.form === 'saddle', gothic = config.form === 'gothicStiff';
      if (saddle && !(isRecord(data.p) && 'style' in data.p)) config.pommel = { ...config.pommel, style: 'disc' };
      if (!gothic && !(isRecord(data.g) && 'ecusson' in data.g)) config.guard = { ...config.guard, ecusson: true };
      if (!saddle && !(isRecord(data.g) && 'cm' in data.g)) config.guard = { ...config.guard, cm: undefined };
      if (!(isRecord(data.r) && 'cm' in data.r)) config.grip = { ...config.grip, cm: saddle ? 30 : gothic ? 19 : undefined };
    }
    // Keep a pre-v3 gilt winding even when the sword is shared again.
    if (version < 3 && silverWire(config)) config.finish = { ...config.finish, legacyGoldWire: true };
    // Earlier fish-tail Forms used the type's standard grip and cross lengths.
    if (version < 4 && arch === 'longsword' && (config.form === 'castillon' || config.form === 'milanese')) {
      if (!(isRecord(data.g) && 'cm' in data.g)) config.guard = { ...config.guard, cm: undefined };
      if (!(isRecord(data.r) && 'cm' in data.r)) config.grip = { ...config.grip, cm: undefined };
    }
    const bladeName = typeof data.n === 'string' ? sanitizeBladeName(data.n) : '';
    return { config, bladeName };
  } catch {
    return null;
  }
}

/** Reads a shared sword from the current URL hash, returning null if none or invalid. */
export function decodeSwordFromUrl(): { config: SwordConfig; bladeName: string } | null {
  if (typeof window === 'undefined') return null;
  return decodeSwordHash(window.location.hash);
}

// Self-check (dev only): every Form of every type, and a sword changed away from it, comes back from its link as it
// went in; a hostile link falls back field by field to the type's default.
if (import.meta.env.DEV) {
  const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (isRecord(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]])) : x));
  for (const a of Object.keys(SWORD_TYPES) as ArchetypeKey[]) {
    for (const form of FORMS[a] ?? []) {
      const c = applyForm({ archetype: a, ...SWORD_TYPES[a].defaults }, form);
      if (a === 'vikingSword') {
        const parts = (s: SwordConfig) => [vikingGuard(s), vikingCap(s), vikingBinding(s)];
        const original = parts(c);
        const edits: [Partial<SwordConfig>, number][] = [
          [{ finish: { ...c.finish, age: 1, gripColor: '#6b1e19', steelFinish: 'polished', hardwareTone: 'gilt' } }, -1],
          [{ guard: { ...c.guard, wire: 'stripes', engraved: true }, pommel: { ...c.pommel, engraved: true } }, -1],
          [{ blade: { ...c.blade, profile: 'late' } }, -1],
          [{ guard: { ...c.guard, style: 'vikingCurved', cm: undefined } }, 0],
          [{ pommel: { style: 'wheel' } }, 1],
          [{ finish: { ...c.finish, gripMaterial: 'wire' } }, 2],
        ];
        for (const [edit, changed] of edits) {
          const back = decodeSwordHash(encodeSwordHash({ ...c, ...edit }))?.config;
          if (!back || parts(back).some((part, i) => (part !== original[i]) !== (i === changed)))
            console.error('[shareUrl] the Viking sword lost a fitting', form.id, edit);
        }
      }
      if (a === 'falchion') {
        const original = falchionParts(c);
        const keys = ['cross', 'disc', 'handle'] as const;
        const free = decodeSwordHash(encodeSwordHash({ ...c, form: undefined }))?.config;
        if (!free || keys.some(k => original[k] && original[k] === falchionParts(free)[k]))
          console.error('[shareUrl] the free falchion took a named fitting', form.id);
        const edits: [Partial<SwordConfig>, typeof keys[number] | undefined][] = [
          [{ finish: { ...c.finish, gripColor: '#92512e', age: 1, hardwareTone: 'gilt', steelFinish: 'polished' } }, undefined],
          [{ blade: { ...c.blade, profile: 'short' }, guard: { ...c.guard, engraved: !c.guard.engraved }, pommel: { ...c.pommel, engraved: !c.pommel.engraved } }, undefined],
          [{ guard: { ...c.guard, terminal: 'finial' } }, 'cross'],
          [{ guard: { ...c.guard, cm: 21 } }, 'cross'],
          [{ pommel: { ...c.pommel, style: 'wheel' } }, form.hilt ? undefined : 'disc'],
          [{ grip: { ...c.grip, cm: 14 } }, 'handle'],
          [{ finish: { ...c.finish, gripMaterial: 'cord' } }, 'handle'],
        ];
        for (const [edit, changed] of edits) {
          const back = decodeSwordHash(encodeSwordHash({ ...c, ...edit }))?.config;
          const parts = back && falchionParts(back);
          if (!parts || keys.some(k => (parts[k] !== original[k]) !== (k === changed)))
            console.error('[shareUrl] the falchion lost a fitting', form.id, edit);
        }
        // Another cross and pommel, shared, then the Form's own again: decorated as they were, or plain as the user left them.
        const bare = { ...c, guard: { ...c.guard, engraved: undefined }, pommel: { ...c.pommel, engraved: undefined, enamel: undefined } };
        for (const from of [c, bare]) {
          const away = carryEngraving(from, { ...from, guard: { ...from.guard, terminal: 'knob' }, pommel: { ...from.pommel, style: 'wheel' } });
          const sent = decodeSwordHash(encodeSwordHash(away))?.config ?? away;
          const back = carryEngraving(sent, { ...sent, guard: { ...sent.guard, terminal: from.guard.terminal }, pommel: { ...sent.pommel, style: from.pommel.style } });
          if (away.guard.engraved || away.pommel.engraved || !!back.guard.engraved !== !!from.guard.engraved
            || !!back.pommel.engraved !== !!from.pommel.engraved || back.pommel.enamel !== from.pommel.enamel)
            console.error('[shareUrl] the falchion changed its engraving', form.id);
        }
      }
      if (a === 'greatsword') {
        const original = greatParts(c)!;
        const edits: [Partial<SwordConfig>, 'bar' | 'cap' | 'hide' | undefined][] = [
          [{ finish: { ...c.finish, gripColor: '#6b1e19', age: 1, hardwareTone: 'gilt', steelFinish: 'satin' } }, undefined],
          [{ blade: { ...c.blade, flame: true }, guard: { ...c.guard, engraved: true }, pommel: { ...c.pommel, engraved: true } }, undefined],
          [{ guard: { ...c.guard, terminal: 'hooked' } }, 'bar'],
          [{ guard: { ...c.guard, cm: 34 } }, 'bar'],
          [{ guard: { ...c.guard, rings: 1 } }, 'bar'],
          [{ pommel: { ...c.pommel, style: 'disc' } }, 'cap'],
          [{ grip: { ...c.grip, shape: 'waisted' } }, 'hide'],
          [{ grip: { ...c.grip, cm: 30 } }, 'hide'],
          [{ finish: { ...c.finish, gripMaterial: 'wood' } }, 'hide'],
        ];
        const keys = ['bar', 'cap', 'hide'] as const;
        const free = greatParts({ ...c, form: undefined })!;
        if (keys.some(k => !original[k] || original[k] === free[k])) console.error('[shareUrl] the two-hander needs its own fitting', form.id);
        for (const [edit, changed] of edits) {
          const back = decodeSwordHash(encodeSwordHash({ ...c, ...edit }))?.config;
          const parts = back && greatParts(back);
          if (!parts || keys.some(k => (parts[k] !== original[k]) !== (k === changed)))
            console.error('[shareUrl] the two-hander lost a fitting', form.id, edit);
        }
      }
      if (a === 'bastardSword') {
        const original = bastardParts(c);
        const edits: [Partial<SwordConfig>, 'bar' | 'cap' | 'wrap' | undefined][] = [
          [{ finish: { ...c.finish, gripColor: '#6b1e19', age: 1, hardwareTone: 'brass' } }, undefined],
          [{ guard: { ...c.guard, rings: 1 } }, 'bar'],
          [{ pommel: { ...c.pommel, style: 'disc' } }, 'cap'],
          [{ grip: { ...c.grip, shape: 'straight' } }, 'wrap'],
        ];
        for (const [edit, changed] of edits) {
          const back = decodeSwordHash(encodeSwordHash({ ...c, ...edit }))?.config;
          const parts = back && bastardParts(back);
          if (original.whole !== form.id || !parts || (['bar', 'cap', 'wrap'] as const).some(k => (parts[k] !== original[k]) !== (k === changed)))
            console.error('[shareUrl] the hand-and-a-half sword lost a fitting', form.id, edit);
        }
      }
      const alt: SwordConfig = { ...c, guard: { ...c.guard, style: GUARDS_BY_TYPE[a].at(-1)!, mm: undefined, engraved: true }, finish: { ...c.finish, age: 0.5, gripColor: '#6b1e19' } };
      for (const cfg of [c, alt]) {
        const back = decodeSwordHash(encodeSwordHash(cfg, 'Rùnstafr'));
        if (canon(back?.config) !== canon(cfg) || back?.bladeName !== 'Rùnstafr') console.error(`[shareUrl] ${a}/${form.id}: the link does not round-trip`, cfg, back);
      }
    }
  }
  const old = (x = '') => decodeSwordHash(`s=${toBase64Url(`{"v":1,"a":"bastardSword"${x}}`)}`)?.config.finish.hardwareTone;
  if (old() !== 'darkIron' || old(',"x":{"hardwareTone":"brass"}') !== 'brass' || old(',"f":"blued"') !== baseFor('bastardSword', 'blued').finish.hardwareTone) console.error('[shareUrl] an earlier link changes its fittings');
  for (const f of ['blued', 'raisedWheel', 'hookedCross']) {
    const saved = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 3, a: 'bastardSword', f })))?.config;
    if (!saved || saved.grip.cm !== (f === 'blued' ? 30.5 : undefined) || saved.guard.cm !== (f === 'raisedWheel' ? 25.4 : undefined)
      || bladeSpec(saved).length !== profileSpec('bastardSword', currentProfile(saved)!).length
      || canon(saved) !== canon(decodeSwordHash(encodeSwordHash(saved))?.config)) console.error('[shareUrl] the hand-and-a-half sword changed size', f);
  }
  const imperial = (v: number, style?: string) => decodeSwordHash('s=' + toBase64Url(JSON.stringify({
    v, a: 'armingSword', f: 'imperial', p: { style, engraved: true },
  })))?.config;
  for (const v of [1, 2, 3]) {
    const sword = imperial(v);
    if (!sword?.pommel.engraved || sword.pommel.style !== (v < 3 ? 'disc' : 'brazilNut') || imperial(v, 'wheel')?.pommel.style !== 'wheel') {
      console.error('[shareUrl] the Imperial lost its pommel');
    }
    const shared = sword && decodeSwordHash(encodeSwordHash(sword))?.config;
    if (!sword || !shared || silverWire(sword) !== (v >= 3) || silverWire(shared) !== (v >= 3)) console.error('[shareUrl] the Imperial changed its wire');
  }
  const gicelin = (v: number, cm?: number) => decodeSwordHash('s=' + toBase64Url(JSON.stringify({
    v, a: 'vikingSword', f: 'gicelin', g: { cm, engraved: true },
  })))?.config.guard;
  if (gicelin(3)?.cm !== undefined || !gicelin(3)?.engraved || gicelin(3, 18)?.cm !== 18 || gicelin(4)?.cm !== 14.2 || gicelin(5)?.cm !== 16.5)
    console.error('[shareUrl] the Gicelin cross changed span');
  for (const f of ['castillon', 'milanese']) {
    const earlier = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 3, a: 'longsword', f })))?.config;
    if (!earlier || earlier.grip.cm || earlier.guard.cm || earlier.pommel.style !== 'fishtail'
      || canon(decodeSwordHash(encodeSwordHash(earlier))?.config) !== canon(earlier)) console.error('[shareUrl] the fish-tail hilt changed length');
  }
  for (const [a, since] of Object.entries(GRIP_COLOUR_SINCE) as [ArchetypeKey, Record<string, number>][]) for (const [f, v] of Object.entries(since)) {
    const natural = SWORD_TYPES[a].defaults.finish.gripColor, own = FORMS[a].find((x) => x.id === f)?.gripColor;
    const link = (version: number, x?: object) => decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: version, a, f: f === FORMS[a][0].id ? undefined : f, x })))!.config;
    const shown = [link(v - 1), link(v), link(v - 1, { gripColor: '#6b1e19' }), link(v - 1, { gripColor: 'red' })];
    if (shown.map((c) => c.finish.gripColor).join() !== [natural, own, '#6b1e19', natural].join() || shown.some((c) => c.form !== f || canon(decodeSwordHash(encodeSwordHash(c))?.config) !== canon(c)))
      console.error('[shareUrl] an earlier link changes its grip colour', a, f, shown);
    if (!fromBase64Url(encodeSwordHash(link(v)).slice(HASH_PREFIX.length))?.includes(`"gripColor":"${own}"`)) console.error('[shareUrl] a new link leaves its grip colour out', a, f);
  }
  const estoc = (f: string, g?: object) => decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 3, a: 'estoc', f, g })))!.config;
  if (estoc('saddle').grip.cm !== 30 || estoc('saddle').pommel.style !== 'disc' || !estoc('saddle').guard.ecusson || estoc('saddle', { ecusson: null }).guard.ecusson
    || estoc('gothicStiff').grip.cm !== 19 || estoc('hungarian').guard.cm || estoc('hungarian').grip.cm || estocParts(estoc('hungarian')).wrap) console.error('[shareUrl] an earlier estoc changed');
  const oldBow = (g: object) => decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 4, a: 'greatsword', g })))?.config.guard.rings;
  if (oldBow({}) !== 1 || oldBow({ rings: 2 }) !== 2 || oldBow({ rings: null }) != null)
    console.error('[shareUrl] the Montante lost its ring count');
  const early = decodeSwordHash('s=' + toBase64Url('{"v":3,"a":"greatsword","f":"gothic"}'))?.config;
  const custom = decodeSwordHash('s=' + toBase64Url('{"v":2,"a":"greatsword","f":"earlyTwoHander","x":{"gripColor":"#226633"},"g":{"cm":40}}'))?.config;
  if (early?.finish.gripColor !== '#4A1118' || early.grip.cm !== 28 || early.guard.cm !== undefined ||
      custom?.finish.gripColor !== '#226633' || custom.guard.cm !== 40 || custom.grip.cm !== 27)
    console.error('[shareUrl] the two-handers lost their original hilt settings');
  const oldKnife = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 3, a: 'falchion', f: 'grossesMesser' })))?.config;
  if (oldKnife?.finish.hardwareTone !== 'darkIron') console.error('[shareUrl] the earlier Messer changed metal');
  for (const f of ['conyers', 'thorpe']) {
    const plain = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v: 3, a: 'falchion', f })))?.config;
    if (!plain || plain.guard.engraved || plain.pommel.engraved || plain.pommel.enamel) console.error('[shareUrl] the earlier falchion acquired engraving');
  }
  // Each released two-hander, and its hilt on the Montante's blade: blade, width, grip and cross in cm.
  const released = { montante: [122, 4.8, 38, 40], gothic: [117, 5.8, 28, undefined], earlyTwoHander: [117, 5.8, 27, undefined] };
  const size = (c: SwordConfig) => { const { length, halfWidth } = bladeSpec(c); return canon([Math.round(length * 1000) / 10, Math.round(halfWidth * 2000) / 10, c.grip.cm, c.guard.cm]); };
  for (const [f, own] of Object.entries(released)) for (const v of [1, 2, 3]) for (const profile of [undefined, 'montante']) {
    const saved = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v, a: 'greatsword', f, b: { profile } })))?.config;
    const again = saved && decodeSwordHash(encodeSwordHash(saved))?.config;
    if (!saved || size(saved) !== canon(profile ? [122, 4.8, own[2], own[3]] : own) || canon(again) !== canon(saved)
      || bladeSpec(applyForm(saved, currentForm(saved)!)).length !== bladeSpec(baseFor('greatsword', f)).length) console.error('[shareUrl] a two-hander shared earlier changed size', f, v, profile);
  }
  // Each released falchion blade on every Form: length, width at the hilt and at the widest, in cm. A new link carries the new one.
  const blades = { cleaver: [[74, 3.8, 10.8], [74, 3.8, 10.85]], narrow: [[80, 4.8, 5.59], [80, 4.8, 5.6]], short: [[64, 5.5, 9.89], [64, 5.5, 9.89]], messer: [[101, 4.4, 4.49], [101, 4.4, 5.43]] };
  const measure = (c: SwordConfig) => {
    const s = bladeSpec(c), widths = Array.from({ length: 101 }, (_, i) => { const w = halfWidths(s, i / 100); return w.spine + w.edge; });
    return canon([s.length, widths[0], Math.max(...widths)].map((m) => Math.round(m * 1e4) / 100));
  };
  for (const { id } of FORMS.falchion) for (const [profile, [first, now]] of Object.entries(blades)) {
    for (const v of [1, 2, 3]) {
      const saved = decodeSwordHash('s=' + toBase64Url(JSON.stringify({ v, a: 'falchion', f: id, b: { profile } })))?.config;
      const again = saved && decodeSwordHash(encodeSwordHash(saved))?.config;
      if (!saved || measure(saved) !== canon(first) || canon(again) !== canon(saved)) console.error('[shareUrl] a falchion shared earlier changed its blade', id, v, profile);
    }
    const sword = baseFor('falchion', id), fresh = { ...sword, blade: { ...sword.blade, ...profileBlade(BLADE_PROFILES.falchion!.find((p) => p.id === profile)!) } };
    const back = decodeSwordHash(encodeSwordHash(fresh))?.config;
    if (!back || back.blade.legacySize || measure(back) !== canon(now)) console.error('[shareUrl] a new falchion lost its blade', id, profile);
  }
  const hostile = toBase64Url('{"v":1,"a":"armingSword","g":{"cm":1e9,"style":"nope","mm":{},"__proto__":{"x":1}},"x":{"gripColor":1,"age":1e999},"b":{"length":"huge"}}');
  const got = decodeSwordHash(`s=${hostile}`)?.config, def = baseFor('armingSword');
  if (!got || got.guard.cm !== GUARD_CM[1] || got.guard.style !== def.guard.style || got.guard.mm !== def.guard.mm || got.finish.gripColor !== SWORD_TYPES.armingSword.defaults.finish.gripColor
    || got.finish.age !== def.finish.age || got.blade.length !== def.blade.length || Object.hasOwn(got.guard, 'x')) console.error('[shareUrl] a hostile link was not contained', got);
}
