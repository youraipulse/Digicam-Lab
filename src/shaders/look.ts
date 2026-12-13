// Fragment shaders for the digicam look. All run on sensor-size targets except
// the final upscale. Sizes are in sensor pixels, so preview and export match.

const HEAD = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

/** Crop + downscale to the sensor grid. Mipmapped sampling does the averaging. */
export const SENSOR = `${HEAD}
uniform sampler2D uSrc;
uniform vec4 uCrop; // x, y, w, h in uv of the source, top-down (image textures are stored top row first)
void main() {
  vec2 uv = uCrop.xy + vec2(vUv.x, 1.0 - vUv.y) * uCrop.zw;
  outColor = vec4(texture(uSrc, uv).rgb, 1.0);
}`;

/** Colour response: white balance, contrast, black crush, highlight clip, saturation, shadow tint. */
export const COLOR = `${HEAD}
uniform sampler2D uSrc;
uniform float uContrast, uBlacks, uHighlights, uTemp, uTint, uSat, uShadowAmt;
uniform vec3 uShadowTint;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  // white balance: temperature moves blue<->yellow, tint moves green<->magenta
  vec3 wb = vec3(1.0 + 0.18 * uTemp, 1.0 - 0.10 * uTint, 1.0 - 0.22 * uTemp);
  wb.g *= 1.0 + 0.06 * max(-uTemp, 0.0) * 0.5;
  c *= wb / max(luma(wb), 0.001);
  // levels: crush blacks, clip highlights
  c = (c - uBlacks) / max(1.0 - uBlacks - uHighlights, 0.05);
  c = clamp(c, 0.0, 1.0);
  // contrast: S-curve blended in
  vec3 s = c * c * (3.0 - 2.0 * c);
  c = mix(c, s, uContrast);
  // saturation
  float l = luma(c);
  c = mix(vec3(l), c, uSat);
  // shadow tint
  float sh = pow(1.0 - clamp(l, 0.0, 1.0), 2.5);
  c = mix(c, c * 0.6 + uShadowTint * 0.55, sh * uShadowAmt * 0.6);
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Direct flash: hotspot, fast falloff, dark corners, blown warm highlights, optional offset shadow. */
export const FLASH = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uAspect; // (w/h, 1) normalised so distances are round
uniform vec2 uTexel;
uniform float uStrength, uSize, uFalloff, uCorners, uShadow;
uniform vec2 uShadowOffset;
float brightMask(vec2 uv) {
  float m = 0.0;
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++)
      m += smoothstep(0.45, 0.85, luma(texture(uSrc, uv + vec2(float(i), float(j)) * uTexel * 3.0).rgb));
  return m / 9.0;
}
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  vec2 p = (vUv - vec2(0.5, 0.52)) * uAspect;
  float r = length(p) / max(uSize, 0.05);
  float power = mix(1.2, 4.0, uFalloff);
  float hot = exp(-pow(r * 1.4, power));
  // flat frontal light: lift shadows inside the flash, then push exposure
  float l = luma(c);
  vec3 lifted = mix(c, c + (1.0 - l) * 0.35 * c + 0.04, hot * uStrength);
  float gain = 1.0 + uStrength * 1.05 * hot;
  // warm surfaces (skin-like hues) and whites blow out first
  float warm = clamp((c.r - c.b) * 2.0, 0.0, 1.0) * smoothstep(0.25, 0.7, l);
  gain += uStrength * hot * warm * 0.45;
  c = lifted * gain;
  c += vec3(1.0) * smoothstep(0.85, 1.4, luma(c)) * uStrength * hot * 0.3;
  // the flash only reaches so far: the background beyond the hotspot falls off
  c *= 1.0 - uStrength * 0.45 * (1.0 - hot) * uFalloff;
  // corners fall into darkness
  float rc = length((vUv - 0.5) * uAspect) / length(0.5 * uAspect);
  c *= 1.0 - uCorners * smoothstep(0.25, 1.0, rc) * 0.9;
  // harsh shadow: a darkened, offset copy of the bright (lit) regions
  if (uShadow > 0.0) {
    float behind = brightMask(vUv - uShadowOffset);
    float here = brightMask(vUv);
    c *= 1.0 - uShadow * clamp(behind - here * 0.8, 0.0, 1.0) * 0.85;
  }
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Bloom bright pass (writes to a half-size target). */
export const BRIGHT = `${HEAD}
uniform sampler2D uSrc;
uniform float uThreshold;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  float l = luma(c);
  float k = smoothstep(uThreshold, min(uThreshold + 0.2, 1.01), l);
  outColor = vec4(c * k, 1.0);
}`;

/** Separable gaussian blur, 13 taps. */
export const BLUR = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uDir; // texel step * radius scale
void main() {
  float w[7] = float[7](0.1597, 0.1471, 0.1149, 0.0761, 0.0428, 0.0204, 0.0083);
  vec3 c = texture(uSrc, vUv).rgb * w[0];
  for (int i = 1; i < 7; i++) {
    c += texture(uSrc, vUv + uDir * float(i)).rgb * w[i];
    c += texture(uSrc, vUv - uDir * float(i)).rgb * w[i];
  }
  outColor = vec4(c / 0.9806, 1.0);
}`;

/** Adds the blurred bright pass back (screen blend so it stays in range). */
export const BLOOM_ADD = `${HEAD}
uniform sampler2D uSrc;
uniform sampler2D uGlow;
uniform float uStrength;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  vec3 g = texture(uGlow, vUv).rgb * uStrength * 1.6;
  outColor = vec4(1.0 - (1.0 - c) * (1.0 - clamp(g, 0.0, 1.0)), 1.0);
}`;

/** Lens: lateral chromatic aberration, soft corners, purple fringing, vignette. */
export const LENS = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform vec2 uAspect;
uniform float uVignette, uSoft, uCA, uFringe;
vec3 soft(vec2 uv, float rad) {
  if (rad < 0.25) return texture(uSrc, uv).rgb;
  vec3 s = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.7853982;
    s += texture(uSrc, uv + vec2(cos(a), sin(a)) * uTexel * rad).rgb;
  }
  return (s + texture(uSrc, uv).rgb * 2.0) / 10.0;
}
void main() {
  vec2 d = vUv - 0.5;
  float r = length(d * uAspect) / length(0.5 * uAspect); // 0 centre, 1 corner
  float rad = uSoft * 3.5 * r * r;
  // lateral CA: red and blue scaled differently from the centre (in pixels at the corner)
  float shift = uCA * 3.0;
  vec2 dirPx = d / uTexel;
  float lenPx = max(length(dirPx), 1.0);
  vec2 off = d * (shift / lenPx) * r;
  float red = soft(vUv + off, rad).r;
  vec3 mid = soft(vUv, rad);
  float blue = soft(vUv - off, rad).b;
  vec3 c = vec3(red, mid.g, blue);
  // purple fringe: dark pixels right next to blown highlights pick up a violet cast
  if (uFringe > 0.0) {
    float hi = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982;
      vec3 n = texture(uSrc, vUv + vec2(cos(a), sin(a)) * uTexel * 2.0).rgb;
      hi = max(hi, smoothstep(0.82, 0.98, luma(n)));
    }
    float l = luma(c);
    float f = hi * (1.0 - smoothstep(0.55, 0.9, l)) * uFringe * (0.5 + r);
    c = mix(c, vec3(0.55, 0.18, 0.85) * max(l + 0.25, 0.4), clamp(f, 0.0, 0.85));
  }
  c *= 1.0 - uVignette * 0.75 * smoothstep(0.2, 1.05, r) * r;
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/** Unsharp mask with visible halos. */
export const SHARPEN = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uAmount, uRadius;
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  vec3 b = vec3(0.0);
  float wsum = 0.0;
  for (int i = -2; i <= 2; i++)
    for (int j = -2; j <= 2; j++) {
      vec2 o = vec2(float(i), float(j));
      float w = exp(-dot(o, o) / 4.5);
      b += texture(uSrc, vUv + o * uTexel * uRadius * 0.6).rgb * w;
      wsum += w;
    }
  b /= wsum;
  vec3 d = c - b;
  outColor = vec4(clamp(c + d * uAmount * 2.2, 0.0, 1.0), 1.0);
}`;

/** Seeded sensor noise: luminance grain, blotchy chroma noise (stronger in shadows), hot pixels. */
export const NOISE = `${HEAD}
uniform sampler2D uSrc;
uniform vec2 uSize; // sensor size in pixels
uniform float uLuma, uChroma, uHot, uSeed;
uint hash(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x ^ v.y ^ v.z;
}
float rnd(ivec2 p, uint k) {
  return float(hash(uvec3(uvec2(p + 4096), uint(uSeed) * 7u + k)) & 0xffffffu) / 16777215.0;
}
float gauss(ivec2 p, uint k) {
  return (rnd(p, k) + rnd(p, k + 11u) + rnd(p, k + 23u) - 1.5) * 1.15;
}
float blotch(vec2 px, uint k) {
  vec2 q = px / 2.5;
  ivec2 i = ivec2(floor(q));
  vec2 f = fract(q);
  f = f * f * (3.0 - 2.0 * f);
  float a = gauss(i, k), b = gauss(i + ivec2(1, 0), k);
  float c = gauss(i + ivec2(0, 1), k), d = gauss(i + ivec2(1, 1), k);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  vec3 c = texture(uSrc, vUv).rgb;
  vec2 px = floor(vUv * uSize);
  ivec2 ip = ivec2(px);
  float l = luma(c);
  float dark = 0.35 + 1.3 * pow(1.0 - l, 2.0);
  c += gauss(ip, 1u) * uLuma * 0.13 * dark;
  vec3 ch = vec3(blotch(px, 101u), blotch(px, 203u), blotch(px, 307u));
  ch -= (ch.r + ch.g + ch.b) / 3.0;
  c += ch * uChroma * 0.24 * dark;
  if (uHot > 0.0) {
    float h = rnd(ip, 977u);
    if (h < uHot * 0.0012) {
      float which = rnd(ip, 991u);
      vec3 hc = which < 0.33 ? vec3(1.0, 0.25, 0.2) : which < 0.66 ? vec3(0.3, 1.0, 0.3) : vec3(1.0);
      c = max(c, hc * (0.7 + 0.3 * rnd(ip, 999u)));
    }
  }
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

/**
 * Final upscale to the output (or the LCD) with a Catmull-Rom bicubic filter,
 * the date stamp composited on top, plus compare/split and the display zoom.
 */
export const OUTPUT = `${HEAD}
uniform sampler2D uSrc;     // processed sensor image
uniform vec2 uSrcSize;
uniform float uSrcFlip;     // 1 when uSrc is an image texture (top row first)
uniform sampler2D uOrig;    // original photo (preview base)
uniform vec4 uOrigCrop;     // crop in uv of the original, top-down
uniform sampler2D uStamp;
uniform vec4 uStampRect;    // x, y, w, h in output uv (v up)
uniform float uStampOn, uStampOpacity;
uniform float uCompare;     // 1 = show the original
uniform float uSplit;       // < 0 off, else x in output uv
uniform vec3 uView;         // zoom, centre x, centre y (display only)
vec4 cubic(float v) {
  vec4 n = vec4(1.0, 2.0, 3.0, 4.0) - v;
  vec4 s = n * n * n;
  float x = s.x;
  float y = s.y - 4.0 * s.x;
  float z = s.z - 4.0 * s.y + 6.0 * s.x;
  float w = 6.0 - x - y - z;
  return vec4(x, y, z, w) * (1.0 / 6.0);
}
// smooth bicubic (B-spline weights, 4 bilinear taps): the soft, slightly mushy upscale
vec3 bicubic(sampler2D tex, vec2 uv, vec2 size) {
  vec2 inv = 1.0 / size;
  vec2 p = uv * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec4 xc = cubic(f.x);
  vec4 yc = cubic(f.y);
  vec4 c = p.xxyy + vec2(-0.5, 1.5).xyxy;
  vec4 s = vec4(xc.xz + xc.yw, yc.xz + yc.yw);
  vec4 o = c + vec4(xc.yw, yc.yw) / s;
  o *= inv.xxyy;
  vec3 s0 = texture(tex, o.xz).rgb, s1 = texture(tex, o.yz).rgb;
  vec3 s2 = texture(tex, o.xw).rgb, s3 = texture(tex, o.yw).rgb;
  float sx = s.x / (s.x + s.y);
  float sy = s.z / (s.z + s.w);
  return mix(mix(s3, s2, sx), mix(s1, s0, sx), sy);
}
void main() {
  vec2 uv = uView.yz + (vUv - 0.5) / uView.x;
  bool orig = uCompare > 0.5 || (uSplit >= 0.0 && uv.x < uSplit);
  vec3 c;
  if (orig) {
    vec2 ou = clamp(uv, 0.0, 1.0);
    c = texture(uOrig, uOrigCrop.xy + vec2(ou.x, 1.0 - ou.y) * uOrigCrop.zw).rgb;
  } else {
    vec2 su0 = clamp(uv, 0.0, 1.0);
    if (uSrcFlip > 0.5) su0.y = 1.0 - su0.y;
    c = bicubic(uSrc, su0, uSrcSize);
    if (uStampOn > 0.5) {
      vec2 su = (uv - uStampRect.xy) / uStampRect.zw;
      if (su.x >= 0.0 && su.y >= 0.0 && su.x <= 1.0 && su.y <= 1.0) {
        vec4 s = texture(uStamp, su); // premultiplied glow + text
        c = c * (1.0 - s.a * uStampOpacity) + s.rgb * uStampOpacity;
      }
    }
  }
  if (uSplit >= 0.0 && abs(uv.x - uSplit) < 0.0015 / uView.x) c = vec3(1.0);
  outColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
