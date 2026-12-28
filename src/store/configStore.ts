import { create } from 'zustand';
import { SWORD_TYPES } from '../presets/swordTypes';
import { applyForm, currentForm, formsOf } from '../lib/forms';
import { carryEngraving } from '../lib/falchion';
import { decodeSwordFromUrl, encodeSwordUrl } from '../lib/shareUrl';
import type { BladeShape, RicassoCover, StationId } from '../presets/forge';
import type { Section } from '../presets/bladeSections';

export type ArchetypeKey =
  | 'armingSword'
  | 'longsword'
  | 'bastardSword'
  | 'vikingSword'
  | 'falchion'
  | 'estoc'
  | 'greatsword';

export type BladeLength = 'short' | 'medium' | 'long' | 'extraLong';
export type BladeWidth = 'narrow' | 'standard' | 'wide';
export type FullerStyle = 'none' | 'single' | 'double' | 'decorative';
export type GuardStyle =
  | 'vikingBar' | 'vikingCurved' | 'longBar' | 'bowtie' | 'curvedDown' | 'roundCross'
  | 'recurved' | 'flatBroad' | 'arched' | 'longQuillons' | 'scottish';
// Guard ends: plain domed, a ball knob, a turned (baluster) finial, flared, hooked toward the blade, a quatrefoil plate.
export type GuardTerminal = 'plain' | 'knob' | 'finial' | 'flared' | 'hooked' | 'quatrefoil';
export type GripLength = 'short' | 'long';
export type GripShape = 'straight' | 'swell' | 'waisted' | 'twoStage';
// Falchion only: a knife hilt (Messer) instead of a sword hilt, with its cap bent into a beak or plain.
export type MesserCap = 'beak' | 'cylinder';
export type PommelStyle =
  | 'wheel'
  | 'disc'
  | 'scentStopper'
  | 'brazilNut'
  | 'fishtail'
  | 'ornate'
  // Viking hilts: a pommel crown riveted to its own upper guard (Petersen types H, S and K)
  | 'pyramid'
  | 'lobed3'
  | 'lobed5'
  // c. 1500 South German / Swiss: a pear-shaped pommel with spiral flutes
  | 'writhen';
// The four named stages of a sword's life, used for tables and labels; the sword itself carries a continuous age.
export type SwordCondition = 'pristine' | 'used' | 'battleWorn' | 'ancient';
export type SteelFinish = 'polished' | 'satin' | 'patternWelded';
export type HardwareTone = 'steel' | 'brass' | 'bronze' | 'darkIron' | 'gilt';
// Viking wire inlay on the guards and the cap (drawn in surface.ts): silver bars in offset courses, or small dark
// lozenges in a silver skin. Only on iron fittings (INLAY_TONES).
export type WireInlay = 'stripes' | 'lozenge';
export type GripMaterial = 'leather' | 'wood' | 'cord' | 'wire';

export type GuardMm = { high: [number, number]; deep: [number, number]; point?: number; holdsGrip?: boolean };

export interface SwordConfig {
  archetype: ArchetypeKey;
  // form: the named starting point (presets/catalogue.ts). profile: the named blade (Geibig / Oakeshott);
  // shape overrides the archetype taper.
  form?: string;
  // section / ricasso / flame: the user's choices on top of the profile (omitted = the profile's own).
  blade: { length: BladeLength; width: BladeWidth; fuller: FullerStyle; profile?: string; shape?: BladeShape; section?: Section; ricasso?: 'none' | RicassoCover; flame?: boolean;
    legacySize?: true };   // A greatsword or falchion blade shared before the profiles were measured again.
  // terminal / ecusson / rings: omitted = the guard style's own (see lib/hilt.ts).
  // cm: the cross tip to tip (omitted = the guard style's own length on this type).
  // mm: the cross's measured section, its height along the blade and its depth front to back, [centre, ends] in mm,
  // and the height a hooked end tapers to at its point (omitted = the guard style's own); holdsGrip: the grip runs
  // straight into this cross, with no collar between (choosing another cross brings the collar back).
  guard: { style: GuardStyle; engraved?: boolean; terminal?: GuardTerminal; ecusson?: boolean; rings?: 1 | 2; wire?: WireInlay; cm?: number; mm?: GuardMm };
  // shape omitted = the type's own (GRIP_SHAPES); hilt 'messer' = riveted scales, Nagel and cap (falchion).
  // cm: the grip's length (omitted = the type's own, SwordPreset.gripCm).
  grip: { length: GripLength; shape?: GripShape; hilt?: 'messer'; cap?: MesserCap; cm?: number };
  // enamel: the engraved medallion's recesses filled with coloured enamel (champlevé).
  pommel: { style: PommelStyle; engraved?: boolean; enamel?: 'azure' | 'gules' };
  finish: {
    age: number;              // 0 = from the forge … 1 = excavated (see AGE_STOPS)
    steelFinish: SteelFinish;
    hardwareTone: HardwareTone;
    gripMaterial: GripMaterial;
    legacyGoldWire?: true;   // A gilt wire grip shared before silver was introduced.
    gripColor: string;
  };
}

interface ConfigStore {
  config: SwordConfig;
  // Optional custom name inscribed by the user on keepsakes, Armory Card, and shared links.
  bladeName: string;
  setBladeName: (name: string) => void;
  setArchetype: (key: ArchetypeKey) => void;
  setForm: (id: string) => void;
  update: <K extends keyof SwordConfig>(key: K, value: Partial<SwordConfig[K]>) => void;
  viewResetTick: number;
  bumpResetTick: () => void;
  // Back to default: the type as it opens (its first Form), and the camera back to its first view.
  resetSword: () => void;
  // Forge UI state: the part being worked on (edit mode), historical account, and keepsake claim modal.
  station: StationId | null;
  setStation: (id: StationId | null) => void;
  formsOpen: boolean;
  setFormsOpen: (open: boolean) => void;
  reading: boolean;
  setReading: (on: boolean) => void;
  claiming: boolean;
  setClaiming: (on: boolean) => void;
  // A short message over the forge that goes by itself ('' is none).
  notice: string;
  setNotice: (text: string) => void;
  // True while the 4K keepsake renderer temporarily takes over the WebGL canvas.
  exporting: boolean;
  setExporting: (on: boolean) => void;
  // True while Claim's finished set covers the whole screen: the scene stops rendering and the background video pauses.
  covered: boolean;
  setCovered: (on: boolean) => void;
  // Phones: the edit sheet's height in px, so the camera frames the sword in the space above it.
  sheetPx: number;
  setSheetPx: (px: number) => void;
  // True once the user has passed the entry screen; before then, Scene mounts hidden behind it to pre-warm.
  entered: boolean;
  setEntered: (on: boolean) => void;
}

// A type opens on its first Form (the most iconic one).
export function typeConfig(key: ArchetypeKey): SwordConfig {
  const base: SwordConfig = { archetype: key, ...SWORD_TYPES[key].defaults };
  const first = formsOf(base)[0];
  return first ? applyForm(base, first) : base;
}

const SHARED = decodeSwordFromUrl();
const DEFAULT_CONFIG = SHARED?.config ?? typeConfig('armingSword');
const ADDRESS_RESTS_MS = 400;
const DEFAULT_NAME = SHARED?.bladeName ?? '';

export const useConfigStore = create<ConfigStore>((set) => ({
  config: DEFAULT_CONFIG,
  bladeName: DEFAULT_NAME,
  setBladeName: (name) => set({ bladeName: name.slice(0, 40) }),
  setArchetype: (key) => set({ config: typeConfig(key), bladeName: '', station: null }),
  setForm: (id) => set((state) => {
    const form = formsOf(state.config).find((f) => f.id === id);
    return form ? { config: applyForm(state.config, form) } : {};
  }),
  update: (key, value) => set((state) => {
    const config = { ...state.config, [key]: { ...(state.config[key] as object), ...value } };
    if (key === 'finish' && Object.hasOwn(value, 'gripMaterial')) delete config.finish.legacyGoldWire;
    // A Viking cross takes the span of its own pattern when the style changes.
    if (config.archetype === 'vikingSword' && config.guard.style !== state.config.guard.style && !('cm' in value)) {
      const form = currentForm(config);
      config.guard.cm = form && form.guard === config.guard.style ? form.guardCm : undefined;
    }
    return { config: carryEngraving(state.config, config) };
  }),
  viewResetTick: 0,
  bumpResetTick: () => set((s) => ({ viewResetTick: s.viewResetTick + 1 })),
  resetSword: () => set((s) => ({ config: typeConfig(s.config.archetype), bladeName: '', viewResetTick: s.viewResetTick + 1 })),
  station: null,
  setStation: (id) => set({ station: id, reading: false, claiming: false, formsOpen: false }),
  formsOpen: false,
  setFormsOpen: (open) => set({ formsOpen: open }),
  reading: false,
  setReading: (on) => set({ reading: on, station: null, claiming: false, formsOpen: false }),
  claiming: false,
  setClaiming: (on) => set({ claiming: on, station: null, reading: false, formsOpen: false }),
  notice: '',
  setNotice: (text) => set({ notice: text }),
  exporting: false,
  setExporting: (on) => set({ exporting: on }),
  covered: false,
  setCovered: (on) => set({ covered: on }),
  sheetPx: 200,
  setSheetPx: (px) => set({ sheetPx: px }),
  entered: false,
  setEntered: (on) => set({ entered: on }),
}));

// The address and the sword keep together. A link opened in this tab (pasted over the address, or Back) brings its
// sword; while the address carries a sword, it follows the changes made to it, so copying or reloading it gives the
// sword on screen. An address without one stays plain.
if (typeof window !== 'undefined') {
  let timer = 0;
  window.addEventListener('hashchange', () => {
    const linked = decodeSwordFromUrl();
    if (!linked) return;
    // Claim is busy with the sword it opened with: start again on the new one.
    if (useConfigStore.getState().claiming) { window.location.reload(); return; }
    clearTimeout(timer);
    useConfigStore.setState({ config: linked.config, bladeName: linked.bladeName, station: null, reading: false, formsOpen: false });
  });
  useConfigStore.subscribe((s, prev) => {
    if (s.config === prev.config && s.bladeName === prev.bladeName) return;
    clearTimeout(timer);
    // Once the changes rest: browsers limit how often an address may change.
    timer = window.setTimeout(() => {
      if (decodeSwordFromUrl()) window.history.replaceState(window.history.state, '', encodeSwordUrl(s.config, s.bladeName));
    }, ADDRESS_RESTS_MS);
  });
}
