// Compass cuts on the wheel and the swept arms. Each stroke returns distance
// in millimetres and its gradient in the drawing plane, on both tiers.
export const chaseTools = /* glsl */ `
#ifdef SURF_FITTED
#if defined(SURF_ESTOC) || defined(SURF_BASTARD) || defined(SURF_GREAT) || defined(SURF_FALCHION)
const bool uBandedWheel = false, uBow = false, uImperialBar = false, uFishtail = false;
#else
uniform bool uBandedWheel, uBow, uImperialBar, uFishtail;
#endif
#ifdef SURF_ENGRAVE
vec3 circleCut(vec2 p, float r) {
  float len = length(p);
  return vec3(abs(len - r), sign(len - r) * p / max(.0001, len));
}

// Tangent circular arcs. The lower strand goes under at the left of
// each link and over at the right. Only cut the near half of each circle.
vec3 braid(vec2 p, float pitch, float rise, float gap) {
  float x = mod(p.x + .5 * pitch, pitch) - .5 * pitch;
  float r = .5 * rise + .125 * pitch * pitch / rise;
  // Continue the upper arc through the joint. The second pass stops
  // short of its walls, leaving a narrow strip of untouched metal.
  float hand = x < 0. ? 1. : -1.;
  float y = hand * p.y;
  vec3 over = circleCut(vec2(x, y + r - rise), r);
  over.z *= hand;
  if (y >= 0.) return over;
  vec3 under = circleCut(vec2(x, -y + r - rise), r);
  under.z *= -hand;
  if (y < -gap) return under;
  vec2 joint = vec2(x + hand * .5 * pitch, p.y);
  float d = length(joint);
  if (gap - d > under.x) under = vec3(gap - d, -joint / max(d, .0001));
  return over.x < under.x ? over : under;
}

vec3 rosette(vec2 p) {
  float axis = floor(atan(p.y, p.x) * (3. / PI) + .5) * (PI / 3.);
  vec2 u = vec2(cos(axis), sin(axis));
  mat2 frame = mat2(u, vec2(-u.y, u.x));
  vec2 q = p * frame;
  vec3 leaf = circleCut(vec2(q.x - .505, abs(q.y) + .192), .371);
  leaf.z *= sign(q.y);
  leaf.yz = frame * leaf.yz;
  vec3 ring = circleCut(p, length(p) < .55 ? .145 : 1.);
  return leaf.x < ring.x ? leaf : ring;
}

// Project the graver's slope into the view through the local chart.
// Differentiating the cut itself would step across narrow strokes.
vec2 chaseSlope(vec2 p, vec2 slope) {
  return vec2(dot(dFdx(p), slope), dot(dFdy(p), slope));
}
#endif
#endif
#ifdef SURF_ENGRAVE
vec3 cutNormal(vec3 n, vec2 slope) {
  vec3 x = dFdx(-vViewPosition), y = dFdy(-vViewPosition);
  vec3 a = cross(y, n), b = cross(n, x);
  float det = dot(x, a);
  return normalize(abs(det) * n - sign(det) * (a * slope.x + b * slope.y));
}
#endif`;

export const chasing = /* glsl */ `
#ifdef SURF_FITTED
    vec2 chase = vec2(0.);
    if (uBandedWheel || uBow) {
      vec2 mm = 1000. * vSurfPos.xy;
      float width = .34;
      float face = smoothstep(.70, .94, hAn.z);
      vec3 stroke = vec3(100., 0., 0.);
      vec2 slope = vec2(0.);
      if (uBandedWheel) {
        float r = length(mm);
        vec2 radial = mm / max(.001, r);
        vec2 arc = vec2(atan(mm.y, mm.x) * 17.27, r - 17.27);
        stroke = braid(arc, 17.27 * PI / 8., 1.94, .94);
        stroke.yz = stroke.y * vec2(-radial.y, radial.x) + stroke.z * radial;
        vec3 border = circleCut(mm, r < 17.27 ? 14.13 : 20.41);
        if (border.x < stroke.x) { stroke = border; width = .203; }
        slope = chaseSlope(mm, stroke.yz);
        // Faint concentric tool marks on the turned boss.
        float turning = cos(16.8 * r) * (1. - smoothstep(.075, .19, fwidth(r)));
        turning *= smoothstep(.35, 1., r) * (1. - smoothstep(9.8, 10.77, r));
        hRough += .009 * turning;
        chase += .000022 * chaseSlope(mm, radial) * turning;
      } else {
        float span = uEarly * 1000.;
        if (vSurfZone.z > .99) {
          float radius = min(7.28, .082 * span);
          stroke = rosette(vSurfZone.xy);
          stroke.x *= radius;
          slope = chaseSlope(vSurfZone.xy * radius, stroke.yz);
          width = .245;
        }
        if (uEngOn.x > .5) {
          // Follow the centre line of the swept stock, clear of the terminal.
          float start = min(.16 * span, 15.);
          float stop = vSurfZone.z > .99 ? span - 3. * min(7.28, .082 * span) : span - 34.;
          float halfRun = max(4., min(31., .5 * (stop - start)));
          float rise = min(3.21, .155 * halfRun);
          vec2 p = vec2(abs(vEngraveUv.x), vEngraveUv.y) * 1000.;
          float x = p.x - start - rise;
          float run = 2. * (halfRun - rise);
          float end = max(-x, x - run);
          float w = min(.66, .22 * rise);
          vec3 loop = end > 0. ? circleCut(vec2(end, p.y), rise)
                              : braid(vec2(x, p.y), run / 4., rise, 2.62 * w);
          if (x < 0.) loop.y *= -1.;
          // A narrow land separates two cuts along the ribbon.
          loop.yz *= sign(loop.x - .59 * w);
          loop.x = abs(loop.x - .59 * w);
          w *= .43;
          vec2 wall = chaseSlope(p, loop.yz);
          if (loop.x < stroke.x) { stroke = loop; width = w; slope = wall; }
        }
      }
      float px = max(.01, .51 * length(fwidth(mm)));
      float resolved = width / max(width, px);
      float wall = face * resolved * (1. - smoothstep(width - px, width + px, stroke.x));
      float depth = clamp(1. - stroke.x / (width + .36 * px), 0., 1.) * face * resolved;
      float bite = (1. - .32 * aWear) * (1. - .78 * aRust);
      chase += .00056 * slope * wall * smoothstep(0., px, stroke.x) * bite * resolved;
      cavity = max(cavity, .72 * depth * bite);
      diffuseColor.rgb *= 1. - (.26 * wall + .58 * depth) * bite;
      hRough += (.18 * depth - .042 * wall) * bite;
    }
#endif`;
