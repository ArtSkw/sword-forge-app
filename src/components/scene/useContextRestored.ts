import { useEffect, useState } from 'react';
import { useThree } from '@react-three/fiber';

/**
 * How many times the browser has taken the graphics context away and given it back (phones do, for a tab left in the
 * background). three.js uploads meshes and textures again by itself, but what was drawn once into a render target
 * (the environment light, the shadow) is gone: whatever holds one draws it again when this number changes.
 */
export function useContextRestored() {
  const canvas = useThree((s) => s.gl.domElement);
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const on = () => setTimes((n) => n + 1);
    canvas.addEventListener('webglcontextrestored', on);
    return () => canvas.removeEventListener('webglcontextrestored', on);
  }, [canvas]);
  return times;
}
