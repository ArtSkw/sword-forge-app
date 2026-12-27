// Lay the turns in the binding's own coordinates so a change of core keeps
// the cord wound tight. Resolve the plies separately from the winding pitch.
export const greatBinding = /* glsl */ `
        float grain = relief.b - .5;
        float fibre = surfNoise(vSurfPos * vec3(2120., 2890., 2230.)) - .5;
        hand = .39 + .32 * palm + .46 * grain + .33 * fibre + vWire.z;
        if (vWire.w < .5) {
          diffuseColor.rgb *= (.47 - .23 * lift) * (.98 + .79 * grain + .42 * fibre);
          // Fine pores stay open beside the back seam. A shallow polish
          // catches the outside edges and the two places where hands rest.
          float black = smoothstep(.87, .99, lift);
          float angle = (vSurfUv.x - .02) / .96;
          float seam = abs(angle - .75);
          float lap = 1. - smoothstep(.002, .008 + fwidth(angle), seam);
          float edge = smoothstep(.62, .97, abs(vSurfNormal.x));
          float handling = surfNoise(vSurfPos * vec3(164., 89., 182.));
          float burnish = smoothstep(.48, .93, handling + .18 * edge + .22 * palm);
          float wear = black * (1. - hem) * (1. - aPatina);
          diffuseColor.rgb *= 1. + black * (.93 * grain + .42 * fibre - .61 * lap);
          diffuseColor.rgb += wear * vec3(.015,.008,.004) * burnish * (.62 + fibre + .37 * edge);
          hand += wear * (.47 * burnish - .42 * lap);
          winding = wear * vec2(.051 * fibre + .14 * sign(angle - .75) * lap, .09 * grain);
          cavity *= .57;
        } else {
          float mm = 112.5 + 1000. * vSurfPos.y;
          float angle = (vSurfUv.x - .02) / .96;
          float a = 6.283185 * angle;
          float end = min(mm, 225. - mm);
          float free = smoothstep(8.1, 9.1, end);
          float turn = mm / 1.53 + angle + .091 * sin(.39 * mm + 2. * a) + .076 * cos(.74 * mm);
          float lay = 23. * angle + turn + .31 * sin(.75 * mm + a);
          float detail = 1. - smoothstep(.16, .43, fwidth(turn));
          float resolve = 1. - smoothstep(.13, .39, fwidth(lay));
          float pressure = surfNoise(vSurfPos * vec3(52., 83., 42.));
          float worn = smoothstep(.37,.79,pressure) * palm;
          float crown = .5 - .5 * cos(6.283185 * turn);
          float groove = (1. - smoothstep(.01,.38,crown)) * detail;
          float twist = cos(6.283185 * lay + 1.41 * fibre) * resolve;
          float ply = sin(6.283185 * lay) * resolve;
          float slope = sin(6.283185 * turn) * (.58 - .29 * crown) * detail;
          // The two opposed lays pass over and under on the whipping.
          float bend = 1.16 * (end - 4.1);
          float left = 12. * a + bend, right = 12. * a - bend;
          float crossing = 1. - smoothstep(-.45,.45,cos(12. * a));
          float braid = mix(cos(left), cos(right), crossing);
          float span = max(fwidth(left), fwidth(right));
          float bound = (1. - free) * (1. - smoothstep(1.1,2.8,span));
          float threads = mix(cos(4. * left),cos(4. * right),crossing) * (1. - smoothstep(.3,.66,span));
          winding = (1. - .43 * worn) * (1. - .74 * aRust) *
            (free * vec2(.15 * ply, -slope + .091 * ply) +
             bound * vec2(.19 * mix(sin(left),sin(right),crossing),.18 * mix(sin(left),-sin(right),crossing)));
          float yarn = 1. + free * (.083 * twist - .49 * groove + .19 * (crown-.5) * detail)
                     + (.42 * braid + .15 * threads) * bound + .12 * worn;
          diffuseColor.rgb *= 1.26 * yarn * (.98 + 1.02 * grain + .70 * fibre);
          hand += .41 * worn - .25 * groove;
          cavity = max(.72*groove*free,.6*(1.-smoothstep(.7,2.1,end)));
        }
        hand *= 1. - aPatina;`;

export const greatPolish = /* glsl */ `
        float station = fp.x + .5 * uFinLen;
        float scuff = texture2D(uBladeScratches, vec2(station / 1.32, .5 + fp.y / .077)).r;
        float pass = sin(16.7 * station + .81 * sin(station * 28.) + .42 * vSurfZone.x);
        float edgeRub = vSurfEdge * smoothstep(.10,.68,pressure - .19*fGrind);
        diffuseColor.rgb *= .91 + .12 * ridge + .16 * edgeRub - .22 * scuff;
        fRough += (.023 * pass + .059 * (pressure-.5) + .24 * scuff - .061 * edgeRub) * finKeep;`;

// Two crossed plies over every turn, bound at both ends by a flat plait.
// Resolve the pitch, the lay and the plait independently.
export const greatWire = /* glsl */ `
          float u = vSurfUv.x, mm = vSurfUv.y * 1000.;
          float binding = vSurfRecess;
          float turn = mm / 1.02 + u + .071 * sin(mm * .43 + 6.2832 * u) + .036 * sin(mm * .88);
          float twist = 46. * u + .24 * mm + turn + .39 * sin(mm * .68 + 12.5664 * u);
          float footprint = length(vec2(dFdx(turn), dFdy(turn)));
          float fine = 1. - smoothstep(.135, .405, footprint);
          float resolve = .78 * (1. - smoothstep(.12, .43, fwidth(twist)));
          float braid = 31. * u - .61 * mm;
          vec2 collar = vec2(cos(6.283185 * braid), sin(6.283185 * braid)) * (1. - smoothstep(.14, .4, fwidth(braid)));
          float angle = 6.283185 * turn, ply = 6.283185 * twist;
          float crest = .5 - .5 * cos(angle);
          float lay = .5 - .5 * cos(ply);
          float glint = mix(.53, smoothstep(.01,.65,crest), fine) * mix(.79, .29 + .83 * smoothstep(.04,.77,lay), resolve);
          glint = mix(glint, .60 + .13 * hFiled, binding) + binding * (.17 * collar.x - .18);
          diffuseColor.rgb *= (.143 + glint) * (1. + .115 * hBlack + .16 * hFiled);
          // Uneven winding tension survives as groups of a few turns at a distance.
          float tension = .043 * sin(1.37 * mm + .51 * sin(mm * .62)) + .0301 * sin(.94 * mm + 6.2832 * u);
          diffuseColor.rgb *= 1. + tension * (1. - binding) * (1. - smoothstep(.81, 1.62, footprint));
          hRough = .062 - .116 * glint + .025 * hBlack;
          strandSlope = (1. - binding) * vec2(.29 * sin(ply) * resolve, .43 * sin(angle) * fine + .24 * sin(ply) * resolve)
                      + binding * vec2(.17, -.11) * collar.y;`;

// Stable per casting, including the two separate bows and open terminals.
export function markSeed(name: string) {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) % 997;
  return n;
}

// Work in millimetres. Each slip of the polishing stone fits inside its
// own patch, tapering to nothing at both ends. Use a continuous derivative
// for coverage, even when adjacent fragments belong to different strokes.
export const greatTraces = /* glsl */ `
    float filedLip = 0.;
    {
      vec3 mm = 1000. * vSurfPos;
      bool bow = uGreatPart.y > .5;
      bool bar = uGreatPart.y < -.5;
      vec2 plane = mm.xy + vec2(.43, -.61) * mm.z;
      if (bow) plane = vec2(210. * vSurfUv.y, 19. * (fract((vSurfUv.x - .02) / .96 + .5) - .5));
      // Skew the rows away from the length of a narrow arm and offset
      // the reverse independently. Fade the projection on the narrow sides.
      if (bar) {
        vec2 shift = vec2(3., -5.) * sign(mm.z);
        plane = mat2(.9523, -.3051, .3051, .9523) * (mm.xy + shift);
      }
      vec2 cell = (plane + vec2(.137, .297) * uGreatPart.x) / 9.5;
      vec2 tile = floor(cell);
      if (bow) tile.y = mod(tile.y, 2.); // Two rows close around the ring.
      vec3 h = fract(vec3(tile, uGreatPart.x) * vec3(.1031, .1030, .0973));
      h += dot(h, h.yzx + 33.33);
      vec3 r = fract((h.xxy + h.yzz) * h.zyx);
      vec2 p = (fract(cell) - .5) * 9.5 + (bar ? 1.6 : 2.4) * (r.xy - .5);
      float angle = 3.14159 * fract(7.3 * r.x + 2.1 * r.y);
      vec2 axis = vec2(cos(angle), sin(angle));
      float t = dot(p, axis);
      float dist = dot(p, vec2(-axis.y, axis.x)) + (.028 * r.y - .014) * t * t;
      float size = bar ? 2.2 + 1.73 * fract(9.4 * r.y) : 1.29 + 2.18 * fract(9.4 * r.y);
      float taper = 1. - smoothstep(.16, 1., abs(t) / size);
      float pixel = max(length(dFdx(mm)), length(dFdy(mm)));
      float width = bar ? .136 + .049 * r.x : .083 + .043 * r.x;
      float spread = max(width, pixel);
      float trace = (1. - smoothstep(0., spread, abs(dist))) * taper * width / spread;
      float rim = max(hEdge, smoothstep(.54, .88, relief.b));
      float touch = uCap ? max(rim, smoothstep(3., 22., -mm.y))
                         : bow ? .85 : max(rim, smoothstep(14., 107., abs(mm.x)));
      float chance = (.33 + .20 * touch + .40 * uSurfAge) * (1. - .42 * hBlackK);
      if (bar) chance += .06;
      float coverage = (1. - smoothstep(chance - .09, chance + .05, r.z)) * (1. - smoothstep(.25, .6, pixel));
      if (bar) coverage *= smoothstep(.16, .64, hAn.z) * smoothstep(.2, 2., abs(mm.z));
      trace *= coverage;
      float bare = (1. - clamp(cavity, 0., 1.)) * (1. - sCut) * (1. - sField);
      if (bar) {
        filedLip = (1. - smoothstep(0., spread, abs(dist - width))) * taper * width / spread * coverage * bare;
        trace *= 1. + (.68 + .48 * uHiltA.w) * (1. - hBlackK);
      }
      if (uGreatPart.y < -1.5 && abs(mm.x) < 34.) {
        // The last file pass polishes the arris between cheek and bevel.
        // Follow its normal through the swell and stop at the end faces.
        float arris = (1. - smoothstep(.02, .19, abs(hAn.y - .49))) * (1. - smoothstep(.05, .49, hAn.x));
        float polish = arris * bare * (1. - .75 * aRust);
        diffuseColor.rgb *= 1. + .72 * polish;
        hRough -= .062 * polish;
      }
      diffuseColor.rgb *= 1. + bare * (.064 * rim + .55 * trace);
      diffuseColor.rgb += bare * trace * mix(vec3(.089, .093, .096), vec3(.047, .050, .055), hBlackK);
    }`;

// The room map omits the neighbouring steel. Return a little of the
// bar's reflection to the bow, strongest near its feet and on the inside.
export const greatBounce = /* glsl */ `
        if (uGreatPart.y > .5) {
          float gap = smoothstep(.008, .053, vSurfPos.z);
          float facing = .5 - .5 * vSurfNormal.z;
          float bounce = (.12 + .15 * facing) * (1. - .38 * gap) * (1. - .84 * aRust);
          reflectedLight.indirectSpecular += diffuseColor.rgb * bounce;
        } else if (filedLip > 0.) {
          // One lip turns away from a bright reflection. Leave the
          // burnished stroke alone where the metal is in shade.
          vec3 shine = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
          float peak = max(shine.r, max(shine.g, shine.b));
          float glint = 1. - filedLip * (.53 * smoothstep(.56, 2., peak) + .29 * smoothstep(2., 6., peak));
          reflectedLight.indirectSpecular *= glint;
          reflectedLight.directSpecular *= glint;
        }`;
