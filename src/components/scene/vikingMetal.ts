import type { Fitting } from './fittings';

// The same programs dress every northern hilt. Zero keeps the earlier iron finish.
const marks: Partial<Record<Fitting, number>> = {
  vikingKent: 1, vikingThree: 2, vikingDisc: 3, vikingGicelin: 4, vikingCurved: 5, vikingLong: 6, nutCap: 7,
  vikingWheel: 8, vikingOrnate: 9, longSpiral: 10, stopperCap: 11, tail: 12,
  vikingFrankish: 13, vikingLobes: 14,
};
export const northernMark = (part?: Fitting) => part ? marks[part] ?? 0 : 0;

// The inside of the guard can be left filed or worked like the sides.
const INLAY_HAND_FACE = true;

// The pale alloy of A456: brown in the beds, bright where the hand and the cloth rub.
const castBronze = `vec3 alloy = mix(vec3(.275,.148,.061), vec3(.568,.352,.163), rub);
            diffuseColor.rgb = alloy * (1. - .64 * bed + .08 * hCast + .19 * strokes - .42 * pits);
            hRough = -.067 - .078 * rub + .128 * bed - .14 * strokes + .07 * pits;`;

// The bronze sheet is shared by early and late fittings. A456 has its own wear.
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

// Dress the exposed pyramid lengthwise
// across the polar seam. Its gilt skin keeps the joints and loses the mottling.
// Kent's leaf sprays meet on the meridian, clear of the wire beds. Read the
// walls of the cut a fixed distance apart to avoid pairs of glints on a mip.
// The iron takes two file passes along the bar. Leave scale at the bearing,
// the turned lines on the disc and the two rubbed beads on the Wallace joint.
export const northernMetal = /* glsl */ `
      vec3 mm = vSurfPos * 1000.;
      float peenH = 0.;
      if (pyramid) {
        float land = 1. - smoothstep(4., 7., mm.y);
        float head = length((mm.xz - vec2(.85,0.)) * vec2(1.,1.16)) - 1.44;
        float aa = max(.058, .55 * fwidth(head));
        peenH = (1. - smoothstep(-aa,aa,head)) * step(mm.y,-11.);
        relief.rg = mix(relief.rg, vec2(.5), land * (.84 + .16 * (1. - smoothstep(-14., -7., mm.y))));
        diffuseColor.rgb *= 1. - land * (.13 * filing + .078 * hFiled);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.125,.109,.089) * (1. + .17 * filing), .61 * peenH);
        hRough = mix(hRough, .031 - .061 * hBlackK - .093 * filing + .026 * peenH, .84 * land);
      }
      if (uNorthernGilt) {
        hRough = .028 + .08 * cavity - .036 * hEdge + .19 * hWorn - .012 * hFiled;
      }
      if (uNorse == 1 || uNorse == 2) {
        bool cap = uNorse == 2;
        float flank = min(abs(mm.x), 30.);
        float joint = cap ? abs(mm.y - 8.37 + .00205 * flank * flank) : 20.;
        float valley = 1. - smoothstep(.14, .72, joint);
        float cut = 0.;
        #ifndef SURF_INLAY
          if (cap || uEngOn.x < .5) {
            vec2 field = vec2(abs(mm.x) + 1., mm.y);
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
            vec2 dx = vec2(.074, 0.) / size, dy = vec2(0., .074) / size;
            vec2 slope = vec2(texture2D(uRelief, uv + dx).r - texture2D(uRelief, uv - dx).r,
                              texture2D(uRelief, uv + dy).r - texture2D(uRelief, uv - dy).r);
            float nearCut = 1. - smoothstep(.18, .64, fwidth(mm.y) + fwidth(mm.x));
            sheetSlope = vec2(dot(slope, dFdx(field)), dot(slope, dFdy(field))) * pressure * nearCut / .148;
          }
          if (uSheet) {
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
        hRough = mix(hRough - .058, -.183 - .024 * faceMask - .054 * edge
                   + .16 * scale + .11 * pits - .082 * bruise, hBlackK);
        hRough -= (disc ? .165 : .174) * strokes;
        if (uNorse == 13) {
          relief.rg = mix(relief.rg, vec2(.5), .70 * (1. - smoothstep(1., 2.4, mm.y)));
          float joint = abs(mm.y - 3.47 + 1.27 * pow(min(1., abs(mm.x) / 31.), 2.));
          float bed = max(cavity, (1. - smoothstep(.96, 1.71, joint)) * (1. - vWire.w));
          if (uHiltMix.z > .95) {
            float rub = clamp(.13 + .75 * edge + .23 * vWire.w + .09 * hFiled, 0., 1.);
            ${castBronze}
          }
          diffuseColor.rgb *= 1. - .38 * bed;
        }
        if (wheel) {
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
      }
      float palm = barFlat * (upperBar || vSurfNormal.y < 0. ? 1. : 0.);
      float scatterFace = uNorse >= 10 && uNorse <= 12 ? smoothstep(.83,.99,-vSurfNormal.y) : palm;
      float seat = 0.;
      if (barFlat > 0.) {
        seat = length(mm.xz * vec2(1.,1.36)) - (upperBar ? 14.6 : 16.);
        float file = (tool.r - .5) * uHeroReady;
        float rim = 1. - barFlat;
        float shade = palm * (1. - smoothstep(-1.,5.,seat));
        float rub = (.57 + .31 * rim + .29 * file + .12 * hFiled) * (1. - aPatina);
        vec3 bare = mix(diffuseColor.rgb, vec3(.216,.21,.198), hBlackK * rub);
        diffuseColor.rgb = mix(diffuseColor.rgb, bare * (1. + .33 * file + .14 * hFiled + .47 * rim), barFlat);
        diffuseColor.rgb *= 1. - .62 * shade;
        hRough = mix(hRough, .026 - .14 * hBlackK - .15 * file - .11 * rim + .12 * shade, barFlat);
      }`;

// Develop the face in millimetres, including the round ends of both bars.
// Each chart spans the straight run plus two quarter turns. The rear runs
// backwards. On the cap, measure from the ridge, over the shoulder and
// down the cheek. Register each divider on a whole pitch so it can cut at
// most half a strip. Clip at the bearing, using the existing double bead
// on the five lobes. Never compress the cloth to fit a taper.
//
// Measure pixels on the continuous chart before staggering the courses.
// Butt their ends on the same irregular line. Resolve the 24 wires per cm
// separately from the broader groups, then lay the two proud strands of
// the cord with opposite twists and a narrow valley between them.
export const northernInlay = /* glsl */ `
      vec2 at = vSurfPos.xy * 1000., extent = vec2(48.,6.72);
      float rows = 3., spacing = 2.45;
      bool lozenge = uInlayLook > .5;
      bool around = false, wrappedBar = false;
      float drift = 1.;
      float rise = 0., rivet = 0.;
      bool crown = false;
      float joint = 100., strand = 0., laidWidth = .73;
      float inside = 0., rubbed = 0.;
      #ifdef SURF_NORSE
        vec2 xy = mm.xy;
        float ax = abs(xy.x);
        vec2 laid = vWire.xy * vec2(160.,56.) - vec2(80.,16.);
        if (${INLAY_HAND_FACE} && !lozenge && palm > .5) {
          at = mm.xz;
          extent = vec2(100.,10.5);
          spacing = upperBar ? 3.06 : 2.45;
          inside = smoothstep(.5,.96,palm) * smoothstep(1.7,2.4,seat);
          if (pyramid && vWire.z < .1) inside = 0.;
          rubbed = 1. - smoothstep(2.,21.,seat);
        } else {
        #if SURF_INLAY == 1
          at = laid;
          if (uNorse == 4 || uNorse == 6) {
            bool bowed = uNorse == 4;
            extent.x = bowed ? 77. : 90.;
            at.x *= (bowed ? 171. : 196.) / 160.;
            extent.y = (bowed ? 3.68 : 4.65) - (bowed ? 1.18 : .74) * pow(abs(at.x / extent.x), 2.);
            rows = lozenge ? 2. : 1.;
            spacing = bowed ? 2.77 : 3.28;
          } else if (uNorse == 5) {
            extent = vec2(52.,6.24 - 1.62 * pow(ax / 48., 2.));
            if (!lozenge) rows = 2.;
          } else {
            wrappedBar = uNorse == 0 && !lozenge;
            extent.x = wrappedBar ? 58.2783 : uNorse == 1 ? 53. : 55.;
            if (!lozenge) extent.y = 7.49;
          }
        #else
          if (uNorse == 3 || uNorse == 8 || uNorse == 9) {
            float inner = uNorse == 3 ? 17.45 : uNorse == 8 ? 13.91 : 20.25;
            float outer = uNorse == 8 ? 19.96 : 24.91;
            extent = vec2(1.57079633 * (outer + inner), .5 * (outer - inner));
            at = vec2(atan(xy.x, -xy.y + .00001) * extent.x / 3.14159265, length(xy) - .5 * (inner + outer));
            rows = lozenge && uNorse != 9 ? 2. : 1.;
            spacing = .84 * extent.y;
            around = true;
          } else if (uNorse == 11) {
            extent = vec2(50.,5.2);
            at = vec2(atan(mm.z, mm.x + .00001) * extent.x / 3.14159265, xy.y + 9.8);
            rows = 2.;
            around = true;
          } else if (uNorse == 12) {
            extent = vec2(12.9 - .25 * xy.y, 15.6);
            at.y -= 1.3;
            rows = lozenge ? 5. : 4.;
            spacing = 3.18;
          } else if (uNorse == 7) {
            float bow = pow(ax / 25.7, 2.);
            extent = vec2(25.7,max(.8,9.7 - 5.6 * bow));
            at.y -= 2.8 * bow;
            spacing = 2.65;
          } else if (uNorse == 14) {
            if (xy.y > 15.) {
              extent = vec2(35.,4.46);
              at.y -= 21.3;
              rows = lozenge ? 2. : 1.;
              spacing = 3.43;
            } else {
              crown = true;
              rise = 9.6 - xy.y;
              bool middle = ax < 15.2;
              extent = middle ? vec2(12.86,39.) : vec2(9.64,26.);
              at.x = middle ? xy.x : ax - 26.48;
              rows = lozenge ? (middle ? 13. : 9.) : (middle ? 9. : 6.);
              spacing = 3.48;
            }
          } else if (uNorse == 13) {
            joint = 3.47 + 1.27 * pow(ax / 31., 2.) - xy.y;
            strand = laid.x;
            laidWidth = 1.04;
            if (joint < 0.) {
              extent = vec2(27.5,5.67);
              at.y += 1.33 * smoothstep(15.,32.,ax) - 12.22;
              rows = 2.;
            } else {
              crown = true;
              rise = joint - 1.;
              float lobe = min(2.,floor(ax / 12. + .5));
              extent = vec2(4.91,21. - 1.59 * lobe);
              at.x = ax - 12. * lobe;
              if (lobe == 0.) at.x = xy.x;
              rows = lozenge ? 9. - lobe : 5.;
              spacing = 3.19;
            }
          } else if (uNorse == 2) {
            if (!lozenge) rows = 2.;
            float rail = xy.y + .00205 * min(900., ax * ax);
            if (rail > 8.38) {
              extent = vec2(35.,6.27);
              at.y = rail - 17.9;
            } else if (ax < 17.4) {
              extent = vec2(14.55,max(3.,13.53 - .019 * ax * ax));
              at.y = rail - 5.22 + extent.y;
              rows = lozenge ? 5. : 3.;
              spacing = 3.55;
            } else {
              extent = vec2(7.54,5.46 - .19 * (ax - 27.));
              at = vec2(ax - 27.1, rail - 4.53 + extent.y);
              rows = 2.;
            }
          } else {
            joint = xy.y - 7.92 - .00036 * ax * ax;
            strand = xy.x;
            laidWidth = 1.75;
            rivet = peenH;
            if (joint > .68) {
              wrappedBar = !lozenge;
              extent = vec2(wrappedBar ? 48.2783 : 46.,6.68);
              at = vec2(laid.x,16.25 - xy.y);
              rows = lozenge ? 3. : 2.;
              spacing = 3.06;
            } else {
              crown = true;
              rise = 6.25 - xy.y;
              extent = vec2(41.,30.);
              rows = lozenge ? 11. : 6.;
              spacing = 3.5;
              float drop = max(0., xy.y + 15.41 - .62 * clamp(ax - 12.,0.,9.));
              at.y = mm.z + sign(mm.z) * .76 * drop * smoothstep(0.,9.,abs(mm.z));
              float offset = .78 - .075 * rise;
              float split = ax - 14. - offset;
              if (!lozenge) {
                at.x -= sign(xy.x) * offset * smoothstep(3.,11.,ax);
                drift = smoothstep(1.76,3.45,abs(split));
              }
              if (abs(split) < abs(joint)) {
                joint = split;
                strand = at.y;
              }
            }
          }
          if (crown && uNorse != 0) {
            float depth = uNorse == 13 ? 8.9 : 13.3;
            float over = abs(mm.z);
            float face = extent.y - rise + .25 * (over - depth);
            at.y = sign(mm.z) * min(extent.y - .52, mix(over, max(over,face), smoothstep(.33,.90,over / depth)));
          }
        #endif
        }
      #else
        #if SURF_INLAY == 1
          at = 1000. * vEngraveUv;
          extent = uInlayGuard * vec2(875.,690.);
        #else
          if (vSurfPos.y > uInlayCrown.x) {
            extent = uInlayUpper.xy * vec2(870.,670.);
            at.y -= uInlayUpper.z * 1000.;
            if (!lozenge) rows = 2.;
          } else {
            float rise = 1000. * (uInlayCrown.x - vSurfPos.y);
            extent = vec2(uInlayCrown.y > .5 ? 21. : max(1.,31. - 1.12 * rise),9.);
            at.y = rise - 10.;
          }
        #endif
      #endif
      vec2 margin = extent - abs(at);
      if (around || wrappedBar) margin.x = 100.;
      #ifdef SURF_NORSE
        if (crown && uNorse == 14) margin.y = rise;
        if (crown && uNorse == 13) margin.y = 100.;
      #endif
      float rim = min(margin.x, margin.y);
      vec2 uv = .5 + .5 * at / extent;
      if (wrappedBar && vSurfUv.y < .5) uv.x = 2. - uv.x;
      vec2 ddx = dFdx(uv), ddy = dFdy(uv);
      #ifdef SURF_NORSE
        if (around) {
          vec2 plane = uNorse == 11 ? mm.xz : xy;
          vec2 tangent = vec2(-plane.y,plane.x) / max(1.,6.2831853 * dot(plane,plane));
          ddx.x = dot(tangent,dFdx(plane));
          ddy.x = dot(tangent,dFdy(plane));
        }
      #endif
      float columns = max(2., floor(2. * extent.x / (lozenge ? 4.55 : spacing) + .5));
      #ifdef SURF_NORSE
        if (uNorse == 12 && lozenge) columns = 6.;
      #endif
      vec2 count = vec2(columns,rows), pitch = 2. * extent / count;
      vec2 cell = uv * count;
      vec2 dx = ddx * count, dy = ddy * count;
      if (!lozenge && !around && !wrappedBar) {
        pitch.x = spacing;
        cell.x = at.x / spacing + .5;
        dx.x = dFdx(at.x) / spacing;
        dy.x = dFdy(at.x) / spacing;
      }
      vec2 footprint = sqrt(dx * dx + dy * dy);
      vec2 pixel = max(vec2(.01), pitch * footprint);
      float fine = (1. - smoothstep(.12,.42,max(footprint.x,footprint.y)))
                 * (1. - smoothstep(.16,.47,max(pixel.x,lozenge ? pixel.y : .48 * pixel.y)));
      float fade = 1. - smoothstep(.096,.31,max(pixel.x,pixel.y));
      float aa = clamp(.58 * fwidth(rim), .034, .65);
      float wall = smoothstep(-aa,aa,rim);
      float cordMask = 1.;
      #ifdef SURF_NORSE
        cordMask = 1. - smoothstep(.05,.5,barFlat);
        wall = max(inside, wall * cordMask);
      #endif
      float age = smoothstep(.4,.95,aTarnish);
      float keep = (1. - .73 * age) * (1. - .91 * aRust);
      vec2 wireSlope = vec2(0.);
      if (wall > 0.) {
        float fill = lozenge ? .404 : .493, hand = .5, grain = 0.;
        vec2 slope = vec2(0.);
        if (fine > 0.) {
          if (!lozenge) {
            cell.y += (.028 * sin(.62 * at.x + .26 * at.y) + .012 * sin(1.69 * at.x) + .013 * hFiled) * fine;
            cell.x += .5 * mod(floor(cell.y),2.);
            cell.x += (.027 * sin(1.31 * at.y + .41 * at.x) + .019 * hFiled) * fine * drift;
          }
          float stamp = floor(cell.x);
          if (around || wrappedBar) stamp = mod(stamp,wrappedBar ? 2. * columns : columns);
          stamp += 173. * floor(cell.y);
          hand = fract(52.982 * fract(.06711 * stamp + .013 * mod(stamp,7.)));
          float shift = fract(hand * 15.71) - .5;
          vec2 local = (fract(cell) - .5) * pitch;
          local.x += .087 * shift * pitch.x * drift;
          vec2 dist = abs(local) - pitch * vec2(.25 + .098 * (hand-.5),.501);
          dist.y += .44 * smoothstep(.29,.50,shift);
          float cut = max(dist.x,dist.y);
          slope = vec2(.32 * local.x / pitch.x + .061 * (hand-.5),.019 * local.y / pitch.y);
          if (lozenge) {
            vec2 d = fract(cell) - .5;
            float side = abs(d.x) + abs(d.y) - .408;
            cut = abs(side) * min(pitch.x,pitch.y) - .294;
            slope = .031 * sign(d) * clamp(side * 13.,-1.,1.);
          }
          float edge = max(.085,.76 * mix(pixel.y,pixel.x,lozenge ? .5 : smoothstep(-.11,.11,dist.x-dist.y)));
          fill = mix(fill, 1. - smoothstep(-edge,edge,cut),fine);
          grain = cos(15.07964 * local.x) * (1. - smoothstep(.077,.19,pixel.x)) * fine;
        }
        float wear = (.09 + .24 * aWear + .16 * rubbed) * hand * hand * fine;
        vec3 silver = mix(vec3(.345,.336,.309),vec3(.22,.193,.15),age)
                    * (1. + .22 * (hand-.5) * fine + .16 * hFiled - .18 * (1. - sTarnMap) + .046 * grain);
        float copper = smoothstep(-.04,.82, .52 * hCast + .4 * hFiled + .95 * (sDetail-.5) + .13 * (hand-.5) * fine);
        vec3 ground = mix(vec3(.094,.042,.026), vec3(.204,.096,.052), copper)
                    * (1. + .24 * hFiled + .14 * (1. - hBlackK));
        float field = wall * keep;
        diffuseColor.rgb = mix(diffuseColor.rgb,ground,.93 * field);
        hRough = mix(hRough, .02 - .175 * hBlackK - .13 * copper - .053 * hFiled, field);
        iMetal = field * fill * (1. - wear) * (1. - rivet);
        diffuseColor.rgb = mix(diffuseColor.rgb,silver,iMetal);
        iRough = .267 + .044 * aWear + .12 * wear + .21 * age - .044 * hFiled
               + .063 * (hand-.5) * fine + .024 * grain;
        slope.x += .019 * grain;
        vec2 gradient = -(slope * iMetal + vec2(.048 * hFiled,.039 * hCast) * (field - iMetal)) * fade * pitch;
        wireSlope = vec2(dot(gradient,dx),dot(gradient,dy));
      }

      float across = -rim - .74;
      float along = margin.x < margin.y ? at.y : at.x;
      float width = .77;
      if (wrappedBar) along = uv.x * floor(2. * extent.x / (1.09 * width) + .5) * (1.09 * width);
      if (abs(joint) - laidWidth < abs(across) - width) {
        across = joint;
        along = strand;
        width = laidWidth;
      }
      float thread = (along - 1.19 * abs(across)) / (1.09 * width);
      float cordEdge = abs(across) - width;
      vec2 turn = vec2(dFdx(across),dFdy(across));
      vec2 lay = vec2(dFdx(thread),dFdy(thread));
      iRopeM = (1. - smoothstep(-aa,aa,cordEdge)) * keep * min(1.,width / aa) * cordMask;
      if (iRopeM > 0.) {
        float resolve = 1. - smoothstep(.17,.48,abs(lay.x) + abs(lay.y));
        float twist = cos(6.283185 * thread) * resolve;
        float strandRoll = clamp(2. * abs(across) / width - 1., -1., 1.);
        vec3 rope = vec3(.317,.244,.157) * (.93 + .22 * twist + .14 * hFiled - .34 * strandRoll*strandRoll);
        diffuseColor.rgb = mix(diffuseColor.rgb,rope,iRopeM);
        iSilR = .334 - .052 * twist + .19 * age;
        wireSlope -= (.39 * turn * sign(across) * strandRoll + .24 * lay * width * sin(6.283185 * thread)) * resolve * iRopeM;
      }
      iSkin = max(iMetal,iRopeM);
`;

// The underside reflects the dark floor. The file grooves scatter part
// of the incident light across the face. Keep the warm specular reflection
// separate from this broad, less coloured return.
export const northernLight = /* glsl */ `
        if (scatterFace > 0.) {
          vec3 scattered = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
          float energy = dot(scattered, vec3(.32,.54,.14));
          float amount = .84 * scatterFace;
          reflectedLight.directDiffuse *= 1. - amount;
          reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse,
            vec3(.96,.986,1.) * (2.24 * energy / (1. + 17. * energy)), amount);
        }
        #ifdef SURF_INLAY
          float grazing = (1. - smoothstep(.095,.59,dot(nonPerturbedNormal,normalize(vViewPosition)))) * (1. - iRopeM);
          reflectedLight.indirectSpecular *= 1. - .84 * grazing;
          reflectedLight.directSpecular *= 1. - .73 * grazing;
        #endif`;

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
      float footprint = length(vec2(3. * fwidth(across) / uFinE.z, 144. * fwidth(station)));
      float resolve = 1. - smoothstep(.081, .254, footprint);
      float strata = sin(band) * resolve + .19 * sin(2. * band + .68) * resolve * resolve;
      float weld = bed * (.86 * strata * (1. - .81 * joint) - .22 * joint + .13 * draw);
      diffuseColor.rgb *= (1. - .167 * bed) * (1. + uFinA.w * weld * (1. + .43 * aTarnish));
      fRough -= .073 * weld;
      fTarnishBias -= .05 * weld;`;
