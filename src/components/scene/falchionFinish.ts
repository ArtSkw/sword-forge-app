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
      if (uEngOn.w == 1.) {
        // Small losses start on the exposed edges of the enamel cells.
        float lip = smoothstep(.02, .38, bed - rim.g);
        sField *= 1. - lip * smoothstep(.43, .76, touch) * (.44 + .4 * aPatina);
      }
      eWall = abs(cut.g - rim.g) * show;
      if (uEngOn.w == 1.) eWall += bed * (.075 * touch + .026 * hT.b);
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
        if (uFalchion > 1.5) {
          float oil = .44 * palm + .46 * hem + .15 * hiltSample(.034).a;
          // Pores follow the long fibres continuously across the UV seam.
          float angle = 6.2831853 * vSurfUv.x;
          float arc = angle + .026 * sin(3. * angle + 31. * vSurfPos.y) + .008 * sin(9. * angle - 94. * vSurfPos.y);
          vec3 board = vec3(cos(arc), sin(arc), vSurfPos.y);
          float fibre = surfNoise(board * vec3(58., 58., 72.));
          float ray = surfNoise(board * vec3(143., 143., 209.));
          float pore = (.21 + .89 * ray) * smoothstep(.45, .81, fibre)
                     * (1. - smoothstep(.011, .026, fwidth(arc)));
          diffuseColor.rgb *= max(.23, 1.04 + .87 * grain - .43 * pore) * (1. - .43 * oil);
          diffuseColor.rgb *= mix(vec3(.74, .6, .39), vec3(1.21, 1.47, 1.02), relief.b);
          hand = (.63 + .83 * palm + .74 * grain - .39 * pore) * (1. - aPatina);
        } else {
          diffuseColor.rgb *= max(.16, .86 + 1.83 * grain);
          diffuseColor.rgb += vec3(.006, .0036, .0023) * (.55 + grain) * (.6 + .4 * palm) * (1. - cavity);
          hand += .53 * grain;
          if (uFalchion < .5) {
            float lip = smoothstep(.05, .24, grain);
            hand += .98 * lip;
            diffuseColor.rgb *= 1. + 1.5 * lip;
          }
        }
      }`;

// Two straight passes of the stone in blade coordinates. The grain
// keeps its pitch through the belly and the return to the point.
export const falchionSatin = /* glsl */ `      float across = vSurfZone.x;
      float station = vSurfPos.y + uFinLen * .5;
      vec4 fT2 = texture2D(uFinMap, fp / vec2(.185, .071));
      vec3 tool = texture2D(uHeroMap, fp / vec2(.126, .023)).rgb;
      float stroke = texture2D(uHeroMap, fp / vec2(.067, .015)).r;
      float grind = .64 * (tool.r - .5) + .47 * (stroke - .5);
      vec4 fT = vec4(.5 + grind * (.46 + .49 * tool.b) * uHeroReady, .5, .5, 1.);`;

export const falchionStone = /* glsl */ `      float figure = 0.;
      float pressure = .23 * (tool.b - .5);
      float scuff = texture2D(uBladeScratches, vec2(station / .508, .5 + fp.y / .064)).r;
      float fRough = (.014 - .046 * fGrind + .032 * floorMask - .05 * scuff + .04 * pressure) * finKeep + .1 * uFinD.w;
      diffuseColor.rgb *= (.81 - .17 * vSurfEdge + .19 * scuff + .08 * pressure) * (1. - .27 * floorMask);`;

export const falchionPolish = /* glsl */ `
    rock = 0.;
    honing = .042 * honing + .012 * fGrind * (1. - .68 * vSurfEdge);`;

export const falchionDragon = /* glsl */ `
        {
          // A shallow flat floor and two polished walls. Sample the lips
          // across the drawing, even when the arm turns away from us.
          vec2 stepUV = vec2(.0028, .0224 / uEngOn.w);
          vec2 x = vec2(stepUV.x, 0.), y = vec2(0., stepUV.y);
          vec4 lips = vec4(texture2D(uEngMap, eUv+x, 1.).r, texture2D(uEngMap, eUv-x, 1.).r,
                           texture2D(uEngMap, eUv+y, 1.).r, texture2D(uEngMap, eUv-y, 1.).r);
          vec2 grad = lips.xz - lips.yw;
          vec2 dx = dFdx(eUv) / stepUV, dy = dFdy(eUv) / stepUV;
          float resolve = 1. - smoothstep(1.2, 3.8, max(length(dx), length(dy)));
          float depth = mix(1. - dot(lips, vec4(.25)), eInk, .39) * eIn;
          float bed = smoothstep(.47, .93, depth) * (1. - .43 * aRust);
          float bevel = smoothstep(.06, .36, depth) * (1. - bed);
          eKeep = 0.;
          sCut = .22 * bed;
          eCol = diffuseColor.rgb * (.78 + .19 * eN2);
          diffuseColor.rgb *= 1. + .17 * bevel - .64 * bed;
          hRough += .08 * bed - .105 * bevel;
          eHalo = 0.;
          cutSlope = true;
          eSlope = vec2(dot(dx, grad), dot(dy, grad)) * .65 * eIn * resolve * (1. - .42 * aRust);
        }`;

export const falchionLight = /* glsl */ `
          float stoneLight = .91 + (.084 * fGrind + .26 * scuff + .06 * pressure) * finKeep;
          rolloff *= stoneLight / (1. + .38 * max(0., peak - .56));`;
