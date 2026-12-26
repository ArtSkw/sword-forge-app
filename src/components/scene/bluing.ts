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
          hScale = 0.;
          float iron = .046 + .024 * pressure + .28 * smoothstep(.52, .87, thin);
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
        #endif`;
