"""AC3D -> Blender. AC axes x aft, y up, z left; Blender here: x aft, y = -z, z up."""
import bpy, os, re
from mathutils import Matrix, Vector
def load(path, skip=None, only=None, texdir=None, prefix=""):
    L=open(path,encoding="latin1").read().splitlines(); i=0; mats=[]; out=[]
    d=texdir or os.path.dirname(path)
    def obj(i,M):
        kind=L[i].split()[1]; i+=1; name=kind; tex=None; loc=Vector((0,0,0)); rot=Matrix.Identity(4); crease=45.0; V=[]; F=[]
        while i<len(L):
            t=L[i].split(None,1); k=t[0] if t else ""
            if k=="name": name=t[1].strip().strip('"')
            elif k=="texture": tex=t[1].split('"')[1]
            elif k=="loc": loc=Vector(map(float,t[1].split()))
            elif k=="rot":
                r=list(map(float,t[1].split())); rot=Matrix((r[0:3],r[3:6],r[6:9])).transposed().to_4x4()
            elif k=="crease": crease=float(t[1])
            elif k=="data": i+=1
            elif k=="numvert":
                n=int(t[1]); V=[tuple(map(float,L[i+1+j].split()[:3])) for j in range(n)]; i+=n
            elif k=="numsurf":
                n=int(t[1]); i+=1
                for _ in range(n):
                    fl=int(L[i].split()[1],16); i+=1; m=0
                    while not L[i].startswith("refs"):
                        if L[i].startswith("mat "): m=int(L[i].split()[1])
                        i+=1
                    c=int(L[i].split()[1]); R=[L[i+1+j].split() for j in range(c)]; i+=c+1
                    if (fl&15)==0 and c>=3: F.append(([int(r[0]) for r in R],[(float(r[1]),float(r[2])) for r in R],m,bool(fl&0x10)))
                continue
            elif k=="kids":
                n=int(t[1]); i+=1; W=M@Matrix.Translation(loc)@rot
                if F and not(skip and re.search(skip,name)) and not(only and not re.search(only,name)): out.append(make(name,tex,V,F,W,crease))
                for _ in range(n): i=obj(i,W)
                return i
            i+=1
        return i
    def make(name,tex,V,F,W,crease):
        me=bpy.data.meshes.new(prefix+name); fs=[]
        good=[f for f in F if len(set(f[0]))==len(f[0])]
        me.from_pydata([W@Vector(v) for v in V],[],[f[0] for f in good]); 
        uv=me.uv_layers.new(name="uv"); k=0
        for p,f in zip(me.polygons,good):
            p.use_smooth=f[3]; 
            for li,c in zip(p.loop_indices,f[1]): uv.data[li].uv=c
        used=sorted({f[2] for f in good}); 
        for m in used: me.materials.append(mat(m,tex,d))
        for p,f in zip(me.polygons,good): p.material_index=used.index(f[2])
        for v in me.vertices: x,y,z=v.co; v.co=(x,-z,y)
        me.validate(); me.update(); me.set_sharp_from_angle(angle=min(crease,60)*3.14159/180)
        o=bpy.data.objects.new(prefix+name,me); bpy.context.scene.collection.objects.link(o); return o
    def mat(m,tex,d):
        a=mats[m]; n=f"{a['name']}|{tex or '-'}|{os.path.basename(d)}"; x=bpy.data.materials.get(n)
        if x: return x
        x=bpy.data.materials.new(n); x.use_nodes=True; x["tex"]=tex or ""; x["dir"]=d; x["rgb"]=a["rgb"]; x["trans"]=a["trans"]; x["mname"]=a["name"]; return x
    while i<len(L):
        if L[i].startswith("MATERIAL"):
            s=L[i]; n=s.split('"')[1]; g=lambda k,c:[float(x) for x in re.search(k+r"\s+"+r"\s+".join([r"([-\d.eE]+)"]*c),s[s.index('"',10)+1:]).groups()]
            mats.append({"name":n,"rgb":g("rgb",3),"trans":g("trans",1)[0]}); i+=1
        elif L[i].startswith("OBJECT"): i=obj(i,Matrix.Identity(4))
        else: i+=1
    return out
