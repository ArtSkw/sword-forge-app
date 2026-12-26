// Follow the uninterrupted lay through the valleys, filtering the finer
// fibres independently from the turn that gives the cord its outline.
export const ESTOC_CORD = /* glsl */ `
          if (uEstocType) {
            float winding = length(vec2(dFdx(gTurn), dFdy(gTurn)));
            float fine = exp(-4.6 * winding * winding);
            float bound = vSurfEdge;
            float ply = 21. * vSurfUv.x + .74 * vSurfUv.y / SURF_WRAP_PITCH;
            float rate = dot(vec2(dFdx(ply), dFdy(ply)), vec2(dFdx(ply), dFdy(ply)));
            gResolve = exp(-6.3 * rate);
            gGroove = .53 * smoothstep(.73, 1., abs(gAcross)) * fine * (1. - bound);
            gCrown = mix(gCrown, 1., bound);
            gPly = 6.283185 * ply + .71 * gFluff * fine;
            float fibre = surfNoise(vSurfPos * 1650.) - .5;
            float strand = mix(1., 1. + .27 * cos(gPly) - .069 * cos(2. * gPly), gResolve);
            float shade = strand + .71 * fibre * exp(-31. * rate) + .43 * gFluff * fine;
            diffuseColor.rgb = mix(diffuse, vec3(dot(diffuse, vec3(.3, .6, .1))), .21);
            diffuseColor.rgb *= mix(1.79, 2.74, fine) * shade * (1. - .55 * gGroove - .18 * bound);
          }`;

// Section through the growth rings of an off-centre billet. The oval
// and the waist cut across successive layers of late wood.
export const ESTOC_WOOD = /* glsl */ `
    if (uEstocType) {
      vec3 p = vSurfPos * 1000.;
      vec2 heart = vec2(5. + 1.9 * sin(.036 * p.y), 9. + 1.2 * cos(.053 * p.y));
      float warp = surfNoise(p * vec3(.18, .026, .18)) - .5;
      float ring = .82 * length(p.xz + heart) + .37 * warp;
      float late = smoothstep(.47, .98, cos(6.283185 * ring)) * (1. - smoothstep(.15, .55, fwidth(ring)));
      float fibre = surfNoise(p * vec3(1.21, .075, 1.21)) - .5;
      diffuseColor.rgb *= (1.26 + .58 * fibre + .34 * warp - .42 * late) * (1. - .38 * vSurfRecess);
    }`;

// The same gold on the sleeve, the cross and the exposed wire.
// The raised, rubbed ribbons lose their gilding first.
export const ESTOC_GILT = /* glsl */ `
vec3 estocGilt(float polish, float shade, float worn) {
  vec3 face = mix(vec3(.48, .239, .061), vec3(.79, .495, .164), clamp(polish, 0., 1.));
  return mix(mix(face, vec3(.097, .032, .007), shade), vec3(.43, .347, .244), worn);
}`;
