import * as THREE from 'three';

export const LONG_CORD = /* glsl */ `
          // A level turn binds each end of the winding. Continue the
          // spun fibres over it, with a shadow in the return to the helix.
          float turn = vSurfUv.y / SURF_WRAP_PITCH + vSurfUv.x;
          float roll = abs(2. * fract(turn) - 1.);
          float bound = 1. - smoothstep(1.13, 1.62, vSurfRecess);
          float seam = 1. - smoothstep(.02, .38, abs(vSurfRecess - 1.25));
          float winding = length(vec2(dFdx(turn), dFdy(turn)));
          float fine = exp(-4.6 * winding * winding);
          gGroove = max(seam, smoothstep(.64, 1., roll) * (1. - bound)) * fine;
          // Use the unbroken helix for derivatives, including at a valley.
          float spun = 21. * vSurfUv.x + .73 * vSurfUv.y / SURF_WRAP_PITCH;
          vec2 rate = vec2(dFdx(spun), dFdy(spun));
          gResolve = exp(-6.3 * dot(rate, rate));
          gCrown = mix(sqrt(max(0., 1. - roll * roll)), 1., bound);
          gPly = 6.283185 * spun;
          float fibre = surfNoise(vec3(11. * spun, 1.6 * turn, 3.)) - .5;
          float light = .96 + .46 * cos(gPly) - .13 * cos(2. * gPly);
          float shade = mix(1., light + .57 * fibre * fine, gResolve);
          diffuseColor.rgb = mix(diffuse, vec3(dot(diffuse, vec3(.3, .6, .1))), .18);
          diffuseColor.rgb *= mix(1.72, 2.58, fine) * shade * (1. - .76 * gGroove);
`;

// Follow the stock along the arms and across the flaring planes of the
// fish-tail. The last file strokes cut through the earlier hammer flats.
export const FISHTAIL_METAL = /* glsl */ `
  if (uEarly < -.5) {
    vec3 p = vSurfPos;
    vec2 pass = mix(p.xy, vec2(p.y, p.x * (1. + 10. * p.y)), vWire.w);
    pass += vec2(.37, .56) * p.z;
    vec3 toolCut = texture2D(uHeroMap, pass / vec2(.046, .052) + .17).rgb;
    float stroke = (.42 * (toolCut.r - .5) + .38 * filing) * uHeroReady;
    float plane = (toolCut.b - .5) * uHeroReady;
    float nick = smoothstep(.36, .86, toolCut.g) * uHeroReady;
    float crest = smoothstep(.59, .93, relief.b);
    float fillet = (1. - vWire.w) * (1. - smoothstep(.009, .013, abs(p.x))) * smoothstep(.002, .004, p.y);
    float hollow = max(seat, smoothstep(.075, .44, .5 - relief.b)) * (1. - .81 * fillet);
    cavity *= 1. - .81 * fillet;
    float high = mix(smoothstep(.063, .089, abs(p.x)), smoothstep(.006, .033, -p.y), vWire.w);
    float polished = smoothstep(-.06, .33, .71 * plane + pressure + .11 * hBlack + .095 * high);
    float rubLine = (.64 * crest + .03 * hEdge + .15 * high * crest) * (.13 + .87 * polished);
    float grain = 1. + .045 * plane - .12 * nick * crest;
    float border = vWire.w * vWire.y;
    if (hBlackK > .5) {
      vec3 scale = mix(vec3(.062, .069, .077), vec3(.099, .068, .048), .35 + .52 * hollow + .15 * plane);
      float worn = clamp(rubLine + .64 * border * polished * smoothstep(.2, .88, abs(vSurfNormal.z)), 0., 1.);
      if (uEarly < -1.5) {
        // The arris and the outside roll show through the blackening.
        worn = .065 + .13 * worn + .79 * border;
        hollow *= .36;
        cavity *= .36;
      }
      diffuseColor.rgb = mix(scale, vec3(.38, .36, .34), worn * (.83 + .17 * aWear)) * grain;
      hRough = -.131 - .016 * polished - .077 * worn - .083 * stroke;
      hScale *= .24;
    } else if (uHiltA.w > .5) {
      float exposed = max(border, crest) * (.57 + .43 * polished);
      hWorn = smoothstep(.49, 1., exposed * (.77 + .16 * hBlack + .19 * aWear + .42 * aPatina));
      float channel = max(hollow, border * (1. - crest));
      vec3 gilt = mix(vec3(.485, .235, .053), vec3(.79, .492, .171), exposed);
      diffuseColor.rgb = mix(gilt, vec3(.159, .054, .009), .72 * channel) * grain;
      hRough = .118 - .056 * exposed - .046 * stroke + .031 * channel;
      hollow = max(hollow, .5 * channel);
    } else {
      // The final draw-file pass levels out the deeper forging marks.
      float field = (1. - smoothstep(.12, .61, hEdge)) * (1. - seat);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * (.49 + .19 * stroke), .74 * field);
      hRough = mix(hRough, .076 - .079 * stroke, field);
    }
    // The upset end of the tang is bare iron, even in a gilt casting.
    float head = vWire.w * vWire.z * 3.45;
    if (uEarly < -1.5) {
      float cut = -p.y - .71 * abs(p.x) - .036 + .00028 * stroke;
      float wedge = smoothstep(-.00024, .00024, cut) * (1. - head);
      diffuseColor.rgb += .058 * (1. - smoothstep(.0, .00052, abs(cut + .00035)));
      diffuseColor.rgb *= 1. - .79 * wedge;
      hRough += .17 * wedge;
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.117, .092, .072) * grain, head);
    diffuseColor.rgb *= 1. - vec3(.65, .76, .83) * hollow;
    hRough += .103 * hollow + .031 * head;
    cavity = max(cavity, hollow);
    filing = (.02 * stroke + .023 * plane - .018 * nick) * (1. - head);
  }`;

// Shallow facets where the hammer has struck from different directions.
// The lip keeps the rolled edge of the casting.
export const PEEN_FLATS = /* glsl */ `
  if (uEarly < -1.5 && vWire.z < .1) {
    float cut = -vSurfPos.y - .71 * abs(vSurfPos.x) - .036;
    normal = surfBump(normal, smoothstep(-.00052, .00028, cut), -.00023);
  }
  if (uEarly < -.5 && vWire.w > .5 && vWire.z > .2) {
    vec2 p = vSurfPos.xz * 1000.;
    float facet = min(min(.54 - p.x, .92 + p.y), min(1.46 + p.x + .37 * p.y, 1.42 - p.y));
    normal = surfBump(normal, facet, .000027 * (1. - smoothstep(2.4, 3.6, length(p))));
  }`;

// Long fibres follow the horn. At the two thin edges a little amber light
// comes through. The scale joints retain a fine dark line under the polish.
export const HORN = /* glsl */ `
  float hornGrain = 0., polish = 0.;
  float joint = max(0., vSurfRecess - 1.);
  if (vSurfRecess >= .99) {
    vec3 p = vSurfPos * vec3(582., 31., 629.);
    p.xz += .25 * sin(p.y * 1.72 + p.zx * .53);
    float streak = surfNoise(p);
    float strand = surfNoise(p * vec3(5.1, 2.8, 5.1));
    hornGrain = .67 * (streak - .5) + .33 * (strand - .5);
    polish = (1. - smoothstep(.013, .054, abs(vSurfPos.y - .008))) * (1. - joint);
    float rim = pow(abs(cos(vSurfUv.x * 6.2831853)), 5.);
    diffuseColor.rgb = (vec3(.017, .015, .012) + vec3(.032, .013, .004) * rim)
                     * (1. + hornGrain * 1.42) * (1. - .79 * joint);
    wLum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  }`;

export const HORN_GLOSS = /* glsl */ `
  if (vSurfRecess >= .99) {
    float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
    float gloss = mix(.18, .41 + .16 * polish, smoothstep(.14, .92, facing)) * (1. - .67 * joint);
    vec3 amber = mix(vec3(1., .81, .63), vec3(.97, .98, 1.), facing);
    reflectedLight.indirectDiffuse += vec3(.042, .017, .004) * pow(1. - facing, 2.)
      * (1. + hornGrain) * (1. - .86 * joint) * (1. - aRust);
    reflectedLight.indirectSpecular *= amber * gloss;
    reflectedLight.directSpecular *= amber * (gloss + .08);
  }`;

// A spray for the two arms and the small punch on the Castillon blade.
// Closed curves let the burin turn from a hairline onto its full edge.
let cuts: THREE.CanvasTexture | undefined;
export function longswordCuts() {
  if (cuts) return cuts;
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  ctx.fill(new Path2D('M8 68 Q45 43 90 61 C165 92 197 30 277 56 Q336 77 395 64 Q346 88 269 65 C196 42 160 103 86 69 Q51 52 8 68'));
  ctx.fill(new Path2D('M42 47 Q80 42 98 21 Q95 36 87 40 Q123 14 157 27 Q132 27 119 43 Q143 34 162 44 Q105 62 81 49Z'));
  ctx.fill(new Path2D('M130 90 Q188 62 211 74 Q225 78 250 75 Q241 83 230 84 Q270 90 313 103 Q269 115 207 94 Q220 104 235 109 Q206 111 182 96 Q165 86 130 90'));
  ctx.fill(new Path2D('M227 41 Q272 34 291 17 L285 32 Q325 8 358 14 Q334 18 323 33 Q354 23 385 35 Q348 38 340 51 Q315 56 280 44 Q259 38 227 41'));
  ctx.fill(new Path2D('M335 82 Q376 75 398 53 Q420 35 463 51 Q436 55 425 70 Q408 93 358 105 Q387 86 393 75Z'));
  for (const sign of [-1, 1]) {
    ctx.setTransform(sign, 0, 0, 1, 832, 0);
    ctx.fill(new Path2D('M0 5 Q23 28 11 50 Q5 62 5 79 L0 79Z M10 78 C12 20 73 38 45 70 C47 50 21 51 18 78Z M9 86 Q13 100 29 99 Q21 110 6 96 L0 120 L0 86Z'));
  }
  ctx.fillRect(-24, 76, 48, 9);
  cuts = new THREE.CanvasTexture(canvas);
  cuts.anisotropy = 4;
  return cuts;
}

export const LILY = /* glsl */ `
    float stamp = 0.;
    if (uLilyOn) {
      vec2 p = vec2(vSurfPos.x - .006 * sign(vSurfPos.z), vSurfPos.y + .5 * uFinLen - .24);
      vec2 box = clamp(p / .0085 + .5, 0., 1.);
      stamp = 1. - texture2D(uLily, vec2((6. + box.x) / 8., box.y)).r;
      stamp *= 1. - smoothstep(.0037, .00425, max(abs(p.x), abs(p.y)));
      diffuseColor.rgb *= 1. - stamp * (.88 - .42 * aRust);
    }`;

export const HIDE_LAP = /* glsl */ `
    #if defined(SURF_WRAP) && SURF_WRAP == 1
      float lip = 0., crease = 0., compressed = 0.;
      if (uLongGrip) {
        float grain = surfNoise(vSurfPos * 851.) - .5;
        float offset = fract(gTurn - .443 + .014 * grain + .009 * sin(737. * vSurfPos.y)) - .5;
        float pixel = fwidth(gTurn);
        float edge = 1. - smoothstep(.003, .017 + pixel, abs(offset));
        lip = (1. - smoothstep(.007, .057 + pixel, abs(offset + .047))) * gFine;
        float lines = surfNoise(vec3(vSurfPos.xz * 285., gTurn * 27.)) - .5;
        crease = smoothstep(.13, .43, lines) * (1. - smoothstep(.025, .24, abs(offset))) * gFine;
        compressed = (.62 * vSurfEdge + .28 * lip + .29 * gHash) * (1. - aRust);
        diffuseColor.rgb *= max(.075, 1. + 1.46 * (sDetail - .5) + .36 * grain + .17 * lip
          + .12 * gHash * gFine - .71 * edge * gFine - .38 * crease);
      }
    #endif`;
