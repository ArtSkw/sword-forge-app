// Preserve the two long planes even when both reflect the forge window.
// The fuller has a duller floor and a narrow, bright lip.
export const BLADE_REFLECTION = /* glsl */ `
          #ifdef SURF_HERO
            if (uBastardType) {
              float floorMask = smoothstep(.04, .72, vSurfRecess);
              float grind = .047 * fGrind + .041 * (pressure - .5);
              float start = .31 + .055 * uFinD.w - .09 * fFacet - .088 * floorMask;
              float over = max(0., peak - start);
              float knee = 3.35 - .31 * uFinD.w + .98 * fFacet + 1.35 * floorMask;
              rolloff = (peak - over + over / (1. + knee * over)) / max(peak, .00001);
              rolloff *= .94 + grind + .11 * ridge + .097 * vSurfEdge - .119 * fFacet - .15 * floorMask;
              #ifdef USE_CLEARCOAT
                clearcoatSpecularDirect *= rolloff;
                clearcoatSpecularIndirect *= rolloff;
              #endif
            }
          #endif`;

// Follow the turning of a wheel, the length of a quillon or the long facets
// of the pear. Break up the file marks where the next pass overtook them.
export const FILING = /* glsl */ `
        if (uHandStock > .5 || uBlued || uRaised || uChased || (uEarly < -.5 && uBastardType)) {
          vec2 pos = vSurfPos.xy;
          vec2 path = pos + vSurfPos.z * vec2(.15, .41);
          float radius = length(pos);
          if (vWire.w > .5) {
            if (uBlued) {
              path = vSurfPos.yx + vSurfPos.z * vec2(.13, .57);
            } else {
              // The wheel was polished with short overlapping passes.
              float angle = -.27;
              path = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * pos;
              path.y += .17 * vSurfPos.z;
            }
          }
          if (uHandStock > .5) {
            // Let the strokes follow the return across the narrow face too.
            path = uHandStock > 1.5 ? pos + vec2(.18, .27) * vSurfPos.z
              : vEngraveUv;
          }
          if (uBlued && vWire.w < .5) path = pos;
          vec2 stroke = uHandStock > .5 ? vec2(.084, .019) : vec2(.04, .025);
          vec3 file = texture2D(uHeroMap, path / stroke).rgb;
          float pass = texture2D(uHeroMap, path / vec2(.032, .046) + .43).r;
          float centre = uBlued ? 1. : mix(1., smoothstep(.001, .008, radius), vWire.w);
          float brush = mix(1., .56 + .48 * pressure, vWire.w);
          filing = (.56 * file.r + .44 * pass - .5) * centre * brush * uHeroReady;
          pressure = (.16 * (file.b - .5) + .06 * pressure) * uHeroReady;
          filing *= .32 + .38 * smoothstep(.31, .75, file.b);
          if (uHandStock > .5) {
            filing = (.52 * file.r + .19 * pass - .355) * uHeroReady;
            if (uHandStock > 1.5) filing *= 1. - .79 * smoothstep(.47, .94, abs(vSurfNormal.y));
            #ifdef SURF_FALCHION
            // The face chart collapses across the top of a flat arm.
            // There the file travels in the same direction across its depth.
            else {
              vec2 top = vec2(path.x, vSurfPos.z);
              float strokes = texture2D(uHeroMap, top / stroke).r - .5;
              filing = mix(.43 * strokes * uHeroReady, filing, smoothstep(.13, .76, abs(vSurfNormal.z)));
            }
            #endif
          }
          // A few short slips of the stone on the flats. Fade them below
          // the pixel footprint before they can sparkle in the distance.
          if (uHandStock > 1.5 || ((uBlued || uRaised) && vWire.w > .5)) {
            vec2 mm = path * 1000.;
            vec3 along = mm.x - vec3(-12., 6., 8.);
            vec3 across = mm.y - vec3(9.2, -3.2, -3.7) + along * vec3(.33, -.11, -.16);
            vec3 width = max(fwidth(across), vec3(.095));
            vec3 line = (1. - smoothstep(vec3(0.), width, abs(across))) * .095 / width;
            line *= 1. - smoothstep(vec3(0.), vec3(5., 8., 4.), abs(along));
            filing += dot(line, vec3(.62, .53, .42)) * (1. - aPatina);
          }
          if (uTurned) {
            // Short passes on the rotating face, burnished through at the centre.
            float r = radius * 1000.;
            float face = smoothstep(.55, .97, abs(vSurfNormal.z)) * smoothstep(1., 5., r);
            if (uHandStock > 1.5) {
              filing *= 1. - .86 * face;
              face *= .48;
            }
            float contact = smoothstep(.23, .79, file.b + .13 * sin(1.7 * r));
            float visible = 1. - smoothstep(.09, .31, fwidth(r));
            float rings = texture2D(uHeroMap, vec2(path.x / .075, r / 22.)).r - .5;
            filing += face * (.37 + contact) * (rings * .88 * uHeroReady
              + visible * (.085 * sin(15.7 * r) + .067 * cos(11.9 * r + file.b)));
            filing += face * .17 * (file.b - .5) * uHeroReady;
          }
          hMarks = .12 * filing;
          pits *= .09;
        }`;

export const HANDLED_HIDE = /* glsl */ `
        if (uBlued || uChased) {
          float valley = 1. - smoothstep(.28, .61, relief.b);
          if (uBlued && uHiltB.z > .5) {
            float black = dot(diffuseColor.rgb, vec3(.24,.56,.2));
            diffuseColor.rgb = vec3(.009,.008,.0075) + black * vec3(.45,.44,.47);
          }
          diffuseColor.rgb *= 1. - .16 * valley - .22 * hem;
          hand = clamp(.31 + .59 * crown - .72 * valley, 0., 1.) * (1. - aPatina);
        }`;

// Stoned planes catch the light even under a dark oxide. Keep the
// brushed highlights separate from the deeper shadow at the seat.
export const STOCK_METAL = /* glsl */ `
        #if defined(SURF_BASTARD) || defined(SURF_FALCHION)
          if (uHandStock > .5) {
            float polish = clamp(.24 + .48 * hEdge + .34 * (relief.b - .5) + .17 * pressure, 0., 1.);
            if (hBlackK > .5) {
              diffuseColor.rgb = mix(vec3(.057, .055, .052), vec3(.24, .234, .227), polish) * (1. - .65 * seat);
              hScale = 0.;
              hRough = -.167 - .112 * polish + .11 * cavity;
            }
            float glint = smoothstep(.12, .39, filing) * (.31 + .78 * polish);
            diffuseColor.rgb *= 1. + .19 * filing + .28 * glint;
            hRough -= .14 * filing + .065 * glint;
          }
        #endif`;
