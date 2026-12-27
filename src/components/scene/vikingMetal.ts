import type { Fitting } from './fittings';

// The same programs dress every northern hilt. Zero keeps the earlier iron finish.
const marks: Partial<Record<Fitting, number>> = {
  vikingKent: 1, vikingThree: 2, vikingDisc: 3, vikingGicelin: 4, vikingCurved: 5, vikingLong: 6, nutCap: 7,
  vikingWheel: 8, vikingOrnate: 9, longSpiral: 10, stopperCap: 11, tail: 12,
  vikingFrankish: 13, vikingLobes: 14,
};
export const northernMark = (part?: Fitting) => part ? marks[part] ?? 0 : 0;

// The pale alloy of A456: brown in the beds, bright where the hand and the cloth rub.
const castBronze = `vec3 alloy = mix(vec3(.275,.148,.061), vec3(.568,.352,.163), rub);
            diffuseColor.rgb = alloy * (1. - .64 * bed + .08 * hCast + .19 * strokes - .42 * pits);
            hRough = -.067 - .078 * rub + .128 * bed - .14 * strokes + .07 * pits;`;

// Shared by both early and late fittings. The bead of A456 has its own wear.
export const northernBronze = /* glsl */ `
      if (uPaleBronze && uNorse != 13) {
        vec2 face = vSurfPos.xy * 1000. + vec2(0., 630.) * vSurfPos.z;
        vec3 first = texture2D(uHeroMap, (face + .034 * vec2(face.y, -face.x)) / vec2(17., 25.)).rgb;
        float second = texture2D(uHeroMap, (face + vec2(-.1, -.017) * face.yx) / vec2(17., 31.)).r;
        float strokes = (mix(first.r, second, smoothstep(.31, .68, first.b)) - .5) * uHeroReady;
        float rub = clamp(.13 + .75 * hEdge + .09 * hFiled, 0., 1.), bed = cavity;
        ${castBronze}
        diffuseColor.rgb *= 1. - .38 * bed;
        if (uNorse >= 3) hRough += .058 + .14 * strokes;
      }`;

export const northernMetal = /* glsl */ `
      vec3 mm = vSurfPos * 1000.;
      if (uNorse == 0 && mm.y < -1.) {
        // The chart closes at the peak of the lowered pyramid.
        relief.rg = mix(vec2(.5), relief.rg, .34 * smoothstep(-13.8, -9., mm.y));
      }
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
            float bed = cap ? (1. - smoothstep(.4, 2.3, abs(abs(mm.x) - 17.2))) * (1. - smoothstep(4., 8., mm.y)) : 0.;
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
          float seam = length(vec2(max(0., x - 41.8), dz)) - 9.32;
          float aa = max(.064, .55 * fwidth(seam));
          float fold = (1. - smoothstep(0., .24 + aa, abs(seam))) * min(1., .18 / aa) * (1. - smoothstep(-9., -8.3, mm.y));
          sheetSlope -= vec2(dFdx(seam), dFdy(seam)) * (1.39 * fold * -sign(seam));
          cut = max(cut, fold * .81);
        }
        float shadow = max(valley, smoothstep(.095, .88, cut));
        diffuseColor.rgb *= 1. - shadow * vec3(.78, .81, .84);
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
        float exposed = disc ? .52 + .42 * faceMask + .37 * smoothstep(25.1, 26.84, radius) : .76 + .16 * faceMask;
        float edge = max(ridge, hEdge);
        vec3 iron = vec3(.108, .104, .098) * (exposed + .55 * edge - .41 * pits + .36 * bruise + .044 * hCast);
        iron *= mix(vec3(1.), vec3(.28,.225,.18), scale);
        diffuseColor.rgb = mix(diffuseColor.rgb, iron, hBlackK * (1. - .84 * aPatina));
        // Satin on the broad planes. Keep the coarse oxide at the bearing.
        hRough = mix(hRough - .058, -.183 - .024 * faceMask - .054 * edge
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
        if (wheel || uNorse == 7) {
          float tang = length((mm.xz - vec2(.06, 0.)) * vec2(1., 1.12)) - 3.45 + .072 * hCast;
          float top = step(mm.y, uNorse == 7 ? -10. : -22.);
          float filterWidth = max(.052, .55 * fwidth(tang));
          float peen = (1. - smoothstep(-filterWidth, filterWidth, tang)) * top;
          float seam = (1. - smoothstep(.017, .096 + filterWidth, abs(tang))) * top * min(1., .14 / filterWidth);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.125, .119, .108) * (1. + .23 * hCast + .17 * hFiled), peen);
          diffuseColor.rgb *= 1. - .23 * seam;
          hRough += .067 * seam + .041 * peen;
        }
      }`;

// Develop the face in millimetres. Measure pixel size on the continuous
// chart, before staggering the courses or turning the seam at the back.
export const northernInlay = /* glsl */ `
      vec2 at = vSurfPos.xy * 1000., extent = vec2(48.,6.72);
      float rows = 3., gate = 1.;
      bool around = false;
      float rise = 0., rivet = 0.;
      bool crown = false;
      float joint = 100., strand = 0., laidWidth = .73;
      #ifdef SURF_NORSE
        vec2 xy = mm.xy;
        float ax = abs(xy.x);
        vec2 laid = vWire.xy * vec2(160.,56.) - vec2(80.,16.);
        #if SURF_INLAY == 1
          at = laid;
          if (uNorse == 4 || uNorse == 6) {
            bool bowed = uNorse == 4;
            extent.x = bowed ? 77. : 90.;
            at.x *= (bowed ? 171. : 196.) / 160.;
            extent.y = (bowed ? 3.68 : 4.65) - (bowed ? 1.18 : .74) * pow(abs(at.x / extent.x), 2.);
            rows = 2.;
          } else if (uNorse == 5) {
            extent = vec2(52.,6.24 - 1.62 * pow(ax / 48., 2.));
          } else {
            extent.x = uNorse == 1 ? 53. : 55.;
          }
        #else
          if (uNorse == 3 || uNorse == 8 || uNorse == 9) {
            float inner = uNorse == 3 ? 17.45 : uNorse == 8 ? 13.91 : 20.25;
            float outer = uNorse == 8 ? 19.96 : 24.91;
            extent = vec2(1.57079633 * (outer + inner), .5 * (outer - inner));
            at = vec2(atan(xy.x, -xy.y + .00001) * extent.x / 3.14159265, length(xy) - .5 * (inner + outer));
            rows = uNorse == 9 ? 1. : 2.;
            around = true;
          } else if (uNorse == 11) {
            extent = vec2(50.,5.2);
            at = vec2(atan(mm.z, mm.x + .00001) * extent.x / 3.14159265, xy.y + 9.8);
            rows = 2.;
            around = true;
          } else if (uNorse == 12) {
            extent = vec2(12.9 - .25 * xy.y, 15.6);
            at.y -= 1.3;
            rows = 5.;
          } else if (uNorse == 7) {
            float bow = pow(ax / 25.7, 2.);
            extent = vec2(25.7,max(.8,9.7 - 5.6 * bow));
            at.y -= 2.8 * bow;
          } else if (uNorse == 14) {
            if (xy.y > 15.) {
              extent = vec2(35.,4.46);
              at.y -= 21.3;
              rows = 2.;
            } else {
              crown = true;
              rise = 9.6 - xy.y;
              bool middle = ax < 15.2;
              extent = middle ? vec2(12.86,39.) : vec2(9.64,26.);
              at.x = middle ? xy.x : ax - 26.48;
              rows = middle ? 13. : 9.;
            }
          } else if (uNorse == 13) {
            // Two opposed lays fill the existing double bead.
            joint = 3.47 - xy.y;
            strand = laid.x;
            laidWidth = 1.04;
            if (xy.y > 3.47) {
              extent = vec2(27.5,5.67);
              at.y += 1.33 * smoothstep(15.,32.,ax) - 12.22;
              rows = 2.;
            } else {
              crown = true;
              rise = .46 - xy.y;
              float lobe = min(2.,floor(ax / 12. + .5));
              extent = vec2(4.91,21. - 1.59 * lobe);
              at.x = ax - 12. * lobe;
              if (lobe == 0.) at.x = xy.x;
              rows = 9. - lobe;
            }
          } else if (uNorse == 2) {
            float rail = xy.y + .00205 * min(900., ax * ax);
            if (rail > 8.38) {
              extent = vec2(35.,6.27);
              at.y = rail - 17.9;
            } else if (ax < 17.4) {
              extent = vec2(14.55,max(3.,13.53 - .019 * ax * ax));
              at.y = rail - 5.22 + extent.y;
              rows = 5.;
            } else {
              extent = vec2(7.54,5.46 - .19 * (ax - 27.));
              at = vec2(ax - 27.1, rail - 4.53 + extent.y);
              rows = 2.;
            }
          } else {
            // Type H. Turn both sloping cords over the shoulders.
            joint = xy.y - 7.24 - .00036 * ax * ax;
            strand = xy.x;
            laidWidth = .91;
            if (joint > 1.34) {
              extent = vec2(41.,5.46);
              at = laid;
            } else {
              crown = true;
              rise = -joint - 1.19;
              float split = ax - 14.91 + .19 * rise;
              if (split < 0.) {
                extent = vec2(13.73 - .19 * rise,27.);
                rows = 11.;
              } else {
                extent = vec2(11.98,18.);
                at.x = split - 13.16;
                rows = 7.;
              }
              float head = length((mm.xz - vec2(.85,0.)) * vec2(1.,1.16)) - 1.87;
              float aa = max(.045,.6 * fwidth(head));
              rivet = (1. - smoothstep(-aa,aa,head)) * step(19.,rise);
            }
          }
          if (crown) {
            // Unroll a section from one side of the joint to the other.
            // Signed distance through the crown keeps the middle course
            // continuous across the two halves of the baked chart.
            float radius = length(vec2(rise,mm.z));
            at.y = extent.y * sign(mm.z) * (1. - rise / max(.1,radius + .82 * abs(mm.z)));
            if (uNorse == 0) {
              float split = ax - 14.91 + .19 * rise;
              if (abs(split) < abs(joint)) {
                joint = split;
                strand = at.y * (split < 0. ? 1. : 1.5);
              }
            }
          }
        #endif
      #else
        // Unbaked grips and guards share the same wire while the fitting loads.
        #if SURF_INLAY == 1
          at = 1000. * vEngraveUv;
          extent = uInlayGuard * vec2(875.,690.);
        #else
          if (vSurfPos.y > uInlayCrown.x) {
            extent = uInlayUpper.xy * vec2(870.,670.);
            at.y -= uInlayUpper.z * 1000.;
          } else {
            float rise = 1000. * (uInlayCrown.x - vSurfPos.y);
            extent = vec2(uInlayCrown.y > .5 ? 21. : max(1.,31. - 1.12 * rise),9.);
            at.y = rise - 10.;
          }
        #endif
      #endif
      vec2 margin = extent - abs(at);
      if (around) margin.x = 100.;
      float rim = min(margin.x, margin.y);
      vec2 uv = .5 + .5 * at / extent;
      vec2 ddx = dFdx(uv), ddy = dFdy(uv);
      #ifdef SURF_NORSE
        if (around) {
          vec2 plane = uNorse == 11 ? mm.xz : xy;
          vec2 tangent = vec2(-plane.y,plane.x) / max(1.,6.2831853 * dot(plane,plane));
          ddx.x = dot(tangent,dFdx(plane));
          ddy.x = dot(tangent,dFdy(plane));
        }
      #endif
      bool lozenge = uInlayLook > .5;
      float columns = max(2.,floor(2. * extent.x / (lozenge ? 4.55 : 1.14) + .5));
      #if SURF_INLAY == 2
        // Keep an integral number of strips through the taper.
        #ifdef SURF_NORSE
          if (uNorse == 0 && crown && rows == 11.) columns = lozenge ? 5. : 21.;
          if (uNorse == 12) columns = lozenge ? 6. : 23.;
        #endif
      #endif
      vec2 count = vec2(columns,rows), pitch = 2. * extent / count;
      vec2 cell = uv * count;
      float row = floor(cell.y);
      if (!lozenge) cell.x += .5 * mod(row,2.);
      if (!around) gate = step(0.,floor(cell.x)) * step(floor(cell.x),columns-1.);
      if (!around && !lozenge && mod(row,2.) > .5) gate *= step(1.,floor(cell.x));
      vec2 local = (fract(cell) - .5) * pitch;
      vec2 pixel = max(vec2(.01), 2. * extent * sqrt(ddx * ddx + ddy * ddy));
      float footprint = max(pixel.x / pitch.x, pixel.y / pitch.y);
      float fine = 1. - smoothstep(.19,.51,footprint);
      float fade = 1. - smoothstep(.091,.33,max(pixel.x,pixel.y));
      float aa = clamp(.58 * fwidth(rim), .034, .65);
      float wall = smoothstep(-aa,aa,rim);
      // A slight burnish on the lips of the cut. The silver itself lies
      // level with the iron, reflecting across a narrow, dark joint.
      float stamp = floor(cell.x) + 173. * row;
      float hand = fract(52.982 * fract(.06711 * stamp + .00584 * row + .013 * mod(stamp,7.)));
      local.x += .018 * hFiled * fine;
      vec2 dist = abs(local) - pitch * vec2(.305 + .042 * (hand-.5),.463);
      float cut = max(dist.x,dist.y);
      vec2 slope = vec2(.051 * local.x / pitch.x + .057 * (hand-.5),.013 * local.y / pitch.y);
      if (lozenge) {
        vec2 d = fract(cell) - .5;
        float side = abs(d.x) + abs(d.y) - .408;
        cut = abs(side) * min(pitch.x,pitch.y) - .294;
        slope = .031 * sign(d) * clamp(side * 13.,-1.,1.);
      }
      float edge = max(.031,.60 * mix(pixel.y,pixel.x,lozenge ? .5 : smoothstep(-.11,.11,dist.x-dist.y)));
      float lost = step(.998,hand) * fine;
      float fill = mix(lozenge ? .404 : .519, gate * (1. - smoothstep(-edge,edge,cut)),fine);
      float seam = gate * (1. - smoothstep(.012,.053 + edge,abs(cut))) * fade;
      float age = smoothstep(.4,.95,aTarnish);
      float wear = (.17 + .32 * aWear) * hand * hand * fine;
      float keep = (1. - .73 * age) * (1. - .91 * aRust);
      vec3 silver = mix(vec3(.48,.464,.416),vec3(.22,.193,.15),age)
                  * (1. + .22 * (hand-.5) * fine + .157 * hFiled - .21 * (1. - sTarnMap));
      // Burnished copper among the silver strips of the crown only.
      vec3 strip = silver;
      if (crown && !lozenge) {
        float red = mix(.167,step(.833,hand),fine);
        strip *= mix(vec3(1.),vec3(.98,.464,.224),red);
      }
      #ifdef SURF_NORSE
        vec3 oxide = uSheet ? vec3(.70,.47,.33) : vec3(.64,.42,.29);
        diffuseColor.rgb *= mix(vec3(1.),oxide,wall * keep);
        hRough += .066 * wall * keep;
      #endif
      iMetal = wall * fill * keep * (1. - wear) * (1. - lost) * (1. - rivet);
      diffuseColor.rgb *= 1. - .43 * lost * wall * fill;
      diffuseColor.rgb = mix(diffuseColor.rgb,strip,iMetal) * (1. - .47 * wall * seam);
      iRough = .241 + .056 * (1. - fade) + .081 * seam + .062 * aWear + .13 * wear
             + .25 * age - .036 * hFiled + .132 * (hand-.5) * fine;
      vec2 gradient = -slope * iMetal * fade * 2. * extent;
      vec2 wireSlope = vec2(dot(gradient,ddx),dot(gradient,ddy));

      // Twist a copper and a silver strand together along each border.
      float across = -rim - .42;
      float along = margin.x < margin.y ? at.y : at.x;
      float width = .34;
      if (abs(joint) - laidWidth < abs(across) - width) {
        across = joint;
        along = strand;
        width = laidWidth;
      }
      float roll = abs(across) / width;
      float thread = (along - .92 * abs(across)) / 1.08;
      float twist = cos(6.283185 * thread) * fade;
      float copper = .44 + .44 * twist;
      float cordEdge = abs(across) - width;
      iRopeM = (1. - smoothstep(-aa,aa,cordEdge)) * keep * min(1.,width / aa);
      vec3 rope = mix(silver,vec3(.321,.129,.054),copper) * (.83 + .18 * twist + .14 * hFiled - .28 * min(1.,roll*roll));
      diffuseColor.rgb = mix(diffuseColor.rgb,rope,iRopeM);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.137,.118,.098) * (1. + .16 * hFiled),rivet * keep);
      iSkin = max(iMetal,iRopeM);
      iSilR = .252 + .094 * twist + .19 * age;
      barSlope = .134 * iRopeM * sin(6.283185 * thread) * fade;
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
