import type { Fitting } from './fittings';

// The same programs dress every northern hilt. Zero keeps the earlier iron finish.
const marks: Partial<Record<Fitting, number>> = {
  vikingKent: 1, vikingThree: 2, vikingDisc: 3, vikingGicelin: 4, vikingCurved: 5, vikingLong: 6, nutCap: 7,
  vikingWheel: 8, vikingOrnate: 9, longSpiral: 10, stopperCap: 11, tail: 12,
  vikingFrankish: 13, estocPyramid: 14, vikingLobes: 15,
};
export const northernMark = (part?: Fitting) => part ? marks[part] ?? 0 : 0;

// The pale alloy of A456: brown in the beds, bright where the hand and the cloth rub.
const castBronze = `vec3 alloy = mix(vec3(.275,.148,.061), vec3(.568,.352,.163), rub);
            diffuseColor.rgb = alloy * (1. - .64 * bed + .08 * hCast + .19 * strokes - .42 * pits);
            hRough = -.067 - .078 * rub + .128 * bed - .14 * strokes + .07 * pits;`;

// One bronze to a sword. The fittings beside the Frankish pommel take its alloy. On the other hilts the short bar, the
// five lobes and the type H pommel lose their blotched casting skin and get the finish of the later castings.
// It goes under northernMetal, which adds each part's own cuts.
export const northernBronze = /* glsl */ `
      if (uHiltMix.z > .95 && uNorse != 13 && (uPaleBronze || uNorse == 0)) {
        vec2 face = vSurfPos.xy * 1000. + vec2(0., 630.) * vSurfPos.z;
        vec3 first = texture2D(uHeroMap, (face + .034 * vec2(face.y, -face.x)) / vec2(17., 25.)).rgb;
        float second = texture2D(uHeroMap, (face + vec2(-.1, -.017) * face.yx) / vec2(17., 31.)).r;
        float strokes = (mix(first.r, second, smoothstep(.31, .68, first.b)) - .5) * uHeroReady;
        if (uPaleBronze) {
          float rub = clamp(.13 + .75 * hEdge + .09 * hFiled, 0., 1.), bed = cavity;
          ${castBronze}
          diffuseColor.rgb *= 1. - .38 * bed;
          // From mark 3 up the file passes that follow bring their own share of the gloss.
          if (uNorse >= 3) hRough += .058 + .14 * strokes;
        } else {
          float skin = hTex * hKeep, plain = .68 + .23 * hEdge;
          diffuseColor.rgb *= (1. + .29 * skin) / (1. + skin)
                            * (plain + .021 * filing + .051 * bruise) / (plain + .32 * filing + .15 * bruise);
          hRough += .71 * uHiltA.z * hMarks * hKeep + .093 * filing + .052 * bruise - .058 - .14 * strokes;
        }
      }`;

export const northernMetal = /* glsl */ `
      vec3 mm = vSurfPos * 1000.;
      if (uNorthernGilt) {
        // A thin burnished skin. Keep the seams, lose the mottling of the casting.
        hRough = .028 + .08 * cavity - .036 * hEdge + .19 * hWorn - .012 * hFiled;
      }
      if (uNorse == 1 || uNorse == 2) {
        bool cap = uNorse == 2;
        float flank = min(abs(mm.x), 30.);
        float joint = cap ? abs(mm.y - 8.37 + .00205 * flank * flank) : 20.;
        float valley = 1. - smoothstep(.14, .72, joint);
        float cut = 0.;
        #ifndef SURF_INLAY
          // The cross can carry a different engraving in place of its scroll.
          if (cap || uEngOn.x < .5) {
            vec2 field = vec2(abs(mm.x) + 1., mm.y);
            // Unroll the final arc onto the top of the chart. The two
            // sprays meet along the meridian, clear of the wire beds.
            if (cap) {
              float over = (1. - smoothstep(-21., -17., mm.y)) * (1. - smoothstep(5., 10., abs(mm.x)));
              field.y = mix(field.y, -28.87 + .695 * abs(mm.z), over);
            }
            vec2 size = cap ? vec2(44., 116.) : vec2(55., 44.);
            vec2 uv = field / size + vec2(0., .75);
            float depth = 1. - texture2D(uRelief, uv).r;
            float high = cap ? smoothstep(13., 18., abs(mm.z)) : hEdge;
            float worn = clamp(.12 * hEdge + .17 * high + .11 * aWear + .64 * bruise, 0., .75);
            float pressure = (1. - worn) * smoothstep(3.9, 7.1, max(abs(mm.z), cap ? -mm.y : 0.));
            cut = depth * pressure;
            // Sample opposite walls at a fixed physical spacing. A derivative
            // of the filtered depth itself would pair up adjacent glints.
            vec2 dx = vec2(.074, 0.) / size, dy = vec2(0., .074) / size;
            vec2 slope = vec2(texture2D(uRelief, uv + dx).r - texture2D(uRelief, uv - dx).r,
                              texture2D(uRelief, uv + dy).r - texture2D(uRelief, uv - dy).r);
            float nearCut = 1. - smoothstep(.18, .64, fwidth(mm.y) + fwidth(mm.x));
            sheetSlope = vec2(dot(slope, dFdx(field)), dot(slope, dFdy(field))) * pressure * nearCut / .148;
          }
          if (uSheet) {
            // Oxide at the turned edge of the sheet and in the two wire beds.
            float bed = cap ? (1. - smoothstep(.4, 2.3, abs(abs(mm.x) - 19.))) * (1. - smoothstep(4., 8., mm.y)) : 0.;
            float stain = max(max(bed, cavity), 1. - smoothstep(.25, 1.52, joint));
            float handle = (1. - smoothstep(13.8, 20.6, length(mm.xz * vec2(1., 1.34)))) * (cap ? step(24., mm.y) : step(mm.y, -7.));
            stain = max(stain, handle * (.82 + .14 * hCast));
            vec2 polishUV = vec2(mm.x + .21 * mm.z, mm.z - .3 * mm.y + .039 * mm.x);
            float polish = (texture2D(uHeroMap, polishUV / vec2(24., 37.)).r - .5) * uHeroReady;
            float polished = clamp(.27 + .65 * hEdge + .23 * hAn.z + .12 * hCast + .57 * bruise, 0., 1.);
            vec3 sheet = vec3(.445, .429, .397) * (.93 + .25 * polished - .19 * stain
                       + .21 * bruise + .038 * hFiled - .49 * pits);
            diffuseColor.rgb = sheet * mix(vec3(1.), vec3(.59,.51,.425), stain);
            hRough = -.111 - .072 * polished + .14 * pits - .119 * bruise + .146 * stain - .139 * polish;
          }
        #endif
        // A scored line beneath the guard follows
        // the narrowing shoulders and turns around each end.
        if (!cap) {
          float x = abs(mm.x);
          float dz = abs(mm.z) + 2.25 * smoothstep(10., 44., x);
          float seam = length(vec2(max(0., x - 41.8), dz)) - 9.32 + .012 * hCast;
          float aa = max(.064, .55 * fwidth(seam));
          float fold = (1. - smoothstep(0., .24 + aa, abs(seam))) * min(1., .18 / aa) * (1. - smoothstep(-9., -8.3, mm.y));
          sheetSlope -= vec2(dFdx(seam), dFdy(seam)) * (1.39 * fold * -sign(seam));
          cut = max(cut, fold * .81);
        }
        float shadow = max(valley, smoothstep(.025, .69, cut));
        diffuseColor.rgb *= 1. - shadow * vec3(.86, .88, .91);
        hRough += .084 * shadow;
        if (cap) {
          float thread = (vWire.y * 56. - 16.) * 1.14 + .42 * abs(vWire.x * 160. - 80.);
          float twist = cos(6.283185 * thread) * (1. - smoothstep(.21, .71, fwidth(thread)));
          float cord = smoothstep(.13, .86, vWire.w);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.374,.322,.24) * (.79 + .36 * twist), cord);
          hRough += cord * (.018 - .124 * twist);
          relief.rg += cord * vec2(.097, .226) * twist;
        }
      } else if (uNorse >= 3) {
        // Two short, overlapping passes. Across a flat the file cuts straight
        // through the hammer marks. On the bar its travel follows the long axis.
        bool disc = uNorse == 3;
        bool wheel = disc || uNorse == 8 || uNorse == 9;
        float angle = wheel ? .39 : .034;
        vec2 face = vec2(mm.x, mm.y + (wheel ? .23 : .63) * mm.z);
        vec3 first = texture2D(uHeroMap, (face + angle * vec2(face.y, -face.x)) / vec2(17., 25.)).rgb;
        float second = texture2D(uHeroMap, (face + vec2(-.1, wheel ? .13 : -.017) * face.yx) / vec2(17., 31.)).r;
        float strokes = (mix(first.r, second, smoothstep(.31, .68, first.b)) - .5) * uHeroReady;
        float radius = length(mm.xy);
        float faceMask = disc ? 1. - smoothstep(15.96, 16.65, radius) : hAn.z;
        float ridge = disc ? 1. - smoothstep(.13, .6, abs(radius - 16.27)) : hEdge;
        float grip = wheel || uNorse >= 7 ? smoothstep(21., 25.4, mm.y) : 1. - smoothstep(-4.3, -3.2, mm.y);
        float trapped = grip * (1. - smoothstep(12.6, 19.3, length(mm.xz * vec2(1., 1.32))));
        float scale = max(cavity, trapped * (.88 + .12 * hCast));
        float exposed = disc ? .52 + .42 * faceMask + .37 * smoothstep(25.1, 26.84, radius) : .93 + .21 * faceMask;
        float edge = max(ridge, hEdge);
        vec3 iron = vec3(.171, .164, .155) * (exposed + .55 * edge - .41 * pits + .36 * bruise + .044 * hCast);
        iron *= mix(vec3(1.), vec3(.28,.225,.18), scale);
        diffuseColor.rgb = mix(diffuseColor.rgb, iron, hBlackK * (1. - .84 * aPatina));
        // Satin on the broad planes. Keep the coarse oxide at the bearing.
        hRough = mix(hRough - .058, -.274 - .038 * faceMask - .051 * edge
                   + .16 * scale + .11 * pits - .082 * bruise, hBlackK);
        hRough -= (disc ? .165 : .174) * strokes;
        if (uNorse == 13) {
          // A456 has a double bead on the joint and rubbed crests above the four grooves.
          float joint = abs(mm.y - 3.47 + 1.27 * pow(min(1., abs(mm.x) / 31.), 2.));
          float bed = max(cavity, (1. - smoothstep(.96, 1.71, joint)) * (1. - vWire.w));
          if (uHiltMix.z > .95) {
            float rub = clamp(.13 + .75 * edge + .23 * vWire.w + .09 * hFiled, 0., 1.);
            ${castBronze}
          }
          diffuseColor.rgb *= 1. - .38 * bed;
        }
        if (wheel) {
          // A ground centre and a pair of shallow turned lines just inside the arris.
          relief.rg = mix(vec2(.5), relief.rg, smoothstep(.3, 5.4, radius));
          if (disc) {
            float track = abs(radius - 15.18) - .39;
            float aa = max(.035, .56 * fwidth(radius));
            float groove = (1. - smoothstep(.016, .144 + aa, abs(track))) * min(1., .18 / aa);
            diffuseColor.rgb *= 1. - .64 * groove;
            hRough += .066 * groove + .012 * faceMask + .019 * faceMask * hFiled;
            sheetSlope = vec2(dFdx(radius), dFdy(radius)) * groove * sign(radius - 15.18) * clamp(track / (.08 + aa), -1., 1.) * 1.26;
          }
        }
        if (uNorse == 9) {
          float strand = vWire.z;
          float shade = 1. - smoothstep(.01, 1.93, min(abs(radius - 11.6), abs(radius - 18.41)));
          diffuseColor.rgb *= 1. - .67 * strand - .54 * shade;
          hRough += .097 * shade + .092 * strand;
        } else if (uNorse == 10) {
          float flute = vWire.y;
          diffuseColor.rgb *= 1. - .47 * flute;
          hRough += .086 * flute;
        }
        if (uNorse >= 4 && uNorse <= 6) {
          // The file follows the return of the bar on the hand side.
          float span = uNorse == 4 ? 82. : uNorse == 5 ? 56. : 95.;
          float halfDepth = uNorse == 4 ? 11.59 : uNorse == 5 ? 13.14 : 12.81;
          float reach = abs(vWire.x - .5) * (uNorse == 4 ? 171. : uNorse == 6 ? 196. : 160.);
          float width = halfDepth * (1. - (uNorse == 4 ? .34 : .177) * smoothstep(10., span - (uNorse == 5 ? 8.2 : 2.5), reach));
          float edgeLine = abs(mm.z) - width * .68;
          float aa = max(.042, .53 * fwidth(edgeLine));
          float track = (1. - smoothstep(.018, .19 + aa, abs(edgeLine))) * min(1., .18 / aa)
                      * smoothstep(.79,.98,hAn.y) * smoothstep(11.,20.,reach)
                      * (1. - smoothstep(span-13.,span-8.,reach));
          diffuseColor.rgb *= 1. - .63 * track;
          sheetSlope = vec2(dFdx(edgeLine), dFdy(edgeLine)) * clamp(edgeLine / (.1 + aa), -1., 1.) * track * 1.29;
          hRough += .064 * track - .16 * hAn.y * strokes;
        }
        if (wheel) {
          float tang = length((mm.xz - vec2(.06, 0.)) * vec2(1., 1.12)) - 3.45 + .072 * hCast;
          float top = step(mm.y, -22.);
          float filterWidth = max(.052, .55 * fwidth(tang));
          float peen = (1. - smoothstep(-filterWidth, filterWidth, tang)) * top;
          float seam = (1. - smoothstep(.017, .096 + filterWidth, abs(tang))) * top * min(1., .14 / filterWidth);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.125, .119, .108) * (1. + .23 * hCast + .17 * hFiled), peen);
          diffuseColor.rgb *= 1. - .23 * seam;
          hRough += .067 * seam + .041 * peen;
        }
      }`;

// A chart of whole wire courses with a margin on every side. The short
// dimension follows the section, the long one follows the bend or the rim.
// Measure the footprint before repeating a stamp, including across 2π.
export const northernInlay = /* glsl */ `
      vec2 xy = mm.xy;
      float ax = abs(xy.x);
      vec2 laid = vWire.xy * vec2(160.,56.) - vec2(80.,16.);
      vec2 extent = vec2(48.,6.7);
      vec2 at = vec2(xy.x,laid.y);
      float rows = 3., columns = 44.;
      bool around = false;
      float circle = length(xy);
      #if SURF_INLAY == 1
        if (uNorse == 4 || uNorse == 6) {
          bool bowed = uNorse == 4;
          extent.x = bowed ? 77. : 90.;
          at.x = laid.x * (bowed ? 171. : 196.) / 160.;
          extent.y = (bowed ? 3.78 : 4.65) - (bowed ? 1.18 : .74) * pow(abs(at.x / extent.x), 2.);
          rows = 2.;
          columns = bowed ? 70. : 82.;
        } else if (uNorse == 5) {
          extent = vec2(47.,6.24 - 1.62 * pow(ax / 48., 2.));
          at.x = laid.x;
          columns = 42.;
        }
      #else
        if (uNorse == 3 || uNorse == 8 || uNorse == 9) {
          float inner = uNorse == 3 ? 17.45 : uNorse == 8 ? 13.91 : 20.25;
          float outer = uNorse == 8 ? 19.96 : 24.91;
          extent = vec2(1.57079633 * (outer + inner), .5 * (outer - inner));
          at = vec2(atan(xy.x, -xy.y + .00001) * extent.x / 3.14159265, circle - .5 * (inner + outer));
          columns = uNorse == 8 ? 48. : uNorse == 3 ? 60. : 64.;
          rows = 1.;
          around = true;
        } else if (uNorse == 11) {
          extent = vec2(50.,5.2);
          at = vec2(atan(mm.z, mm.x + .00001) * extent.x / 3.14159265, xy.y + 9.8);
          columns = 48.;
          rows = 2.;
          around = true;
        } else if (uNorse == 12) {
          extent = vec2(12.9 - .25 * xy.y, 15.6);
          at = vec2(xy.x, xy.y - 1.3);
          columns = 13.;
          rows = 5.;
        } else if (uNorse == 7) {
          float bow = pow(ax / 25.7, 2.);
          extent = vec2(25.7,max(.8,9.7 - 5.6 * bow));
          at = vec2(xy.x,xy.y - 2.8 * bow);
          columns = 22.;
        } else if (uNorse == 14) {
          extent = vec2(27.5, max(1., 16.8 - .55 * ax));
          at = vec2(xy.x, xy.y - 15.8 + extent.y);
          columns = 26.;
          rows = 5.;
          float braid = 1. - smoothstep(.18,.65,abs(xy.y - 18.));
          iRopeM = braid * (1. - aRust);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.46,.157,.052),iRopeM);
        } else if (uNorse == 15) {
          if (xy.y > 15.) {
            extent = vec2(35.,4.46);
            at = vec2(xy.x,xy.y - 21.3);
            columns = 32.;
            rows = 2.;
          } else if (ax < 13.) {
            extent = vec2(10.3, max(2.,16.8 - .07 * ax * ax));
            at = vec2(xy.x,xy.y - 9.6 + extent.y);
            columns = 10.;
            rows = 5.;
          } else {
            extent = vec2(7.5, max(2.,10. - .06 * (ax - 24.) * (ax - 24.)));
            at = vec2(ax - 24.2,xy.y - 9.6 + extent.y);
            columns = 7.;
          }
        } else if (uNorse == 0 || uNorse == 13) {
          // Five complete fields under one upper guard. The two opposite
          // lays in the dividing bead are silver and copper.
          float phase = (laid.x - .83 * abs(3.47 - xy.y)) / 1.08;
          float fine = 1. - smoothstep(.1,.42,fwidth(phase));
          float turn = cos(6.2831853 * phase) * fine;
          float copper = mix(.24,1. - smoothstep(.075,.176,abs(fract(phase) - .286)),fine);
          iRopeM = smoothstep(.18,.97,vWire.w) * (1. - .82 * aRust);
          vec3 bead = mix(vec3(.39,.374,.34),vec3(.46,.157,.052),copper) * (.8 + .29 * turn);
          diffuseColor.rgb = mix(diffuseColor.rgb,bead,iRopeM);
          barSlope = .17 * iRopeM * sin(6.2831853 * phase) * fine;
          if (xy.y > 3.47) {
            extent = vec2(27.5, 5.85);
            at = vec2(xy.x,xy.y - 12.22 + 1.33 * smoothstep(15.,32.,ax));
            columns = 26.;
            rows = 2.;
          } else {
            float lobe = clamp(floor(xy.x / 12. + .5),-2.,2.);
            float u = xy.x - 12. * lobe;
            float depth = uNorse == 13 ? 17.85 - .0058 * ax * ax - .27 * u * u
                                      : 17.53 - .0032 * ax * ax - .178 * u * u;
            extent = vec2(4.96, max(2.,.5 * depth));
            at = vec2(u,xy.y + extent.y - .46);
            columns = 4.;
          }
        } else if (uNorse == 2) {
          float rail = xy.y + .00205 * min(900., ax * ax);
          if (rail > 8.38) {
            extent = vec2(35.,6.27);
            at = vec2(xy.x,rail - 17.9);
            columns = 32.;
            rows = 2.;
          } else if (ax < 19.) {
            extent = vec2(15.85,max(3.,13.53 - .017 * ax * ax));
            at = vec2(xy.x,rail - 5.22 + extent.y);
            columns = 14.;
            rows = 4.;
          } else {
            extent = vec2(6.76,5.63 - .11 * (ax - 28.));
            at = vec2(ax - 28.3, rail - 4.53 + extent.y);
            columns = 6.;
            rows = 2.;
          }
        }
      #endif
      vec2 margin = extent - abs(at);
      if (around) margin.x = 100.;
      float rim = min(margin.x, margin.y);
      vec2 uv = .5 + .5 * at / extent;
      vec2 ddx = dFdx(uv), ddy = dFdy(uv);
      if (around) {
        vec2 plane = uNorse == 11 ? mm.xz : xy;
        vec2 tangent = vec2(-plane.y,plane.x) / max(1.,6.2831853 * dot(plane,plane));
        ddx.x = dot(tangent,dFdx(plane));
        ddy.x = dot(tangent,dFdy(plane));
      }
      vec2 pixel = max(vec2(.01), 2. * extent * sqrt(ddx * ddx + ddy * ddy));
      float aa = clamp(.58 * fwidth(rim), .034, .65);
      float wall = smoothstep(-aa,aa,rim);
      float seam = (1. - smoothstep(.032,.174 + aa,abs(rim + .18))) * min(1.,.2/aa);
      bool lozenge = uInlayLook > .5;
      float row = clamp(floor(uv.y * rows),0.,rows-1.);
      if (lozenge) columns *= .5;
      else if (!around) columns -= mod(row,2.);
      vec2 count = vec2(columns,rows);
      vec2 cell = uv * count;
      if (around && !lozenge) cell.x += .5 * mod(row,2.);
      vec2 pitch = 2. * extent / count;
      vec2 local = (fract(cell) - .5) * pitch;
      float stamp = floor(cell.x) + 71. * row;
      // Each piece is cut from drawn wire and upset at both ends. Keep the
      // offsets inside a whole cell so a margin can never slice through a bar.
      vec4 hand = sin(stamp * vec4(3.93,2.38,4.87,1.66) + vec4(.2,2.,5.,1.));
      float variation = .073 * hand.x + .042 * hand.w;
      vec2 halfBar = vec2(.233 * (1. + variation), .399 + .035 * hand.y) * pitch;
      local -= vec2(.053 * hand.z, .034 * hand.w) * pitch;
      local.x += .026 * local.y * hand.y;
      float radius = min(halfBar.y,halfBar.x) * (.79 + .1 * hand.z);
      vec2 dist = abs(local) - halfBar + radius;
      vec2 end = max(dist,0.);
      float cut = length(end) + min(max(dist.x,dist.y),0.) - radius;
      vec2 slope = .28 * (sign(local) * end / max(.08,length(end)) + .29 * local / halfBar);
      slope *= .86 + .14 * hand.w;
      if (lozenge) {
        // Lay two sloping wires to meet the next diamond at a common tip.
        vec2 d = fract(cell) - .5;
        float side = abs(d.x) + abs(d.y) - .412;
        cut = abs(side) * min(pitch.x,pitch.y) - .344;
        slope = .21 * sign(d) * clamp(side * 13.,-1.,1.);
      }
      float footprint = max(pixel.x, .68 * pixel.y);
      float fine = 1. - smoothstep(.28,.92,footprint);
      float edge = max(.039,.6 * mix(pixel.y,pixel.x,lozenge ? .5 : smoothstep(-.14,.14,dist.x-dist.y)));
      float fill = mix(lozenge ? .425 : .385,1. - smoothstep(-edge,edge,cut),fine);
      float fade = 1. - smoothstep(.081,.39,footprint);
      float age = smoothstep(.4,.95,aTarnish);
      float wear = (.065 + .18 * aWear) * (.5 + .5 * hand.w) * fine;
      float keep = (1. - .73 * age) * (1. - .91 * aRust) * (1. - wear);
      float crest = 1. - smoothstep(.0,.41,abs(cut));
      vec3 bed = vec3(.039,.035,.032) * (1. + .24 * hCast + .19 * hFiled);
      diffuseColor.rgb = mix(diffuseColor.rgb,bed,wall * (1. - .81 * aRust));
      diffuseColor.rgb *= 1. - .69 * seam;
      vec3 silver = mix(vec3(.413,.407,.39),vec3(.22,.193,.15),age);
      silver *= .87 + variation * fine + .094 * hFiled - .26 * crest * fade - .21 * (1. - sTarnMap);
      iMetal = wall * fill * keep;
      iSkin = max(iMetal,iRopeM);
      iRough = .217 + .078 * (1. - fade) + .065 * crest * fade + .062 * aWear + .13 * wear + .25 * age - .036 * hFiled;
      hRough += wall * (.132 + .071 * hFiled);
      diffuseColor.rgb = mix(diffuseColor.rgb,silver,iMetal);
      // The short sides stand proud of their iron bed. Project their slopes
      // along the actual chart axes, including across a turned or fluted face.
      vec2 gradient = -slope * iMetal * fade * 2. * extent;
      wireSlope = vec2(dot(gradient,ddx),dot(gradient,ddy));
`;

// A plane through three twisted billets. The middle rod has the opposite
// lay. As the fuller runs out, the cut gets shallower and follows the taper.
export const northernWeld = /* glsl */ `
      float x = across / uFinE.z + .041 * draw + .009 * fCloud;
      float index = clamp(floor(1.5 * x + .5), -1., 1.);
      float offset = 3. * x - 2. * index;
      float bed = (1. - smoothstep(.87, 1.03, abs(x))) * (1. - smoothstep(.916, 1., vSurfZone.y));
      float joint = smoothstep(.79, 1., abs(offset));
      float phase = station * (126. + 5.3 * index) + index * 1.07
                  + 1.12 * sin(station * 19. - .67 * index) + .29 * draw;
      phase *= 1. - 2. * abs(index);
      float depth = .34 + .23 * offset * offset + .34 * (1. - floorMask) + .042 * pressure;
      float slice = offset * cos(phase) + depth * sin(phase);
      float band = 14.8 * slice + .56 * sin(7.7 * slice + .13 * phase) + .32 * pressure;
      // Measure the continuous stock rather than a particular fold. At
      // grazing angles neighbouring layers then disappear together.
      float footprint = length(vec2(3. * fwidth(across) / uFinE.z, 144. * fwidth(station)));
      float resolve = 1. - smoothstep(.081, .254, footprint);
      float strata = sin(band) * resolve + .19 * sin(2. * band + .68) * resolve * resolve;
      float weld = bed * (.86 * strata * (1. - .81 * joint) - .22 * joint + .13 * draw);
      diffuseColor.rgb *= (1. - .167 * bed) * (1. + uFinA.w * weld * (1. + .43 * aTarnish));
      fRough -= .073 * weld;
      fTarnishBias -= .05 * weld;`;
