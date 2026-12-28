import * as THREE from 'three';

// Hot metal: a part that has just been swapped comes from the fire and cools (see Beat). The heat belongs to the part's
// own material (surface.ts), so its ridges, engraving and brushing stay sharp in the glow: edges and thin places cool
// first, hollows last, from yellow-orange through red to dark. Around the part, a faint haze of its light.

const HEAT = new WeakMap<THREE.Material, { value: number }>();
/** A metal material's own heat (0 cold, 1 from the fire): a uniform, so no swap builds a program. */
export function heatOf(m: THREE.Material) {
  let h = HEAT.get(m);
  if (!h) { h = { value: 0 }; HEAT.set(m, h); }
  return h;
}

/** Laid over the finished metal, after the tone mapping (which would wash the reds out to coral). */
export const HOT_METAL = /* glsl */`
    if (uHeat > 0.) {
      float facing = abs(dot(normal, normalize(vViewPosition)));
      // Long, slow bands of unevenness, with no grid in them.
      vec3 hp = vSurfPos * 62.;
      float drift = sin(hp.x + 1.7 * sin(hp.y * .61 + 1.3)) * sin(hp.y * .83 + 1.4 * sin(hp.z * .9 + hp.x * .47));
      float cools = .30 * (1. - facing) + .22 * clamp(vSurfEdge, 0., 1.) + .07 * drift - .16 * clamp(vSurfRecess, 0., 1.);
      float t = clamp(uHeat * 1.08 - cools * (1.25 - .55 * uHeat), 0., 1.);
      vec3 glow = mix(vec3(0.), vec3(.07, .005, .001), smoothstep(0., .2, t));
      glow = mix(glow, vec3(.38, .036, .004), smoothstep(.16, .44, t));
      glow = mix(glow, vec3(.88, .185, .016), smoothstep(.38, .7, t));
      glow = mix(glow, vec3(1., .46, .09), smoothstep(.66, .96, t));
      // The metal's own light and shade, seen through the glow; dark scale over its shine until it has cooled.
      vec3 cold = gl_FragColor.rgb;
      float shade = dot(cold, vec3(.2126, .7152, .0722));
      glow *= (.52 + .72 * smoothstep(0., .7, shade)) * mix(.62, 1., smoothstep(.1, .8, facing));
      // Dark iron and wire have little light of their own: their relief shows by its slope.
      glow *= 1. + .9 * clamp(dot(normal - nonPerturbedNormal, vec3(-.36, .8, .48)), -.5, .5);
      // (The scale is dark and near neutral: bright steel under a red glow would read as pink.)
      vec3 scale = mix(vec3(1.), vec3(.15, .11, .05), smoothstep(0., .24, uHeat));
      gl_FragColor.rgb = glow + cold * scale * mix(1., .16, smoothstep(.08, .45, t));
    }`;

const blend = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
} as const;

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

/** The haze's material, for the programs built ahead (warmPrograms). */
export const emberMaterials = () => [HAZE];

const _box = new THREE.Box3(), _one = new THREE.Box3(), _inv = new THREE.Matrix4(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();

/** The heat over one part: `set` every frame (it follows meshes that come and go), `clear` when it has cooled. */
export function makeEmber(group: THREE.Group) {
  const haze = HAZE.clone(), glow = new THREE.Mesh(QUAD, haze), hot = new Set<{ value: number }>();
  glow.frustumCulled = false; glow.renderOrder = 3;
  return {
    set(heat: number) {
      _box.makeEmpty(); _inv.copy(group.matrixWorld).invert();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m === glow) return;
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) { const h = heatOf(mat); h.value = heat; hot.add(h); }
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        _box.union(_one.copy(m.geometry.boundingBox!).applyMatrix4(_m.multiplyMatrices(_inv, m.matrixWorld)));
      });
      if (_box.isEmpty()) return;
      if (!glow.parent) group.add(glow);
      _box.getCenter(glow.position);
      const long = _box.getSize(_s).length();
      haze.uniforms.size.value = Math.min(0.13, long * 0.85);
      haze.uniforms.heat.value = heat * Math.min(1, 0.3 / long);   // round air about a whole blade would be a spot on its middle
    },
    clear() {
      for (const h of hot) h.value = 0;
      hot.clear(); glow.removeFromParent(); haze.dispose();
    },
  };
}
