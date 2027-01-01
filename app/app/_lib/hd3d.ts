// The detailed aircraft: textured models with their own studio lighting, and
// the full-screen stage with light beams and a reflective floor. Only types
// listed in HD have one; fleet3d shows its simpler model until this arrives.
// Made by scripts/models/hd (see the README there).
// Every model is drawn the same size (11.32 across its longer side), standing
// at FLOOR and centred on MID. Axes: nose +X, up +Y, right wing +Z.

import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { camera3d } from "./camera3d";
import { hasHd, hdVersion } from "./hdList";

type Lettering = (tail: string) => { tex: T.CanvasTexture; aspect: number };
export type HdModel = { group: T.Group; paint: T.Color; setTail: (t: string) => void; dispose: () => void };
type Vec3 = [number, number, number];
/** A stripe: from `front` to `aft` along X, centred on height `y`, `h` half as thick. */
type Band = { front: number; aft: number; y: number; h: number; z0: number; z1: number };
/**
 * The paint scheme seen from the side: filled shapes, later ones on top, as SVG
 * paths in (distance behind x = 0, height). Painted within `zmax` of the
 * centreline, and on the wheel covers, which are everything below `wheels`.
 * Behind `aft`, and further out than `wing`, only upright surfaces take it, so
 * the tailplane and the wing roots stay white.
 */
type Livery = { shapes: ["main" | "deep" | "grey" | "white", string][]; zmax: number; aft: number; wing?: number; wheels?: number };
/** Where the paint and lights go on one aircraft; see scripts/models/hd/README.md. */
type Spec = {
  tex: { n: string; normal: boolean }[];
  paint: {
    levels?: [number, number];
    livery?: Livery;
    /** `ink` white when it sits on a coloured band; `slant` leans the letters forward. */
    reg?: { x: number; y: number; h: number; w: number; zmax: number; ink?: "white"; slant?: number };
    spinner?: { x: number; y: number; z: number; r: number }[];
    tips?: { z: number };
    bands?: Band[];
  };
  lights: { left?: Vec3; right?: Vec3; tail?: Vec3; beacon?: Vec3; landing?: Vec3[] };
};
type Assets = { id: string; spec: Spec; meshes: { part: string; geo: T.BufferGeometry; at: T.Vector3; k: number }[]; tex: Record<string, T.Texture>; livery: T.Texture | null; shared: Map<string, T.Material> };

const READY = new Map<string, Assets | null>(); // null: could not be used
const LOADING = new Map<string, Promise<boolean>>();

export const hdReady = (id?: string) => !!id && READY.get(id) != null;

/** Fetch a detailed model once. Resolves true when it is ready to draw. */
export function loadHd(id?: string): Promise<boolean> {
  if (!hasHd(id) || !id) return Promise.resolve(false);
  if (READY.has(id)) return Promise.resolve(READY.get(id) != null);
  let p = LOADING.get(id);
  if (!p) {
    p = fetchAssets(`/models/hd/${id}/`, id)
      .then((a) => { READY.set(id, a); return true; })
      .catch(() => { READY.set(id, null); return false; }) // keep the simpler model
      .finally(() => { LOADING.delete(id); });
    LOADING.set(id, p);
  }
  return p;
}

async function fetchAssets(dir: string, id: string): Promise<Assets> {
  const v = `?v=${hdVersion(id)}`;
  const get = (f: string) => fetch(dir + f + v).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r; });
  const [spec, buf] = await Promise.all([
    get("spec.json").then((r) => r.json() as Promise<Spec>),
    get(`${id}.glb`).then((r) => r.arrayBuffer()),
  ]);
  // The textures are files of their own: the site's security policy does not
  // allow reading pictures packed inside the model file.
  const names = ["ao", "ground", ...spec.tex.flatMap((t) => (t.normal ? [t.n, `${t.n}-n`] : [t.n]))];
  const images = new T.TextureLoader();
  const maps = await Promise.all(names.map((n) => images.loadAsync(`${dir}${encodeURIComponent(n)}.webp${v}`)));
  const tex: Record<string, T.Texture> = {};
  maps.forEach((t, i) => {
    t.flipY = false;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    if (spec.tex.some((x) => x.n === names[i])) t.colorSpace = T.SRGBColorSpace;
    if (i === 0) t.channel = 1;
    tex[names[i]] = t;
  });
  const doc = await new GLTFLoader().parseAsync(buf, "");
  const meshes: Assets["meshes"] = [];
  doc.scene.updateMatrixWorld(true);
  doc.scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const at = new T.Vector3(), k = new T.Vector3();
    o.matrixWorld.decompose(at, new T.Quaternion(), k);
    o.geometry.userData.shared = true;
    meshes.push({ part: (o.material as T.Material).name, geo: o.geometry, at, k: k.x });
  });
  if (!meshes.some((m) => m.part.startsWith("paint"))) throw new Error("not a detailed model");
  return { id, spec, meshes, tex, livery: liveryTexture(spec.paint.livery), shared: new Map() };
}

// The part of the side view the paint scheme covers, and its size in pixels.
const LIV = { x: -2.7, y: -1.4, w: 9.6, h: 3.4, px: 2048, py: 725 };
/** Draw the scheme as a mask: red is the aircraft's colour, green its dark shade, blue grey. */
function liveryTexture(l?: Livery): T.Texture | null {
  if (!l) return null;
  const c = document.createElement("canvas"), k = LIV.px / LIV.w;
  c.width = LIV.px;
  c.height = LIV.py;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, c.width, c.height);
  g.setTransform(k, 0, 0, -k, -LIV.x * k, c.height + LIV.y * k);
  for (const [ink, d] of l.shapes) {
    g.fillStyle = { main: "#f00", deep: "#0f0", grey: "#00f", white: "#000" }[ink];
    g.fill(new Path2D(d));
  }
  const t = new T.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const S = T.DoubleSide;
/**
 * The material for a part that looks the same on every aircraft of a type. The
 * part's name says what it is: role~texture, or role~~colour without a texture.
 */
function partMaterial(a: Assets, part: string): T.Material {
  let m = a.shared.get(part);
  if (m) return m;
  const [role, name, rgb] = part.split("~");
  const map = (name && a.tex[name]) || null;
  const color = map ? 0xffffff : rgb ? parseInt(rgb, 16) : 0x808080;
  const ao = { aoMap: a.tex.ao, aoMapIntensity: 1, side: S };
  const bump = name && a.tex[`${name}-n`] ? { normalMap: a.tex[`${name}-n`], normalScale: new T.Vector2(1, -1) } : {};
  if (role === "glass") m = glassMaterial();
  else if (role === "dark") m = new T.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6, ...ao });
  else if (role === "tyre") m = new T.MeshStandardMaterial({ map, color: map ? 0xffffff : 0x141414, roughness: 0.8, ...bump, ...ao });
  // The cabin is lit a little from within.
  else if (role === "interior") m = new T.MeshStandardMaterial({ map, color, emissive: map ? 0xfff1de : color, emissiveMap: map, emissiveIntensity: 0.26, roughness: 0.8, ...ao });
  else m = new T.MeshStandardMaterial({ map, color, roughness: 0.42, metalness: 0.25, ...ao });
  a.shared.set(part, m);
  return m;
}

function glassMaterial(): T.Material {
  const glass = new T.MeshPhysicalMaterial({ color: 0x0b1216, roughness: 0.03, metalness: 0, transparent: true, opacity: 1, depthWrite: false, side: S });
  // Clear when looked through, mirror-like at a shallow angle, and never
  // hiding the highlight itself.
  glass.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", [
      "float fres = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), 3.0);",
      "diffuseColor.a = clamp(0.14 + 0.5 * fres + max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), 0.0, 0.96);",
      "#include <opaque_fragment>",
    ].join("\n"));
  };
  glass.customProgramCacheKey = () => "fp-hd-glass";
  return glass;
}

/** The shader lines that paint one aircraft, from its settings. X runs backwards from the nose, as the scheme does. */
function paintCode({ levels, livery: l, reg, spinner, tips, bands }: Spec["paint"]): string {
  const f = (n: number) => { const t = String(Number(n.toFixed(5))); return /[.e]/.test(t) ? t : `${t}.0`; };
  const put = (color: string, amount: string) => `coat = mix(coat, ${color}, ${amount});`;
  const out = [`vec3 coat = vec3(0.94, 0.95, 0.96); float lines = smoothstep(${f(levels?.[0] ?? 0.02)}, ${f(levels?.[1] ?? 0.36)}, dot(diffuseColor.rgb, vec3(0.3333)));`];
  if (l) out.push(
    `if (abs(vAt.z) < ${f(l.zmax)}${l.wheels ? ` || Y < ${f(l.wheels)}` : ""}) {`,
    `  vec2 q = vec2((X - ${f(LIV.x)}) / ${f(LIV.w)}, (Y - ${f(LIV.y)}) / ${f(LIV.h)});`,
    `  vec2 dq = fwidth(q) * vec2(${f(LIV.px)}, ${f(LIV.py)});`,
    "  // Closer than the mask's own pixels, tighten its edges so they stay crisp.",
    "  vec3 k = clamp((texture2D(uLivery, q).rgb - 0.5) / clamp(max(dq.x, dq.y), 0.05, 1.0) + 0.5, 0.0, 1.0);",
    `  if (X > ${f(l.aft)}${l.wing ? ` || (abs(vAt.z) > ${f(l.wing)} && Y > -0.9)` : ""}) k *= side;`,
    `  ${put("uPaint", "k.r")} ${put("deep", "k.g")} ${put("vec3(0.25, 0.27, 0.30)", "k.b")}`,
    "}",
  );
  if (tips) out.push(`{ float tip = abs(vAt.z) - ${f(tips.z)}, ta = max(fwidth(tip), 0.0008); ${put("uPaint", "smoothstep(-ta, ta, tip)")} }`);
  for (const b of bands ?? []) {
    const len = b.front - b.aft;
    out.push(`if (abs(vAt.z) > ${f(b.z0)} && abs(vAt.z) < ${f(b.z1)}) ${put("uPaint", `side * stripe(X, Y, ${f(b.y)}, ${f(b.h)}, ${f(-b.front)}, ${f(-b.aft)}, ${f(len * 0.35)}, ${f(len * 0.5)})`)}`);
  }
  for (const c of spinner ?? []) out.push(`if (X < ${f(-c.x)} && length(vec2(Y - ${f(c.y)}, abs(vAt.z) - ${f(Math.abs(c.z))})) < ${f(c.r)}) coat = uPaint;`.replaceAll("- -", "+ "));
  out.push("diffuseColor.rgb = coat * lines;");
  if (reg) out.push(
    `if (uReg.w > 0.0 && abs(vAt.z) < ${f(reg.zmax)} && side > 0.0) {`,
    `  float v = (Y - uReg.z) / uReg.w + 0.5, s = (vAt.x - uReg.x - ${f(reg.slant ?? 0)} * (vAt.z > 0.0 ? 1.0 : -1.0) * (Y - uReg.z)) / (uReg.y - uReg.x);`,
    "  if (s > 0.0 && s < 1.0 && v > 0.0 && v < 1.0) {",
    "    float ink = texture2D(uRegTex, vec2(vAt.z > 0.0 ? s : 1.0 - s, v)).a;",
    `    diffuseColor.rgb = mix(diffuseColor.rgb, ${reg.ink === "white" ? "vec3(0.94, 0.95, 0.96)" : "vec3(0.012, 0.015, 0.022)"}, ink);`,
    "  }", "}",
  );
  return out.join("\n").replaceAll("- -", "+ ");
}

/** Gloss paint: white, with the stripes and the registration drawn in the shader so they stay sharp at any size. */
function paintMaterial(a: Assets, m: Assets["meshes"][number], paint: T.Color, reg: { box: { value: T.Vector4 }; tex: { value: T.Texture | null } }) {
  const n = m.part.split("~")[1];
  const code = paintCode(a.spec.paint);
  const mat = new T.MeshPhysicalMaterial({
    map: a.tex[n] ?? null, normalMap: a.tex[`${n}-n`] ?? null, normalScale: new T.Vector2(1.3, -1.3),
    aoMap: a.tex.ao, aoMapIntensity: 0.65, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04, side: S,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint = { value: paint };
    sh.uniforms.uAt = { value: new T.Vector4(m.at.x, m.at.y, m.at.z, m.k) };
    sh.uniforms.uReg = reg.box;
    sh.uniforms.uRegTex = reg.tex;
    sh.uniforms.uLivery = { value: a.livery };
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uAt;\nvarying vec3 vAt;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position * uAt.w + uAt.xyz;\nvObjN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform vec3 uPaint; uniform vec4 uReg; uniform sampler2D uRegTex; uniform sampler2D uLivery;
varying vec3 vAt; varying vec3 vObjN;
// A stripe centred on c, h half as thick, tapering to a point at both ends.
float stripe(float x, float y, float c, float h, float x0, float x1, float t0, float t1) {
  float a = clamp((x - x0) / t0, 0.0, 1.0), b = clamp((x1 - x) / t1, 0.0, 1.0);
  float w = h * a * (2.0 - a) * b * (2.0 - b);
  float aa = max(fwidth(y), 0.0008);
  return w <= 0.0 ? 0.0 : 1.0 - smoothstep(w - aa, w + aa, abs(y - c));
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
// The source textures carry grey shading of their own. Keep only their dark
// lines (doors, panels) and make everything else clean white paint.
{
  float X = -vAt.x, Y = vAt.y;
  float side = smoothstep(0.25, 0.4, abs(normalize(vObjN).z));
  vec3 deep = uPaint * 0.28;
${code}
}`);
  };
  mat.customProgramCacheKey = () => `fp-hd-paint-${a.id}`;
  return mat;
}

/** One aircraft in its colour with its registration. Null until the files have loaded. */
export function hdModel(id: string, hex: string, tail: string, letters: Lettering): HdModel | null {
  const a = READY.get(id);
  if (!a) return null;
  const paint = new T.Color(hex);
  const reg = { box: { value: new T.Vector4(0, 0, 0, 0) }, tex: { value: null as T.Texture | null } };
  const group = new T.Group(), own: T.Material[] = [];
  const beacon = new T.MeshStandardMaterial({ color: 0x5a0000, emissive: 0xff1408, emissiveIntensity: 2.2 });
  own.push(beacon);
  for (const m of a.meshes) {
    let mat: T.Material;
    if (m.part === "beacon") mat = beacon;
    else if (m.part.startsWith("paint")) { mat = paintMaterial(a, m, paint, reg); own.push(mat); }
    else mat = partMaterial(a, m.part);
    const o = new T.Mesh(m.geo, mat);
    o.position.copy(m.at);
    o.scale.setScalar(m.k);
    if (m.part === "glass") o.renderOrder = 2; else o.castShadow = o.receiveShadow = true;
    group.add(o);
  }
  const setTail = (t: string) => {
    reg.tex.value?.dispose();
    reg.tex.value = null;
    reg.box.value.set(0, 0, 0, 0);
    const at = a.spec.paint.reg;
    if (!at || !t.trim()) return;
    const { tex, aspect } = letters(t);
    tex.anisotropy = 8;
    const h = Math.min(at.h, at.w / aspect);
    reg.tex.value = tex;
    reg.box.value.set(at.x - (h * aspect) / 2, at.x + (h * aspect) / 2, at.y, h);
  };
  setTail(tail);
  return { group, paint, setTail, dispose: () => { reg.tex.value?.dispose(); own.forEach((m) => m.dispose()); } };
}

// ----- lighting -----

/** A dark studio with long softboxes: what the paint and glass reflect. `top` is the strength of the one overhead. */
export function studio(r: T.WebGLRenderer, top = 11): T.WebGLRenderTarget {
  const s = new T.Scene();
  s.background = new T.Color(0x07080a);
  const box = (w: number, h: number, p: [number, number, number], k: number, c = 0xffffff) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: S }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  box(14, 2.2, [0, 7, 1], top);                   // overhead strip
  box(7, 1.6, [-5, 2.6, 7], 7, 0xfff6ea);         // key, front left
  box(3, 5, [8, 2.5, 4], 3.5);                    // fill, front right
  box(12, 1.3, [0, 3, -8], 9, 0xe0eaff);          // cool rim behind
  box(2, 5, [-9, 2, -2], 5, 0xe4edff);            // side rim
  box(16, 3, [0, -5, 5], 0.35);                   // a little light off the floor
  const pm = new T.PMREMGenerator(r);
  const out = pm.fromScene(s, 0.012);
  pm.dispose();
  s.traverse((o) => { if (o instanceof T.Mesh) { o.geometry.dispose(); (o.material as T.Material).dispose(); } });
  return out;
}

export function studioLights(s: T.Scene, shadows = false) {
  const key = new T.DirectionalLight(0xfff8f0, shadows ? 1.2 : 1.3);
  key.position.set(-4, 6, 6);
  const rim = new T.DirectionalLight(0xe2ebfa, shadows ? 0.55 : 1.2);
  rim.position.set(3, 5, -7);
  if (shadows) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -7;
    key.shadow.camera.right = key.shadow.camera.top = 7;
    key.shadow.camera.far = 24;
    key.position.multiplyScalar(1.2);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 5;
  }
  // Even light from all round, so white paint stays white on the shaded side.
  s.add(key, rim, new T.HemisphereLight(shadows ? 0x8a8f98 : 0xffffff, 0xb4b8c0, shadows ? 0.6 : 1.3));
}

// ----- the full-screen stage -----

const FLOOR = -1.37;
const MID = -1.975; // the turntable's centre, along the fuselage

/** A shaft of light: brightest at the lamp, soft at its edges. */
function beam(from: T.Vector3, to: T.Vector3, r: number): T.Mesh {
  const len = from.distanceTo(to);
  const g = new T.CylinderGeometry(0.12, r, len, 64, 1, true);
  const m = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.FrontSide,
    vertexShader: "varying vec3 vN; varying vec3 vP; varying float vT; void main(){ vT = uv.y; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position,1.0); vP = p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: `varying vec3 vN; varying vec3 vP; varying float vT;
void main(){
  float e = clamp(abs(dot(normalize(vN), normalize(-vP))), 0.0, 1.0), t = clamp(vT, 0.0, 1.0);
  float a = pow(e, 2.4) * (0.05 + 0.5 * pow(t, 2.2)) * smoothstep(0.0, 0.25, t);
  gl_FragColor = vec4(vec3(0.84, 0.91, 1.0) * a * 0.85, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const o = new T.Mesh(g, m);
  o.position.copy(from).lerp(to, 0.5);
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), from.clone().sub(to).normalize());
  o.renderOrder = 1;
  return o;
}

/** Polished dark floor: a mirror image that blurs away from the wheels, with pools of light. */
function polishedFloor(pools: T.Vector3[], px: number, ground: T.Texture, yaw: { value: number }): Reflector {
  const f = new Reflector(new T.PlaneGeometry(60, 60), {
    textureWidth: px, textureHeight: px, multisample: 4, clipBias: 0.002,
    shader: {
      name: "FpFloor",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uPools: { value: pools }, uPx: { value: px }, uGround: { value: ground }, uYaw: yaw },
      vertexShader: "uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; void main(){ vUv = textureMatrix * vec4(position,1.0); vW = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uPx; uniform float uYaw; uniform sampler2D uGround; uniform vec3 uPools[${pools.length}]; varying vec4 vUv; varying vec3 vW;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
void main(){
  vec2 uv = vUv.xy / vUv.w;
  vec3 eye = normalize(cameraPosition - vW);
  float out1 = max(0.0, dot(vW.xz, normalize(cameraPosition.xz)));
  float worn = noise(vW.xz * 1.1) * 0.6 + noise(vW.xz * 3.7) * 0.4;
  float r = mix(0.0015, 0.016, smoothstep(0.5, 5.5, out1)) * (0.75 + 0.6 * worn);
  float lod = log2(max(r * uPx * 0.55, 1.0)); // read a smaller copy as the blur widens, so it stays smooth
  float turn = hash(gl_FragCoord.xy) * 6.2831;
  vec3 c = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    float a = turn + float(i) * 2.39996, d = r * sqrt((float(i) + 0.5) / 24.0);
    c += min(textureLod(tDiffuse, uv + vec2(cos(a), sin(a) * 1.5) * d, lod).rgb, vec3(0.9));
  }
  c /= 24.0;
  float fres = 0.20 + 0.60 * pow(1.0 - max(eye.y, 0.0), 3.0);
  vec3 col = c * fres * (0.8 + 0.35 * worn);
  for (int i = 0; i < ${pools.length}; i++) {
    float d = length(vW.xz - uPools[i].xz);
    col += vec3(0.88, 0.94, 1.0) * 0.022 * (1.0 - smoothstep(0.6, 1.5, d)) * (0.7 + 0.5 * worn);
  }
  // The light under the aircraft, less the shadow it leaves (baked from above, so it turns with the aircraft).
  float cy = cos(uYaw), sy = sin(uYaw);
  vec2 on = vec2(cy * vW.x - sy * vW.z, sy * vW.x + cy * vW.z);
  vec2 gu = vec2(0.5 - on.x / 16.0, 0.5 - on.y / 16.0);
  float sh = texture2D(uGround, gu).r;
  sh = mix(1.0, sh * sh * sh, step(abs(gu.x - 0.5), 0.49) * step(abs(gu.y - 0.5), 0.49));
  col += vec3(0.90, 0.95, 1.0) * 0.050 * exp(-dot(vW.xz, vW.xz) / 22.0) * sh * (0.55 + 0.75 * worn);
  float far = smoothstep(6.0, 22.0, length(vW.xz));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Fades into the backdrop, which camera3d adds, so there is no horizon line.
  gl_FragColor.rgb *= 1.0 - far;
}`,
    },
  });
  const mirror = f.getRenderTarget().texture;
  mirror.generateMipmaps = true;
  mirror.minFilter = T.LinearMipmapLinearFilter;
  f.rotation.x = -Math.PI / 2;
  f.position.y = FLOOR;
  return f;
}

/** The aircraft's own lights: red and green wing tips, white tail, flashing beacon, landing lights. */
function lights(on: T.Group, at: Spec["lights"]) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!, f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  ([[0, 1], [0.04, 0.85], [0.09, 0.3], [0.18, 0.1], [0.35, 0.035], [0.6, 0.01], [1, 0]] as const).forEach(([at, a]) => f.addColorStop(at, `rgba(255,255,255,${a})`));
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c);
  const glow = (color: number, size: number, p?: Vec3) => {
    if (!p) return [];
    const m = new T.SpriteMaterial({ map: tex, color: new T.Color(color).multiplyScalar(2.5), blending: T.AdditiveBlending, depthWrite: false, transparent: true });
    const o = new T.Sprite(m);
    o.position.set(...p);
    o.scale.setScalar(size);
    o.renderOrder = 3;
    on.add(o);
    return [m];
  };
  const all = [
    ...glow(0xff2a1c, 0.38, at.left), ...glow(0x1cff6a, 0.38, at.right), ...glow(0xffffff, 0.34, at.tail),
  ];
  const beacon = glow(0xff2014, 0.62, at.beacon);
  const land = (at.landing ?? []).flatMap((p) => glow(0xfff0d8, 1.35, p));
  return {
    /** Landing lights only shine forwards; the beacon flashes about once a second. */
    update(yaw: number, ms: number) {
      const ahead = Math.max(0, -Math.sin(yaw));
      for (const m of land) m.opacity = 0.9 * ahead ** 3;
      const t = (ms % 1300) / 1300;
      for (const m of beacon) m.opacity = ms ? 0.15 + 0.85 * Math.exp(-(((t - 0.3) / 0.09) ** 2)) : 0.5;
    },
    dispose() { tex.dispose(); [...all, ...beacon, ...land].forEach((m) => m.dispose()); },
  };
}

/** A fixed angle instead of the slow turn: for checking a model, and for stills. */
export type StageView = { yaw: number; lift?: number; zoom?: number; shift?: number };
export type StageHandle = { dispose: () => void };

/** The aircraft on a dark stage, filling this canvas. Drag to turn it, scroll or pinch to zoom. */
export function mountStage(canvas: HTMLCanvasElement, o: { id: string; color: string; tail: string; letters: Lettering; view?: StageView }): StageHandle | null {
  const model = hdModel(o.id, o.color, o.tail, o.letters);
  if (!model) return null;
  let r: T.WebGLRenderer;
  try { r = new T.WebGLRenderer({ canvas, powerPreference: "high-performance" }); } catch { model.dispose(); return null; }
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFShadowMap;
  const s = new T.Scene();
  s.background = new T.Color(0x000000);
  const shoot = camera3d(r, !small, new T.Vector3(5, 6, 8).divideScalar(255));
  const env = studio(r, 4.5); // softer than on the cards, so wings seen from above keep their shading
  s.environment = env.texture;
  s.environmentIntensity = 0.7;
  studioLights(s, true);
  const table = new T.Group();
  model.group.position.x = -MID;
  table.add(model.group);
  table.position.x = o.view?.shift ?? 0;
  s.add(table);
  const pools = [new T.Vector3(-3.4, FLOOR, -1.6), new T.Vector3(0.4, FLOOR, -2.2), new T.Vector3(4.2, FLOOR, -1.4)];
  const turned = { value: 0 };
  s.add(polishedFloor(pools, small ? 768 : 1280, READY.get(o.id)!.tex.ground, turned));
  const lamps = lights(model.group, READY.get(o.id)!.spec.lights);
  [[-6.5, -5.5], [0.2, -7], [7.5, -5]].forEach(([x, z], i) => {
    // Long enough that the lamps stay above the top of a tall phone screen.
    const lamp = new T.Vector3(x, 7.5, z).sub(pools[i]).multiplyScalar(canvas.clientHeight > canvas.clientWidth ? 2.6 : 1.1).add(pools[i]);
    s.add(beam(lamp, pools[i], 1.5));
  });

  const cam = new T.PerspectiveCamera(30, 1, 0.1, 80);
  let yaw = o.view?.yaw ?? 3.8, lift = o.view?.lift ?? 0.085, zoom = o.view?.zoom ?? 1;
  // Radians a second (a turn every 30 seconds), so a fast screen doesn't spin it faster.
  const turnBy = o.view || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : (Math.PI * 2) / 30;
  const place = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w < 2 || h < 2) return false;
    const size = r.getSize(new T.Vector2());
    if (size.x !== w || size.y !== h) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    const d = 15.6 * Math.max(1, 1.6 / cam.aspect) * zoom;
    cam.position.set(0, Math.sin(lift) * d - 0.1, Math.cos(lift) * d);
    cam.lookAt(0, -0.1, 0);
    return true;
  };
  const touch = new Map<number, { x: number; y: number }>();
  let gap = 0, raf = 0, last = performance.now(), drawn = 0, slow = 0;
  const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const setZoom = (z: number) => { zoom = Math.min(1.3, Math.max(0.32, z)); };
  const down = (e: PointerEvent) => { touch.set(e.pointerId, { x: e.clientX, y: e.clientY }); canvas.setPointerCapture(e.pointerId); if (touch.size === 2) gap = spread(); };
  const move = (e: PointerEvent) => {
    const was = touch.get(e.pointerId);
    if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touch.size === 2) { const g = spread(); if (gap > 0) setZoom((zoom * gap) / Math.max(g, 1)); gap = g; return; }
    yaw += dx * 0.007;
    lift = Math.min(0.75, Math.max(0.0, lift + dy * 0.004));
  };
  const up = (e: PointerEvent) => { touch.delete(e.pointerId); };
  const wheel = (e: WheelEvent) => { e.preventDefault(); setZoom(zoom * Math.exp(e.deltaY * 0.001)); };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = performance.now(), dt = Math.min(now - last, 100) / 1000;
    last = now;
    if (!touch.size) yaw += turnBy * dt;
    if (!place()) return;
    table.rotation.y = turned.value = yaw;
    lamps.update(yaw, turnBy ? now : 0);
    shoot.render(s, cam, cam.position.length() - 0.8);
    // Under about 40 frames a second: first drop the costly effects, then some sharpness.
    if (!o.view && document.hasFocus()) {
      slow += dt > 0.026 ? 1 : 0;
      if (++drawn === 45) {
        if (slow > 25 && !shoot.lighter()) r.setPixelRatio(Math.min(r.getPixelRatio(), 1.25));
        drawn = slow = 0;
      }
    }
  };
  frame();
  return {
    dispose() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      s.traverse((x) => {
        if (x instanceof Reflector) x.dispose();
        if (x instanceof T.Mesh && !x.geometry.userData.shared) { x.geometry.dispose(); (x.material as T.Material).dispose(); }
      });
      lamps.dispose();
      shoot.dispose();
      model.dispose();
      env.dispose();
      r.dispose();
    },
  };
}
