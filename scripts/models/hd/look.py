"""Look inside a source model before writing its settings.
   python look.py objects <file.ac>          every object: triangles, bounds (x aft, y right, z up), material, texture
   python look.py textures <out.png> <image>...   contact sheet of textures, with a 10 % grid for wipe boxes
   python look.py offsets <file.xml>         sub-models and their offsets"""
import sys, os, re
if sys.argv[1] == "offsets":
    t = open(sys.argv[2], encoding="latin1").read()
    for b in re.findall(r"<model>.*?</model>", t, re.S):
        g = lambda k: (re.findall(rf"<{k}>\s*([^<]+?)\s*</{k}>", b) or ["0"])[0]
        print(f'{g("name"):24} {g("path"):70} x {g("x-m")} y {g("y-m")} z {g("z-m")}  pitch {g("pitch-deg")} heading {g("heading-deg")} roll {g("roll-deg")}')
    sys.exit()
if sys.argv[1] == "textures":
    from PIL import Image, ImageDraw
    P = sys.argv[3:]; c = min(3, len(P)); o = Image.new("RGB", (700 * c, 720 * -(-len(P) // c)), (60, 0, 60)); d = ImageDraw.Draw(o)
    for i, p in enumerate(P):
        x, y = 700 * (i % c), 720 * (i // c); im = Image.open(p); print(p, im.size); o.paste(im.convert("RGB").resize((700, 700)), (x, y + 20)); d.text((x + 4, y + 4), os.path.basename(p), fill=(255, 255, 255))
        for k in range(1, 10): d.line((x + 70 * k, y + 20, x + 70 * k, y + 720), fill=(255, 0, 255)); d.line((x, y + 20 + 70 * k, x + 700, y + 20 + 70 * k), fill=(255, 0, 255))
    o.save(sys.argv[2]); sys.exit()
L = open(sys.argv[2], encoding="latin1").read().splitlines(); M = re.findall(r'^MATERIAL\s+"([^"]*)"', "\n".join(L), re.M); i = 0
def obj(i, off):
    i += 1; n = "?"; tx = "-"; lo = [0, 0, 0]; V = []; tri = 0; ms = set()
    while i < len(L):
        w = L[i].split(None, 1); k = w[0] if w else ""
        if k == "name": n = w[1].strip().strip('"')
        elif k == "texture": tx = w[1].split('"')[1]
        elif k == "loc": lo = [float(v) for v in w[1].split()]
        elif k == "data": i += 1
        elif k == "numvert": c = int(w[1]); V = [[float(v) for v in L[i + 1 + j].split()[:3]] for j in range(c)]; i += c
        elif k == "mat": ms.add(int(w[1]))
        elif k == "refs": c = int(w[1]); tri += c - 2; i += c
        elif k == "kids":
            o = [a + b for a, b in zip(off, lo)]; c = int(w[1]); i += 1
            if V:
                B = [(min(v[j] for v in V) + o[j], max(v[j] for v in V) + o[j]) for j in range(3)]
                print(f"{n:34} tris {tri:6}  x {B[0][0]:6.2f}..{B[0][1]:6.2f}  y {-B[2][1]:6.2f}..{-B[2][0]:6.2f}  z {B[1][0]:6.2f}..{B[1][1]:6.2f}  {','.join(M[m] for m in sorted(ms))}  {tx}")
            for _ in range(c): i = obj(i, o)
            return i
        i += 1
    return i
while i < len(L): i = obj(i, [0, 0, 0]) if L[i].startswith("OBJECT") else i + 1
