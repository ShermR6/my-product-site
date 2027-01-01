"""Build one detailed aircraft for the web app.
   python make.py <id> [--src DIR] [--work DIR] [--tex]     (--tex: only redo textures and settings, not the mesh)
Reads aircraft/<id>.json, writes public/models/hd/<id>/. See README.md."""
import sys, os, json, re, subprocess, hashlib, glob
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); BL = os.environ.get("BLENDER", "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe")
a = sys.argv[1:]; id = a[0]; opt = lambda k, d: a[a.index(k) + 1] if k in a else d
SRC = os.path.abspath(opt("--src", os.environ.get("HD_SRC", "src"))); WORK = os.path.join(os.path.abspath(opt("--work", os.environ.get("HD_WORK", "work"))), id); os.makedirs(WORK, exist_ok=True)
OUT = os.path.join(HERE, "..", "..", "..", "public", "models", "hd", id); os.makedirs(OUT, exist_ok=True)
cfgp = os.path.join(HERE, "aircraft", id + ".json"); cfg = json.load(open(cfgp, encoding="utf8")); root = os.path.join(SRC, cfg["root"])
if "--tex" not in a:
    r = subprocess.run([BL, "-b", "--python-exit-code", "1", "--python", os.path.join(HERE, "build.py"), "--", cfgp, SRC, WORK], capture_output=True, text=True, errors="replace")
    if r.returncode: sys.exit("BLENDER FAILED\n" + "\n".join((r.stdout + r.stderr).splitlines()[-25:]))
    print(*re.findall(r"(?:SMOOTHED|BUILT).*", r.stdout), sep="\n")
    q = subprocess.run(f'npx -y @gltf-transform/cli@4 quantize "{WORK}/raw.glb" "{OUT}/{id}.glb" --quantize-position 16 --quantize-normal 10 --quantize-texcoord 14', shell=True, capture_output=True, text=True, errors="replace")
    if q.returncode: sys.exit(q.stdout + q.stderr)
buf = open(f"{OUT}/{id}.glb", "rb").read(); doc = json.loads(buf[20:20 + int.from_bytes(buf[12:16], "little")])
mats = [m["name"] for m in doc["materials"]]; names = sorted({m.split("~")[1] for m in mats if "~" in m and m.split("~")[1]})
def find(n):
    hit = [p for p in glob.glob(root + "/**/*", recursive=True) if os.path.splitext(os.path.basename(p))[0].lower() == n.lower() and p.lower().endswith((".png", ".rgb", ".rgba", ".dds", ".jpg", ".sgi"))]
    if not hit: sys.exit(f"texture {n} not found under {root}; set textures.{n}.file")
    return min(hit, key=lambda p: (p.count(os.sep), len(p)))
for f in glob.glob(OUT + "/*.webp"): os.remove(f)
def out(im, n, px, q): im = im.convert("RGB"); im.thumbnail((px, px), Image.LANCZOS); im.save(f"{OUT}/{n}.webp", quality=q, method=6)
tex = []
for n in names:
    t = cfg.get("textures", {}).get(n, {}); im = Image.open(os.path.join(root, t["file"]) if "file" in t else find(n)).convert("RGB"); A = np.asarray(im).astype(float).copy(); H, Wd = A.shape[:2]
    bx = lambda b: (int(b[0] * Wd), int(b[1] * H), int(b[2] * Wd), int(b[3] * H))
    for b in t.get("wipe", []):      # blend each column from the pixel above the box to the one below
        x0, y0, x1, y1 = bx(b); k = np.linspace(0, 1, y1 - y0)[:, None, None]; A[y0:y1, x0:x1] = A[max(0, y0 - 2), x0:x1][None] * (1 - k) + A[min(H - 1, y1 + 1), x0:x1][None] * k
    for b in t.get("wipeX", []):     # the same along rows, left to right
        x0, y0, x1, y1 = bx(b); k = np.linspace(0, 1, x1 - x0)[None, :, None]; A[y0:y1, x0:x1] = A[y0:y1, max(0, x0 - 2)][:, None] * (1 - k) + A[y0:y1, min(Wd - 1, x1 + 1)][:, None] * k
    for b in t.get("fill", []):      # [x0,y0,x1,y1,"#rrggbb"]
        x0, y0, x1, y1 = bx(b); A[y0:y1, x0:x1] = [int(b[4][i:i + 2], 16) for i in (1, 3, 5)]
    paint = f"paint~{n}" in mats; px = t.get("size", 2048 if paint else 1024)
    out(Image.fromarray(A.clip(0, 255).astype("uint8")), n, px, 88 if paint else 82)
    if t.get("normal"): out(Image.open(os.path.join(root, t["normal"])), n + "-n", 2048, 92)
    tex.append({"n": n, "normal": bool(t.get("normal"))})
for n in ("ao", "ground"): Image.open(f"{WORK}/{n}.png").convert("L").save(f"{OUT}/{n}.webp", quality=85, method=6)
json.dump({"tex": tex, "paint": cfg["paint"], "lights": cfg.get("lights", {})}, open(f"{OUT}/spec.json", "w"), separators=(",", ":"))
size = sum(os.path.getsize(p) for p in glob.glob(OUT + "/*")); print(f"{id}: {size / 1048576:.2f} MB, materials: {', '.join(mats)}\nparts list: {WORK}/parts.txt")
