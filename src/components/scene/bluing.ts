// The oxide is darkest on the flats. Where the stone or the hand has
// thinned it, the colour runs through violet and straw to brown steel.
export const BLUING = /* glsl */ `
        float thin = 0.;
        bool blued = uBlued && hBlackK > .5;
        if (blued) {
          float ridge = smoothstep(.54, .81, relief.b);
          float run = mix(vSurfPos.x, vSurfPos.y + .43 * vSurfPos.z, vWire.w);
          float rubAlong = .19 * sin(127. * run + vSurfPos.z * 49.)
                         + .16 * sin(241. * run + vSurfPos.y * 103.)
                         + .68 * surfNoise(vSurfPos * 341.);
          float end = smoothstep(.117, .1238, abs(vSurfPos.x));
          float corner = 1. - smoothstep(.0006, .0037, abs(vSurfPos.y + .018));
          float tip = mix(end, corner, vWire.w);
          float rub = smoothstep(.48, .85, rubAlong + tip * .29);
          thin = clamp((ridge * (.034 + .69 * rub + tip * .26)
               + .19 * vWire.z + .08 * aWear + .12 * aPatina) * (1. - .82 * cavity), 0., 1.);
          if (vWire.w > .5) {
            // Trace the rolled shoulder and the eight long arrises directly.
            // Their width stays independent of the texel pitch of the bake.
            vec2 p = vSurfPos.xz / vec2(1., .99 - .102 * smoothstep(.009, .036, vSurfPos.y));
            float across = length(p) * abs(sin(4. * (atan(p.y, p.x) - .06))) * .25;
            float line = min(abs(vSurfPos.y + .01824), across + .00009);
            float aa = max(.000045, .54 * fwidth(line));
            float edge = 1. - smoothstep(.00022 - aa, .00022 + aa, line);
            thin = (.13 * ridge + edge * (.38 + .29 * rubAlong + .1 * aWear)) * smoothstep(-.033, -.031, vSurfPos.y);
          }
          hScale = 0.;
          float iron = .046 + .024 * pressure + .22 * smoothstep(.49, .85, thin);
          diffuseColor.rgb = vec3(iron * (1. + .17 * filing - .34 * pits) * (1. - .71 * seat));
          hRough = -.292 + .056 * thin - .077 * filing + .097 * cavity + .093 * pits;
        }`;

// Colour the reflected light. The dark end of the reflection is almost neutral.
export const OXIDE_REFLECTION = /* glsl */ `
        #if defined(SURF_FITTED) && defined(SURF_HILT)
          if (blued) {
            vec3 light = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
            float peak = max(light.r, max(light.g, light.b));
            vec3 tint = mix(vec3(.48,.57,.79), vec3(.52,.78,1.29), smoothstep(.009,.10,peak));
            tint = mix(tint, vec3(.81,.59,1.04), smoothstep(.08,.27,thin));
            tint = mix(tint, vec3(1.,.75,.65), smoothstep(.29,.48,thin));
            tint = mix(tint, vec3(.98,.98,1.), smoothstep(.49,.73,thin));
            tint = mix(tint, vec3(1.), max(aRust, smoothstep(.22,.79,peak)));
            tint /= 1. + peak * .58;
            reflectedLight.indirectSpecular *= tint;
            reflectedLight.directSpecular *= tint;
          }
          // Dark iron turned from every light mirrors only the dark floor and falls to flat black.
          // It keeps a trace of the room, so the file marks and the form still read there.
          if (hBlackK > .5) {
            vec3 left = reflectedLight.indirectSpecular + reflectedLight.directSpecular;
            float turned = 1. - abs(dot(normal, normalize(vViewPosition)));
            reflectedLight.indirectSpecular += (blued ? vec3(.010, .0155, .028) : vec3(.0172, .018, .0195))
              * exp(-max(left.r, max(left.g, left.b)) / .032)
              * (.8 + .5 * turned + 1.1 * filing + .5 * pressure) * (1. - .6 * cavity);
          }
        #endif`;
