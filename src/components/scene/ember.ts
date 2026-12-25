import * as THREE from 'three';

// Hot metal over a part that has just been swapped (see Beat): a second skin on the part's own geometry. The core is
// the hottest, the edges and the thin places cool first, in uneven patches, from yellow-orange through red to dark;
// where it is hot it hides the metal's own shine, as real heat does. Around it, a faint haze of its light.

const NOISE = /* glsl */`
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

const blend = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

const SKIN = new THREE.ShaderMaterial({
  ...blend, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  uniforms: { heat: { value: 0 } },
  vertexShader: /* glsl */`
    varying vec3 vN, vV, vP;
    void main() {
      vP = position; vN = normalMatrix * normal;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      vV = -mvPosition.xyz;
      gl_Position = projectionMatrix * mvPosition;
    }`,
  fragmentShader: /* glsl */`
    uniform float heat;
    varying vec3 vN, vV, vP;
    ${NOISE}
    void main() {
      float facing = abs(dot(normalize(vN), normalize(vV)));
      float patches = noise(vP * 95.0) * 0.65 + noise(vP * 240.0) * 0.35;
      float t = clamp(heat * (0.24 + 0.7 * smoothstep(0.1, 1.0, facing)) - 0.26 * (patches - 0.25) * smoothstep(0.0, 0.3, heat), 0.0, 1.0);
      // Display colours, not run through the tone mapping: it would wash the reds out to coral.
      vec3 c = mix(vec3(0.0), vec3(0.055, 0.004, 0.001), smoothstep(0.0, 0.22, t));
      c = mix(c, vec3(0.36, 0.035, 0.004), smoothstep(0.18, 0.45, t));
      c = mix(c, vec3(0.86, 0.17, 0.015), smoothstep(0.4, 0.7, t));
      c = mix(c, vec3(1.0, 0.42, 0.075), smoothstep(0.66, 0.95, t));
      // Dark scale over the shine as it cools: a red tint on bright metal would read as pink.
      float cover = 0.9 * smoothstep(0.0, 0.2, max(t, heat * 0.3));
      gl_FragColor = vec4(c * cover, cover);
      #include <colorspace_fragment>
    }`,
});

const HAZE = new THREE.ShaderMaterial({
  ...blend, depthTest: false,
  uniforms: { heat: { value: 0 }, size: { value: 0.1 } },
  vertexShader: /* glsl */`
    uniform float size; varying vec2 vQ;
    void main() {
      vQ = position.xy * 1.0e4;
      vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      mvPosition.xy += vQ * size;
      gl_Position = projectionMatrix * mvPosition;
    }`,
  fragmentShader: /* glsl */`
    uniform float heat; varying vec2 vQ;
    void main() {
      float r = length(vQ), g = max(0.0, exp(-3.6 * r * r) - 0.0273) * heat * heat;
      gl_FragColor = vec4(vec3(0.085, 0.02, 0.003) * g, 0.0);
      #include <colorspace_fragment>
    }`,
});

// The shader sizes the haze; the mesh itself is a speck, so nothing that measures the sword or draws its shadow sees it.
const QUAD = new THREE.PlaneGeometry(2e-4, 2e-4);

/** Both materials, for the programs built ahead (warmPrograms). */
export const emberMaterials = () => [SKIN, HAZE];

const _box = new THREE.Box3(), _one = new THREE.Box3(), _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();

/** The heat over one part: `set` every frame (it follows meshes that come and go), `clear` when it has cooled. */
export function makeEmber(group: THREE.Group) {
  const skin = SKIN.clone(), haze = HAZE.clone(), glow = new THREE.Mesh(QUAD, haze);
  const skins = new Map<THREE.Mesh, THREE.Mesh>();
  glow.frustumCulled = false; glow.renderOrder = 3;
  const cover = (o: THREE.Object3D) => o === glow || o.userData.ember === true;
  return {
    set(heat: number) {
      const meshes: THREE.Mesh[] = [];
      group.traverse((o) => { if ((o as THREE.Mesh).isMesh && !cover(o)) meshes.push(o as THREE.Mesh); });
      for (const [m, s] of skins) if (!meshes.includes(m)) { s.removeFromParent(); skins.delete(m); }
      _box.makeEmpty(); _inv.copy(group.matrixWorld).invert();
      for (const m of meshes) {
        let s = skins.get(m);
        if (!s) { s = new THREE.Mesh(m.geometry, skin); s.userData.ember = true; s.renderOrder = 2; skins.set(m, s); m.add(s); }
        s.geometry = m.geometry;
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        _box.union(_one.copy(m.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(_inv, m.matrixWorld)));
      }
      if (_box.isEmpty()) return;
      if (!glow.parent) group.add(glow);
      _box.getCenter(glow.position);
      const long = _box.getSize(_s).length();
      haze.uniforms.size.value = Math.min(0.13, long * 0.85);
      skin.uniforms.heat.value = heat;
      haze.uniforms.heat.value = heat * Math.min(1, 0.3 / long);   // round air about a whole blade would be a spot on its middle
    },
    clear() {
      for (const s of skins.values()) s.removeFromParent();
      skins.clear(); glow.removeFromParent(); skin.dispose(); haze.dispose();
    },
  };
}
