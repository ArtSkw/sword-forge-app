import { useEffect, useState, type ComponentType } from 'react';
import { AppShell } from './components/ui/AppShell';
import { NoWebGLNote, SceneBoundary, SceneNote } from './components/ui/SceneBoundary';
import { hasWebGL } from './lib/webgl';

// The 3D scene (three/R3F/drei) is the bulk of the bundle. Start fetching it at
// boot so the entry screen paints first; it is ready long before the user clicks in.
// No React.lazy/<Suspense> on purpose: drei's <Environment> suspends inside the
// Canvas, and an outer Suspense boundary makes R3F unmount its root and force a
// WebGL context loss under StrictMode.
// After a new deploy, a page loaded from the cache may ask for a scene chunk that no longer exists: reload
// once to fetch the new build (a flag stops a reload loop). If it still does not come, the forge says so.
const scenePromise = import('./components/scene/Scene').catch((err) => {
  let reloaded = false;
  try { reloaded = sessionStorage.getItem('scene-reload') === '1'; sessionStorage.setItem('scene-reload', '1'); } catch { /* storage blocked */ }
  if (!reloaded) { location.reload(); return null; }
  throw err;
});

// Dev only: ?studio renders one sword part alone, for the part cards (see src/dev/PartStudio.tsx).
const STUDIO = import.meta.env.DEV && new URLSearchParams(location.search).has('studio');

export default function App() {
  const [Studio, setStudio] = useState<ComponentType | null>(null);
  useEffect(() => { if (STUDIO) import('./dev/PartStudio').then((m) => setStudio(() => m.default)); }, []);
  const [Scene, setScene] = useState<ComponentType | null>(null);
  const [missing, setMissing] = useState(false);
  const [webgl] = useState(hasWebGL);

  useEffect(() => {
    let active = true;
    scenePromise.then((m) => {
      if (!m) return; // reloading
      try { sessionStorage.removeItem('scene-reload'); } catch { /* storage blocked */ }
      if (active) setScene(() => m.Scene);
    }).catch(() => { if (active) setMissing(true); });
    return () => {
      active = false;
    };
  }, []);

  if (STUDIO) return Studio ? <Studio /> : null;
  return (
    <AppShell>
      {!webgl ? <NoWebGLNote />
        : missing ? <SceneNote>The sword did not load. Check your connection, then reload the page.</SceneNote>
          : Scene && <SceneBoundary><Scene /></SceneBoundary>}
    </AppShell>
  );
}
