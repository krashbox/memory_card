/**
 * GLSL for damaged and pulled clothing. Everything is written in rest-pose metres (`p`), so tears stay put on the cloth
 * however she moves or grows. `hole` returns metres inside a tear (positive = gone); `k` is damage from 0 to 1.
 */
export const FABRIC_LIB = `
  float tri(float x) { return abs(fract(x) - .5) * 2.; }
  float jag(vec3 p) { return (tri(p.y * 31. + p.x * 13. + p.z * 6.) - .5) * .0095 + (tri(p.x * 37. - p.y * 11. + p.z * 23. + .3) - .5) * .0080 + (tri(p.y * 83. - p.x * 47.) - .5) * .0028; }
  float gap(vec3 p, vec3 c, vec3 r) { if (min(r.x, min(r.y, r.z)) < 4e-4) return -1.; vec3 q = (p - c) / r; float l = length(q), w = min(r.x, min(r.y, r.z));
    // The ragged edge depends only on the direction from the middle, so a tear is always one piece, never a hole with specks around it. Every middle lies on the cloth.
    vec3 e = q / max(l, 1e-4) + c * 40.; float n = (tri(e.y * .55 + e.x * .31) - .5) * .50 + (tri(e.x * .93 - e.y * .47 + .3) - .5) * .38 + (tri(e.y * 1.9 + e.x * 1.3) - .5) * .20;
    return (1. - l * (1. - n * smoothstep(.05, .7, l))) * w - .0060 * (1. - smoothstep(.001, .007, w)); }
  float slit(float along, float across, float w) { if (along <= 0.) return -.05; float u = min(along, 1.), b = across + (sin(u * 7. + w * 40.) * .10 + sin(u * 17.) * .05) * w, side_ = b > 0. ? 1.7 : 0.;      // wanders a little, and each lip has its own few uneven bites
    return w * (sqrt(u) + (tri(u * 2.3 + side_) - .5) * .34 * u + (tri(u * u * 6.1 + side_ * 2.) - .5) * .22 + (tri(u * 13. + side_ * 3.) - .5) * .09) - abs(b) - .0060 * (1. - smoothstep(.001, .006, w)); }
  // Position along an arm (0 shoulder, 1 wrist) and distance from its axis.
  vec2 arm(vec3 p) { vec2 d = vec2(.274, -.300), q = vec2(abs(p.x), p.y) - vec2(.135, 1.284); float t = dot(q, d) / dot(d, d); return vec2(t, length(q - d * t)); }
  float armZ(float t) { return .021 + .145 * max(0., (t - .59) / .41); }`;

export interface Fabric { /** mm-scale tears */ hole: string; /** GLSL condition that needs `hole` even without damage */ when?: string; /** loose threads left across the edge of a tear, in metres */ fray?: number; /** moves `transformed` as the piece pulls tight (uTaut) */ displace?: string; /** where strain creases gather: |x|, y, spread */ crease?: [number, number, number] }

const side = 'float s = p.x < 0. ? .74 : 1.; vec3 m = vec3(abs(p.x), p.yz) + (p.x < 0. && p.y > .30 ? vec3(.004, -.021, .009) : vec3(0.));';      // never the same on both sides
export const FABRICS: Record<string, Fabric> = {
  turtleneck: {
    when: 'uShort > .5', fray: .010,
    hole: `${side} vec2 a = arm(p); float h = gap(m, vec3(.147, 1.304, .059), vec3(.030, .055, .040) * k * s);
      h = max(h, gap(m, vec3(.111, 1.145, .068), vec3(.045, .068, .034) * k * (1.75 - s)));
      if (p.z < 0.) h = max(h, gap(m, vec3(.044, 1.208, -.063), vec3(.034, .100, .07) * min(1., k * 1.5) * (1.7 - .9 * s)));      // over the shoulder blades, where wings come through
       h = max(h, gap(p, vec3(.035, 1.236, .130), vec3(.020, .052, .06) * max(0., k - .2) * 1.25));
      if (a.y > .075 && m.x > .06) h = max(h, slit((.985 + .15 * k * s - p.y) / (.15 * k * s + .001), p.z - .048, .024 * k));      // the side seams come undone from the hem
      if (a.y < .075) { // The sleeve gives over the biceps first, then the elbow; both open toward the front.
        h = max(h, gap(m, vec3(.228, 1.191, .062), vec3(.036, .058, .046) * k * (1.6 - .6 * s))); h = max(h, gap(m, vec3(.307, 1.092, .084), vec3(.024, .040, .040) * max(0., k - .25) * 1.33 * s));
        h = max(h, slit((a.x - 1. + .55 * k * s) / (.55 * k * s + .001), p.z - armZ(a.x), .020 * k)); h = max(h, .03 * k * s - length(vec2((a.x - .50) * .36, (p.z - armZ(a.x) + .02) * 1.2)) + jag(p) * .6 - .008);
        if (uShort > .5) h = max(h, (a.x - .34) * .4 + step(.350, a.x)); }`,
    displace: 'vec2 ta = arm(position); if (ta.y < .085) transformed -= vec3(sign(position.x) * .113, -.125, .141) * uTaut * .34 * smoothstep(.62, 1., ta.x);',
    crease: [.128, 1.232, .05],
  },
  skirt_long: {
    fray: .013,
    hole: `${side} float top = .34 + .58 * k * (p.x < 0. ? .70 : 1.); float h = m.x > .05 ? slit((top - p.y) / (top - .28), p.z - .035, .060 * k) : -.05;
      h = max(h, gap(p, vec3(.086, .473, .208), vec3(.055, .085, .10) * k)); h = max(h, gap(p, vec3(-.130, .640, .180), vec3(.045, .055, .07) * max(0., k - .3) * 1.4)); h = max(h, gap(p, vec3(-.057, .361, -.205), vec3(.05, .09, .09) * k)); if (p.z > .02) { float up = .33 + .40 * k; h = max(h, slit((up - p.y) / (up - .26), p.x + .055 + sin(p.y * 23.) * .006, .046 * k)); }`,
    displace: 'transformed.y += uTaut * .045 * smoothstep(.95, .40, position.y); transformed.xz += normalize(position.xz + vec2(1e-5)) * uPuff * .038 * smoothstep(1.04, .99, position.y);', crease: [.13, .90, .05],
  },
  trousers: {
    fray: .012,
    hole: `${side} float h = gap(m, vec3(.115, .481, .097), vec3(.050, .034, .07) * k * s); h = max(h, gap(m, vec3(.113, .641, .123), vec3(.032, .045, .06) * max(0., k - .25) * 1.33 * (1.75 - s)));
      float out_ = mix(.150, .086, smoothstep(.05, .75, p.y)); if (m.x > out_ && p.y < .78) h = max(h, slit((.10 + .62 * k * s - p.y) / (.62 * k + .001), p.z - .025, .034 * k)); h = max(h, gap(m, vec3(.149, .276, -.034), vec3(.036, .070, .05) * k));`,
    displace: 'transformed.y += uTaut * .020 * smoothstep(.35, .10, position.y);', crease: [.185, .50, .045],
  },
  skirt: {
    fray: .013,
    hole: `${side} float top = .585 + .24 * k * (p.x < 0. ? .62 : 1.); float h = m.x > .06 ? slit((top - p.y) / (top - .555), p.z - .035, .045 * k) : -.05;
      // The front gives way from the hem upward over her thighs, and later at the waist.
      if (p.z > .02) { float up = .575 + .23 * k; h = max(h, slit((up - p.y) / (up - .545), p.x + .058 + sin(p.y * 31.) * .004, .034 * k)); float up2 = .565 + .15 * max(0., k - .3) * 1.4; h = max(h, slit((up2 - p.y) / (up2 - .545), p.x - .118, .026 * k)); }
      h = max(h, gap(p, vec3(.103, .929, .119), vec3(.030, .040, .06) * max(0., k - .4) * 1.6));
      h = max(h, gap(p, vec3(-.115, .657, .155), vec3(.040, .045, .06) * max(0., k - .35) * 1.4));`,
    displace: 'transformed.y += uTaut * .040 * smoothstep(.95, .56, position.y); transformed.xz += normalize(position.xz + vec2(1e-5)) * uPuff * .038 * smoothstep(1.04, .99, position.y);', crease: [.13, .90, .05],
  },
  tights: {
    when: 'true', fray: .006,
    hole: `${side} vec2 q = m.xz - vec2(mix(.150, .086, smoothstep(.05, .75, p.y)), mix(.02, .045, smoothstep(.05, .5, p.y))); float an = atan(q.x, q.y), run = -.05;
      // Ladders: irregular rungs, tapering at both ends, and different on each leg.
      float left = step(0., p.x), rung = step(.10 + .05 * sin(p.y * 41.), fract(p.y * 34. + sin(p.y * 61.) * .5 + an * 1.1)), loose_ = .72 + .28 * sin(p.y * 38. + left * 2.) + .22 * sin(p.y * 87.);
      vec3 c1 = mix(vec3(.36, -.45, .22), vec3(.55, .50, .29), left), c2 = mix(vec3(.62, 2.5, .13), vec3(.27, -2.2, .20), left);      // height, angle, reach
      float t1 = 1. - pow((p.y - c1.x) / (c1.z * k + .001), 2.), t2 = 1. - pow((p.y - c2.x) / (c2.z * k + .001), 2.);
      if (t1 > 0. && k > .02) run = max(run, (.013 * k) * loose_ * pow(t1, .8) - abs(an - c1.y - sin(p.y * 23.) * .07) * .055); if (t2 > 0. && k > .02) run = max(run, (.011 * k) * loose_ * pow(t2, .8) - abs(an - c2.y) * .05); run = mix(min(run, -.0005), run, rung);
      float h = max(run, gap(p, mix(vec3(-.129, .663, .109), vec3(.098, .572, .105), left), mix(vec3(.026, .036, .05), vec3(.036, .050, .05), left) * k)); h = max(h, gap(p, mix(vec3(-.112, .451, .078), vec3(.127, .379, .067), left), mix(vec3(.036, .046, .05), vec3(.020, .030, .05) * max(0., k - .3) * 1.4, left) * k));
      h = max(h, gap(m, vec3(.149, .219, -.020), vec3(.030, .060, .05) * k)); h = max(h, gap(m, vec3(.152, .015, .180), vec3(.028, .03, .04) * k));
      h = max(h, p.y - mix(.705, .625, uLower));      // the shorts take over from here
      // Toes first: the tip wears through, then the knit rolls back over the foot.
      float tv = p.x > 0. ? uToes.x : uToes.y; if (tv > 0. && p.y < .13) { float edge = tv < 1. ? mix(.196, .138, tv) : mix(.138, -.090, tv - 1.), back = p.z - edge - .35 * max(0., p.y - .03) + (tri(p.x * 61.) - .5) * .012 + (tri(p.x * 143. + p.y * 30.) - .5) * .007; h = max(h, min(back, .116 - p.y + (tri(atan(q.x, q.y) * 5.) - .5) * .016 + (tri(atan(q.x, q.y) * 13.) - .5) * .008)); }`,
    displace: 'transformed -= normal * mix(.0065, .0105, smoothstep(.11, .17, position.z)) * (position.x > 0. ? uShod.x : uShod.y) * smoothstep(.150, .110, position.y);', crease: [.09, .47, .03],
  },
  boot: {
    hole: `${side} float h = gap(m, vec3(.168, .031, .186), vec3(.060, .034, .046) * k); h = max(h, gap(m, vec3(.190, .123, .013), vec3(.035, .075, .024) * k)); h = max(h, gap(m, vec3(.128, .064, .082), vec3(.03, .022, .05) * max(0., k - .3) * 1.4)); if (p.y < .004) h = -.05;`,
    displace: 'transformed.y -= uTaut * .016 * smoothstep(.09, .16, position.y);', crease: [.165, .07, .03],
  },
  capelet: {
    fray: .014,
    hole: `float an = atan(p.x, p.z), top = .97 + .32 * k; float al = (top - p.y) / (top - .95); float h = slit(al, (an - 1.25) * .20, .045 * k); h = max(h, slit((top - .06 - p.y) / (top - .95), (an + 1.05) * .20, .036 * k)); h = max(h, slit(al, (abs(an) - 2.85) * .20, .035 * k));`,
    displace: 'transformed.y += uTaut * .030 * smoothstep(1.30, .97, position.y);', crease: [.14, 1.28, .05],
  },
  belt: { hole: `float h = gap(p, vec3(-.075, 1.058, .115), vec3(.016, .022, .05) * k); h = max(h, gap(p, vec3(.088, 1.027, .085), vec3(.05, .016, .016) * k)); h = max(h, gap(p, vec3(.037, 1.058, -.036), vec3(.016, .020, .05) * k));` },
  hat: {
    fray: .010,
    hole: `vec2 q = p.xz - vec2(0., .02); float r = length(q), an = atan(q.x, q.y); float h = p.y < 1.60 ? slit((r - .17) / .10, (an - 1.9) * .24, .050 * k) : -.05; if (p.y < 1.60) h = max(h, slit((r - .20) / .10, (an + .95) * .24, .030 * k)); h = max(h, gap(p, vec3(-.065, 1.665, .055), vec3(.030, .060, .045) * k));`,
  },
};
/** Which recipe each garment mesh uses. */
export const FABRIC_OF: Record<string, string> = { turtleneck: 'turtleneck', skirt: 'skirt', skirt_loops: 'skirt', skirt_lining: 'skirt', skirt_long: 'skirt_long', skirt_long_lining: 'skirt_long', trousers: 'trousers', tights: 'tights', bootL: 'boot', bootR: 'boot', capelet: 'capelet', belt: 'belt', hat_cloth: 'hat', hat_band: 'hat' };

/**
 * Folds and seams drawn like ink on paper, but in rest-pose metres, so they are as sharp up close as far away and move with the cloth.
 * `fold` is a tapering, bowed sliver from a to b: positive inside, in metres. `cov` turns that into a smooth-edged mask.
 */
export const FOLD_LIB = `
  float fold_(vec2 p, vec2 a, vec2 b, float bow, float w0, float w1, float w2) { vec2 d = b - a; float L = length(d); d /= L; vec2 q = p - a; float t = dot(q, d) / L, c = clamp(t, 0., 1.);
    float s = dot(q, vec2(-d.y, d.x)) - bow * 4. * c * (1. - c), w = c < .5 ? mix(w0, w1, smoothstep(0., .5, c)) : mix(w1, w2, smoothstep(.5, 1., c)); return w - abs(s) - max(0., abs(t - .5) - .5) * L; }
  float cov(float d) { return clamp(.5 + d / max(fwidth(d), 1e-5), 0., 1.); }
  float ink_(vec2 p, vec2 a, vec2 b, float bow, float w) { return cov(fold_(p, a, b, bow, 0., w, 0.)); }`;
const SH = 'vec3(.70, .67, .74)', INK = 'vec3(.40, .36, .44)';
const paint = (shade: string[], ink: string[]) => `{ float sh = 0., ln = 0.; ${shade.map((f) => `sh = max(sh, cov(fold_(${f})));`).join(' ')} ${ink.map((f) => `ln = max(ln, ink_(${f}));`).join(' ')} diffuseColor.rgb *= mix(vec3(1.), ${SH}, sh) * mix(vec3(1.), ${INK}, ln); }`;
/** Drawn folds, by mesh. They run after the pattern and before the tears. */
export const FOLDS: Record<string, string> = {
  skirt: `if (gl_FrontFacing) { float an = atan(vRest.x, vRest.z); vec2 q = vec2(an * .155, vRest.y);
    if (vToonUv.x < -.5) ${paint(['q, vec2(.080, 1.018), vec2(-.128, .800), .030, 0., .0125, 0.', 'q, vec2(.080, 1.012), vec2(-.108, .520), .026, 0., .0170, .012', 'q, vec2(.078, 1.000), vec2(.020, .660), .012, 0., .0070, 0.', 'q, vec2(-.215, .990), vec2(-.198, .500), -.010, 0., .010, .016'], ['q, vec2(.080, 1.020), vec2(-.045, .930), .016, .0011', 'q, vec2(.080, 1.016), vec2(-.080, .760), .040, .0012', 'q, vec2(.079, 1.010), vec2(-.020, .700), .030, .0012', 'q, vec2(.079, 1.005), vec2(.046, .800), .008, .0010'])}
    else if (vRest.z > 0.) ${paint(['q, vec2(.096, 1.015), vec2(.138, .520), -.006, 0., .0070, .010', 'q, vec2(.190, .960), vec2(.220, .500), 0., 0., .009, .014'], ['q, vec2(.098, 1.018), vec2(.118, .880), -.004, .0010', 'q, vec2(.108, 1.018), vec2(.150, .930), -.004, .0009'])}
    else { vec2 b = vec2(atan(vRest.x, -vRest.z) * .155, vRest.y); ${paint(['b, vec2(-.060, .860), vec2(-.134, .520), .008, 0., .012, .018', 'b, vec2(.080, .880), vec2(.030, .520), -.010, 0., .012, .016', 'b, vec2(.015, .800), vec2(-.036, .520), 0., 0., .006, .010'], ['b, vec2(.072, 1.020), vec2(.066, .930), 0., .0011', 'b, vec2(-.072, 1.020), vec2(-.066, .930), 0., .0011', 'b, vec2(0., 1.030), vec2(0., .600), 0., .0008'])} }
    diffuseColor.rgb *= mix(1., .62, cov(.0005 - abs(vToonUv.y - .972) * .42)); }`,
  capelet: `if (gl_FrontFacing) { float an = atan(vRest.x, vRest.z), b = abs(an); vec2 q = vec2(b * .17, vRest.y);
    if (b < 2.) ${paint(['q, vec2(.012, 1.316), vec2(.172, 1.226), -.012, 0., .0085, 0.', 'q, vec2(.012, 1.310), vec2(.112, 1.120), -.022, 0., .0105, 0.', 'q, vec2(.150, 1.300), vec2(.180, .900), .006, 0., .0100, .015', 'q, vec2(.232, 1.310), vec2(.248, .880), -.004, 0., .0090, .015', 'q, vec2(.305, 1.290), vec2(.314, .880), .004, 0., .0080, .014'], ['q, vec2(.012, 1.313), vec2(.130, 1.262), -.012, .0011', 'q, vec2(.012, 1.305), vec2(.082, 1.180), -.018, .0011'])}
    else { vec2 k = vec2(atan(vRest.x, -vRest.z) * .17, vRest.y); ${paint(['k, vec2(.028, 1.300), vec2(.076, .860), .006, 0., .011, .018', 'k, vec2(-.045, 1.320), vec2(-.110, .860), -.006, 0., .012, .018', 'k, vec2(.112, 1.330), vec2(.170, .870), .004, 0., .010, .017'], [])} }
    diffuseColor.rgb *= mix(1., .62, cov(.0005 - abs(vToonUv.y - .976) * .32)) * mix(1., .34, cov(.0011 - (1. - vToonUv.y) * .32)); }
    else diffuseColor.rgb *= mix(1., .58, smoothstep(.985, .80, vToonUv.y));`,
  hat_cloth: `if (vToonUv.y < 1.5) diffuseColor.rgb *= .84 * mix(1., .66, cov(.0005 - abs(vToonUv.y - .952) * .17)) * mix(.68, 1., cov((vToonUv.y - .10 - .05 * sin(vRest.x * 30.)) * .17));
    else if (vToonUv.y < 3.5) diffuseColor.rgb *= mix(vec3(.50, .46, .52), vec3(.80, .76, .84), cov((vToonUv.y - 2.46 - .30 * sin(atan(vRest.x, vRest.z - .02) + .5)) * .17)) * mix(1., .72, cov(.0005 - abs(vToonUv.y - 2.952) * .17));
    else diffuseColor.rgb *= .84 * mix(.72, 1., cov((vToonUv.y - 4.115) * .3));`,
  belt: `{ float e = min(abs(vRest.y - 1.0325), abs(vRest.y - 1.0545)); diffuseColor.rgb *= mix(1., 1.55, cov(.0004 - e) * step(.30, fract(atan(vRest.x, vRest.z) * 42.))); float hx = vRest.x; vec2 hq = vec2(abs(hx - .058), abs(vRest.y - 1.0435)); if (vRest.z > 0. && hx > .034 && hx < .10) { hq.x = abs(fract((hx - .046) / .017 + .5) - .5) * .017; diffuseColor.rgb *= mix(1., .35, cov(.0017 - length(hq))); } }`,
  boot: `if (vToonUv.y < 9.) { float bx = abs(abs(vToonUv.x - .5) - .25), by = vToonUv.y, bw = .030 + .30 * max(0., by - .070) - .55 * max(0., by - .135), el = min((bw - bx) * .23, by - .074), k = cov(el);
      diffuseColor.rgb *= mix(vec3(1.), vec3(.52, .49, .56) * mix(.82, 1.14, smoothstep(.25, .6, abs(fract(vToonUv.x * 72.) - .5) * 2.)), k); diffuseColor.rgb *= mix(1., .45, cov(.0009 - abs(el))); diffuseColor.rgb *= mix(1., .72, cov(.0010 - abs(by - .162)) * (1. - k)); if (by > .1655) diffuseColor.rgb *= .6; }
    else diffuseColor.rgb *= mix(1., .55, cov(.0007 - abs(vRest.y + .0098)));`,
};
FOLDS.bootL = FOLDS.bootR = FOLDS.boot;
