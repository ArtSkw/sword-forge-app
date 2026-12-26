// Preserve the two long planes even when both reflect the forge window.
// The fuller has a duller floor and a narrow, bright lip.
export const BLADE_REFLECTION = /* glsl */ `
          #ifdef SURF_HERO
            if (uHandAndHalf) {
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
        if (uBlued || uRaised || uChased) {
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
          vec3 file = texture2D(uHeroMap, path / vec2(.04, .025)).rgb;
          float pass = texture2D(uHeroMap, path / vec2(.032, .046) + .43).r;
          float centre = uBlued ? 1. : mix(1., smoothstep(.001, .008, radius), vWire.w);
          float brush = mix(1., .56 + .48 * pressure, vWire.w);
          filing = (.56 * file.r + .44 * pass - .5) * centre * brush * uHeroReady;
          pressure = (.16 * (file.b - .5) + .06 * pressure) * uHeroReady;
          filing *= .32 + .38 * smoothstep(.31, .75, file.b);
          // A few short slips of the stone on the flats. Fade them below
          // the pixel footprint before they can sparkle in the distance.
          if (uBlued || (uRaised && vWire.w > .5)) {
            vec2 mm = path * 1000.;
            vec3 along = mm.x - vec3(-12., 6., 8.);
            vec3 across = mm.y - vec3(9.2, -3.2, -3.7) + along * vec3(.33, -.11, -.16);
            vec3 width = max(fwidth(across), vec3(.095));
            vec3 line = (1. - smoothstep(vec3(0.), width, abs(across))) * .095 / width;
            line *= 1. - smoothstep(vec3(0.), vec3(5., 8., 4.), abs(along));
            filing -= dot(line, vec3(.93, .76, .64)) * (1. - aPatina);
          }
          if (uTurned) {
            // Short passes on the rotating face, burnished through at the centre.
            float r = radius * 1000.;
            float face = smoothstep(.55, .97, abs(vSurfNormal.z)) * smoothstep(1., 5., r);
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

export const HANDLED_CORD = /* glsl */ `
        if (uBlued || uChased) {
          float valley = 1. - smoothstep(.28, .61, relief.b);
          if (uBlued && uHiltB.z > .5) {
            float black = dot(diffuseColor.rgb, vec3(.24,.56,.2));
            diffuseColor.rgb = vec3(.009,.008,.0075) + black * vec3(.45,.44,.47);
          }
          diffuseColor.rgb *= 1. - (uBlued ? .4 : .16) * valley - .22 * hem;
          hand = clamp(.31 + .59 * crown - .72 * valley, 0., 1.) * (1. - aPatina);
        }
        if (uRaised) {
          float touch = smoothstep(.31, .88, vWire.x + .51 * (abrasion - .5));
          float nap = touch * smoothstep(.39, .66, relief.b) * (1. - aPatina);
          diffuseColor.rgb *= (1. - .23 * touch - .12 * cavity) * vec3(.96,.96,.85);
          diffuseColor.rgb += vec3(.023,.017,.012) * nap;
          hand *= .58;
        }`;
