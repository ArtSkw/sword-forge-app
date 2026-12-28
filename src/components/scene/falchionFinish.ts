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
      float depth = mix(1., .42, aRust) * (1. - .29 * hEdge) * (.77 + .42 * touch);
      bool durham = uEngOn.w == 1.;
      float bed = smoothstep(.08, .92, cut.g) * show;
      float raised = max(0., cut.b - bed) * step(.5, uEngOn.w) * (1. - step(.5, uv.x));
      sField = uEngA.y * bed;
      eWall = abs(cut.g - rim.g) * show;
      if (durham) {
        // Small losses start on exposed edges of the cells.
        float lip = smoothstep(.025, .27, bed - rim.g);
        float chip = smoothstep(.62, .83, touch + .21 * hT.b) * lip;
        sField *= 1. - chip * (.84 + .16 * aPatina);
        eWall += bed * (.19 * touch + .08 * hT.b + .21 * lip);
      }
      float pressure = smoothstep(.05 + .23 * touch, .94, ink);
      float etch = uEngOn.w < 1.5 ? pressure * (.61 + .24 * touch) : ink;
      sCut = wheel ? ink * (1. - uEngA.y) * depth : max(etch, .74 * bed * (1. - uEngA.y)) * depth;
      float burr = smoothstep(.045, .34, ink) * (1. - smoothstep(.36, .76, ink));
      eHalo = max(0., cut.r - rim.r) * show;
      eKeep = .12;
      eGloss = .57;
      // Opposite flanks of the burin. The glass sits 0.30 mm below
      // the reserve. Pool it into a shallow convex surface in each cell.
      vec2 texel = wheel ? vec2(.0038) : vec2(.00125, .00250);
      vec2 du = vec2(texel.x, 0.), dv = vec2(0., texel.y);
      vec2 height = uEngOn.w < 1.5 ? vec2(.46 + .25 * touch, -.79) : vec2(.32, -.47);
      vec2 slope = vec2(
        dot(texture2D(uEngMap, uv + du).rg - texture2D(uEngMap, uv - du).rg, height),
        dot(texture2D(uEngMap, uv + dv).rg - texture2D(uEngMap, uv - dv).rg, height));
      vec2 dx = dFdx(uv) / texel, dy = dFdy(uv) / texel;
      if (durham) {
        vec2 cell = (uv - vec2(uv.x < .5 ? .25 : .75, .44)) * vec2(96.8, 48.4);
        slope -= .009 * sField * cell;
      }
      eSlope = vec2(dot(dx, slope), dot(dy, slope)) * depth * show
             * (1. - smoothstep(1.7, 5., max(length(dx), length(dy))));
      diffuseColor.rgb *= 1. + .73 * eHalo - .83 * min(1., sCut);
      if (uEngOn.w < 1.5) {
        float oxide = sCut * (1. - raised) * smoothstep(.38, .82, touch);
        float copper = smoothstep(.013, .12, diffuseColor.r - diffuseColor.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.034, .062, .046), .53 * copper * oxide);
        diffuseColor.rgb *= 1. + .34 * burr + .21 * raised;
        hRough -= .061 * burr + .051 * raised;
      }
      diffuseColor.rgb += uEngOn.y * vec3(.064, .059, .053) * sCut;
    } else`;

export const falchionMetal = (knife?: boolean) => /* glsl */ `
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
                   + .038 * hBlack + .049 * hScale + .077 * vWire.z + .08 * hFrost;${knife ? `
            if (uFalchion == 3.) {
              // A hair-thin shadow in the crease inside the rolled lip.
              float crease = abs(vSurfPos.y - .01236), pixel = fwidth(vSurfPos.y);
              diffuseColor.rgb *= 1. - .84 * (1. - smoothstep(.00012, .00024 + pixel, crease)) * min(1., .00034 / max(pixel, .00001));
            }
            if (uFalchion == 4.) {
              // The flutes turn away from the light the bar faces. A softer polish keeps them the same bright steel.
              diffuseColor.rgb *= 1.24;
              hRough += .05;
            }` : ''}
          }`;

export const falchionGlass = /* glsl */ `
      if (uFalchion == 4. && diffuse.b >= diffuse.r) {
        // The leather screens the warm grazing reflection under the lug.
        float shelter = 1. - smoothstep(.009, .0135, vSurfPos.z);
        vec3 light = reflectedLight.indirectSpecular;
        reflectedLight.indirectSpecular = mix(light, vec3(light.g) * .55, shelter);
        vec3 key = reflectedLight.directSpecular;
        reflectedLight.directSpecular = mix(key, vec3(key.g) * .38, shelter);
      }
      if (uEngOn.x > 2.5) {
        // Light returned through the enamel takes the colour of the glass.
        // Leave the small first-surface reflection clear.
        vec3 tint = .49 + 3.9 * diffuseColor.rgb;
        reflectedLight.indirectSpecular *= mix(vec3(1. - .44 * sCut), tint, sField);
        reflectedLight.directSpecular *= 1. + .17 * sField - .22 * sCut;
      }`;

export const falchionGrip = /* glsl */ `
      float woodHeight = 0.;
      {
        float grain = relief.b - .5;
        if (uFalchion > 1.5) {
          // A tangential cut through the growth rings. The pith lies
          // beyond the grip, slightly inclined to the axis of the tang.
          vec3 mm = vSurfPos * 1000.;
          float y = mm.y;
          float wander = .68 * sin(.057 * y + .33) + .21 * sin(.114 * y);
          float x = mm.x + wander + .16 * mm.z;
          float R = length(vec2(x - 1.8, 13. + .29 * abs(mm.z))) + .052 * y + .33 * sin(.064 * y);
          float fibre = x + .036 * sin(y * .55 + x * .87) + .018 * sin(1.7 * y + .52 * x);
          float vessel = surfNoise(vec3(6.6 * fibre, y * .98, .58 * mm.z));
          float ray = texture2D(uHiltMap, vec2(y / 78., fibre / 38.)).r - .5;
          float fleck = texture2D(uSurfMap, vec2(fibre / 48., y / 127.)).b - .5;
          float ring = .48 * R + .102 * sin(R * 1.52) + .037 * vessel + .043 * ray;
          float aa = max(.016, fwidth(ring));
          float line = abs(fract(ring) - .5);
          float early = 1. - smoothstep(.018, .112 + aa, line);
          float heart = 1. - smoothstep(.006, aa + .031, line);
          float visible = 1. - smoothstep(.16, .43, aa);
          float pores = smoothstep(.62, .86, vessel + .082 * early + .19 * fleck)
                      * (1. - smoothstep(.135, .37, fwidth(fibre)));
          float check = .51 * early + .45 * heart;
          float stain = uFalchion == 2. ? grain : .03 * sin(R * 1.3);
          float figure = 1.04 + 1.44 * stain + 1.12 * ray + 1.02 * fleck
                       + visible * (.15 * sin(6.283 * ring) - .51 * check) - .51 * pores;
          // The ends of the oval follow the bearing on the wheel.
          float foot = uFalchion == 2. ? .051 - .00021 * mm.x * mm.x : 0.;
          float end = min(vWire.y - foot, .993 - vWire.y);
          float oil = 1. - smoothstep(.002, .124, end);
          cavity = .078 * pores + .53 * (1. - smoothstep(.001, .008, end));
          vec3 timber = uFalchion == 2. ? diffuse : diffuse * vec3(.092, .053, .028);
          diffuseColor.rgb = timber * vec3(1.53, 1.58, 1.06) * max(.18, figure) * (1. - .54 * oil);
          // Only timber shaved to enter a free cross runs past 1: a thin shadow where it meets the metal.
          diffuseColor.rgb *= 1. - .62 * smoothstep(1.002, 1.012, vWire.y);
          hand = (.12 + .66 * oil + .18 * palm - .22 * pores) * (1. - aPatina);
          woodHeight = .23 * ray + .34 * fleck - .34 * pores - .17 * visible * check;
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
      // The groove, averaged over the pixel: its strips are thinner than one, and drawn by themselves they broke into dots.
      // From afar the walls and the floor become one even dark line.
      float cutDepth = max(-vFace.z, 0.), pixel = length(vec2(dFdx(vAcross), dFdy(vAcross))), reach = max(.05, 1.3 * pixel);
      float farOff = smoothstep(.8, 1.7, pixel);
      vec2 span = clamp(vAcross + vec2(-.5, .5) * reach, -1., 1.), swing = .5 + .5 * cos(PI * span);
      float cover = (.5 * (span.y - span.x) + .5 / PI * (sin(PI * span.y) - sin(PI * span.x))) / reach;
      float cutWall = cutDepth > 0. ? (vSurfPos.z > 0. ? 1. : -1.) * (vSurfZone.z + 1.) * (swing.y - swing.x) / reach * (1. - farOff) : 0.;
      float farCut = farOff * smoothstep(0., .12, cutDepth) * max(0., 1. - abs(vAcross) / (1. + 1.1 * pixel));
      float channelDepth = .52 * cutDepth * cover * (1. - farOff) + .3 * farCut;
      #define vSurfRecess channelDepth
      vec4 fT2 = texture2D(uFinMap, fp / vec2(.185, .071));
      vec3 tool = texture2D(uHeroMap, fp / vec2(.126, .023)).rgb;
      float stroke = texture2D(uHeroMap, fp / vec2(.067, .015)).r;
      float grind = .64 * (tool.r - .5) + .47 * (stroke - .5);
      vec4 fT = vec4(.5 + grind * (.46 + .49 * tool.b) * uHeroReady, .5, .5, 1.);`;

export const falchionStone = /* glsl */ `      float figure = 0.;
      float pressure = .23 * (tool.b - .5);
      // Each length of blade, and each of its faces, wears its scuffs elsewhere.
      float worn = fract(8.3 * uFinLen), face = vSurfPos.z > 0. ? 1. : -1.;
      float scuff = texture2D(uBladeScratches, vec2(station / .508 - .6 * worn + .1 * face, .5 + face * (worn > .5 ? 1. : -1.) * fp.y / .064)).r;
      float fRough = (.014 - .046 * fGrind + .032 * floorMask - .05 * scuff + .04 * pressure) * finKeep + .1 * uFinD.w;
      diffuseColor.rgb *= (.81 - .17 * vSurfEdge + .19 * scuff + .08 * pressure) * (1. - .27 * floorMask) * (1. - .42 * farCut);`;

export const falchionPolish = /* glsl */ `
    // The groove's walls.
    #ifdef USE_ANISOTROPY
      // The brushed reflection leans with the wall.
      tbn[0] += normal * dot(tbn[0], widthAxis) * cutWall;
    #endif
    normal = normalize(normal - widthAxis * cutWall);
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

// The file turns over the arris on the crowned seat. On the four-leaf
// casting its strokes follow each lobe, ending at the central punch.
export const falchionBrush = /* glsl */ `
    if (uFalchion >= 6. && abs(vSurfPos.x) < .025) {
      float lip = (1. - smoothstep(.024, .20, abs(hAn.y - .49))) * (1. - smoothstep(.06, .48, hAn.x));
      diffuseColor.rgb *= 1. + .64 * lip;
      hRough -= .054 * lip;
    }
    float punch = 0.;
    if (uFalchion == 5. || uFalchion == 7.) {
      vec2 p = abs(vSurfZone.xy);
      float r = length(p);
      float end = 1. - smoothstep(9.8, 11., r);
      float fold = abs(p.x - p.y);
      float seam = 1. - smoothstep(.025, .61, fold);
      float boss = 1. - smoothstep(.58, 1.76, r);
      float border = 1. - smoothstep(.04, .52, abs(r - 1.83));
      float relief = .95 * boss - .23 * border - .46 * seam * (1. - boss);
      punch = relief * end * (1. - smoothstep(.25, .6, fwidth(r)));
      float loop = length(vec2(max(p.x,p.y) - 5., min(p.x,p.y)));
      float stroke = texture2D(uHeroMap, vec2(r / 41., loop / 23.)).r - .5;
      float shadow = max(seam * (1. - boss), border);
      diffuseColor.rgb *= 1. + end * (.23 * stroke - .47 * shadow + .21 * boss);
      hRough = mix(hRough, .029 - .13 * stroke + .09 * shadow - .087 * boss, end);
    }`;

export const falchionNormal = /* glsl */ `
    if (uFalchion == 3. || uFalchion == 4.)
      normal = normalize(mix(nonPerturbedNormal, normal, uFalchion == 4. ? .31 : .016));
    if (uFalchion == 5. || uFalchion == 7.) {
      float die = 1. - smoothstep(9.8, 11., length(vSurfZone.xy));
      normal = surfBump(normalize(mix(normal, nonPerturbedNormal, die)), punch, .00033);
    }`;
