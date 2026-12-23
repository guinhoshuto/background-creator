import {GROOVE_BACK_FLOWERS, GROOVE_BANDS, GROOVE_BANDS_PERIOD, GROOVE_FLOWERS, GROOVE_MERGE, GROOVE_SCHEMES, GROOVE_WELLS} from './layout';

const float = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

/**
 * The two groove prints: flat colour, ink outlines and a halftone screen, as printed wallpaper.
 * Every moving value comes in uClock. The picture is mixed in sRGB, as ink on paper is chosen by
 * eye, and its four samples per pixel are averaged in linear light.
 */
export const GROOVE_GLSL = /* glsl */ `
uniform int uPattern;                       // 0 bands, 1 flowers
uniform vec3 uTones[12];                    // sRGB: each of the five colours, then its shade
uniform vec4 uClock;                        // flow, petal turn, breath cosine and sine
uniform vec2 uFinish;                       // halftone, grain
uniform vec4 uSlot;                         // x, y, half spine, radius
uniform vec4 uWells[${GROOVE_WELLS.length}];                     // x, y, radius, squeeze
uniform vec2 uBands[${GROOVE_BANDS.length}];                     // width, colour
uniform vec4 uFlowers[${GROOVE_FLOWERS.length + GROOVE_BACK_FLOWERS.length}];                  // x, y, radius, petals: the front ones, then the back layer
uniform vec3 uFlowerLook[${GROOVE_FLOWERS.length + GROOVE_BACK_FLOWERS.length}];               // scheme, turn, phase
uniform vec3 uSchemes[${GROOVE_SCHEMES.length}];

const int WELLS = ${GROOVE_WELLS.length};
const int BANDS = ${GROOVE_BANDS.length};
const int FRONT = ${GROOVE_FLOWERS.length};
const int BACK = ${GROOVE_BACK_FLOWERS.length};
const int COLOURS = 5;
const float PERIOD = ${float(GROOVE_BANDS_PERIOD)};
const float MERGE = ${float(GROOVE_MERGE)};
const vec4 INK = vec4(-1.0);                // a colour below zero marks the ink, which is the background colour

vec3 toneOf(float colour, bool shade) { return uTones[(int(colour + 0.5) % COLOURS) * 2 + (shade ? 1 : 0)]; }

/** Halftone: is px inside a dot of this radius, on a screen of this pitch turned 45 degrees? */
bool inDot(vec2 px, float pitch, float radius) {
  vec2 turned = vec2(px.x + px.y, px.x - px.y) * 0.70710678;
  vec2 cell = mod(turned, pitch) - 0.5 * pitch;
  return radius > 0.0 && dot(cell, cell) < radius * radius;
}
float dotRadius(float share) { return share * 9.6 * uFinish.x; }

float smoothMin(float a, float b) {
  float h = max(MERGE - abs(a - b), 0.0) / MERGE;
  return min(a, b) - h * h * MERGE * 0.25;
}

/** Distance from the centres the bands open from, bent by a slow breath. */
float bandField(vec2 px) {
  float breathCos = uClock.z, breathSin = uClock.w;
  vec2 p = px + vec2(
    46.0 * sin(px.y * 0.0085 + 1.0 + 0.5 * breathSin) + 26.0 * sin(px.x * 0.011 + px.y * 0.004 + 0.6 * breathCos),
    44.0 * sin(px.x * 0.0068 + 0.6 + 0.5 * breathCos) + 24.0 * sin(px.y * 0.013 - px.x * 0.003 + 0.6 * breathSin));
  vec2 slot = abs(p - uSlot.xy) - vec2(uSlot.z, 0.0);
  float d = length(max(slot, 0.0)) + min(max(slot.x, slot.y), 0.0) - uSlot.w;
  for (int i = 0; i < WELLS; i++) d = smoothMin(d, length(p - uWells[i].xy) * uWells[i].w - uWells[i].z);
  return d;
}

/** Colour of one sample of the bands; slope is the field's change per pixel there. */
vec4 bandsAt(vec2 px, float slope) {
  float m = mod(bandField(px) + 400.0 - PERIOD * uClock.x, PERIOD);
  int band = 0;
  for (int i = 0; i < BANDS - 1; i++) { if (m < uBands[i].x) break; m -= uBands[i].x; band = i + 1; }
  float width = uBands[band].x;
  // The outline keeps its width in pixels where the field flattens, instead of pooling into a blot.
  float outline = 4.6 + 1.2 * sin(px.x * 0.05 + px.y * 0.03);
  if (min(m, width - m) < outline * slope) return INK;
  return vec4(toneOf(uBands[band].y, inDot(px, 9.0, dotRadius(m / width - 0.42))), 1.0);
}

/** A flower at px: distance from its centre, angle from the middle of the petal, ring radius, distance to the fold. x < 0 is outside. */
vec4 petalAt(int k, vec2 px) {
  vec4 flower = uFlowers[k];
  vec2 d = px - flower.xy;
  float r = length(d);
  if (r > flower.z) return vec4(-1.0);
  float petal = TAU / flower.w;
  // The lean, half a radian from centre to tip, folds each petal over the next.
  float angle = mod(atan(d.y, d.x) - uFlowerLook[k].y * petal * uClock.y + 0.55 * r / flower.z, petal) - 0.5 * petal;
  float edge = 0.74 + 0.26 * pow(max(cos(angle * flower.w * 0.5), 0.0), 0.55);
  float ring = r / edge;
  if (ring > flower.z) return vec4(-1.0);
  return vec4(r, angle, ring, (0.5 * petal - abs(angle)) * r);
}

/** The flat layer behind: deep colour, dimmed towards the ink, with its dots. a = 0 is bare ground. */
vec4 backAt(vec2 px) {
  for (int k = FRONT; k < FRONT + BACK; k++) {
    vec4 petal = petalAt(k, px);
    if (petal.x < 0.0) continue;
    float radius = uFlowers[k].z;
    if (petal.x < radius * 0.2 || petal.w < 3.0 || abs(petal.z - radius * 0.6) < 2.5) return INK;
    vec3 deep = toneOf(4.0, true);
    // A light deep colour (the pink set) is held back, so this layer never competes with the front one.
    float weight = min(1.0, 0.5 / max(deep.r, max(deep.g, deep.b)));
    return vec4(mix(linearToSrgb(uBackground), deep, weight * (inDot(px, 9.0, 3.4 * uFinish.x) ? 1.0 : 0.55)), 1.0);
  }
  return vec4(0.0);
}

vec4 flowersAt(vec2 px) {
  int top = -1;
  vec4 petal = vec4(-1.0);
  for (int k = FRONT - 1; k >= 0; k--) { petal = petalAt(k, px); if (petal.x >= 0.0) { top = k; break; } }
  vec4 color;
  if (top < 0) color = backAt(px);
  else {
    float radius = uFlowers[top].z;
    float outline = clamp(radius * 0.02, 3.0, 5.5);
    vec3 scheme = uSchemes[int(uFlowerLook[top].x + 0.5)];
    float eye = radius * 0.17;
    if (radius - petal.z < outline * 1.5) color = INK;
    else if (petal.x < eye) color = petal.x > eye - outline ? INK : vec4(toneOf(petal.x < radius * 0.07 ? scheme.z : 3.0, false), 1.0);
    else if (petal.w < outline * 0.62) color = INK;
    else {
      // Rings are born behind the eye and open to the tips: one set of three per turn of the clock.
      float width = radius / 4.6;
      float m = mod(petal.z - 3.0 * width * (uClock.x + uFlowerLook[top].z), 3.0 * width) / width;
      int ring = min(int(m), 2);
      float share = m - float(ring);
      if (min(share, 1.0 - share) * width < 0.5 * outline) color = INK;
      else color = vec4(toneOf(scheme[ring], inDot(px, 9.0, dotRadius(0.42 - share))), 1.0);
    }
  }
  if (color.r >= 0.0 && color.a > 0.0) {
    for (int k = FRONT - 1; k > top; k--) {
      float drop = uFlowers[k].z * 0.045 + 5.0;
      if (petalAt(k, px - vec2(0.8, 1.0) * drop).x >= 0.0) { color.rgb = mix(linearToSrgb(uBackground), color.rgb, 0.6); break; }
    }
  }
  return color;
}

vec4 experiment(vec2 px) {
  float slope = 1.0;
  if (uPattern == 0) {
    vec2 across = vec2(1.5, 0.0);
    slope = clamp(length(vec2(bandField(px + across) - bandField(px - across), bandField(px + across.yx) - bandField(px - across.yx))) / 3.0, 0.02, 1.5);
  }
  vec3 light = vec3(0.0);
  float cover = 0.0;
  for (int i = 0; i < 4; i++) {
    // Four samples on a turned grid: outlines and dots at any angle get a clean edge.
    vec2 at = px + vec2(i == 0 ? -0.125 : i == 1 ? 0.375 : i == 2 ? 0.125 : -0.375, i == 0 ? -0.375 : i == 1 ? -0.125 : i == 2 ? 0.375 : 0.125);
    vec4 color = uPattern == 0 ? bandsAt(at, slope) : flowersAt(at);
    if (color.r < 0.0) color = vec4(linearToSrgb(uBackground), 1.0);
    light += srgbToLinear(color.rgb) * color.a;
    cover += color.a;
  }
  light *= 0.25;
  cover *= 0.25;
  if (cover <= 0.0) return vec4(0.0);
  // Paper grain: the same on every frame, so only the ink moves.
  float grain = (unit(hash(uint(px.x), uint(px.y), 7411u)) - 0.5) * 24.0 / 255.0 * uFinish.y;
  return vec4(srgbToLinear(linearToSrgb(light / cover) + grain) * cover, cover);
}
`;
