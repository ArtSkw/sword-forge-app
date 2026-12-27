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
          // Short strands within a ply. Fade the finer fibres before the twist itself.
          float fuzz = surfNoise(vSurfPos * 1060.) - .5;
          float thread = exp(-32. * dot(rate, rate));
          float strand = surfNoise(vec3(6. * spun, 2.1 * turn, 1.)) - .5;
          float lint = surfNoise(vec3(15. * spun, 3. * turn, 2. + fuzz)) - .5;
          float contact = 1. - smoothstep(.015, .048, abs(vSurfPos.y - .008));
          gPly += .76 * strand * thread + .4 * fuzz * fine;
          float light = .97 + .41 * cos(gPly) - .11 * cos(2. * gPly);
          float fibres = (1.14 * strand + 1.52 * lint + .38 * fuzz) * thread;
          float shade = mix(1., max(.18, light + fibres), gResolve);
          float tension = .062 * sin(537. * vSurfPos.y) + .038 * sin(873. * vSurfPos.y + .54);
          diffuseColor.rgb = mix(diffuse, vec3(dot(diffuse, vec3(.3, .6, .1))), .26);
          diffuseColor.rgb *= mix(1.75, 2.94, fine) * shade * (1. - .76 * gGroove);
          diffuseColor.rgb *= 1. + tension * fine - .13 * contact - .075 * bound;
`;

// Two passes of the same files used for the early crosses. The first
// follows the bar or the taper of the cap. The second just skims it.
export const LONG_FILE = /* glsl */ `
    if (uLongsword) {
      vec3 mm = 1000. * vSurfPos;
      vec2 along = uCap ? vec2(mm.y, mm.x * (1. + .005 * mm.y) + .27 * mm.z)
                        : vec2(mm.x, vEngraveUv.y * 1000. - .22 * mm.z - .013 * mm.x);
      float flatFace = smoothstep(.72, .98, uCap ? hAn.x : hAn.y);
      along.y = mix(along.y, 1.4 * mm.z + .014 * along.x, flatFace);
      vec3 strokes = texture2D(uHeroMap, along / vec2(48., 34.)).rgb;
      vec3 scuff = texture2D(uHeroMap, (along + vec2(.37 * mm.z, .053 * along.x)) / vec2(31., 46.)).rgb;
      float scratch = smoothstep(.76, .93, scuff.r) * smoothstep(.47, .71, strokes.b);
      float file = (strokes.r + .34 * scuff.r - .67 - .85 * scratch) * uHeroReady;
      float pore = strokes.g * smoothstep(.27, .61, scuff.b) * uHeroReady;
      float rub = smoothstep(.27, .79, strokes.b) * hEdge;
      float work = (1. - .72 * aRust) * (1. - .63 * uHiltA.w);
      diffuseColor.rgb *= 1. + work * (.35 * file - .55 * pore + .19 * rub);
      hRough += work * (.12 * pore - .135 * file - .035 * rub);
      filing = work * (.054 * file - .029 * pore);
    }`;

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
        worn = .065 + .19 * worn + .39 * border * (.42 + .58 * polished);
        hollow *= .36;
        cavity *= .36;
      }
      diffuseColor.rgb = mix(scale, vec3(.38, .36, .34), worn * (.83 + .17 * aWear)) * grain;
      hRough = -.131 - .016 * polished - .077 * worn - .083 * stroke;
      hScale *= .24;
      // The return of the leaf is filed to the same finish on both faces.
      float leaf = uEarly > -.9 ? 0. : (1. - vWire.w) * smoothstep(.0111, .0128, p.y) * (1. - smoothstep(.0115, .0135, abs(p.x)));
      diffuseColor.rgb += leaf * (.106 + .058 * crest);
      hScale = mix(hScale, .94, leaf);
      hRough += .066 * leaf;
    } else if (uHiltA.w > .5) {
      float exposed = max(border, crest) * (.57 + .43 * polished);
      hWorn = smoothstep(.49, 1., exposed * (.77 + .16 * hBlack + .19 * aWear + .42 * aPatina));
      float channel = max(hollow, border * (1. - crest));
      if (uEarly > -.9 && vWire.w > .5) {
        // Chased channels collect oxide. The rolled edge stays burnished.
        channel = max(.56 * seat, .29 * hollow);
        hollow *= .24;
        cavity *= .38;
      }
      vec3 gilt = mix(vec3(.56, .301, .092), vec3(.88, .61, .236), exposed);
      diffuseColor.rgb = mix(gilt, vec3(.159, .054, .009), .72 * channel) * grain;
      hRough = .112 - .024 * exposed - .062 * stroke + .026 * channel;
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
      // The top ring of the forged body carries the floor of the socket.
      float floorSeat = p.y < -.030 ? vWire.x * (1. - head) : 0.;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.151, .142, .131) * grain, floorSeat);
      hRough = mix(hRough, -.075 - .06 * stroke, floorSeat);
      hollow *= 1. - floorSeat;
      cavity *= 1. - floorSeat;
    }
    vec3 iron = uEarly > -.9 ? vec3(.233, .192, .142) : vec3(.117, .092, .072);
    diffuseColor.rgb = mix(diffuseColor.rgb, iron * grain, head);
    diffuseColor.rgb *= 1. - vec3(.65, .76, .83) * hollow;
    hRough += .103 * hollow + .031 * head;
    cavity = max(cavity, hollow);
    filing = (.02 * stroke + .023 * plane - .018 * nick) * (1. - head);
  }`;

// Shallow facets where the hammer has struck from different directions.
// The lip keeps the rolled edge of the casting.
export const PEEN_FLATS = /* glsl */ `
  if (uEarly < -.5 && vWire.w > .5 && vWire.z > .2) {
    vec2 p = vSurfPos.xz * 1000.;
    float facet = min(min(.54 - p.x, .92 + p.y), min(1.46 + p.x + .37 * p.y, 1.42 - p.y));
    normal = surfBump(normal, facet, .000027 * (1. - smoothstep(2.4, 3.6, length(p))));
  }`;

// A polished horn scale stays dark across the swept shoulders and the back.
export const HORN = /* glsl */ `
  float polish = 0., fibre = 0.;
  float joint = max(0., vSurfRecess - 1.);
  bool horn = vSurfRecess >= .99 && !uEstocType && !uGreat;
  if (horn) {
    polish = (1. - smoothstep(.013, .054, abs(vSurfPos.y - .008))) * (1. - joint);
    // Short, fine striations follow the length of the horn. Lose the fine
    // scratches before they become narrower than a pixel.
    vec3 cut = vSurfPos * vec3(1750., 35., 1750.);
    cut.xz += .45 * surfNoise(cut * .47);
    float pitch = length(fwidth(vSurfPos.xz));
    fibre = (surfNoise(cut) - .5) * (1. - smoothstep(.00024, .0008, pitch))
      + .87 * (surfNoise(2.63 * cut) - .5) * (1. - smoothstep(.00009, .0003, pitch));
    diffuseColor.rgb = vec3(.013, .011, .009) * (1. - .76 * joint + .69 * fibre);
    wLum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
  }`;

export const HORN_GLOSS = /* glsl */ `
  if (horn) {
    float facing = clamp(dot(normal, normalize(vViewPosition)), 0., 1.);
    float gloss = mix(.078, .39 + .085 * polish, smoothstep(.08, .86, facing)) * (1. - .67 * joint - .53 * fibre);
    reflectedLight.indirectDiffuse += vec3(.023, .009, .002) * pow(1. - facing, 2.) * (1. - joint);
    reflectedLight.indirectSpecular *= gloss;
    reflectedLight.directSpecular *= gloss + .054;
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
        float offset = fract(gTurn - .458 + .008 * grain) - .5;
        float lap = gFine * (1. - vSurfRecess);
        float pixel = fwidth(gTurn);
        float edge = 1. - smoothstep(.003, .026 + pixel, abs(offset));
        lip = (1. - smoothstep(.01, .066 + pixel, abs(offset + .065))) * lap;
        float lines = surfNoise(vec3(vSurfPos.xz * 285., gTurn * 27.)) - .5;
        crease = smoothstep(.13, .43, lines) * (1. - smoothstep(.025, .24, abs(offset))) * lap;
        compressed = (.62 * vSurfEdge + .28 * lip + .29 * gHash) * (1. - aRust);
        diffuseColor.rgb *= max(.075, 1. + 2.21 * (sDetail - .5) + .51 * grain + .24 * lip
          + .12 * gHash * gFine - .58 * edge * lap - .24 * crease) * (1. - .37 * vSurfRecess);
      }
    #endif`;
