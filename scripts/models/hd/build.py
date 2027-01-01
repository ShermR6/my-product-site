"""Blender side of make.py: joins an aircraft's parts, bakes soft shadows, exports the mesh.
Run by make.py; not on its own. Coordinates while loading: x aft, y right, z up (as in FlightGear)."""
import bpy, sys, os, re, math, json, time
import numpy as np
from mathutils import Matrix, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import ac, refine
cfgp, src, work = sys.argv[sys.argv.index("--") + 1:][:3]
cfg = json.load(open(cfgp, encoding="utf8")); root = os.path.join(src, cfg["root"])
SPAN, CX, FLOOR = 11.32, 1.975, -1.37       # every aircraft is drawn at this size, in this place
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
objs = []
for i, p in enumerate(cfg["parts"]):
    L = ac.load(os.path.join(root, p["ac"]), skip=p.get("hide"), only=p.get("only"), prefix=p.get("prefix", ""))
    r = [math.radians(a) for a in p.get("rot", [0, 0, 0])]
    M = Matrix.Translation(p.get("at", [0, 0, 0])) @ Euler(r).to_matrix().to_4x4() @ Matrix.Scale(p.get("scale", 1), 4)
    for o in L: o.data.transform(M); o["ac"] = p["ac"]
    objs += L
T = Matrix.Rotation(math.radians(cfg.get("turn", 0)), 4, "Z")
for o in objs: o.data.transform(T)
def bounds(L):
    P = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in L if len(o.data.vertices)]); return P.min(0), P.max(0)
# roles: first rule whose pattern is found in "object|material|texture|file" wins
def role(o, m):
    s = f'{o.name}|{m["mname"]}|{m["tex"]}|{o["ac"]}'
    for pat, r in cfg["roles"]:
        if re.search(pat, s): return r
    return "metal" if m["tex"] else "dark"
for o in list(objs):
    rs = [role(o, m) for m in o.data.materials]
    if all(r == "hide" for r in rs): objs.remove(o); bpy.data.objects.remove(o)
lo, hi = bounds(objs); k = SPAN / max(hi[1] - lo[1], hi[0] - lo[0])
N = Matrix.Translation((CX, 0, FLOOR)) @ Matrix.Scale(k, 4) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, 0, -lo[2]))
rep, tot = [], {}
for o in objs:
    o.data.transform(N); me = o.data; lo, hi = bounds([o]); used = set()
    for i, m in enumerate(list(me.materials)):
        r = role(o, m); tex = os.path.splitext(os.path.basename(m["tex"]))[0] if m["tex"] else ""
        rgb = "".join("%02x" % round(255 * min(1, max(0, c))) for c in m["rgb"]); nm = r if r in ("glass", "dark", "beacon") else f"{r}~{tex}" if tex else f"{r}~~{rgb}"
        x = bpy.data.materials.get(nm) or bpy.data.materials.new(nm); x.use_nodes = True; me.materials[i] = x
        n = sum(len(p.vertices) - 2 for p in me.polygons if p.material_index == i); tot[nm] = tot.get(nm, 0) + n; used.add(nm)
    tri = sum(len(p.vertices) - 2 for p in me.polygons)
    for pat, ratio in cfg.get("thin", []):
        if re.search(pat, o.name): d = o.modifiers.new("d", "DECIMATE"); d.ratio = ratio; break
    # printed in the app's axes: x forward, y up, z right
    rep.append(f"{o.name:34} tris {tri:6}  x {-hi[0]:6.2f}..{-lo[0]:6.2f}  y {lo[2]:6.2f}..{hi[2]:6.2f}  z {lo[1]:6.2f}..{hi[1]:6.2f}  {' '.join(sorted(used))}  [{o['ac']}]")
open(os.path.join(work, "parts.txt"), "w", encoding="utf8").write(f"scale {k:.4f} (stage units per source unit)\n" + "\n".join(rep) + "\n\nTRIANGLES\n" + "\n".join(f"{n:7} {m}" for m, n in sorted(tot.items(), key=lambda t: -t[1])))
def join(L, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in L: o.select_set(True)
    bpy.context.view_layer.objects.active = L[0]; bpy.ops.object.convert(target="MESH")
    if len(L) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = name; return o
isglass = lambda o: any(m.name == "glass" for m in o.data.materials)
# Round off what is seen from outside. "sharp" in the settings lists parts to leave as they are.
was = now = 0
for o in objs:
    kinds = {m.name.split("~")[0] for m in o.data.materials}
    if o.modifiers or not kinds & {"paint", "glass", "tyre", "metal"} or (cfg.get("sharp") and re.search(cfg["sharp"], o.name)): continue
    a, b = refine.smooth(o); was += a; now += b
print("SMOOTHED", was, "->", now)
if cfg.get("seal", 0.01):
    dm = bpy.data.materials.get("dark") or bpy.data.materials.new("dark"); dm.use_nodes = True; objs += refine.seals([o for o in objs if isglass(o)], cfg.get("seal", 0.01), dm)
G = [o for o in objs if isglass(o)]; S = join([o for o in objs if not isglass(o)], "solid"); G = join(G, "glass") if G else None
S.data.uv_layers.new(name="ao"); S.data.uv_layers.active = S.data.uv_layers["ao"]
bpy.ops.object.select_all(action="DESELECT"); S.select_set(True); bpy.context.view_layer.objects.active = S
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.0015, area_weight=.3); bpy.ops.object.mode_set(mode="OBJECT")
def target(mats, name, px):
    im = bpy.data.images.new(name, px, px); im.colorspace_settings.name = "Non-Color"
    for m in mats: n = m.node_tree.nodes.new("ShaderNodeTexImage"); n.image = im; m.node_tree.nodes.active = n
    return im
def save(im): im.filepath_raw = os.path.join(work, im.name + ".png"); im.file_format = "PNG"; im.save()
im = target(S.data.materials, "ao", 2048)
if G: G.hide_render = True
sc.render.engine = "CYCLES"; pr = bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type = "OPTIX"; pr.get_devices()
for d in pr.devices: d.use = d.type == "OPTIX"
sc.cycles.device = "GPU"; sc.cycles.samples = 128; sc.world = bpy.data.worlds.new("w"); sc.world.light_settings.distance = 2.5
def bake():
    bpy.ops.object.bake(type="AO", margin=4, uv_layer="ao"); p = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32); im.pixels.foreach_get(p); return p
def flip(): bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode="OBJECT")
# Some parts are modelled inside out, so bake both faces and keep the lighter.
p = bake(); flip(); p = np.maximum(p, bake()); flip(); im.pixels.foreach_set(p); im.update(); save(im)
# The shadow on the floor: a 16 m square centred on the aircraft
bpy.ops.mesh.primitive_plane_add(size=16, location=(CX, 0, FLOOR)); gp = bpy.context.object; gm = bpy.data.materials.new("gr"); gm.use_nodes = True; gp.data.materials.append(gm)
gi = target([gm], "ground", 512); bpy.ops.object.select_all(action="DESELECT"); gp.select_set(True); bpy.context.view_layer.objects.active = gp
sc.world.light_settings.distance = 5; sc.cycles.samples = 512; bpy.ops.object.bake(type="AO", margin=2); save(gi); bpy.data.objects.remove(gp)
for m in S.data.materials:
    for n in [n for n in m.node_tree.nodes if n.type == "TEX_IMAGE"]: m.node_tree.nodes.remove(n)
S.data.uv_layers["uv"].active_render = True
for o in (S, G):
    if o: o.data.transform(Matrix.Rotation(math.pi, 4, "Z"))   # nose to +X
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=os.path.join(work, "raw.glb"), export_format="GLB", export_materials="EXPORT", export_image_format="NONE", export_texcoords=True, export_normals=True, export_yup=True, use_selection=True)
print("BUILT", sum(tot.values()), "triangles")
