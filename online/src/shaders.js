// GLSL. The camera sits at the origin; lengths are in units of the camera's distance to what it
// looks at, and bodies are shaded in their own radius (x prime meridian, y pole, z 90° west),
// so single precision holds from a coastline to the edge of what can be seen.
// Bodies are ray-traced on a quad: an exact, smooth limb with no multisampling.
const LOGZ = /* glsl */`
  uniform float uLogU;                                  // log2 of the unit in metres
  float zlog(float w) { return clamp((log2(max(w, 1e-30)) + uLogU) / 93.0, 0.0, 1.0); }
`;
const NOISE = /* glsl */`
  float hash1(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash1(i), hash1(i + vec3(1,0,0)), f.x), mix(hash1(i + vec3(0,1,0)), hash1(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash1(i + vec3(0,0,1)), hash1(i + vec3(1,0,1)), f.x), mix(hash1(i + vec3(0,1,1)), hash1(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;
const LATLON = /* glsl */`
  vec2 latlon(vec3 n) {
    float x = atan(-n.z, n.x) * 0.15915494, a = fract(x + 0.5), b = fract(x + 1.0) - 0.5;
    return vec2(fwidth(a) <= fwidth(b) + 1e-5 ? a : b, 0.5 - asin(clamp(n.y, -1.0, 1.0)) * 0.31830989);
  }
`;
const CORNER = 'vec2 corner() { return vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0; }\n';
const CAM = 'uniform mat3 uCam; uniform vec2 uProj;\n';

export const FULL_VS = CORNER + `out vec2 vUv; void main() { vec2 c = corner(); vUv = c * 0.5 + 0.5; gl_Position = vec4(c, 0.0, 1.0); }`;

// ---- a solid body on a quad ----
export const BODY_VS = CORNER + CAM + /* glsl */`
  uniform vec3 uPos; uniform float uRad, uPad;
  out vec3 vRay;
  void main() {
    float d = length(uPos), s = min(uRad * uPad / d, 0.999);
    float half_ = d * s / sqrt(1.0 - s * s);
    vec3 z = uPos / d, x = normalize(cross(abs(z.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0), z)), y = cross(z, x);
    vec2 c = corner() * 1.01;
    vRay = uPos + (x * c.x + y * c.y) * half_;
    vec3 v = vRay * uCam;
    gl_Position = vec4(v.xy * uProj, -v.z * 0.5, -v.z);
  }
`;
export const RAY_VS = CORNER + CAM + `out vec3 vRay; void main() { vec2 c = corner(); vRay = uCam * vec3(c / uProj, -1.0); gl_Position = vec4(c, 0.0, 1.0); }`;
const TRACE = LOGZ + /* glsl */`
  in vec3 vRay; out vec4 o;
  uniform mat3 uCam, uRot; uniform vec3 uPos; uniform float uRad, uFlat;
  // where the ray meets the body, in body radii; a = coverage at the limb
  bool trace(out vec3 n, out vec3 eye, out vec3 dir, out float a) {
    vec3 q = vec3(1.0, 1.0 / uFlat, 1.0), d = normalize(vRay);
    eye = -(uPos * uRot) * q / uRad; dir = (d * uRot) * q;
    float k = length(dir); vec3 e = dir / k;
    float b = dot(eye, e); vec3 near = eye - e * b;     // closest approach, stays accurate far away
    float m2 = dot(near, near), m = sqrt(m2);
    float w = max(fwidth(m), 1e-7);
    a = clamp((1.0 - m) / w + 0.5, 0.0, 1.0);
    n = near - e * sqrt(max(1.0 - m2, 0.0));
    n = normalize(n);
    float t = (-b - sqrt(max(1.0 - m2, 0.0))) / k * uRad;
    gl_FragDepth = zlog(max(t, 0.0) * -dot(d, uCam[2]));
    dir = d * uRot;
    return a > 0.0;
  }
`;
export const PLANET_FS = NOISE + LATLON + TRACE + /* glsl */`
  uniform sampler2D uMap, uRingMap;
  uniform float uHasMap, uRing, uRingIn, uRingOut, uSunI, uSeed, uGas, uCloudTop, uBands;
  uniform vec3 uSun, uColA, uColB, uRim;
  uniform vec4 uOcc[4]; uniform int uNOcc; uniform float uSunAng;
  void main() {
    vec3 n, eye, dir; float a;
    if (!trace(n, eye, dir, a)) discard;
    vec3 V = -dir, N = normalize(n * vec3(1.0, 1.0 / uFlat, 1.0)), P = n * vec3(1.0, uFlat, 1.0), alb;
    if (uHasMap > 0.5) alb = texture(uMap, latlon(n)).rgb;
    else if (uGas > 0.5) alb = mix(uColA, uColB, fbm(vec3(n.y * uBands, fbm(n * 3.0 + uSeed), uSeed)));
    else { float f = fbm(n * 3.0 + uSeed); alb = mix(uColA, uColB, f) * (0.72 + 0.55 * fbm(n * 9.0 + uSeed + 7.0)); }
    float NL = dot(N, uSun), NV = max(dot(N, V), 0.0), nl = max(NL, 0.0), lit;
    if (uCloudTop > 0.5) lit = pow(nl, 0.86) * pow(max(NV, 0.02), 0.14) * smoothstep(-0.02, 0.06, NL);
    else lit = 1.75 * nl / (nl + NV + 0.12) * smoothstep(-0.01, 0.05, NL);
    if (uRing > 0.5 && abs(uSun.y) > 1e-4) {
      float t = -P.y / uSun.y;
      if (t > 0.0) { float r = length((P + uSun * t).xz); if (r > uRingIn && r < uRingOut) lit *= 1.0 - 0.85 * texture(uRingMap, vec2((r - uRingIn) / (uRingOut - uRingIn), 0.5)).a; }
    }
    for (int i = 0; i < uNOcc; i++) {
      vec3 oc = uOcc[i].xyz - P; float tc = dot(oc, uSun);
      if (tc > 0.0) { float dd = length(oc - uSun * tc), r = uOcc[i].w, pen = max(r * 0.1, tc * uSunAng); lit *= smoothstep(r - pen, r + pen, dd); }
    }
    vec3 col = alb * (lit * uSunI + 0.004) + uRim * pow(1.0 - NV, 3.0) * nl * 0.5 * uSunI;
    o = vec4(col * a, a);
  }
`;
export const EARTH_FS = NOISE + LATLON + TRACE + /* glsl */`
  uniform sampler2D uMap, uNight, uClouds;
  uniform vec3 uSun; uniform float uSunI, uCloudLon, uTop, uFine;
  uniform vec4 uOcc[4]; uniform int uNOcc; uniform float uSunAng;
  uniform int uN, uNL;
  const vec3 BR = vec3(5.802, 13.558, 33.1) * 6.371 * 0.155, BO = vec3(0.65, 1.881, 0.085) * 6.371 * 0.11;
  const float BM = 3.996 * 6.371 * 0.16, HR = 0.0095, HM = 0.0035;
  vec2 rs(vec3 q, vec3 d, float r) { float b = dot(q, d), c = dot(q, q) - r * r, h = b * b - c; if (h < 0.0) return vec2(1e9, -1e9); h = sqrt(h); return vec2(-b - h, -b + h); }
  float cloud(vec3 n, float bias) { vec2 u = latlon(n); u.x += uCloudLon; return texture(uClouds, u, bias).r; }
  void main() {
    vec3 n, eye, dir; float a;
    bool hit = trace(n, eye, dir, a);
    vec3 V = -dir, L = uSun, col = vec3(0.0);
    float t1 = 1e9, ecl = 1.0;
    // the Moon's shadow
    for (int i = 0; i < uNOcc; i++) {
      vec3 oc = uOcc[i].xyz - n; float tc = dot(oc, L);
      if (tc > 0.0) { float dd = length(oc - L * tc), r = uOcc[i].w, pen = max(r * 0.1, tc * uSunAng); ecl *= smoothstep(r - pen, r + pen, dd); }
    }
    if (hit) {
      vec2 uv = latlon(n);
      vec3 alb = texture(uMap, uv).rgb, day = alb;
      float NL = dot(n, L), NV = max(dot(n, V), 0.0), nl = max(NL, 0.0);
      float water = smoothstep(1.25, 2.4, day.b / (max(day.r, day.g) + 0.004));
      alb = pow(alb, vec3(1.3)) * 1.12; alb = max(mix(vec3(dot(alb, vec3(0.3, 0.6, 0.1))), alb, 1.22), 0.0);
      float lit = nl * smoothstep(-0.03, 0.05, NL);
      lit *= ecl;
      float shade = cloud(normalize(n + L * 0.008), 1.0);
      float c = cloud(n, -0.4);
      if (uFine > 0.01) c *= 1.0 + uFine * (0.9 * (fbm(n * 90.0) - 0.5) + 1.0 * (fbm(n * 420.0) - 0.5));
      float ca = smoothstep(0.1, 0.82, c);
      float dark = 1.0 - smoothstep(-0.14, 0.06, NL);
      vec3 lights = texture(uNight, uv).rgb;
      vec3 night = lights * lights * vec3(1.0, 0.82, 0.55) * dark * 26.0 * (1.0 - 0.8 * ca);
      vec3 H = normalize(L + V);
      float nh = max(dot(n, H), 0.0), fres = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
      float spec = water * (pow(nh, 200.0) * 0.5 + pow(nh, 40.0) * 0.07) * (0.3 + fres) * smoothstep(0.0, 0.12, NL);
      alb += vec3(0.02, 0.05, 0.1) * water * pow(1.0 - NV, 4.0);
      col = alb * (lit * (1.0 - 0.5 * smoothstep(0.15, 0.9, shade)) * uSunI + 0.0015) + night + vec3(1.0, 0.94, 0.82) * spec * ecl * uSunI * (1.0 - ca);
      float w = clamp((NL + 0.14) / 1.14, 0.0, 1.0);
      vec3 tint = mix(vec3(1.0, 0.5, 0.28), vec3(1.0), smoothstep(0.0, 0.3, NL));
      col = mix(col, vec3(0.92, 0.93, 0.95) * (w * w * ecl * uSunI * tint + 0.0015), ca * 0.95);
      col *= a;
    }
    vec2 ta = rs(eye, dir, uTop);
    float t0 = max(ta.x, 0.0), al = a;
    if (ta.y > t0) {
      t1 = ta.y;
      vec2 tp = rs(eye, dir, 1.0);
      if (tp.x > 0.0 && hit) t1 = min(t1, tp.x);
      float dt = (t1 - t0) / float(uN), j = ign(gl_FragCoord.xy), mu = dot(dir, L), odR = 0.0, odM = 0.0;
      vec3 ir = vec3(0.0), im = vec3(0.0);
      for (int i = 0; i < uN; i++) {
        vec3 q = eye + dir * (t0 + dt * (float(i) + j));
        float h = max(length(q) - 1.0, 0.0), rR = exp(-h / HR) * dt, rM = exp(-h / HM) * dt;
        odR += rR; odM += rM;
        if (rs(q, L, 1.0).x > 0.0) continue;
        float dl = rs(q, L, uTop).y / float(uNL), lR = 0.0, lM = 0.0;
        for (int k = 0; k < uNL; k++) { float hl = max(length(q + L * dl * (float(k) + 0.5)) - 1.0, 0.0); lR += exp(-hl / HR); lM += exp(-hl / HM); }
        vec3 T = exp(-(BR + BO) * (odR + lR * dl) - BM * 1.1 * (odM + lM * dl));
        ir += T * rR; im += T * rM;
      }
      float pr = 0.0596831 * (1.0 + mu * mu), g = 0.76, pm = 0.1193662 * (1.0 - g * g) * (1.0 + mu * mu) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * mu, 1e-4), 1.5));
      vec3 sky = uSunI * mix(0.03, 1.0, ecl) * 4.4 * (ir * BR * pr + im * BM * pm);
      vec3 Tv = exp(-(BR + BO) * odR - BM * 1.1 * odM);
      col = col * mix(vec3(1.0), Tv, 0.75) + sky;
      al = max(a, clamp(1.0 - dot(Tv, vec3(0.333)), 0.0, 1.0) * 0.8);
    }
    if (al <= 0.001 && dot(col, col) < 1e-8) discard;
    o = vec4(col, al);
  }
`;
export const SUN_FS = NOISE + LATLON + TRACE + /* glsl */`
  uniform sampler2D uMap; uniform float uHasMap, uTime, uI; uniform vec3 uTint;
  void main() {
    vec3 n, eye, dir; float a;
    if (!trace(n, eye, dir, a)) discard;
    float mu = max(dot(n, -dir), 0.0), t = uTime * 0.02;
    float T = uHasMap > 0.5 ? 0.34 + 0.42 * smoothstep(0.05, 0.85, dot(texture(uMap, latlon(n)).rgb, vec3(0.3, 0.6, 0.1))) : fbm(n * 7.0) * 1.1;
    T *= 0.72 + 0.56 * fbm(n * 32.0 + vec3(t));
    vec3 col = mix(uTint * vec3(1.0, 0.34, 0.08), uTint * vec3(1.0, 0.62, 0.24), smoothstep(0.15, 0.55, T));
    col = mix(col, vec3(1.0, 0.9, 0.7) * uTint, smoothstep(0.55, 0.95, T)) * (0.4 + 1.2 * T) * (1.0 - 0.7 * (1.0 - mu));
    o = vec4(col * uI * a, a);
  }
`;
// rings lie in the body's equator; the quad spans the outer edge
export const RING_VS = CORNER + CAM + LOGZ + /* glsl */`
  uniform vec3 uPos; uniform mat3 uRot; uniform float uRad, uRingOut;
  out vec2 vP; out float vW;
  void main() {
    vP = corner() * uRingOut;
    vec3 v = (uPos + uRot * vec3(vP.x, 0.0, vP.y) * uRad) * uCam;
    vW = -v.z;
    gl_Position = vec4(v.xy * uProj, vW * 0.5, vW);
  }
`;
export const RING_FS = LOGZ + /* glsl */`
  in vec2 vP; in float vW; out vec4 o;
  uniform sampler2D uRingMap; uniform float uRingIn, uRingOut, uSunI, uFlat; uniform vec3 uSun, uEye;
  void main() {
    float r = length(vP);
    if (r < uRingIn || r > uRingOut) discard;
    vec4 t = texture(uRingMap, vec2((r - uRingIn) / (uRingOut - uRingIn), 0.5));
    vec3 P = vec3(vP.x, 0.0, vP.y), V = normalize(uEye - P);
    float b = dot(P, uSun), sh = 1.0;
    if (b < 0.0) { float limb = mix(1.0, uFlat, abs(uSun.y)); sh = smoothstep(limb * 0.975, limb * 1.015, length(P - uSun * b)); }
    bool litSide = (uSun.y > 0.0) == (uEye.y > 0.0);
    float inc = abs(uSun.y), surf = litSide ? 0.9 + 1.6 * inc : (1.0 - t.a) * t.a * 5.0;
    vec3 col = t.rgb * surf * (1.0 + 2.2 * pow(max(dot(-V, uSun), 0.0), 6.0)) * uSunI * sh * 0.8;
    gl_FragDepth = zlog(vW);
    o = vec4(col * t.a, t.a);
  }
`;
// ---- a soft light: the Sun from afar, planets too small to show a disc, any star as a sprite ----
export const GLOW_VS = CORNER + CAM + LOGZ + /* glsl */`
  uniform vec3 uPos; uniform vec2 uSize;                // half size, in clip units
  out vec2 vP;
  void main() {
    vP = corner();
    vec3 v = uPos * uCam; float w = -v.z;
    gl_Position = vec4(v.xy * uProj + vP * uSize * w, (zlog(w * 0.98) * 2.0 - 1.0) * w, w);
  }
`;
export const GLOW_FS = /* glsl */`
  in vec2 vP; out vec4 o; uniform vec3 uTint; uniform float uI, uSpike, uDot;
  void main() {
    float d = length(vP); if (d >= 1.0) discard;
    float g = mix(exp(-d * 15.0) * 1.8 + exp(-d * 5.0) * 0.24 + exp(-d * 2.2) * 0.04, exp(-d * d * 7.0), uDot);
    g += uSpike * 0.22 * (exp(-abs(vP.x) * 70.0) * exp(-abs(vP.y) * 5.0) + exp(-abs(vP.y) * 70.0) * exp(-abs(vP.x) * 5.0));
    o = vec4(mix(uTint, vec3(1.0), 0.2) * g * uI * smoothstep(1.0, 0.7, d), 0.0);
  }
`;
// ---- lines, projected on the CPU in double precision ----
export const LINE_VS = LOGZ + /* glsl */`
  layout(location=0) in vec4 aP; layout(location=1) in vec4 aC;
  out vec4 vC; out float vS;
  void main() { vS = aP.w; vC = aC; float w = aP.z; gl_Position = vec4(aP.xy * w, (zlog(w) * 2.0 - 1.0) * w, w); }
`;
export const LINE_FS = /* glsl */`
  in vec4 vC; in float vS; out vec4 o;
  void main() { o = vec4(vC.rgb * vC.a * smoothstep(1.0, 0.35, abs(vS)), 0.0); }
`;
// ---- the sky from here, and the oldest light: pictures at infinity ----
export const SKY_VS = CORNER + `uniform vec2 uProj; out vec3 vD; void main() { vec2 c = corner(); vD = vec3(c / uProj, -1.0); gl_Position = vec4(c, 0.0, 1.0); }`;
export const SKY_FS = /* glsl */`
  in vec3 vD; out vec4 o; uniform mat3 uCam, uGal; uniform sampler2D uMap; uniform float uI;
  void main() {
    vec3 g = normalize(uCam * vD) * uGal;               // galactic: x centre, y l=90, z pole
    float x = atan(g.y, g.x) * 0.15915494, a = fract(0.5 - x), b = fract(1.0 - x) - 0.5;
    vec3 c = textureLod(uMap, vec2(fwidth(a) <= fwidth(b) + 1e-5 ? a : b, 0.5 - asin(clamp(g.z, -1.0, 1.0)) * 0.31830989), 0.0).rgb;
    c = max(c - 0.0016, 0.0); float l = dot(c, vec3(0.3, 0.55, 0.15));
    o = vec4(mix(c, l * mix(vec3(0.78, 0.86, 1.1), vec3(1.25, 0.96, 0.7), smoothstep(0.004, 0.05, l)), 0.7) * uI, 0.0);
  }
`;
export const EDGE_FS = LATLON + TRACE + /* glsl */`
  uniform sampler2D uMap; uniform mat3 uGal; uniform float uI, uInside, uSolid;
  void main() {
    vec3 n, eye, dir; float a;
    vec3 d = normalize(vRay);
    vec3 c = uPos / uRad; float b = dot(c, d), h = b * b - dot(c, c) + 1.0;
    vec3 near = d * b - c; float m = length(near), w = max(fwidth(m), 1e-6);
    a = clamp((1.0 - m) / w + 0.5, 0.0, 1.0);
    if (a <= 0.0) discard;
    float s = sqrt(max(h, 0.0));
    vec3 p = normalize(uInside > 0.5 ? d * (b + s) - c : d * (b - s) - c), g = p * uGal;
    float x = atan(g.y, g.x) * 0.15915494, u1 = fract(0.5 - x), u2 = fract(1.0 - x) - 0.5;
    vec3 col = texture(uMap, vec2(fwidth(u1) <= fwidth(u2) + 1e-5 ? u1 : u2, 0.5 - asin(clamp(g.z, -1.0, 1.0)) * 0.31830989)).rgb;
    float mu = max(-dot(p, d), 0.0);
    vec3 L = normalize(uCam * vec3(-0.5, 0.65, 0.75));
    if (uInside < 0.5) {
      float lit = 0.34 + 0.8 * max(dot(p, L), 0.0);
      col = col * lit + vec3(1.0, 0.9, 0.75) * pow(max(dot(reflect(d, p), L), 0.0), 60.0) * 0.35 + vec3(0.35, 0.55, 1.0) * pow(1.0 - mu, 3.0) * 0.55;
    }
    gl_FragDepth = 0.0;
    float k = uInside > 0.5 ? uI : 1.0, al = uInside > 0.5 ? 0.0 : mix(0.3 + 0.7 * pow(1.0 - mu, 2.0), 1.0, uSolid) * uI;
    o = vec4(col * (uInside > 0.5 ? uI : al) * a, al * a);
  }
`;
// ---- stars: position in parsecs, absolute magnitude, colour ----
export const STAR_VS = CAM + /* glsl */`
  layout(location=0) in vec4 aP; layout(location=1) in vec4 aC;
  uniform vec3 uEye, uHome; uniform float uZero, uPx, uGain, uShell, uGold, uThin;
  out vec3 vC; out float vS;
  void main() {
    vec3 r = aP.xyz - uEye, v = r * uCam; float w = -v.z, D = length(r);
    float m = aP.w + 5.0 * log2(max(D, 1e-3) * 0.1) * 0.30103;
    float f = pow(10.0, -0.4 * (m - uZero));
    float s = clamp(1.8 * pow(f, 0.26), 0.0, 5.4) * uPx;
    float i = min(f * 1.6, 1.0) * uGain;
    vec3 c = aC.rgb;
    if (uShell > 0.0) {
      float k = length(aP.xyz) / uShell, in_ = 1.0 - smoothstep(0.985, 1.015, k);
      i = max(i, uGain * mix(0.10, 0.85 * uThin, in_) * smoothstep(3.2, 1.2, k));
      s = max(s, mix(1.5, 1.4 + 1.2 * uThin, in_) * uPx);
      c = mix(c * vec3(0.55, 0.7, 1.0), vec3(1.0, 0.64, 0.28), in_ * uGold);
    }
    vS = max(s, 1.6 * uPx);
    vC = c * i * (s * s) / (vS * vS) * 2.2;
    gl_PointSize = vS * 2.0;
    gl_Position = vec4(v.xy * uProj, 0.0, w);
    if (i < 0.003) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;
export const STAR_FS = /* glsl */`
  in vec3 vC; in float vS; out vec4 o;
  void main() { float d = length(gl_PointCoord - 0.5) * 2.0; o = vec4(vC * (exp(-d * d * 5.5) + 0.12 * exp(-d * 3.0)) * smoothstep(1.0, 0.8, d), 0.0); }
`;
// ---- asteroids and Kuiper belt objects, each on its own orbit ----
export const MINOR_VS = CAM + /* glsl */`
  layout(location=0) in vec3 aA; layout(location=1) in vec3 aB;
  uniform vec3 uEye; uniform float uScale, uDays, uPx, uGain;     // eye in AU; uScale = AU in units
  out vec3 vC;
  void main() {
    float a = exp(aA.x * 6.9077553), e = aA.y, inc = aA.z * 3.14159265, om = aB.x * 6.2831853, w = aB.y * 6.2831853;
    float M = aB.z * 6.2831853 + uDays * 0.01720209895 / (a * sqrt(a));
    M = mod(M, 6.2831853); float E = M + e * sin(M);
    for (int i = 0; i < 5; i++) E -= (E - e * sin(E) - M) / (1.0 - e * cos(E));
    vec2 p = a * vec2(cos(E) - e, sqrt(1.0 - e * e) * sin(E));
    float cw = cos(w), sw = sin(w); p = vec2(cw * p.x - sw * p.y, sw * p.x + cw * p.y);
    vec3 q = vec3(p.x, cos(inc) * p.y, sin(inc) * p.y); float co = cos(om), so = sin(om);
    vec3 r = vec3(co * q.x - so * q.y, so * q.x + co * q.y, q.z) - uEye, v = r * uCam;
    vC = mix(vec3(1.0, 0.8, 0.58), vec3(0.62, 0.8, 1.0), smoothstep(8.0, 30.0, a)) * uGain;
    gl_PointSize = 2.6 * uPx;
    gl_Position = vec4(v.xy * uProj, 0.0, -v.z);
  }
`;
export const DOT_FS = /* glsl */`in vec3 vC; out vec4 o; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; o = vec4(vC * exp(-d * d * 4.0) * step(d, 1.0), 0.0); }`;
// ---- a cloud of comets nobody has seen: a drawn shell ----
export const OORT_VS = CAM + /* glsl */`
  uniform vec3 uEye; uniform float uPx, uGain;            // eye in light-years
  out vec3 vC;
  float h(uint n) { n = (n << 13U) ^ n; n = n * (n * n * 15731U + 789221U) + 1376312589U; return float(n & 0x7fffffffU) / 2147483647.0; }
  void main() {
    uint i = uint(gl_VertexID); float u = h(i * 7U + 1U) * 2.0 - 1.0, p = h(i * 7U + 2U) * 6.2831853, k = h(i * 7U + 3U);
    float r = 0.035 * pow(45.0, k); float s = sqrt(1.0 - u * u);
    float flat_ = mix(0.25, 1.0, smoothstep(0.05, 0.5, r));
    vec3 v = (vec3(s * cos(p), s * sin(p), u * flat_) * r - uEye) * uCam;
    vC = vec3(0.55, 0.72, 1.0) * uGain * (0.3 + 0.7 * h(i * 7U + 4U));
    gl_PointSize = 2.2 * uPx; gl_Position = vec4(v.xy * uProj, 0.0, -v.z);
  }
`;
// ---- the Milky Way from outside: the NASA/JPL-Caltech map given depth ----
const MWMAP = /* glsl */`
  uniform sampler2D uMap;
  vec3 mw(vec2 p, float lod) { vec3 c = textureLod(uMap, vec2(0.5 - p.y / 41.9, 0.5 - p.x / 41.9), lod).rgb; return c * smoothstep(20.6, 17.0, length(p)); }
`;
export const GALAXY_FS = NOISE + MWMAP + /* glsl */`
  in vec3 vD; out vec4 o; uniform mat3 uCam, uGal; uniform vec3 uEye; uniform float uI, uLod; uniform int uN;
  void main() {
    vec3 d = normalize(uCam * vD) * uGal, e = uEye;
    const float H = 2.6, R = 20.6;
    float A = dot(d.xy, d.xy), B = dot(e.xy, d.xy), Q = dot(e.xy, e.xy) - R * R, disc = B * B - A * Q;
    if (disc < 0.0) discard;
    disc = sqrt(disc);
    float t0 = (-B - disc) / A, t1 = (-B + disc) / A, iz = 1.0 / (abs(d.z) < 1e-5 ? 1e-5 : d.z);
    float za = (-H - e.z) * iz, zb = (H - e.z) * iz;
    t0 = max(max(t0, min(za, zb)), 0.0); t1 = min(t1, max(za, zb));
    if (t1 <= t0) discard;
    // spend the samples near the plane, where the light is
    float tp = clamp(-e.z * iz, t0, t1), j = ign(gl_FragCoord.xy);
    vec3 col = vec3(0.0); float T = 1.0, last = t0;
    for (int i = 0; i < uN; i++) {
      float u = (float(i) + j) / float(uN) * 2.0 - 1.0, s = u * abs(u);
      float t = s < 0.0 ? mix(tp, t0, -s) : mix(tp, t1, s);
      vec3 p = e + d * t; float dt = max(t - last, 0.0); last = t;
      float r = length(p.xy), z = abs(p.z);
      vec3 c = mw(p.xy, uLod + 1.0); float l = dot(c, vec3(0.33));
      float core = exp(-r * r / 5.0), h = 0.16 + 0.75 * core;
      vec3 em = mix(c * c, c * l, 0.35) * (1.0 - 0.72 * core) * exp(-z / h) / (2.0 * h);
      vec2 q = vec2(p.x * 0.89 + p.y * 0.45, -p.x * 0.45 + p.y * 0.89);     // the bar, 27° off our line to the centre
      em += vec3(1.0, 0.76, 0.48) * 0.16 * exp(-length(vec3(q.x / 2.1, q.y / 0.9, p.z / 0.75)) * 1.9);
      float dust = (0.10 + 0.9 * l) * exp(-z / 0.09) * smoothstep(17.0, 9.0, r) * smoothstep(1.2, 4.0, r) * 1.1;
      T *= exp(-dust * dt); col += em * T * dt;
    }
    o = vec4(col * uI, clamp((1.0 - T) * 0.5, 0.0, 1.0) * min(uI, 1.0));
  }
`;
export const COPY_FS = `in vec2 vUv; out vec4 o; uniform sampler2D uMap; void main() { o = texture(uMap, vUv); }`;
export const KNOTS_VS = CAM + MWMAP + /* glsl */`
  uniform vec3 uEye; uniform mat3 uGal; uniform float uPx, uGain;
  out vec3 vC;
  float h(uint n) { n = (n << 13U) ^ n; n = n * (n * n * 15731U + 789221U) + 1376312589U; return float(n & 0x7fffffffU) / 2147483647.0; }
  void main() {
    uint i = uint(gl_VertexID); float r = 18.5 * sqrt(h(i * 5U + 1U)), p = h(i * 5U + 2U) * 6.2831853;
    vec3 q = vec3(r * cos(p), r * sin(p), (h(i * 5U + 3U) + h(i * 5U + 4U) - 1.0) * 0.22);
    vec3 c = mw(q.xy, 1.0); float l = dot(c, vec3(0.33));
    vec3 v = (uGal * (q - uEye)) * uCam; float D = length(q - uEye);
    vC = mix(c / max(l, 0.02), vec3(1.0), 0.3) * pow(l, 2.2) * uGain * (0.4 + 2.0 * pow(h(i * 5U + 6U), 6.0));
    gl_PointSize = clamp(26.0 / D, 1.5, 3.2) * uPx; gl_Position = vec4(v.xy * uProj, 0.0, -v.z);
    if (l < 0.12) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }
`;
// ---- a neighbouring galaxy, drawn in its measured plane ----
export const SPIRAL_VS = CORNER + CAM + `
  uniform vec3 uPos, uA, uB; out vec2 vP;
  void main() { vP = corner(); vec3 v = (uPos + uA * vP.x + uB * vP.y) * uCam; gl_Position = vec4(v.xy * uProj, 0.0, -v.z); }`;
export const SPIRAL_FS = NOISE + /* glsl */`
  in vec2 vP; out vec4 o; uniform float uI, uSeed, uSpiral, uWind; uniform vec3 uTint;
  void main() {
    float r = length(vP); if (r > 1.0) discard;
    float th = atan(vP.y, vP.x), cl = fbm(vec3(vP * 7.0, uSeed)), fi = fbm(vec3(vP * 26.0, uSeed + 3.0));
    float disc = exp(-r * 4.2) * smoothstep(1.0, 0.7, r);
    float arm = pow(0.5 + 0.5 * cos(2.0 * th - uWind * log(r + 0.03) + (cl - 0.5) * 3.0), 2.5);
    vec3 c = vec3(1.0, 0.84, 0.62) * (exp(-r * 17.0) * 1.5 + exp(-r * 42.0) * 3.0);
    c += mix(vec3(0.95, 0.85, 0.75), uTint, smoothstep(0.05, 0.4, r)) * disc * mix(0.5 + 1.1 * cl, 0.35 + 1.9 * arm * (0.4 + 1.1 * fi), uSpiral) * 0.9;
    c *= 1.0 - uSpiral * 0.55 * smoothstep(0.5, 0.75, fbm(vec3(vP * 11.0, uSeed + 9.0))) * smoothstep(0.06, 0.16, r);
    o = vec4(c * uI, 0.0);
  }
`;
// ---- every other galaxy: a real one per point ----
export const GAL_VS = CAM + /* glsl */`
  layout(location=0) in float aX; layout(location=1) in float aY; layout(location=2) in float aZ;
  layout(location=3) in float aS; layout(location=4) in float aT;
  uniform vec3 uEye; uniform float uHalf, uPx, uFocal, uGain, uRef, uMin, uFar; uniform vec4 uEdge;
  out vec4 vC; out vec3 vE;
  void main() {
    vec3 P = vec3(aX, aY, aZ) * uHalf, r = P - uEye, v = r * uCam; float w = -v.z, D = length(r);
    float kpc = mix(9.0, 42.0, aS * aS), px = kpc * 1e-3 / D * uFocal * 3.0;
    float s = max(px, uMin * uPx);
    float near = min(uRef / D, 1.6);
    float i = (0.22 + 0.95 * aS) * near * near * uGain;
    vec3 warm = vec3(1.0, 0.76, 0.5), cool = vec3(0.62, 0.78, 1.0), quas = vec3(0.6, 0.85, 1.0);
    vec3 c = mix(mix(cool, vec3(1.0, 0.92, 0.82), smoothstep(0.2, 0.75, aS)), warm, aT);
    if (uFar > 0.5) c = mix(quas, mix(vec3(1.0, 0.86, 0.66), vec3(1.0, 0.45, 0.25), aT), step(0.02, aT));
    float hs = fract(sin(dot(P, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    vE = vec3(cos(hs * 6.2831853), sin(hs * 6.2831853), mix(0.25, 1.0, fract(hs * 57.0)));
    vC = vec4(c * i, smoothstep(5.0, 16.0, s / uPx));
    gl_PointSize = min(s, 150.0 * uPx); gl_Position = vec4(v.xy * uProj, 0.0, w);
  }
`;
export const GAL_FS = /* glsl */`
  in vec4 vC; in vec3 vE; out vec4 o;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0; float d = length(p);
    vec2 q = vec2(p.x * vE.x + p.y * vE.y, (-p.x * vE.y + p.y * vE.x) / vE.z); float e = length(q);
    float dotty = exp(-d * d * 4.0) * step(d, 1.0), disc = (exp(-e * 5.5) * 0.55 + exp(-e * 16.0) * 1.3) * smoothstep(1.0, 0.7, max(e, d));
    o = vec4(vC.rgb * mix(dotty, disc, vC.a), 0.0);
  }
`;
// ---- a sphere of light ----
export const SHELL_FS = LOGZ + /* glsl */`
  in vec3 vRay; out vec4 o; uniform vec3 uPos, uTint; uniform mat3 uCam; uniform float uRad, uInner, uI, uTime;
  void main() {
    vec3 d = normalize(vRay), c = uPos / uRad; float b = dot(c, d); vec3 near = d * b - c; float m = length(near);
    if (m > 1.0) discard;
    float s = sqrt(1.0 - m * m), k = uInner;
    float path = s - (m < k ? sqrt(k * k - m * m) : 0.0);
    float rim = pow(m, 14.0) * smoothstep(1.0, 0.985, m) * 0.9 + 0.035;
    if (k > 0.0) rim = path * 0.22 + pow(m, 30.0) * smoothstep(1.0, 0.985, m) * 0.5;
    o = vec4(uTint * rim * uI, 0.0);
  }
`;
// ---- picture finishing ----
export const DOWN_FS = /* glsl */`
  in vec2 vUv; out vec4 o; uniform sampler2D uMap; uniform vec2 uT; uniform float uFirst;
  vec3 s(vec2 q) { vec3 c = texture(uMap, vUv + q * uT).rgb; return uFirst > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.25) : c; }
  void main() { o = vec4((s(vec2(0)) * 4.0 + s(vec2(1)) + s(vec2(-1)) + s(vec2(1, -1)) + s(vec2(-1, 1))) / 8.0, 1.0); }
`;
export const UP_FS = /* glsl */`
  in vec2 vUv; out vec4 o; uniform sampler2D uMap; uniform vec2 uT; uniform float uK;
  vec3 s(float x, float y) { return texture(uMap, vUv + vec2(x, y) * uT).rgb; }
  void main() { o = vec4((s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, 2.0) + s(0.0, -2.0) + 2.0 * (s(-1.0, 1.0) + s(1.0, 1.0) + s(1.0, -1.0) + s(-1.0, -1.0))) / 12.0 * uK, 0.0); }
`;
export const FINAL_FS = NOISE + /* glsl */`
  in vec2 vUv; out vec4 o; uniform sampler2D uMap, uBloom; uniform float uB, uExp, uVig, uSeed; uniform vec2 uRes;
  vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
  void main() {
    vec3 c = texture(uMap, vUv).rgb + texture(uBloom, vUv).rgb * uB;
    vec2 q = (vUv - 0.5) * vec2(min(uRes.x / uRes.y, 1.0), min(uRes.y / uRes.x, 1.0));
    c *= uExp * (1.0 - uVig * smoothstep(0.25, 0.75, length(q)));
    c = aces(c * 0.82);
    c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    o = vec4(c + (ign(gl_FragCoord.xy + uSeed) - 0.5) / 255.0, 1.0);
  }
`;
