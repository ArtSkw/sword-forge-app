// Red is the graver's pressure, green the champlevé bed and blue the gilt reserve.
// The two discs use their own charts. The dragons and the guilloche are projected
// separately so a feather can run all the way into a turned tip.
export const falchionCuts = /* glsl */ `
    vec2 eSlope = vec2(0.);
    bool cutSlope = uEngOn.x > 2.5;
    if (uEngOn.x > 2.5) {
      vec3 n = normalize(vSurfNormal);
      vec3 p = vSurfPos * 1000.;
      vec2 uv = vSurfUv;
      float show = 1.;
      bool wheel = uEngOn.w == 3.;
      if (wheel) {
        vec2 face = vSurfPos.xy / uEngA.x;
        uv = .5 + .5 * face;
        show = uEngReady * (1. - smoothstep(.972, 1., length(face)));
      } else if (uEngOn.w < .5) {
        float crown = step(abs(n.z), -n.y);
        vec2 face = vec2(abs(p.x) + 2., p.y + 11.);
        vec2 top = vec2(abs(p.x) + 2., 38. + 6.8 * p.z / max(3., 9.5 - 6.5 * pow(abs(p.x) / 84., 1.68)));
        uv = mix(face, top, crown) / vec2(88., 48.);
        show = smoothstep(.56, .87, max(abs(n.z), -n.y));
      } else {
        show = smoothstep(.21, .71, abs(n.z));
      }
      vec3 cut = texture2D(uEngMap, uv).rgb;
      vec3 rim = texture2D(uEngMap, uv, 1.72).rgb;
      float ink = (1. - cut.r) * show;
      float touch = surfNoise(p * .41);
      float depth = mix(.95, .37, aRust) * (1. - .38 * hEdge) * (.65 + .52 * touch + .19 * hT.b);
      float bed = smoothstep(.03, .97, cut.g) * show;
      float raised = max(0., cut.b - bed) * step(.5, uEngOn.w) * (1. - step(.5, uv.x));
      float reliefHeight = max(0., cut.b - rim.g) * raised;
      sField = uEngA.y * bed;
      eWall = abs(cut.g - rim.g) * show;
      sCut = wheel ? ink * (1. - uEngA.y) * depth : max(ink, .74 * bed * (1. - uEngA.y)) * depth;
      eHalo = max(0., cut.r - rim.r) * show;
      eKeep = .12;
      eGloss = .57;
      // Sample opposite lips on the developed metal. Screen-space
      // derivatives of the fine cuts would pair up adjacent pixels.
      vec2 texel = wheel ? vec2(.0038) : vec2(.00106, .00212);
      vec2 du = vec2(texel.x, 0.), dv = vec2(0., texel.y);
      vec2 slope = vec2(
        dot(texture2D(uEngMap, uv + du).rg - texture2D(uEngMap, uv - du).rg, vec2(.44, -.65)),
        dot(texture2D(uEngMap, uv + dv).rg - texture2D(uEngMap, uv - dv).rg, vec2(.44, -.65)));
      vec2 dx = dFdx(uv) / texel, dy = dFdy(uv) / texel;
      eSlope = vec2(dot(dx, slope), dot(dy, slope)) * depth * show * .73
             * (1. - smoothstep(1.7, 5., max(length(dx), length(dy))));
      // The unfilled recess keeps a matt floor. A little bright metal
      // survives where the graver turned and left a lip on one side.
      diffuseColor.rgb *= 1. + .91 * eHalo - .88 * min(1., sCut);
      if (uEngOn.w < 1.5) {
        float oxide = sCut * (1. - raised) * smoothstep(.38, .82, touch);
        float copper = smoothstep(.013, .12, diffuseColor.r - diffuseColor.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.034, .062, .046), .53 * copper * oxide);
      }
      diffuseColor.rgb += uEngOn.y * vec3(.064, .059, .053) * sCut;
      if (uEngOn.w == 1.) {
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .372, .077) * (.58 + .53 * reliefHeight) * (1. - .74 * ink), .84 * raised * (1. - aPatina));
      }
    } else`;

export const falchionMetal = /* glsl */ `
          {
            // The broad facets are stoned along the bar. The file teeth
            // break the specular lobe, leaving the colour of the metal even.
            float rub = smoothstep(.1, .78, hEdge + .21 * hBlack + .12 * hCast);
            float polish = (1. - cavity) * (.26 + .74 * rub);
            float line = relief.b - .5;
            diffuseColor.rgb = stock * (.79 + .18 * polish + .085 * filing + .037 * hCast
                                - .37 * cavity - .27 * hScale - .18 * hFrost);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .139, .115), vWire.z);
            hRough = .035 - .077 * polish - .18 * filing - .046 * line + .18 * cavity
                   + .038 * hBlack + .049 * hScale + .077 * vWire.z + .08 * hFrost;
          }`;

export const falchionGlass = /* glsl */ `
      if (uEngOn.x > 2.5) {
        // Light returned through the enamel takes the colour of the glass.
        // Leave the small first-surface reflection clear.
        vec3 tint = .155 + 4.3 * diffuseColor.rgb;
        reflectedLight.indirectSpecular *= mix(vec3(1. - .44 * sCut), tint, sField);
        reflectedLight.directSpecular *= 1. - .61 * sField - .37 * sCut;
      }`;

export const falchionGrip = /* glsl */ `
      {
        float grain = relief.b - .5;
        if (uFalchion > 2.5) {
          hand = (.39 + .48 * palm) * (1. - aPatina);
          diffuseColor.rgb *= max(.31, .82 + 1.49 * grain);
        } else if (uFalchion > 1.5) {
          float oil = .44 * palm + .46 * hem + .15 * hiltSample(.034).a;
          // Pores follow the long fibres continuously across the UV seam.
          float angle = 6.2831853 * vSurfUv.x;
          float arc = angle + .026 * sin(3. * angle + 31. * vSurfPos.y) + .008 * sin(9. * angle - 94. * vSurfPos.y);
          vec3 board = vec3(cos(arc), sin(arc), vSurfPos.y);
          float fibre = surfNoise(board * vec3(58., 58., 72.));
          float ray = surfNoise(board * vec3(143., 143., 209.));
          float pore = (.21 + .89 * ray) * smoothstep(.45, .81, fibre)
                     * (1. - smoothstep(.011, .026, fwidth(arc)));
          diffuseColor.rgb *= max(.23, 1.04 + 1.69 * grain - .58 * pore) * (1. - .43 * oil);
          diffuseColor.rgb *= mix(vec3(.74, .6, .39), vec3(1.21, 1.47, 1.02), relief.b);
          hand = (.63 + .83 * palm + .74 * grain - .39 * pore) * (1. - aPatina);
        } else {
          diffuseColor.rgb *= max(.16, .86 + 1.83 * grain);
          diffuseColor.rgb += vec3(.006, .0036, .0023) * (.55 + grain) * (.6 + .4 * palm) * (1. - cavity);
          hand += .53 * grain;
        }
      }`;

// Long, slightly crossing passes of the polishing stone. The reflection
// travels with the blade as it turns in the light.
export const falchionPolish = /* glsl */ `
    float lengthwise = station * 10.7 + .47 * across;
    float stoneDrift = .096 * sin(lengthwise) - .046 * cos(1.68 * lengthwise + .23 * across);
    honing = .042 * honing + (stoneDrift + .009 * fGrind) * (1. - .68 * vSurfEdge);
    normal = normalize(normal + vSurfAxis * (.047 * cos(1.24 * lengthwise) - .013 * sin(2.07 * lengthwise)));`;

export const falchionDragon = /* glsl */ `
        {
          // Keep the parent metal on the sidewalls. Oxide collects in the floor.
          float floorInk = smoothstep(.33, .85, 1. - eBlur.r);
          eKeep = .16 * floorInk;
          sCut = eIn * smoothstep(.04, .98, eInk) * (1. - .31 * aRust);
          eCol = diffuseColor.rgb * mix(.65, .115, floorInk) * (.54 + .64 * eN2);
          eCol += uEngOn.y * vec3(.068, .059, .048) * (1. - .62 * floorInk);
          diffuseColor.rgb *= 1. + .71 * eHalo;
          // Read the two sides of the cut in atlas space so even the
          // foreshortened wing tips carry a continuous lip.
          cutSlope = true;
          vec2 stepUV = vec2(.0014, .00124);
          vec2 x = vec2(stepUV.x, 0.), y = vec2(0., stepUV.y);
          vec2 grad = vec2(texture2D(uEngMap, eUv+x, .65).r - texture2D(uEngMap, eUv-x, .65).r,
                           texture2D(uEngMap, eUv+y, .65).r - texture2D(uEngMap, eUv-y, .65).r);
          vec2 dx = dFdx(eUv) / stepUV, dy = dFdy(eUv) / stepUV;
          eSlope = vec2(dot(dx, grad), dot(dy, grad)) * .64 * eDepth * eIn
                 * (1. - smoothstep(1.7, 4., max(length(dx), length(dy))));
        }`;

// Broad bands of light that travel along the faces, broken by the grind.
export const falchionLight = /* glsl */ `
          float incidence = 10.7 * station + .47 * across + 2.4 * dot(vSurfAxis, normalize(vViewPosition));
          float band = sin(incidence) - .42 * cos(1.71 * incidence + .3 * across);
          float stoneLight = .81 + .094 * fGrind - .33 * scuff + .085 * pressure
                           + .29 * band * (1. - .68 * vSurfEdge) * finKeep;
          rolloff *= stoneLight / (1. + .24 * max(0., peak - .56));`;
