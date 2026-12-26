import { useEffect, useState, useSyncExternalStore } from 'react';
import type { BufferGeometry } from 'three';
import { falchionParts } from '../../lib/falchion';
import type { SwordConfig } from '../../store/configStore';

export const falchionFiles = {
  raisedWheel: 'falchion-wheel', ornateWheel: 'falchion-ornate', stopper: 'falchion-stopper',
  nut: 'falchion-nut', tail: 'falchion-tail', twist: 'falchion-twist', peak: 'falchion-peak',
  three: 'falchion-three', five: 'falchion-five', wire: 'falchion-wire', cord: 'falchion-cord',
  conyers: 'falchion-conyers', arms: 'falchion-arms', ash: 'falchion-ash',
  pierced: 'falchion-pierced', beasts: 'falchion-beasts', hide: 'falchion-hide',
  messer: 'falchion-messer', scales: 'falchion-scales', tang: 'falchion-tang', nagel: 'falchion-nagel',
  beak: 'falchion-beak', cylinder: 'falchion-cylinder', stud: 'falchion-stud',
  barPlain: 'falchion-bar-plain', barKnob: 'falchion-bar-knob', barFlared: 'falchion-bar-flared',
  barFinial: 'falchion-bar-finial', barHooked: 'falchion-bar-hooked', barLeaf: 'falchion-bar-quatrefoil',
};
type Part = keyof typeof falchionFiles;
export type FalchionSet = Partial<Record<Part, BufferGeometry>>;
const empty: FalchionSet = {};

function selection(c: SwordConfig) {
  const { cross, disc, handle, knife } = falchionParts(c);
  const parts: Part[] = [];
  if (cross) parts.push(cross);
  if (disc) parts.push(disc);
  if (handle) parts.push(handle);
  if (knife) {
    parts.push('tang', 'nagel', c.grip.cap ?? 'beak');
    const material = c.finish.gripMaterial;
    if (material === 'wood') parts.push('stud', 'ash');
    if (material === 'wire' || material === 'cord') parts.push(material);
  }
  return parts;
}

// Each file settles once. Publish the entire fitted hilt together, including
// the maps needed by the selected wrap. A failed set uses the built-in hilt.
export function falchionStore(load: (part: Part) => Promise<BufferGeometry>, subscribe: (f: () => void) => () => void, notify: () => void) {
  const files = new Map<Part, Promise<BufferGeometry>>();
  function request(part: Part) {
    if (!files.has(part)) files.set(part, load(part));
    return files.get(part)!;
  }
  function assembly(parts: Part[]) {
    let ready: FalchionSet | undefined;
    let pending: Promise<void> | undefined;
    return {
      read: () => ready,
      request: () => pending ??= Promise.all(parts.map(request)).then(meshes => {
        ready = Object.fromEntries(parts.map((part, i) => [part, meshes[i]]));
      }, () => { ready = empty; }).then(notify),
    };
  }
  const sets = new Map<string, ReturnType<typeof assembly>>();
  function get(parts: Part[]) {
    const key = parts.join(',');
    if (!sets.has(key)) sets.set(key, assembly(parts));
    return sets.get(key)!;
  }
  function current(config: SwordConfig) {
    return config.archetype === 'falchion' ? get(selection(config)) : undefined;
  }
  function useFalchion(config: SwordConfig) {
    const set = current(config);
    useEffect(() => { set?.request(); }, [set]);
    const meshes = useSyncExternalStore(subscribe, () => set?.read());
    const [last, remember] = useState<{ config: SwordConfig; falchion: FalchionSet }>();
    const waiting = !!set && !meshes && !!last;
    // One deadline, even when several different choices are made in flight.
    useEffect(() => {
      if (!waiting) return;
      const timer = setTimeout(() => remember(undefined), 350);
      return () => clearTimeout(timer);
    }, [waiting]);
    if (waiting) return last;
    if (meshes && meshes !== empty) {
      if (last?.config !== config) remember({ config, falchion: meshes });
    } else if (last) remember(undefined);
    return { config, falchion: meshes ?? empty };
  }
  return {
    useFalchion,
    settle: (config: SwordConfig) => current(config)?.request(),
    forms: [get(['conyers', 'arms', 'ash']), get(['pierced', 'beasts', 'hide']), get(['messer', 'scales', 'tang', 'nagel', 'cylinder'])],
  };
}
