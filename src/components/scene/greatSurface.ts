// Lay the turns in the binding's own coordinates so a change of core keeps
// the cord wound tight. Resolve the plies separately from the winding pitch.
export const greatBinding = /* glsl */ `
        float grain = relief.b - .5;
        float fibre = surfNoise(vSurfPos * vec3(2120., 2890., 2230.)) - .5;
        hand = .39 + .32 * palm + .46 * grain + .33 * fibre + vWire.z;
        if (vWire.w < .5) {
          diffuseColor.rgb *= (.47 - .23 * lift) * (.98 + .79 * grain + .42 * fibre);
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
