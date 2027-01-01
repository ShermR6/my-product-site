import bpy,sys,os,re,glob,math,time
sys.path.insert(0,os.getcwd()); import ac
M="src/Models/"; bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene
HIDE=r"HotSpot|Hotspot|hotspots|Propeller\.Fast|^prop$|PropellerCowlPlugs|blocker|TieDown|BeaconOff|courtesy|^landinglight$|^taxilight$|_interior|glas_interior|^Blender|hinge$|ruddercable|OilCap|oilcomp|gloveboxlock|FuelCapPort$|fuelport|fuelcomp|ELT|carpethole"
INHIDE=r"HotSpot|^Blender|glass_panel|[bB]reaker|Switch|Led|[Mm]ike|accport|light-knob|Mount|Dome|bolts|Trim|FuelSel|Cabin|AltStatic|AirVent|Primer|windlocket|fuel|LeftBag|ParkingBrake|Speaker"
ext=ac.load(M+"c172-common.ac",skip=HIDE)
for p in glob.glob(M+"Exterior/cowlgrill/*.ac"): ext+=ac.load(p)
inn=ac.load(M+"Interior/Panel/c172p-panel/c172p-interior.ac",skip=INHIDE,prefix="in_")
PAINT=r"^(fuselage|fuselage_cowling|fuselage_cowling_top|leftdoor|rightdoor|baggagedoorexterior|oildoor|fairing\d|windowframe\w+ext|(Left|Right)WheelStrut|Spinner)$"
def group(o,m):
    n,t=m["mname"],m["tex"]; nm=o.name.split(".0")[0]
    if "glass" in n.lower(): return "glass"
    if n=="beacon_light": return "beacon"
    if t=="wing.png": return "paintW"
    if t=="tail.png": return "paintT"
    if n=="wheel_mat": return "tyre"
    if n=="prop_mat": return "metal"
    if t=="fuselage.png" and n!="jet-black" and n!="mat_antenna": return "paintF" if re.match(PAINT,o.name) else "metal"
    return {"interior.png":"interior","panel.png":"panel","panel_parts.png":"parts"}.get(t,"dark")
tot={}
for o in ext+inn:
    for i,m in enumerate(list(o.data.materials)):
        g=group(o,m); x=bpy.data.materials.get("G_"+g) or bpy.data.materials.new("G_"+g); x.use_nodes=True; o.data.materials[i]=x
        n=sum(len(p.vertices)-2 for p in o.data.polygons if p.material_index==i); tot[g]=tot.get(g,0)+n
        if n>1500: print("BIG",o.name,g,n)
    if o.name in("VHFAntenna","PitotTube","fuelvent","in_Throttle","in_Mixture","handle","SeatMounts.0","SeatMounts.1","SeatMounts.2") or sum(len(p.vertices)-2 for p in o.data.polygons)>2500 and "fuselage" not in o.name:
        d=o.modifiers.new("d","DECIMATE"); d.ratio=.35
print("TRIS",tot)
bpy.ops.object.select_all(action="DESELECT")
glass=[o for o in ext+inn if any(m.name=="G_glass" for m in o.data.materials)]; solid=[o for o in ext+inn if o not in glass]
def join(L,name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in L: o.select_set(True)
    bpy.context.view_layer.objects.active=L[0]; bpy.ops.object.convert(target="MESH"); bpy.ops.object.join(); o=bpy.context.object; o.name=name; return o
S=join(solid,"solid"); G=join(glass,"glass")
# second UV set, and soft shadows baked into it
S.data.uv_layers.new(name="ao"); S.data.uv_layers.active=S.data.uv_layers["ao"]
bpy.ops.object.select_all(action="DESELECT"); S.select_set(True); bpy.context.view_layer.objects.active=S
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.uv.smart_project(angle_limit=math.radians(60),island_margin=.0015,area_weight=.3); bpy.ops.object.mode_set(mode="OBJECT")
im=bpy.data.images.new("ao",2048,2048); im.colorspace_settings.name="Non-Color"
for m in S.data.materials: n=m.node_tree.nodes.new("ShaderNodeTexImage"); n.image=im; m.node_tree.nodes.active=n
G.hide_render=True
sc.render.engine="CYCLES"; pr=bpy.context.preferences.addons["cycles"].preferences; pr.compute_device_type="OPTIX"; pr.get_devices()
for d in pr.devices: d.use=d.type=="OPTIX"
sc.cycles.device="GPU"; sc.cycles.samples=128; sc.world=bpy.data.worlds.new("w"); sc.world.light_settings.distance=2.5
import numpy as np
def bake():
    bpy.ops.object.bake(type="AO",margin=4,uv_layer="ao"); p=np.empty(2048*2048*4,dtype=np.float32); im.pixels.foreach_get(p); return p
def flip(): bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode="OBJECT")
# Some parts are modelled inside out, so bake both faces and keep the lighter.
t=time.time(); p=bake(); flip(); p=np.maximum(p,bake()); flip(); im.pixels.foreach_set(p); im.update()
im.filepath_raw=os.path.abspath("web/ao.png"); im.file_format="PNG"; im.save(); print("BAKE",round(time.time()-t,1))
# The shadow the aircraft leaves on the floor: 16 m square centred on the fuselage, nose to the left
bpy.ops.mesh.primitive_plane_add(size=16,location=(1.9,0,-1.35)); gp=bpy.context.object; gm=bpy.data.materials.new("gr"); gm.use_nodes=True; gp.data.materials.append(gm)
gi=bpy.data.images.new("ground",512,512); gi.colorspace_settings.name="Non-Color"; gn=gm.node_tree.nodes.new("ShaderNodeTexImage"); gn.image=gi; gm.node_tree.nodes.active=gn
bpy.ops.object.select_all(action="DESELECT"); gp.select_set(True); bpy.context.view_layer.objects.active=gp
sc.world.light_settings.distance=5; sc.cycles.samples=512; bpy.ops.object.bake(type="AO",margin=2); gi.filepath_raw=os.path.abspath("web/ground.png"); gi.file_format="PNG"; gi.save(); bpy.data.objects.remove(gp)
for m in S.data.materials:
    for n in [n for n in m.node_tree.nodes if n.type=="TEX_IMAGE"]: m.node_tree.nodes.remove(n)
S.data.uv_layers["uv"].active_render=True
# nose +X: half a turn about the vertical
import mathutils
for o in(S,G): o.data.transform(mathutils.Matrix.Rotation(math.pi,4,"Z"))
bpy.ops.object.select_all(action="SELECT"); 
bpy.ops.export_scene.gltf(filepath=os.path.abspath("web/raw.glb"),export_format="GLB",export_materials="EXPORT",export_image_format="NONE",export_texcoords=True,export_normals=True,export_yup=True,use_selection=True)
