/** Asked before the scene mounts: the canvas makes its context in a promise, whose failure no error boundary sees. */
export function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch { return false; }
}
