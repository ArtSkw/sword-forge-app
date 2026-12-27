// The Viking Sword's two windings. The two plies of the cord follow the same helix as its silhouette.
// The last turns lie level under the bar and the cap, tied down across the winding.
export const northernCord = /* glsl */ `
          float bound = smoothstep(.16, .86, vSurfRecess);
          gFine *= 1. - smoothstep(.19, .45, fwidth(gTurn));
          float gAcross = 2.0 * gF - 1.0;
          float gCrown = sqrt(max(0.0, 1.0 - gAcross * gAcross));
          // Blend back to the previous turn's lay at the UV seam.
          float gJoin = smoothstep(0.5, 1.0, vSurfUv.x);
          gHash = mix(gHash, fract(sin((floor(gTurn) - 1.0) * 12.9898 + 4.1) * 43758.5453) - 0.5, gJoin);
          gGroup = mix(gGroup, fract(sin(floor((gTurn - 1.0) / 3.0) * 78.233 + 1.7) * 43758.5453) - 0.5, gJoin);
          float gFluff = surfNoise(vSurfPos * 530.0) - 0.5;
          float gLay = 26. * vSurfUv.x + .64 * gAcross + .071 * gFluff + .056 * gHash;
          gLay += .062 * sin(6.283185 * gTurn + 12.56637 * vSurfUv.x);
          gGroup *= (1. - bound) * (1. - smoothstep(.45, 1.36, fwidth(gTurn)));
          gHash *= 1. - bound;
          diffuseColor.rgb *= .79 + .18 * gFluff + .12 * gGroup;
          float gGroove = (1. - bound) * smoothstep(0.66, 1.0, abs(gAcross) + 0.12 * gFluff) * gFine;
          float gPly = 6.283185 * gLay;
          float gResolve = 1. - smoothstep(.107, .37, 26. * fwidth(vSurfUv.x) + 1.23 * fwidth(gTurn));
          gResolve *= 1. - bound;
          float gFibre = surfNoise(vec3(gLay * 5.5, gTurn * 2.4, 0.75)) - 0.5;
          float gThread = 1.0 - smoothstep(0.13, 0.24, fwidth(gLay));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.22);
          diffuseColor.rgb *= mix(1.75, 2.78, gFine) * (1.0 + 2.0 * uGripA.z * (0.65 * gGroup + 0.35 * gHash * gFine));
          diffuseColor.rgb *= 1.0 - 0.80 * gGroove;
          diffuseColor.rgb *= mix(1.0, max(0.12, 0.94 + 0.57 * cos(gPly) + 1.52 * gFibre * gThread), gResolve);
          float tie = vSurfUv.y / .00119;
          float tieFine = 1. - smoothstep(.19, .47, fwidth(tie));
          float tucked = cos(6.283185 * tie) * tieFine;
          float tieSlope = -.39 * sin(6.283185 * tie) * tieFine * bound;
          diffuseColor.rgb *= 1. + bound * (.21 + .43 * tucked);`;

export const northernWire = /* glsl */ `
          // Continuous helices on an oval core. Resolve the lay and the pitch
          // independently, blending to the plain metal before either can alias.
          float u = vSurfUv.x, mm = vSurfUv.y * 1000.;
          float binding = smoothstep(.15,.83,vSurfRecess);
          float turn = mm / 1.02 + u + .071 * sin(mm * .43 + 6.2832 * u) + .036 * sin(mm * .88);
          float twist = 46. * u + .24 * mm + turn + .39 * sin(mm * .68 + 12.5664 * u);
          // Interpolate the two resolved lays. Interpolating their phase
          // instead would wind extra turns through the change of pitch.
          float tie = mm / .89;
          float tieFine = 1. - smoothstep(.14, .44, fwidth(tie));
          twist += .047 * sin(.93 * mm + 6.2832 * u) + .052 * hFiled;
          float footprint = length(vec2(dFdx(turn), dFdy(turn)));
          float fine = 1. - smoothstep(.14, .43, footprint);
          float resolve = 1. - smoothstep(.12, .43, fwidth(twist));
          float angle = 6.283185 * turn, ply = 6.283185 * twist;
          float crest = .5 - .5 * cos(angle);
          float lay = .5 - .5 * cos(ply);
          float glint = mix(.53, smoothstep(.01,.65,crest), fine) * mix(.79, .29 + .83 * smoothstep(.04,.77,lay), resolve);
          glint = mix(glint, .60 + .085 * hFiled - .23 * cos(6.283185 * tie) * tieFine, binding);
          vec3 metal = mix(diffuseColor.rgb * 1.33, vec3(.24,.226,.198), .51 * hBlackK);
          diffuseColor.rgb = metal * (.143 + glint) * (1. + .115 * hBlack + .16 * hFiled);
          // Uneven winding tension survives as groups of a few turns at a distance.
          float tension = .10 * sin(1.37 * mm + .51 * sin(mm * .62)) + .07 * sin(.94 * mm + 6.2832 * u);
          diffuseColor.rgb *= 1. + tension * (1. - binding) * (1. - smoothstep(.81, 1.62, footprint));
          hRough = .062 - .116 * glint + .025 * hBlack - .219 * hBlackK;
          strandSlope = (1. - binding) * vec2(.29 * sin(ply) * resolve, .43 * sin(angle) * fine + .24 * sin(ply) * resolve);
          strandSlope.y += .42 * sin(6.283185 * tie) * tieFine * binding;`;
