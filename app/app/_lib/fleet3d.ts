// The 3D aircraft. Types we have a real model for load it from /models (see
// scripts/models); everything else, and every aircraft until its file arrives,
// uses one of eight shapes built from code. Cards share
// one WebGL renderer that copies onto ordinary 2D canvases, so a screen full of
// aircraft uses a single WebGL context; the Live Map draws the same models
// straight into its own canvas (see MapGL).
//
// Load this with import() from a client component: it pulls in three.js.
// Model axes: nose +X, up +Y, right wing +Z.

import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Family } from "./paint";
import { hdModel, hdReady, loadHd, studio as hdStudio, studioLights } from "./hd3d";

const PI = Math.PI;
const TAU = PI * 2;
type Mat = T.Material;
type Pt = [number, number]; // [position along the fuselage, radius]
type Rotor = { o: T.Object3D; ax: "x" | "y" | "z"; v: number };

const std = (color: T.ColorRepresentation, o: T.MeshStandardMaterialParameters = {}) =>
  new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, side: T.DoubleSide, ...o });

/**
 * The aircraft's colour. In the cards' studio (`studio`) it has a clear coat
 * that picks up the studio's reflections; elsewhere (the Live Map) it keeps
 * the plain finish, since without a studio the clear coat only greys it.
 */
function paintFor(hex: string, studio: boolean) {
  return studio ? gloss(hex) : std(hex, { roughness: 0.42 });
}

/** Painted metal under a clear coat: a sharp gloss on top of the colour. */
const gloss = (color: T.ColorRepresentation, o: T.MeshPhysicalMaterialParameters = {}) =>
  new T.MeshPhysicalMaterial({
    color, roughness: 0.38, metalness: 0.08, clearcoat: 1, clearcoatRoughness: 0.12, side: T.DoubleSide, ...o,
  });

let MAT: { body: Mat; bodyGloss: Mat; dark: Mat; glass: Mat; blade: Mat; disc: Mat; rotor: Mat } | null = null;
function mats() {
  return (MAT ??= {
    body: std(0xededed),
    bodyGloss: gloss(0xededed),
    dark: std(0x1c1c1c, { roughness: 0.7 }),
    // Dark, mirror-like glass: it shows the studio's reflections.
    glass: std(0x0a0f16, { roughness: 0.06, metalness: 0.9 }),
    blade: std(0x2a2a2a, { transparent: true, opacity: 0.55 }),
    rotor: std(0x5c5c5c, { roughness: 0.6 }),
    disc: new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, side: T.DoubleSide, depthWrite: false }),
  });
}

function lathe(profile: Pt[], phiStart = 0, phiLen = TAU, k = 1) {
  const pts = profile.map(([x, r]) => new T.Vector2(Math.max(r * k, 0.0001), x));
  const g = new T.LatheGeometry(pts, 30, phiStart, phiLen);
  g.rotateZ(-PI / 2);
  return g;
}

function planform(span: number, root: number, tip: number, sweep: number, t: number) {
  const s = new T.Shape();
  s.moveTo(0, 0); s.lineTo(-sweep, span); s.lineTo(-sweep - tip, span); s.lineTo(-root, 0); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelThickness: t * 0.4, bevelSize: t * 0.5, bevelSegments: 2, steps: 1 });
  g.translate(0, 0, -t / 2);
  return g;
}

type WingSpec = { x: number; y: number; span: number; root: number; tip: number; sweep?: number; dih?: number; t?: number };
function wings(o: WingSpec, mat: Mat) {
  const geo = planform(o.span / 2, o.root, o.tip, o.sweep ?? 0, o.t ?? 0.026);
  geo.rotateX(PI / 2);
  const g = new T.Group();
  const r = new T.Mesh(geo, mat);
  const l = new T.Group();
  const lm = new T.Mesh(geo, mat);
  r.rotation.x = lm.rotation.x = -(o.dih ?? 0);
  l.scale.z = -1;
  l.add(lm);
  g.add(r, l);
  g.position.set(o.x, o.y, 0);
  return g;
}

type FinSpec = { x: number; y: number; h: number; root: number; tip: number; sweep?: number; t?: number };
function fin(o: FinSpec, mat: Mat) {
  const m = new T.Mesh(planform(o.h, o.root, o.tip, o.sweep ?? 0, o.t ?? 0.02), mat);
  m.position.set(o.x, o.y, 0);
  return m;
}

type V3 = [number, number, number];
function strut(a: V3, b: V3, r: number, mat: Mat, rEnd = r) {
  const A = new T.Vector3(...a);
  const B = new T.Vector3(...b);
  const d = B.clone().sub(A);
  const m = new T.Mesh(new T.CylinderGeometry(rEnd, r, d.length(), 10), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}

function wheel(x: number, y: number, z: number, r: number) {
  const g = new T.CylinderGeometry(r, r, r * 0.7, 14);
  g.rotateX(PI / 2);
  const m = new T.Mesh(g, mats().dark);
  m.position.set(x, y, z);
  return m;
}

function prop(r: number, pairs: number) {
  const M = mats();
  const g = new T.Group();
  const spinner = new T.Mesh(new T.ConeGeometry(r * 0.17, r * 0.42, 16), M.dark);
  spinner.rotation.z = -PI / 2;
  spinner.position.x = r * 0.2;
  g.add(spinner);
  const rot = new T.Group();
  for (let i = 0; i < pairs; i++) {
    const b = new T.Mesh(new T.BoxGeometry(0.012, r * 2, r * 0.13), M.blade);
    b.rotation.x = (i * PI) / pairs;
    rot.add(b);
  }
  const disc = new T.Mesh(new T.CircleGeometry(r, 40), M.disc);
  disc.rotation.y = PI / 2;
  rot.add(disc);
  rot.position.x = r * 0.08;
  g.add(rot);
  return { g, rot };
}

export type Model = {
  pivot: T.Group; tilt: T.Group; accent: T.MeshStandardMaterial; rotors: Rotor[];
  /** Repaints the registration on the fuselage (real models on cards only). */
  setTail?: (tail: string) => void;
  /** True for a model loaded from a file. */
  real?: boolean;
  /** True for the detailed version, which has its own lighting. */
  hd?: boolean;
  /** Materials made for this one model, to free with it. */
  own?: Mat[];
  /** Anything else to free with it (the registration's texture). */
  cleanup?: () => void;
};

/** solid = paint the whole aircraft (on the map); otherwise white with painted tail, nose and stripe. */
export function buildModel(fam: Family, hex: string, solid: boolean, studio = false): Model {
  const M = mats();
  const g = new T.Group();
  const rotors: Rotor[] = [];
  const A = paintFor(hex, studio);
  const B: Mat = solid ? A : studio ? M.bodyGloss : M.body;
  const D = M.dark;
  const G = M.glass;

  const shell = (p: Pt[], ps: number, pl: number, mat: Mat, k: number, sy = 1, sz = 1) => {
    const m = new T.Mesh(lathe(p, ps, pl, k), mat);
    m.scale.set(1, sy, sz);
    g.add(m);
  };
  const fus = (p: Pt[], sy?: number, sz?: number) => shell(p, 0, TAU, B, 1, sy, sz);
  const wrap = (p: Pt[], mat: Mat, sy?: number, sz?: number) => shell(p, 0, TAU, mat, 1.014, sy, sz);
  /** Glass over the top of the fuselage; margin trims it in from the sides. */
  const top = (p: Pt[], margin: number, sy?: number, sz?: number) => shell(p, PI + margin, PI - 2 * margin, G, 1.014, sy, sz);
  /** A stripe down both sides. off > 0 sits above the centre line. */
  const side = (p: Pt[], off: number, w: number, mat: Mat, sy?: number, sz?: number) => {
    shell(p, -off - w / 2, w, mat, 1.012, sy, sz);
    shell(p, PI + off - w / 2, w, mat, 1.012, sy, sz);
  };
  const addProp = (x: number, y: number, z: number, r: number, pairs: number) => {
    const p = prop(r, pairs);
    p.g.position.set(x, y, z);
    g.add(p.g);
    rotors.push({ o: p.rot, ax: "x", v: 0.5 });
  };
  const tail = (x: number, y: number, tTail = false) => {
    if (tTail) {
      g.add(fin({ x: x + 0.08, y: y + 0.04, h: 0.5, root: 0.44, tip: 0.26, sweep: 0.3 }, A));
      g.add(wings({ x: x - 0.19, y: y + 0.545, span: 0.9, root: 0.24, tip: 0.14, sweep: 0.08, t: 0.02 }, B));
    } else {
      g.add(wings({ x: x - 0.04, y, span: 0.88, root: 0.27, tip: 0.16, sweep: 0.07, t: 0.022 }, B));
      g.add(fin({ x: x + 0.02, y: y + 0.01, h: 0.42, root: 0.36, tip: 0.17, sweep: 0.2 }, A));
    }
  };
  const gear = (nx: number, mx: number, mz: number, y: number, from: number) => {
    g.add(wheel(nx, y, 0, 0.055), strut([nx - 0.02, -0.1, 0], [nx, y, 0], 0.012, B));
    for (const s of [1, -1]) g.add(wheel(mx, y, s * mz, 0.06), strut([mx + 0.05, from, s * mz * 0.55], [mx, y, s * mz], 0.014, B));
  };

  if (fam === "highwing") {
    const sy = 1.12, sz = 0.88;
    fus([[-1, 0.03], [-0.85, 0.06], [-0.5, 0.1], [-0.15, 0.19], [0.2, 0.2], [0.42, 0.18], [0.55, 0.15], [0.82, 0.13], [0.86, 0.1], [0.87, 0]], sy, sz);
    wrap([[0.56, 0.149], [0.82, 0.13], [0.86, 0.1], [0.872, 0]], A, sy, sz);
    top([[-0.12, 0.188], [0.2, 0.2], [0.42, 0.18], [0.5, 0.162]], -0.2, sy, sz);
    side([[-0.9, 0.05], [-0.85, 0.06], [-0.5, 0.1], [-0.15, 0.19], [0.2, 0.2], [0.42, 0.18], [0.55, 0.15]], -0.5, 0.18, A, sy, sz);
    g.add(wings({ x: 0.4, y: 0.235, span: 2.7, root: 0.4, tip: 0.3, sweep: 0.02, dih: 0.015, t: 0.035 }, B));
    for (const s of [1, -1]) g.add(strut([0.2, -0.16, s * 0.15], [0.22, 0.225, s * 0.62], 0.012, B));
    tail(-0.66, 0.04);
    addProp(0.875, 0, 0, 0.25, 1);
    gear(0.62, 0.02, 0.3, -0.37, -0.17);
  } else if (fam === "lowwing") {
    const sy = 1.05, sz = 0.9;
    fus([[-1, 0.03], [-0.8, 0.07], [-0.45, 0.12], [-0.1, 0.19], [0.2, 0.2], [0.45, 0.17], [0.8, 0.13], [0.86, 0.09], [0.872, 0]], sy, sz);
    wrap([[0.6, 0.153], [0.8, 0.13], [0.86, 0.09], [0.874, 0]], A, sy, sz);
    top([[-0.22, 0.166], [-0.1, 0.19], [0.2, 0.2], [0.4, 0.176], [0.47, 0.167]], 0.1, sy, sz);
    side([[-0.9, 0.05], [-0.8, 0.07], [-0.45, 0.12], [-0.22, 0.166]], 0, 0.2, A, sy, sz);
    g.add(wings({ x: 0.32, y: -0.13, span: 2.5, root: 0.46, tip: 0.27, sweep: 0.05, dih: 0.1, t: 0.035 }, B));
    tail(-0.66, 0.04);
    addProp(0.877, 0, 0, 0.25, 1);
    gear(0.6, 0.02, 0.42, -0.36, -0.1);
  } else if (fam === "twin" || fam === "tprop2") {
    const tp = fam === "tprop2";
    const sy = 1.05, sz = 0.92;
    fus([[-1, 0.03], [-0.8, 0.07], [-0.4, 0.14], [0, 0.2], [0.3, 0.2], [0.55, 0.16], [0.8, 0.09], [0.95, 0.03], [0.97, 0]], sy, sz);
    top([[-0.1, 0.185], [0, 0.2], [0.3, 0.2], [0.5, 0.168], [0.56, 0.157]], tp ? 0.3 : 0.15, sy, sz);
    if (tp) side([[-0.5, 0.125], [-0.4, 0.14], [-0.12, 0.182]], 0.3, 0.12, G, sy, sz);
    side([[-0.9, 0.05], [-0.8, 0.07], [-0.4, 0.14], [0, 0.2], [0.3, 0.2], [0.55, 0.16], [0.8, 0.09]], -0.3, 0.14, A, sy, sz);
    g.add(wings({ x: 0.3, y: -0.11, span: tp ? 2.5 : 2.6, root: 0.48, tip: 0.24, sweep: 0.05, dih: 0.1, t: 0.032 }, B));
    const nacelle: Pt[] = tp
      ? [[-0.5, 0.02], [-0.3, 0.07], [0.1, 0.09], [0.36, 0.075], [0.42, 0.04], [0.425, 0]]
      : [[-0.4, 0.02], [-0.25, 0.07], [0.1, 0.095], [0.3, 0.085], [0.34, 0.05], [0.345, 0]];
    for (const s of [1, -1]) {
      const n = new T.Mesh(lathe(nacelle), A);
      n.position.set(0.22, -0.06, s * 0.5);
      g.add(n);
      addProp(0.22 + (tp ? 0.425 : 0.345), -0.06, s * 0.5, 0.21, tp ? 2 : 1);
    }
    tail(-0.66, 0.04, tp);
  } else if (fam === "tprop") {
    const sy = 1.05, sz = 0.92;
    fus([[-1, 0.04], [-0.75, 0.09], [-0.4, 0.17], [0, 0.21], [0.35, 0.21], [0.55, 0.17], [0.8, 0.11], [0.93, 0.07], [0.95, 0]], sy, sz);
    wrap([[0.72, 0.129], [0.8, 0.11], [0.93, 0.07], [0.952, 0]], A, sy, sz);
    top([[0.2, 0.21], [0.35, 0.21], [0.5, 0.18], [0.56, 0.167]], 0.25, sy, sz);
    side([[-0.35, 0.175], [0, 0.21], [0.2, 0.21]], 0.35, 0.13, G, sy, sz);
    side([[-0.9, 0.06], [-0.75, 0.09], [-0.4, 0.17], [0, 0.21], [0.35, 0.21], [0.55, 0.17], [0.72, 0.129]], -0.25, 0.14, A, sy, sz);
    g.add(wings({ x: 0.24, y: -0.14, span: 2.26, root: 0.4, tip: 0.2, sweep: 0.04, dih: 0.1, t: 0.032 }, B));
    tail(-0.68, 0.04, true);
    addProp(0.955, 0, 0, 0.24, 2);
  } else if (fam === "jet") {
    fus([[-1, 0.03], [-0.8, 0.1], [-0.5, 0.17], [0, 0.19], [0.4, 0.19], [0.65, 0.15], [0.85, 0.08], [0.97, 0.02], [0.98, 0]], 1, 0.95);
    top([[0.5, 0.174], [0.65, 0.15], [0.76, 0.1115]], 0.5, 1, 0.95);
    side([[-0.3, 0.178], [0, 0.19], [0.4, 0.19]], 0.3, 0.1, G, 1, 0.95);
    side([[-0.8, 0.1], [-0.5, 0.17], [0, 0.19], [0.4, 0.19], [0.65, 0.15], [0.85, 0.08]], -0.15, 0.13, A, 1, 0.95);
    g.add(wings({ x: 0.2, y: -0.12, span: 2.1, root: 0.5, tip: 0.17, sweep: 0.32, dih: 0.07, t: 0.028 }, B));
    for (const s of [1, -1]) {
      const n = new T.Mesh(lathe([[-0.22, 0.04], [-0.12, 0.075], [0.12, 0.085], [0.2, 0.075]]), A);
      n.position.set(-0.5, 0.1, s * 0.3);
      const intake = new T.Mesh(new T.CircleGeometry(0.07, 24), D);
      intake.rotation.y = PI / 2;
      intake.position.set(-0.31, 0.1, s * 0.3);
      g.add(n, intake, strut([-0.5, 0.1, s * 0.14], [-0.5, 0.1, s * 0.26], 0.02, B));
    }
    g.add(fin({ x: -0.52, y: 0.12, h: 0.48, root: 0.5, tip: 0.28, sweep: 0.36 }, A));
    g.add(wings({ x: -0.84, y: 0.605, span: 0.86, root: 0.26, tip: 0.13, sweep: 0.14, t: 0.02 }, B));
  } else if (fam === "airliner") {
    fus([[-1, 0.02], [-0.85, 0.07], [-0.6, 0.115], [-0.3, 0.12], [0.7, 0.12], [0.85, 0.1], [0.95, 0.05], [0.985, 0.015], [0.99, 0]]);
    top([[0.82, 0.104], [0.85, 0.1], [0.91, 0.07]], 0.75);
    side([[-0.55, 0.116], [-0.3, 0.12], [0.7, 0.12], [0.78, 0.1093]], 0.3, 0.05, G);
    wrap([[-0.85, 0.07], [-0.6, 0.115], [-0.45, 0.1175]], A);
    g.add(wings({ x: 0.25, y: -0.07, span: 1.84, root: 0.5, tip: 0.1, sweep: 0.5, dih: 0.1, t: 0.03 }, B));
    for (const s of [1, -1]) {
      const n = new T.Mesh(lathe([[-0.16, 0.035], [-0.08, 0.06], [0.1, 0.068], [0.16, 0.06]]), A);
      n.position.set(0.1, -0.115, s * 0.33);
      const intake = new T.Mesh(new T.CircleGeometry(0.056, 24), D);
      intake.rotation.y = PI / 2;
      intake.position.set(0.25, -0.115, s * 0.33);
      g.add(n, intake);
    }
    g.add(wings({ x: -0.7, y: 0.03, span: 0.76, root: 0.25, tip: 0.09, sweep: 0.2, dih: 0.1, t: 0.02 }, B));
    g.add(fin({ x: -0.62, y: 0.09, h: 0.36, root: 0.38, tip: 0.12, sweep: 0.3 }, A));
  } else {
    // helicopter
    fus([[-0.4, 0.02], [-0.28, 0.13], [0, 0.24], [0.3, 0.25], [0.5, 0.2], [0.62, 0.1], [0.66, 0]], 1, 0.85);
    shell([[0.08, 0.2427], [0.3, 0.25], [0.5, 0.2], [0.62, 0.1], [0.655, 0.01]], PI - 0.5, PI + 1, G, 1.014, 1, 0.85);
    wrap([[-0.4, 0.02], [-0.28, 0.13], [0, 0.24]], A, 1, 0.85);
    g.add(strut([-0.3, 0.1, 0], [-1.2, 0.16, 0], 0.05, B, 0.022));
    g.add(fin({ x: -1.08, y: -0.04, h: 0.36, root: 0.2, tip: 0.1, sweep: 0.1 }, A));
    const tr = new T.Group();
    tr.add(new T.Mesh(new T.BoxGeometry(0.03, 0.36, 0.008), M.blade), new T.Mesh(new T.CircleGeometry(0.18, 24), M.disc));
    tr.position.set(-1.2, 0.16, 0.05);
    g.add(tr);
    rotors.push({ o: tr, ax: "z", v: 0.6 });
    g.add(strut([0.1, 0.24, 0], [0.1, 0.41, 0], 0.02, D));
    const mr = new T.Group();
    const md = new T.Mesh(new T.CircleGeometry(1, 48), M.disc);
    md.rotation.x = -PI / 2;
    // On map markers the rotor is painted too, or the helicopter is just a sliver from above.
    const blade = solid ? A : M.blade;
    const cross = new T.Mesh(new T.BoxGeometry(2, 0.012, 0.07), blade);
    cross.rotation.y = PI / 2;
    mr.add(new T.Mesh(new T.BoxGeometry(2, 0.012, 0.07), blade), md);
    if (solid) mr.add(cross);
    mr.position.set(0.1, 0.42, 0);
    g.add(mr);
    rotors.push({ o: mr, ax: "y", v: 0.33 });
    for (const s of [1, -1]) {
      g.add(
        strut([-0.35, -0.36, s * 0.22], [0.5, -0.36, s * 0.22], 0.014, D),
        strut([-0.1, -0.18, s * 0.12], [-0.1, -0.36, s * 0.22], 0.01, D),
        strut([0.3, -0.18, s * 0.12], [0.3, -0.36, s * 0.22], 0.01, D),
      );
    }
  }

  // Centre it and scale it so every type fills the same frame.
  const box = new T.Box3().setFromObject(g);
  const size = box.getSize(new T.Vector3());
  const c = box.getCenter(new T.Vector3());
  g.position.set(-c.x, -c.y, -c.z);
  const fit = new T.Group();
  fit.add(g);
  fit.scale.setScalar(2.2 / Math.max(size.x, size.z));
  const tilt = new T.Group();
  tilt.add(fit);
  const pivot = new T.Group();
  pivot.add(tilt);
  return { pivot, tilt, accent: A, rotors };
}

export function destroyModel(m: Model) {
  // Loaded models share their geometry between every aircraft of that type.
  m.pivot.traverse((o) => { if (o instanceof T.Mesh && !o.geometry.userData.shared) o.geometry.dispose(); });
  m.accent.dispose();
  m.own?.forEach((x) => x.dispose());
  m.cleanup?.();
}

// ----- real models -----

/** Which file to load: the id and version from modelOf() in paint.ts. */
export type ModelFile = { id: string; v: string };
type Part = { kind: "body" | "glass" | "trim" | "spin"; geo: T.BufferGeometry; at: V3; ax: "x" | "y" | "z" };
type Zones = { tailX: number; noseX: number; stripeY: number; stripeH: number; fuseZ: number };
/** Where the registration goes: a band on each side of the rear fuselage. */
type Reg = { xc: number; yc: number; h: number };
type Real = { parts: Part[]; zones: Zones; reg: Reg | null };

const REAL = new Map<string, Real | null>(); // null: the file could not be used
const LOADING = new Map<string, Promise<boolean>>();

type GltfDoc = {
  asset: { extras: Zones };
  nodes: { name: string; mesh: number; scale?: number[]; translation?: number[]; extras?: { axis?: string } }[];
  meshes: { primitives: { attributes: { POSITION: number; NORMAL: number }; indices: number }[] }[];
  accessors: { bufferView: number; componentType: number; count: number }[];
  bufferViews: { byteOffset: number }[];
};

/**
 * Smooth shading across gentle curves (cowling, wing roots) with hard edges
 * kept, worked out at full precision instead of the file's 8-bit normals,
 * which band and facet on curved panels. Where the result disagrees with the
 * file (a wing modelled as one thin surface, whose top and bottom would
 * average to nothing and shade dark) the file's own normal is kept.
 */
function smoothNormals(indexed: T.BufferGeometry): T.BufferGeometry {
  const creased = toCreasedNormals(indexed, (40 * PI) / 180);
  const flat = indexed.toNonIndexed();          // same vertex order as `creased`
  const n = creased.getAttribute("normal") as T.BufferAttribute;
  const o = flat.getAttribute("normal") as T.BufferAttribute;
  const a = new T.Vector3(), b = new T.Vector3();
  for (let i = 0; i < n.count; i++) {
    a.fromBufferAttribute(n, i);
    b.fromBufferAttribute(o, i).normalize();
    if (!(a.lengthSq() > 0.25) || a.normalize().dot(b) < 0.75) n.setXYZ(i, b.x, b.y, b.z);
  }
  n.needsUpdate = true;
  flat.dispose();
  return creased;
}

/** Read one of our own model files: 16-bit positions, 8-bit normals, one node per part. */
function parseReal(buf: ArrayBuffer): Real {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a model file");
  const jl = dv.getUint32(12, true);
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))) as GltfDoc;
  const bin = 20 + jl + 8;
  const parts: Part[] = [];
  for (const n of doc.nodes) {
    const pr = doc.meshes[n.mesh].primitives[0];
    const pa = doc.accessors[pr.attributes.POSITION];
    const ia = doc.accessors[pr.indices];
    const po = bin + doc.bufferViews[pa.bufferView].byteOffset;
    const no = bin + doc.bufferViews[doc.accessors[pr.attributes.NORMAL].bufferView].byteOffset;
    const io = bin + doc.bufferViews[ia.bufferView].byteOffset;
    const k = (n.scale?.[0] ?? 1) / 32767;
    const pos = new Float32Array(pa.count * 3);
    const nrm = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      for (let c = 0; c < 3; c++) {
        pos[i * 3 + c] = dv.getInt16(po + i * 8 + c * 2, true) * k;
        nrm[i * 3 + c] = dv.getInt8(no + i * 4 + c) / 127;
      }
    }
    const wide = ia.componentType === 5125;
    const raw = buf.slice(io, io + ia.count * (wide ? 4 : 2));
    const indexed = new T.BufferGeometry();
    indexed.setAttribute("position", new T.BufferAttribute(pos, 3));
    indexed.setAttribute("normal", new T.BufferAttribute(nrm, 3));
    indexed.setIndex(new T.BufferAttribute(wide ? new Uint32Array(raw) : new Uint16Array(raw), 1));
    const geo = smoothNormals(indexed);
    indexed.dispose();
    geo.userData.shared = true;
    const kind = n.name === "glass" || n.name === "trim" || n.name === "spin" ? n.name : "body";
    const ax = n.extras?.axis === "y" || n.extras?.axis === "z" ? n.extras.axis : "x";
    const t = n.translation ?? [0, 0, 0];
    parts.push({ kind, geo, at: [t[0], t[1], t[2]], ax });
  }
  const zones = doc.asset.extras;
  return { parts, zones, reg: registrationArea(parts, zones) };
}

/**
 * The band on the rear fuselage where a registration is painted: about a
 * fifth of the way from the tail to the nose, centred on the fuselage side
 * there and a third of its height. Null when the shape there is unclear.
 */
function registrationArea(parts: Part[], z: Zones): Reg | null {
  const len = z.noseX - z.tailX;
  if (!(len > 0)) return null;
  const xc = z.tailX + len * 0.22;
  const span = len * 0.12;
  let lo = Infinity, hi = -Infinity, wide = 0;
  for (const p of parts) {
    if (p.kind !== "body") continue;
    const a = p.geo.getAttribute("position");
    for (let i = 0; i < a.count; i++) {
      const x = a.getX(i) + p.at[0], y = a.getY(i) + p.at[1], zz = Math.abs(a.getZ(i) + p.at[2]);
      if (Math.abs(x - xc) > span || zz > z.fuseZ * 1.2) continue;
      wide = Math.max(wide, zz);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  }
  const tall = hi - lo;
  if (!(tall > 0.02) || wide < z.fuseZ * 0.25) return null;
  const h = Math.min(tall * 0.5, 0.095);
  // Just above the stripe when there is room, else the middle of the side.
  const above = z.stripeY + z.stripeH + h * 0.65;
  const yc = above + h / 2 < hi - tall * 0.12 ? above : (lo + hi) / 2;
  return { xc, yc, h };
}

/** The registration in dark block letters on a transparent canvas. */
export function registrationTexture(tail: string): { tex: T.CanvasTexture; aspect: number } {
  const text = tail.trim().toUpperCase().slice(0, 8);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = "700 150px Arial, Helvetica, sans-serif";
  ctx.font = font;
  const w = Math.max(64, Math.ceil(ctx.measureText(text || " ").width) + 24);
  c.width = w;
  c.height = 192;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, w / 2, 100);
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = 4;
  return { tex, aspect: w / 192 };
}

/** Fetch a model file once. Resolves true when it is ready to draw. */
export function loadReal(f: ModelFile): Promise<boolean> {
  if (REAL.has(f.id)) return Promise.resolve(REAL.get(f.id) != null);
  let p = LOADING.get(f.id);
  if (!p) {
    p = fetch(`/models/${f.id}.glb?v=${f.v}`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
      .then((b) => { REAL.set(f.id, parseReal(b)); return true; })
      .catch(() => { REAL.set(f.id, null); return false; }) // keep the built-in shape
      .finally(() => { LOADING.delete(f.id); });
    LOADING.set(f.id, p);
  }
  return p;
}

/**
 * White paintwork with the tail, nose and a stripe along the fuselage in the
 * aircraft's colour, and the registration in dark letters on both sides of
 * the rear fuselage (read the right way round on each side).
 */
function paintwork(paint: T.Color, z: Zones, reg: Reg | null, studio: boolean) {
  const m = studio ? gloss(0xededed) : std(0xededed);
  const u = {
    uReg: { value: new T.Vector4(0, 0, 0, 0) },   // x0, x1, yc, h; h = 0 hides it
    uRegTex: { value: null as T.Texture | null },
  };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uPaint = { value: paint };
    sh.uniforms.uZone = { value: new T.Vector4(z.tailX, z.noseX, z.stripeY, z.stripeH) };
    sh.uniforms.uHalf = { value: z.fuseZ };
    sh.uniforms.uReg = u.uReg;
    sh.uniforms.uRegTex = u.uRegTex;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;\nvarying vec3 vObjN;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;\nvObjN = normal;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec3 uPaint;\nuniform vec4 uZone;\nuniform float uHalf;\nuniform vec4 uReg;\nuniform sampler2D uRegTex;\nvarying vec3 vAt;\nvarying vec3 vObjN;",
      )
      .replace(
        "#include <color_fragment>",
        [
          "#include <color_fragment>",
          "if (vAt.x < uZone.x || vAt.x > uZone.y || (abs(vAt.y - uZone.z) < uZone.w && abs(vAt.z) < uHalf)) diffuseColor.rgb = uPaint;",
          // The registration: on side-facing fuselage skin inside its band.
          "if (uReg.w > 0.0 && vAt.x > uReg.x && vAt.x < uReg.y && abs(vAt.y - uReg.z) < uReg.w * 0.5",
          "    && abs(vAt.z) < uHalf * 1.25 && abs(normalize(vObjN).z) > 0.45) {",
          "  float s = (vAt.x - uReg.x) / (uReg.y - uReg.x);",
          "  vec2 st = vec2(vAt.z > 0.0 ? s : 1.0 - s, (vAt.y - uReg.z) / uReg.w + 0.5);",
          "  float ink = texture2D(uRegTex, st).a;",
          "  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), smoothstep(0.15, 0.6, ink));",
          "}",
        ].join("\n"),
      );
  };
  m.customProgramCacheKey = () => (studio ? "fp-paintwork-reg-gloss" : "fp-paintwork-reg");
  let tex: T.Texture | null = null;
  const setTail = (tail: string) => {
    tex?.dispose();
    tex = null;
    if (!reg || !tail.trim()) { u.uReg.value.set(0, 0, 0, 0); return; }
    const t = registrationTexture(tail);
    tex = t.tex;
    const half = (reg.h * t.aspect) / 2;
    u.uReg.value.set(reg.xc - half, reg.xc + half, reg.yc, reg.h);
    u.uRegTex.value = tex;
  };
  return { m, setTail, dispose: () => tex?.dispose() };
}

function realModel(real: Real, hex: string, solid: boolean, tail?: string, studio = false): Model {
  const M = mats();
  const A = paintFor(hex, studio);
  const own: Mat[] = [];
  let B: Mat = A;
  let setTail: ((t: string) => void) | undefined;
  let cleanup: (() => void) | undefined;
  if (!solid) {
    const pw = paintwork(A.color, real.zones, real.reg, studio);
    B = pw.m;
    own.push(B);
    setTail = pw.setTail;
    cleanup = pw.dispose;
    if (tail) setTail(tail);
  }
  const g = new T.Group();
  const rotors: Rotor[] = [];
  for (const p of real.parts) {
    // On map markers a helicopter's main rotor is painted too, like the built-in one.
    const mat = p.kind === "body" ? B : p.kind === "glass" ? M.glass : p.kind === "trim" ? M.dark : solid && p.ax === "y" ? A : M.rotor;
    const mesh = new T.Mesh(p.geo, mat);
    mesh.position.set(p.at[0], p.at[1], p.at[2]);
    g.add(mesh);
    if (p.kind === "spin") rotors.push({ o: mesh, ax: p.ax, v: p.ax === "y" ? 0.33 : p.ax === "z" ? 0.6 : 0.5 });
  }
  const tilt = new T.Group();
  tilt.add(g);
  const pivot = new T.Group();
  pivot.add(tilt);
  return { pivot, tilt, accent: A, rotors, real: true, own, setTail, cleanup };
}

/**
 * The real model when its file has loaded; otherwise the built-in shape for
 * the family. `studio`: drawn in the cards' studio, with glossy paint and the
 * registration on the fuselage.
 */
export function makeModel(
  fam: Family, file: ModelFile | null | undefined, hex: string, solid: boolean, tail?: string, studio = false,
): Model {
  const real = file ? REAL.get(file.id) : null;
  return real ? realModel(real, hex, solid, tail, studio) : buildModel(fam, hex, solid, studio);
}

/** The same three lights everywhere a model is shown. `k` scales them down
 *  where a studio environment already lights the model (the cards). */
export function lightScene(scene: T.Scene, k = 1) {
  const key = new T.DirectionalLight(0xffffff, 2.8 * Math.max(k, 0.75));
  key.position.set(3, 5, 4);
  const rim = new T.DirectionalLight(0xffffff, 1.1 * Math.max(k, 0.75));
  rim.position.set(-4, 2, -3);
  scene.add(new T.HemisphereLight(0xffffff, 0x202020, 2.6 * k), key, rim);
}

// ----- the shared renderer -----

const BW = 1400;
const BH = 900;
let R: T.WebGLRenderer | null = null;
let scene: T.Scene | null = null;
let hdScene: T.Scene | null = null; // the detailed models have their own lighting
let failed = false;

function renderer(): T.WebGLRenderer | null {
  if (R || failed) return R;
  try {
    R = new T.WebGLRenderer({ alpha: true, antialias: true });
    R.setPixelRatio(1);
    R.setSize(BW, BH, false);
    R.setClearColor(0x000000, 0);
    // Neutral tone mapping: white paint keeps its detail without the colour
    // being drained from the aircraft's paint (ACES turned gold to pastel).
    R.toneMapping = T.NeutralToneMapping;
    R.toneMappingExposure = 1.0;
    scene = new T.Scene();
    // A soft studio around the aircraft, for reflections in the paint and glass.
    const pm = new T.PMREMGenerator(R);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.6;
    pm.dispose();
    lightScene(scene, 0.6);
  } catch {
    failed = true; // no WebGL here; callers fall back to flat icons
    R = null;
  }
  return R;
}

/** The detailed model, a little larger in the frame than the others so its detail shows. */
function detailed(id: string, hex: string, tail: string): Model | null {
  const hd = hdModel(id, hex, tail, registrationTexture);
  if (!hd) return null;
  if (!hdScene && R) {
    hdScene = new T.Scene();
    hdScene.environment = hdStudio(R).texture;
    hdScene.environmentIntensity = 0.75;
    studioLights(hdScene);
  }
  const box = new T.Box3().setFromObject(hd.group);
  const size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
  hd.group.position.set(-c.x, -c.y, -c.z);
  const fit = new T.Group();
  fit.add(hd.group);
  fit.scale.setScalar(2.85 / Math.max(size.x, size.z));
  const tilt = new T.Group();
  tilt.add(fit);
  const pivot = new T.Group();
  pivot.add(tilt);
  const accent = new T.MeshStandardMaterial();
  accent.color = hd.paint; // setColor changes this colour, which the paint reads
  return { pivot, tilt, accent, rotors: [], real: true, hd: true, setTail: hd.setTail, cleanup: hd.dispose };
}

function draw(model: Model, cam: T.Camera, w: number, h: number, ctx: CanvasRenderingContext2D) {
  const in3d = model.hd ? hdScene : scene;
  if (!R || !in3d) return;
  in3d.add(model.pivot);
  R.setViewport(0, 0, w, h);
  R.setScissor(0, 0, w, h);
  R.setScissorTest(true);
  R.clear();
  R.render(in3d, cam);
  in3d.remove(model.pivot);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(R.domElement, 0, BH - h, w, h, 0, 0, w, h);
}

// ----- turning models on cards -----

export type ViewOptions = { family: Family; color: string; speed?: number; start?: number; model?: ModelFile | null; tail?: string };
export type ViewHandle = { setColor: (hex: string) => void; setTail: (tail: string) => void; dispose: () => void };

type View = {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; model: Model; cam: T.PerspectiveCamera;
  ang: number; /** Radians a second. */ speed: number; /** When it was last drawn, ms. */ last: number; drag: boolean; dirty: boolean; off: () => void;
  /** Whether the camera has been placed. A new camera starts at the origin,
   *  inside the model, and a view mounted on a canvas that already had its
   *  size never saw a size change to place it: a zoomed-in close-up or an
   *  empty card. */
  framed: boolean;
};
const views = new Set<View>();
let raf = 0;
/** One turn every 30 seconds. In radians a second, not per frame: on a 300 Hz screen per-frame steps spun five times too fast. */
const TURN = (Math.PI * 2) / 30;
/** About 30 frames a second is plenty for a slow turn; dragging gets every frame. */
const STEP_MS = 1000 / 31;
const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function frame(now: number) {
  raf = views.size ? requestAnimationFrame(frame) : 0;
  const calm = still();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  for (const v of views) {
    if (!v.drag && !v.dirty && (calm || now - v.last < STEP_MS)) continue;
    const c = v.canvas;
    if (!c.offsetParent) continue;
    const r = c.getBoundingClientRect();
    if (r.width < 2 || r.bottom < 0 || r.top > window.innerHeight) continue;
    const w = Math.min(Math.round(r.width * dpr), BW);
    const h = Math.min(Math.round(r.height * dpr), BH);
    if (!v.framed || c.width !== w || c.height !== h) {
      v.framed = true;
      c.width = w;
      c.height = h;
      v.cam.aspect = w / h;
      const d = 4.3 * Math.max(1, 1.75 / v.cam.aspect);
      v.cam.position.set(0, d * 0.28, d * 0.96);
      v.cam.lookAt(0, 0, 0);
      v.cam.updateProjectionMatrix();
    }
    // Time since this view was last drawn; capped so one coming back into sight doesn't jump.
    const dt = Math.min(Math.max(now - v.last, 0), 100) / 1000;
    v.last = now;
    if (!calm) {
      if (!v.drag) v.ang += v.speed * dt;
      for (const o of v.model.rotors) o.o.rotation[o.ax] += o.v * 60 * dt;
    }
    v.model.pivot.rotation.y = v.ang;
    draw(v.model, v.cam, w, h, v.ctx);
    v.dirty = false;
  }
}

/** Show a slowly turning model on this canvas. Returns null when WebGL isn't available. */
export function mount(canvas: HTMLCanvasElement, o: ViewOptions): ViewHandle | null {
  const ctx = canvas.getContext("2d");
  if (!ctx || !renderer()) return null;
  let color = o.color;
  let tail = o.tail ?? "";
  const make = () => {
    const m = (hdReady(o.model?.id) && detailed(o.model!.id, color, tail)) || makeModel(o.family, o.model, color, false, tail, true);
    m.tilt.rotation.z = 0.05;
    return m;
  };
  const v: View = {
    canvas, ctx, model: make(), cam: new T.PerspectiveCamera(24, 1, 0.1, 50),
    ang: o.start ?? -0.6, speed: o.speed ?? TURN, last: 0, drag: false, dirty: true, off: () => {}, framed: false,
  };
  let px = 0;
  const down = (e: PointerEvent) => { v.drag = true; px = e.clientX; canvas.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { if (v.drag) { v.ang += (e.clientX - px) * 0.012; px = e.clientX; } };
  const up = () => { v.drag = false; v.dirty = true; };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  v.off = () => {
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", up);
    canvas.removeEventListener("pointercancel", up);
  };
  views.add(v);
  if (!raf) raf = requestAnimationFrame(frame);
  // Start with the built-in shape and change to the real model when its file arrives.
  const swap = (ok: boolean) => {
    if (!ok || !views.has(v) || v.model.hd) return;
    const old = v.model;
    v.model = make();
    destroyModel(old);
    v.dirty = true;
  };
  if (o.model && !v.model.real) void loadReal(o.model).then(swap);
  // Then the detailed one, for the types that have it.
  if (o.model && !v.model.hd) void loadHd(o.model.id).then(swap);
  return {
    setColor(hex) { color = hex; v.model.accent.color.set(hex); v.dirty = true; },
    setTail(t) { tail = t; v.model.setTail?.(t); v.dirty = true; },
    dispose() { views.delete(v); v.off(); destroyModel(v.model); },
  };
}
