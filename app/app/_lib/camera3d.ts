// What a real camera adds to the full-screen stage: a soft glow round bright
// lights, darker creases where parts meet, and a little blur away from the
// point of focus. Phones and slow graphics chips get the glow only.

import * as T from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }";
const DEPTH = `uniform sampler2D tDepth; uniform vec2 uClip;
float dist(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).r; return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }`;

const pass = (fragmentShader: string, uniforms: Record<string, unknown>, blend = false) =>
  new T.ShaderMaterial({
    vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
    ...(blend ? { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor } : { blending: T.NoBlending }),
  });

/** Creases: how much of the space just off each surface is filled by something else. */
const AO = `varying vec2 vUv; ${DEPTH}
uniform vec2 uTan; uniform vec2 uPx;
vec3 at(vec2 uv){ float z = dist(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
void main(){
  float z = dist(vUv);
  if (z > 40.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = at(vUv);
  // The surface's direction, from whichever neighbours lie on the same surface.
  vec3 r = at(vUv + vec2(uPx.x, 0.0)) - p, l = p - at(vUv - vec2(uPx.x, 0.0)), u = at(vUv + vec2(0.0, uPx.y)) - p, d = p - at(vUv - vec2(0.0, uPx.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  vec2 g = mod(floor(gl_FragCoord.xy), 4.0);
  float turn = (g.x + g.y * 4.0) / 16.0 * 6.2831, sum = 0.0, R = 0.34;
  for (int i = 0; i < 14; i++) {
    float a = turn + float(i) * 2.39996, k = (float(i) + 0.5) / 14.0;
    vec3 v = at(vUv + vec2(cos(a), sin(a)) * k * R / (z * uTan) * 0.5) - p;
    float q = dot(v, v);
    sum += max(0.0, dot(v, n) - 0.012 - 0.0012 * z) / (q + 0.004) * max(0.0, 1.0 - q / (R * R)) * R;
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - sum * 0.17, 0.0, 1.0)), 1.0);
}`;

/** Halve a picture with a wide filter, so small lights do not flicker; the first time, keep only what is brighter than white. */
const DOWN = `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uFirst;
vec3 s(float x, float y){ vec3 c = texture2D(tMap, vUv + vec2(x, y) * uPx).rgb;
  if (uFirst > 0.5) { c = min(c, vec3(12.0)); float b = max(c.r, max(c.g, c.b)); c *= smoothstep(1.5, 3.5, b); }
  return c; }
void main(){
  vec3 c = s(0.0, 0.0) * 0.125 + (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125
    + (s(0.0, -2.0) + s(0.0, 2.0) + s(-2.0, 0.0) + s(2.0, 0.0)) * 0.0625 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125;
  gl_FragColor = vec4(c, 1.0);
}`;
const UP = `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx;
vec3 s(float x, float y){ return texture2D(tMap, vUv + vec2(x, y) * uPx).rgb; }
void main(){ gl_FragColor = vec4((s(-1.0,-1.0) + s(1.0,-1.0) + s(-1.0,1.0) + s(1.0,1.0) + 2.0 * (s(0.0,-1.0) + s(0.0,1.0) + s(-1.0,0.0) + s(1.0,0.0)) + 4.0 * s(0.0,0.0)) / 16.0, 1.0); }`;

/** Put it together: blur by distance from the focus, creases, glow, then the film response. */
const FINAL = `varying vec2 vUv; ${DEPTH}
uniform sampler2D tMap; uniform sampler2D tGlow; uniform sampler2D tAo; uniform vec2 uPx; uniform vec2 uAoPx; uniform float uFocus; uniform float uBlur; uniform float uFull; uniform vec3 uBack;
float coc(float z){ return uBlur * (smoothstep(1.5, 11.0, z - uFocus) + 0.8 * smoothstep(2.5, 9.0, uFocus - z)); }
float crease(vec2 uv){
  float z = dist(uv), s = 0.0, w = 0.0;
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 o = uv + (vec2(float(x), float(y)) - 1.5) * uAoPx; float k = max(0.001, 1.0 - abs(dist(o) - z) * 4.0);
    s += textureLod(tAo, o, 0.0).r * k; w += k;
  }
  return s / w;
}
vec3 film(vec3 c){ // Khronos neutral: keeps the paint's own colour
  float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o;
  float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
  float n = 1.0 - 0.0576 / (p + 0.24 - 0.76); c *= n / p;
  return mix(c, vec3(n), 1.0 - 1.0 / (0.15 * (p - n) + 1.0));
}
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec3 c = texture2D(tMap, vUv).rgb;
  if (uFull > 0.5) {
    c *= crease(vUv);
    float r = coc(dist(vUv));
    if (r > 0.6) {
      float w = 1.0, turn = rnd(gl_FragCoord.xy) * 6.2831;
      c /= 1.0 + max(c.r, max(c.g, c.b)); // so one very bright point does not speckle the blur
      for (int i = 0; i < 20; i++) {
        float a = turn + float(i) * 2.39996, d = r * sqrt((float(i) + 0.5) / 20.0);
        vec2 o = vUv + vec2(cos(a), sin(a)) * d * uPx;
        float b = coc(dist(o)), k = smoothstep(d - 0.5, d + 0.5, b) * step(0.6, b); // what is in focus does not smear over what is not
        vec3 t = textureLod(tMap, o, 0.0).rgb;
        c += t / (1.0 + max(t.r, max(t.g, t.b))) * k; w += k;
      }
      c /= w;
      c /= max(1.0 - max(c.r, max(c.g, c.b)), 0.02);
    }
  }
  c += texture2D(tGlow, vUv).rgb * 0.055;
  c = film(c);
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.45 * smoothstep(0.25, 0.85, length(v));
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  gl_FragColor = vec4(c + uBack, 1.0); // the backdrop's own faint blue
}`;

/** Smooth the stepped edges that very bright paint leaves against the dark (FXAA), with a trace of grain so dark gradients do not band. */
const EDGES = `varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx;
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 s(vec2 o){ return texture2D(tMap, vUv + o * uPx).rgb; }
void main(){
  vec3 m = s(vec2(0.0));
  float a = lum(s(vec2(-1.0, -1.0))), b = lum(s(vec2(1.0, -1.0))), c = lum(s(vec2(-1.0, 1.0))), d = lum(s(vec2(1.0, 1.0))), e = lum(m);
  float lo = min(e, min(min(a, b), min(c, d))), hi = max(e, max(max(a, b), max(c, d)));
  if (hi - lo > max(0.04, hi * 0.1)) {
    vec2 v = vec2(c + d - a - b, a + c - b - d);
    v = clamp(v / (min(abs(v.x), abs(v.y)) + max((a + b + c + d) * 0.03125, 0.0078)), -8.0, 8.0);
    vec3 p = 0.5 * (s(v * -0.1667) + s(v * 0.1667)), q = p * 0.5 + 0.25 * (s(v * -0.5) + s(v * 0.5));
    float l = lum(q);
    m = l < lo || l > hi ? p : q;
  }
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(m + (g - 0.5) / 200.0, 1.0);
}`;

export type Camera3D = { render: (s: T.Scene, cam: T.PerspectiveCamera, focus: number) => void; lighter: () => boolean; dispose: () => void };

/** Draws through these effects instead of straight to the screen. `full` adds creases and blur. */
export function camera3d(r: T.WebGLRenderer, full: boolean, back: T.Vector3): Camera3D {
  const hdr = r.extensions.has("EXT_color_buffer_float") || r.extensions.has("EXT_color_buffer_half_float");
  const type = hdr ? T.HalfFloatType : T.UnsignedByteType;
  const shot = new T.WebGLRenderTarget(4, 4, { type, samples: 4 });
  shot.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
  const aoT = new T.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const glow = Array.from({ length: 6 }, () => new T.WebGLRenderTarget(4, 4, { type, depthBuffer: false }));
  const clip = new T.Vector2(), px = new T.Vector2(), tan = new T.Vector2(), size = new T.Vector2();
  const ao = pass(AO, { tDepth: shot.depthTexture, uClip: clip, uTan: tan, uPx: px });
  const down = pass(DOWN, { tMap: null, uPx: new T.Vector2(), uFirst: 0 });
  const up = pass(UP, { tMap: null, uPx: new T.Vector2() }, true);
  const fin = pass(FINAL, { tMap: shot.texture, tGlow: glow[0].texture, tAo: aoT.texture, tDepth: shot.depthTexture, uClip: clip, uPx: px, uAoPx: new T.Vector2(), uFocus: 15, uBlur: 0, uFull: full ? 1 : 0, uBack: back });
  const flat = new T.WebGLRenderTarget(4, 4, { depthBuffer: false });
  const edge = pass(EDGES, { tMap: flat.texture, uPx: px });
  const quad = new FullScreenQuad();
  const draw = (m: T.ShaderMaterial, to: T.WebGLRenderTarget | null) => { quad.material = m; r.setRenderTarget(to); quad.render(r); };
  return {
    render(s, cam, focus) {
      r.getDrawingBufferSize(size);
      if (shot.width !== size.x || shot.height !== size.y) {
        shot.setSize(size.x, size.y);
        flat.setSize(size.x, size.y);
        aoT.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
        glow.forEach((g, i) => g.setSize(Math.max(2, size.x >> (i + 1)), Math.max(2, size.y >> (i + 1))));
        px.set(1 / size.x, 1 / size.y);
        fin.uniforms.uAoPx.value.set(1 / aoT.width, 1 / aoT.height);
      }
      clip.set(cam.near, cam.far);
      tan.y = Math.tan((cam.fov * Math.PI) / 360);
      tan.x = tan.y * cam.aspect;
      r.setRenderTarget(shot);
      r.render(s, cam);
      const auto = r.autoClear;
      r.autoClear = false;
      if (full) draw(ao, aoT);
      glow.forEach((g, i) => {
        const from = i ? glow[i - 1] : shot;
        down.uniforms.tMap.value = from.texture;
        down.uniforms.uPx.value.set(1 / from.width, 1 / from.height);
        down.uniforms.uFirst.value = i ? 0 : 1;
        draw(down, g);
      });
      for (let i = glow.length - 1; i > 0; i--) {
        up.uniforms.tMap.value = glow[i].texture;
        up.uniforms.uPx.value.set(1 / glow[i].width, 1 / glow[i].height);
        draw(up, glow[i - 1]);
      }
      fin.uniforms.uFocus.value = focus;
      fin.uniforms.uBlur.value = size.y * 0.0052;
      draw(fin, flat);
      draw(edge, null);
      r.autoClear = auto;
    },
    /** Too slow here: drop the costly parts. False when there is nothing left to drop. */
    lighter() {
      if (!full) return false;
      full = false;
      fin.uniforms.uFull.value = 0;
      return true;
    },
    dispose() {
      shot.depthTexture?.dispose();
      [shot, aoT, flat, ...glow].forEach((t) => t.dispose());
      [ao, down, up, fin, edge].forEach((m) => m.dispose());
      quad.dispose();
    },
  };
}
