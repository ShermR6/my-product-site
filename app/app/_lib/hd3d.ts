// The detailed aircraft: textured models with their own studio lighting, and
// the full-screen stage with light beams and a reflective floor. Only types
// listed in HD have one; fleet3d shows its simpler model until this arrives.
// Made by scripts/models/hd (see the README there).
// Model axes, in metres: nose +X, up +Y, right wing +Z.

import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { hasHd } from "./hdList";

type Lettering = (tail: string) => { tex: T.CanvasTexture; aspect: number };
export type HdModel = { group: T.Group; paint: T.Color; setTail: (t: string) => void; dispose: () => void };
type Assets = { meshes: { part: string; geo: T.BufferGeometry; at: T.Vector3; k: number }[]; tex: Record<string, T.Texture>; shared: Record<string, T.Material> };

const V = "2";
const READY = new Map<string, Assets | null>(); // null: could not be used
const LOADING = new Map<string, Promise<boolean>>();
const TEX = ["fuselage", "fuselage-n", "wing", "wing-n", "tail", "tail-n", "interior", "panel", "parts", "ao", "ground"];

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
  const images = new T.TextureLoader();
  // The textures are files of their own: the site's security policy does not
  // allow reading pictures packed inside the model file.
  const [buf, ...maps] = await Promise.all([
    fetch(`${dir}${id}.glb?v=${V}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }),
    ...TEX.map((n) => images.loadAsync(`${dir}${n}.webp?v=${V}`)),
  ]);
  const tex: Record<string, T.Texture> = {};
  maps.forEach((t, i) => {
    t.flipY = false;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 8;
    if (TEX[i] !== "ao" && TEX[i] !== "ground" && !TEX[i].endsWith("-n")) t.colorSpace = T.SRGBColorSpace;
    if (TEX[i] === "ao") t.channel = 1;
    tex[TEX[i]] = t;
  });
  const doc = await new GLTFLoader().parseAsync(buf, "");
  const meshes: Assets["meshes"] = [];
  doc.scene.updateMatrixWorld(true);
  doc.scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const at = new T.Vector3(), k = new T.Vector3();
    o.matrixWorld.decompose(at, new T.Quaternion(), k);
    o.geometry.userData.shared = true;
    meshes.push({ part: (o.material as T.Material).name.replace("G_", ""), geo: o.geometry, at, k: k.x });
  });
  if (!meshes.some((m) => m.part === "paintF")) throw new Error("not a detailed model");
  return { meshes, tex, shared: sharedMaterials(tex) };
}

const S = T.DoubleSide;
function sharedMaterials(t: Record<string, T.Texture>): Record<string, T.Material> {
  const ao = { aoMap: t.ao, aoMapIntensity: 1, side: S };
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
  return {
    glass,
    metal: new T.MeshStandardMaterial({ map: t.fuselage, roughness: 0.42, metalness: 0.25, ...ao }),
    tyre: new T.MeshStandardMaterial({ map: t.fuselage, roughness: 0.8, normalMap: t["fuselage-n"], normalScale: new T.Vector2(1, -1), ...ao }),
    interior: new T.MeshStandardMaterial({ map: t.interior, emissive: 0xfff1de, emissiveMap: t.interior, emissiveIntensity: 0.16, roughness: 0.85, ...ao }),
    panel: new T.MeshStandardMaterial({ map: t.panel, emissive: 0xfff1de, emissiveMap: t.panel, emissiveIntensity: 0.22, roughness: 0.6, ...ao }),
    parts: new T.MeshStandardMaterial({ map: t.parts, emissive: 0xfff1de, emissiveMap: t.parts, emissiveIntensity: 0.16, roughness: 0.6, ...ao }),
    dark: new T.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.6, ...ao }),
  };
}

/** Gloss paint: white, with the stripes and the registration drawn in the shader so they stay sharp at any size. */
function paintMaterial(kind: "F" | "W" | "T", a: Assets, m: Assets["meshes"][number], paint: T.Color, reg: { box: { value: T.Vector4 }; tex: { value: T.Texture | null } }) {
  const n = kind === "F" ? "fuselage" : kind === "W" ? "wing" : "tail";
  const mat = new T.MeshPhysicalMaterial({
    map: a.tex[n], normalMap: a.tex[`${n}-n`], normalScale: new T.Vector2(1.3, -1.3),
    aoMap: a.tex.ao, aoMapIntensity: 0.65, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.04, side: S,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint = { value: paint };
    sh.uniforms.uAt = { value: new T.Vector4(m.at.x, m.at.y, m.at.z, m.k) };
    sh.uniforms.uReg = reg.box;
    sh.uniforms.uRegTex = reg.tex;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uAt;\nvarying vec3 vAt;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position * uAt.w + uAt.xyz;\nvObjN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
uniform vec3 uPaint; uniform vec4 uReg; uniform sampler2D uRegTex;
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
diffuseColor.rgb = vec3(0.94, 0.95, 0.96) * smoothstep(0.02, 0.36, dot(diffuseColor.rgb, vec3(0.3333)));
{
  float X = -vAt.x, Y = vAt.y;
  float side = smoothstep(0.25, 0.4, abs(normalize(vObjN).z));
  vec3 deep = uPaint * 0.28;
  ${kind === "F" ? `
  if (abs(vAt.z) < 0.62) {
    float c = -0.33 - 0.017 * (X - 0.4) * (X - 0.4);
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, side * stripe(X, Y, c, 0.055, -1.45, 2.3, 0.9, 1.2));
    diffuseColor.rgb = mix(diffuseColor.rgb, deep, side * stripe(X, Y, c - 0.088, 0.018, -1.2, 2.15, 0.7, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, side * stripe(X, Y, c - 0.13, 0.010, -1.0, 2.0, 0.6, 0.9));
  }
  if (X < -1.725 && length(vec2(Y + 0.05, vAt.z)) < 0.13) diffuseColor.rgb = uPaint; // spinner
  if (uReg.w > 0.0 && abs(vAt.z) < 0.6 && side > 0.0) {
    float s = (vAt.x - uReg.x) / (uReg.y - uReg.x), v = (Y - uReg.z) / uReg.w + 0.5;
    if (s > 0.0 && s < 1.0 && v > 0.0 && v < 1.0) {
      float ink = texture2D(uRegTex, vec2(vAt.z > 0.0 ? s : 1.0 - s, v)).a;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.015, 0.022), ink);
    }
  }
  // A band along each wheel cover.
  if (Y < -0.95) diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, side * stripe(X, Y, abs(vAt.z) < 0.5 ? -1.13 : -1.08, 0.028, abs(vAt.z) < 0.5 ? -1.42 : 0.18, abs(vAt.z) < 0.5 ? -0.6 : 1.09, 0.3, 0.45));` : kind === "W" ? `
  // Wing tips, cut at an angle.
  float tip = abs(vAt.z) - 5.12 - (X - 0.5) * 0.16;
  float ta = max(fwidth(tip), 0.0008);
  diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, smoothstep(-ta, ta, tip));
  diffuseColor.rgb = mix(diffuseColor.rgb, deep, 1.0 - smoothstep(0.02 - ta, 0.02 + ta, abs(tip + 0.07)));` : `
  if (X > 4.0 && Y > -0.3) {
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, side * stripe(X, Y, 0.16, 0.085, 4.25, 99.0, 0.7, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, deep, side * stripe(X, Y, 0.03, 0.022, 4.15, 99.0, 0.7, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, uPaint, side * stripe(X, Y, -0.025, 0.012, 4.1, 99.0, 0.7, 1.0));
  }`}
}`);
  };
  mat.customProgramCacheKey = () => `fp-hd-paint-${kind}`;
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
    let mat = m.part === "beacon" ? beacon : a.shared[m.part];
    if (m.part.startsWith("paint")) { mat = paintMaterial(m.part.slice(5) as "F" | "W" | "T", a, m, paint, reg); own.push(mat); }
    const o = new T.Mesh(m.geo, mat ?? a.shared.metal);
    o.position.copy(m.at);
    o.scale.setScalar(m.k);
    if (m.part === "glass") o.renderOrder = 2; else o.castShadow = o.receiveShadow = true;
    group.add(o);
  }
  const setTail = (t: string) => {
    reg.tex.value?.dispose();
    reg.tex.value = null;
    reg.box.value.set(0, 0, 0, 0);
    if (!t.trim()) return;
    const { tex, aspect } = letters(t);
    tex.anisotropy = 8;
    const h = Math.min(0.33, 1.25 / aspect);
    reg.tex.value = tex;
    reg.box.value.set(-2.98 - (h * aspect) / 2, -2.98 + (h * aspect) / 2, -0.33, h);
  };
  setTail(tail);
  return { group, paint, setTail, dispose: () => { reg.tex.value?.dispose(); own.forEach((m) => m.dispose()); } };
}

// ----- lighting -----

/** A dark studio with long softboxes: what the paint and glass reflect. */
export function studio(r: T.WebGLRenderer): T.WebGLRenderTarget {
  const s = new T.Scene();
  s.background = new T.Color(0x07080a);
  const box = (w: number, h: number, p: [number, number, number], k: number, c = 0xffffff) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: S }));
    m.position.set(...p);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  box(14, 2.2, [0, 7, 1], 11);                    // overhead strip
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
  const key = new T.DirectionalLight(0xfff8f0, shadows ? 1.35 : 1.3);
  key.position.set(-4, 6, 6);
  const rim = new T.DirectionalLight(0xe2ebfa, shadows ? 1.5 : 1.2);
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
  s.add(key, rim, new T.HemisphereLight(0xffffff, 0xb4b8c0, shadows ? 0.6 : 1.3));
}

// ----- the full-screen stage -----

const FLOOR = -1.35;
const MID = -1.9; // the turntable's centre, along the fuselage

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
    c += min(textureLod(tDiffuse, uv + vec2(cos(a), sin(a) * 1.5) * d, lod).rgb, vec3(4.0));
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
  // Fades into the backdrop (0x050608), so there is no horizon line.
  gl_FragColor.rgb = mix(gl_FragColor.rgb + vec3(5.0, 6.0, 8.0) / 255.0, vec3(5.0, 6.0, 8.0) / 255.0, far);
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
function lights(on: T.Group) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!, f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  ([[0, 1], [0.05, 0.9], [0.14, 0.28], [0.4, 0.06], [1, 0]] as const).forEach(([at, a]) => f.addColorStop(at, `rgba(255,255,255,${a})`));
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c);
  const glow = (color: number, size: number, x: number, y: number, z: number) => {
    const m = new T.SpriteMaterial({ map: tex, color, blending: T.AdditiveBlending, depthWrite: false, transparent: true });
    const o = new T.Sprite(m);
    o.position.set(x, y, z);
    o.scale.setScalar(size);
    o.renderOrder = 3;
    on.add(o);
    return m;
  };
  const all = [
    glow(0xff2a1c, 0.55, -0.1, 0.53, -5.72), glow(0x1cff6a, 0.55, -0.1, 0.53, 5.72), glow(0xffffff, 0.4, -6.16, 0.97, 0),
  ];
  const beacon = glow(0xff2014, 1.0, -5.5, 1.12, 0);
  const land = [glow(0xfff0d8, 1.5, 0.16, 0.5, -2.92), glow(0xfff0d8, 1.2, 0.16, 0.5, -2.81)];
  return {
    /** Landing lights only shine forwards; the beacon flashes about once a second. */
    update(yaw: number, ms: number) {
      const ahead = Math.max(0, -Math.sin(yaw));
      for (const m of land) m.opacity = 0.9 * ahead ** 3;
      const t = (ms % 1300) / 1300;
      beacon.opacity = ms ? 0.15 + 0.85 * Math.exp(-(((t - 0.3) / 0.09) ** 2)) : 0.5;
    },
    dispose() { tex.dispose(); [...all, beacon, ...land].forEach((m) => m.dispose()); },
  };
}

export type StageHandle = { dispose: () => void };

/** The aircraft on a dark stage, filling this canvas. Drag to turn it, scroll or pinch to zoom. */
export function mountStage(canvas: HTMLCanvasElement, o: { id: string; color: string; tail: string; letters: Lettering }): StageHandle | null {
  const model = hdModel(o.id, o.color, o.tail, o.letters);
  if (!model) return null;
  let r: T.WebGLRenderer;
  try { r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }); } catch { model.dispose(); return null; }
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.toneMapping = T.NeutralToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = true;
  r.shadowMap.type = T.PCFShadowMap;
  const s = new T.Scene();
  s.background = new T.Color(0x050608);
  const env = studio(r);
  s.environment = env.texture;
  s.environmentIntensity = 0.7;
  studioLights(s, true);
  const table = new T.Group();
  model.group.position.x = -MID;
  table.add(model.group);
  s.add(table);
  const pools = [new T.Vector3(-3.4, FLOOR, -1.6), new T.Vector3(0.4, FLOOR, -2.2), new T.Vector3(4.2, FLOOR, -1.4)];
  const turned = { value: 0 };
  s.add(polishedFloor(pools, small ? 768 : 1280, READY.get(o.id)!.tex.ground, turned));
  const lamps = lights(model.group);
  [[-6.5, -5.5], [0.2, -7], [7.5, -5]].forEach(([x, z], i) => {
    // Long enough that the lamps stay above the top of a tall phone screen.
    const lamp = new T.Vector3(x, 7.5, z).sub(pools[i]).multiplyScalar(canvas.clientHeight > canvas.clientWidth ? 2.6 : 1.1).add(pools[i]);
    s.add(beam(lamp, pools[i], 1.5));
  });

  const cam = new T.PerspectiveCamera(30, 1, 0.1, 80);
  let yaw = 3.8, lift = 0.085, zoom = 1;
  const turnBy = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.0016;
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
  let gap = 0, raf = 0;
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
    if (!touch.size) yaw += turnBy;
    if (!place()) return;
    table.rotation.y = turned.value = yaw;
    lamps.update(yaw, turnBy ? performance.now() : 0);
    r.render(s, cam);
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
      model.dispose();
      env.dispose();
      r.dispose();
    },
  };
}
