import type { GripMaterial, GuardStyle, PommelStyle, SwordConfig } from '../../store/configStore';
import { GRIPS, GUARDS, MESSER_CAPS, POMMELS, STEELS, inlayOffered } from '../../presets/forge';
import { GUARDS_BY_TYPE } from '../../presets/guardShapes';
import { offersPatternWelded } from '../../presets/finishCharacter';
import { currentForm, keepsGuard, profilesOf, woodIsHorn } from '../../lib/forms';
import { greatParts, isFormBar } from '../../lib/greatsword';
import { falchionParts, isFormCross } from '../../lib/falchion';
import { wearsModelledLongBar } from '../../lib/hilt';

const BASE = import.meta.env.BASE_URL;

/** The cross a falchion's guard card stands for. A style not worn yet is shown as it would arrive. */
export function falchionCross(config: SwordConfig, style: GuardStyle) {
  const form = currentForm(config);
  const guard = style === config.guard.style ? config.guard : { ...config.guard, style, mm: style === form?.guard ? form.guardMm : undefined };
  return falchionParts({ ...config, guard }).cross;
}

export function guardArtName(config: SwordConfig, style: GuardStyle): string {
  const arch = config.archetype, form = currentForm(config);
  const hersirInlay = inlayOffered(config) && config.guard.wire === 'stripes';
  if (arch === 'greatsword' && form?.guard === style && isFormBar(greatParts({ ...config, guard: { ...config.guard, style } })!.bar)) {
    return `guard-greatsword-${form.id}`;
  }
  if (arch === 'falchion' && form && isFormCross(falchionCross(config, style))) return `guard-falchion-${form.id}`;
  if (arch === 'vikingSword' && form?.guard === style && form.id === config.form) {
    // A switch back restores the Form's span. An older Gicelin can still wear the stock long bar.
    const guard = config.guard.style === style ? config.guard : { ...config.guard, style, cm: form.guardCm, mm: form.guardMm };
    const ownFinish = form.id === 'hersirH' ? hersirInlay : form.id !== 'frankishFive' || config.finish.hardwareTone === form.fittings;
    if (ownFinish && keepsGuard({ ...config, guard }, form)) return `guard-vikingSword-${form.id}`;
  }
  return `guard-${arch}-${style}${arch === 'armingSword' && style === 'longBar' && wearsModelledLongBar(config, style) !== 'cross' ? '-plain' : ''}`;
}

export function pommelArtName(config: SwordConfig, style: PommelStyle): string {
  const arch = config.archetype, form = currentForm(config);
  const hersirInlay = inlayOffered(config) && config.guard.wire === 'stripes';
  if (arch === 'greatsword') return `pommel-greatsword-${form && form.id === config.form && form.pommel === style ? form.id : style}`;
  if (arch === 'falchion') {
    const { disc } = falchionParts({ ...config, pommel: { ...config.pommel, style } });
    return `pommel-falchion-${form && (disc === 'arms' || disc === 'beasts') ? form.id : style}`;
  }
  if (arch === 'armingSword') return style === 'wheel' ? 'pommel-wheel' : `pommel-armingSword-${style}`;
  if (arch === 'vikingSword' && form?.pommel === style && form.id === config.form) {
    // The Kent crown has its own die. The other three share their shape with a plain steel choice.
    const own = form.id === 'hersirH' ? hersirInlay : form.id === 'jarlThree' || config.finish.hardwareTone === form.fittings;
    if (own) return `pommel-vikingSword-${form.id}`;
  }
  return `pommel-${arch}-${style}`;
}

export function gripArtName(config: SwordConfig, material: GripMaterial): string {
  const arch = config.archetype, form = currentForm(config);
  if (material === 'wood' && woodIsHorn(config)) return 'grip-longsword-milanese';
  // These Forms have a grip colour of their own, unlike the type's picture of the material.
  if (form && material === form.grip && ['whittlesea', 'italianGothic', 'gothicStiff', 'earlyTwoHander'].includes(form.id)) return `grip-${arch}-${form.id}`;
  if (arch === 'armingSword') return material === 'leather' ? 'grip-leather' : `grip-armingSword-${material}`;
  if (arch === 'falchion') {
    // The Messer's tooled leather, the Thorpe's ribbed hide and the bare scales of a knife hilt look unlike the type's own wraps.
    const { handle, knife } = falchionParts({ ...config, finish: { ...config.finish, gripMaterial: material } });
    return `grip-falchion-${form && (handle === 'scales' || handle === 'hide') ? form.id : knife && material === 'wood' ? 'scales' : material}`;
  }
  return `grip-${arch}-${material}`;
}

/** Exact URLs of every part card picture offered for the current sword (single source of truth for idle prefetch). */
export function archetypePartArtUrls(config: SwordConfig): string[] {
  const arch = config.archetype;
  const urls: string[] = [];
  const add = (name: string) => urls.push(`${BASE}parts/${name}.webp`);
  for (const p of profilesOf(config)) add(`blade-${arch}-${p.id}`);
  for (const g of GUARDS) if (GUARDS_BY_TYPE[arch].includes(g.id)) add(guardArtName(config, g.id));
  if (config.grip.hilt === 'messer') {
    for (const m of MESSER_CAPS) add(`cap-${m.id}`);
  } else {
    for (const p of POMMELS) add(pommelArtName(config, p.id));
  }
  for (const g of GRIPS) {
    if (config.grip.hilt !== 'messer' || g.id === 'wood' || g.id === 'leather') add(gripArtName(config, g.id));
  }
  for (const s of STEELS) if (s.id !== 'patternWelded' || offersPatternWelded(arch)) add(`steel-${s.id}`);
  return urls;
}
