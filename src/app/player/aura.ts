export type Rgb = [number, number, number];
/** A main color of an image and the share of its pixels (0-1) that are nearest to it. */
export interface Swatch {
  rgb: Rgb;
  share: number;
}

const dist = (a: Rgb, b: Rgb) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const lum = (p: Rgb) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
/** Groups smaller than this share of the image are dropped: specks, not colors. */
const MIN_SHARE = 0.005;

/** 0 (grey, black, dark) to 1 (bright, saturated): chroma times brightness. */
export function vividness([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b);
  return ((max - Math.min(r, g, b)) / 255) * (max / 255);
}

/**
 * An image's main colors, most common first: k-means over its pixels (RGBA, as getImageData gives them; transparent
 * ones skipped). Seeded farthest-first from the median-brightness pixel, so a small splash of a color unlike the rest
 * (yellow lights in a blue night) gets a group of its own instead of being averaged into its neighbor; deterministic,
 * so an image always gives the same colors. Vivid pixels weigh more in a group's color (not its share), so the group
 * around a highlight comes out as the highlight, not its blend with the pixels next to it. Fewer than k when the image
 * has fewer distinct colors.
 */
export function palette(px: ArrayLike<number>, k: number): Swatch[] {
  const pts: Rgb[] = [];
  for (let i = 0; i + 3 < px.length; i += 4) if (px[i + 3] > 127) pts.push([px[i], px[i + 1], px[i + 2]]);
  if (!pts.length) return [];
  const sorted = [...pts].sort((a, b) => lum(a) - lum(b));
  let centers: Rgb[] = [sorted[sorted.length >> 1]];
  while (centers.length < k) {
    let far = pts[0];
    let farD = -1;
    for (const p of pts) {
      const d = Math.min(...centers.map((c) => dist(p, c)));
      if (d > farD) [far, farD] = [p, d];
    }
    if (farD === 0) break; // every pixel already matches a seed
    centers.push(far);
  }
  // A pixel's weight in its group's color: about 1 for dull and half-blended pixels, up to ~13 for a pure highlight.
  const pull = pts.map((p) => 1 + 30 * vividness(p) ** 3);
  let counts: number[] = [];
  for (let round = 0; round < 10; round++) {
    const sums = centers.map((): Rgb => [0, 0, 0]);
    const pulls = centers.map(() => 0);
    counts = centers.map(() => 0);
    pts.forEach((p, i) => {
      let best = 0;
      for (let j = 1; j < centers.length; j++) if (dist(p, centers[j]) < dist(p, centers[best])) best = j;
      for (let c = 0; c < 3; c++) sums[best][c] += p[c] * pull[i];
      pulls[best] += pull[i];
      counts[best]++;
    });
    centers = centers.map((c, j) => (counts[j] ? (sums[j].map((s) => s / pulls[j]) as Rgb) : c));
  }
  return centers
    .map((c, j) => ({ rgb: c.map(Math.round) as Rgb, share: counts[j] / pts.length }))
    .filter((s) => s.share >= MIN_SHARE)
    .sort((a, b) => b.share - a.share);
}

/**
 * The colors of a tile without an image (styles.scss .tile > .art): its gradient, `color` mixed into `ground` at 75%
 * (one end) and 12% (the other end), with the midpoint between them, plus a little of the icon's color on top.
 */
export function gradientSwatches(color: Rgb, ground: Rgb, icon: Rgb): Swatch[] {
  const mix = (p: number): Rgb => [0, 1, 2].map((k) => Math.round(color[k] * p + ground[k] * (1 - p))) as Rgb;
  return [
    { rgb: mix(0.75), share: 0.32 },
    { rgb: mix(0.12), share: 0.32 },
    { rgb: mix(0.435), share: 0.28 },
    { rgb: icon, share: 0.08 },
  ];
}

/**
 * How much of the square a swatch claims: its share of the image, plus a bonus for vivid colors, so a small splash that
 * stands out (yellow lights in a blue night) shows as more than a sliver. Dull colors get almost no bonus.
 */
export const weight = (s: Swatch) => s.share + 0.25 * vividness(s.rgb) ** 2;

/** The most colors the aura shows: the first is the ground, each other one a layer of noise over it. */
const LAYERS = 5;

/**
 * The swatches as the shader takes them: colors as 0-1 RGB and, per layer, the noise level where its color starts to
 * show. A layer as weighty as the ground (the first swatch) starts low and covers much of the square; a rare one starts
 * high and only shows on the noise's peaks, so a 1% highlight gets glints, not a sheet.
 */
export function auraLayers(swatches: readonly Swatch[]): { colors: Float32Array; floors: Float32Array; count: number } {
  const count = Math.min(swatches.length, LAYERS);
  const colors = new Float32Array(LAYERS * 3);
  const floors = new Float32Array(LAYERS);
  const ground = count ? weight(swatches[0]) : 0;
  for (let i = 0; i < count; i++) {
    colors.set(
      swatches[i].rgb.map((v) => v / 255),
      i * 3,
    );
    const rel = Math.min(1, Math.max(0, weight(swatches[i]) / ground));
    floors[i] = 0.62 - 0.52 * Math.sqrt(rel);
  }
  return { colors, floors, count };
}

/**
 * 3D simplex noise: noise3D.glsl from webgl-noise, reformatted. Ashima Arts' original 2011 revision, chosen over the 2020
 * one (stegu: kernel .5 and scale 105 instead of .6 and 42, hash +10 instead of +1) by comparing the two side by side.
 * The 2020 one fixes faint seams at simplex cell borders; under the aura's soft layers at 48px, they don't show.
 * Its MIT notice is inside the string, not in a comment, so it ships with the code in the built app (the minifier drops
 * comments, not string contents).
 */
const SIMPLEX = `
// Array and textureless GLSL 3D simplex noise. Author: Ian McEwan, Ashima Arts. Maintainer: stegu.
// https://github.com/ashima/webgl-noise https://github.com/stegu/webgl-noise
//
// Copyright (C) 2011 by Ashima Arts (Simplex noise)
// Copyright (C) 2011-2016 by Stefan Gustavson (Classic noise and others)
//
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
// rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
// persons to whom the Software is furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
// Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
// WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
// COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
// OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
vec3 mod289(vec3 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec4 mod289(vec4 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec4 permute(vec4 x) { return mod289(((x * 34.) + 1.) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - .85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1. / 6., 1. / 3.);
  const vec4 D = vec4(0., .5, 1., 2.);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1. - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0., i1.z, i2.z, 1.)) + i.y + vec4(0., i1.y, i2.y, 1.)) + i.x + vec4(0., i1.x, i2.x, 1.));
  vec3 ns = .142857142857 * D.wyz - D.xzx;
  vec4 j = p - 49. * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7. * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1. - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2. + 1.;
  vec4 s1 = floor(b1) * 2. + 1.;
  vec4 sh = -step(h, vec4(0.));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;
  vec4 m = max(.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.);
  m = m * m;
  return 42. * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}`;

/**
 * Layered noise: the ground color fills the square, and each other color is a sheet of slowly flowing simplex noise laid
 * over it, showing where the noise rises past its floor (auraLayers). Each layer has its own scale, drift and speed, so
 * the sheets slide over and through each other instead of moving as one.
 */
const FRAGMENT = `precision highp float;
varying vec2 uv;
uniform vec3 u_colors[${LAYERS}];
uniform float u_floors[${LAYERS}];
uniform float u_count;
uniform float u_time;
${SIMPLEX}
void main() {
  float t = u_time * .06;
  vec3 color = u_colors[0];
  for (int i = 1; i < ${LAYERS}; i++) {
    if (float(i) >= u_count) break;
    float k = float(i);
    vec2 freq = vec2(1.2 + k * .35, 2.2 + k * .5);
    float n = snoise(vec3(uv.x * freq.x + t * (.6 + .15 * k), uv.y * freq.y, t * (.5 + .1 * k) + k * 10.));
    n = smoothstep(u_floors[i], u_floors[i] + .53 + .07 * k, n * .5 + .5);
    color = mix(color, u_colors[i], pow(n, 1.5));
  }
  gl_FragColor = vec4(color, 1.);
}`;

/** One triangle covering the canvas (clip space -1..1), with uv 0..1 across the canvas. */
const VERTEX = 'attribute vec2 a; varying vec2 uv; void main() { uv = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }';

/**
 * A WebGL context on the canvas, ready to run FRAGMENT, with its uniforms' locations. Null without WebGL, or if the
 * shader doesn't build: the same shader runs everywhere, so that's a driver problem (or a bug), and it's logged.
 */
function setUp(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl');
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  const shaders = [gl.createShader(gl.VERTEX_SHADER), gl.createShader(gl.FRAGMENT_SHADER)];
  [VERTEX, FRAGMENT].forEach((source, i) => {
    const s = shaders[i];
    if (!s) return; // context lost: linking fails below, without a log
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(program, s);
  });
  gl.bindAttribLocation(program, 0, 'a');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    if (!gl.isContextLost())
      console.error('aura shader:', ...shaders.map((s) => s && gl.getShaderInfoLog(s)), gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  return { gl, colors: at('u_colors'), floors: at('u_floors'), count: at('u_count'), time: at('u_time') };
}

/**
 * Paints the aura into a canvas with WebGL. Without WebGL (or once its context is lost) it paints nothing, and what's
 * behind the canvas shows: the player bar puts the ground color there.
 */
export class Aura {
  readonly canvas: HTMLCanvasElement;
  private readonly gpu: ReturnType<typeof setUp>;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.gpu = setUp(canvas);
  }

  setSwatches(swatches: readonly Swatch[]): void {
    if (!this.gpu) return;
    const { gl, ...at } = this.gpu;
    const { colors, floors, count } = auraLayers(swatches);
    gl.uniform3fv(at.colors, colors);
    gl.uniform1fv(at.floors, floors);
    gl.uniform1f(at.count, count);
  }

  /** Paints the aura as it is `time` seconds into its motion. */
  draw(time: number): void {
    if (!this.gpu) return;
    const { gl, ...at } = this.gpu;
    gl.uniform1f(at.time, time);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Frees the GPU context now rather than at garbage collection (Chromium caps how many can be open). */
  dispose(): void {
    this.gpu?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
