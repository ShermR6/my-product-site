"""Web textures for the detailed 172: stripes and logo removed (the app paints them), sizes cut."""
import numpy as np, os
from PIL import Image
M="src/Models/"; L=M+"Liveries/custom_callsign_1/"; O="web/"
def wipe(a,x0,x1,y0,y1):
    """Blend each column from the pixel above the box to the one below, so door lines carry on through."""
    k=1024/700; x0,x1,y0,y1=[int(v*k) for v in(x0,x1,y0,y1)]
    t=np.linspace(0,1,y1-y0)[:,None,None]; a[y0:y1,x0:x1]=a[y0-2,x0:x1][None]*(1-t)+a[y1+1,x0:x1][None]*t
f=np.asarray(Image.open(L+"fuselage.png").convert("RGB")).astype(float).copy(); wipe(f,55,378,90,121); wipe(f,268,590,468,497)
t=np.asarray(Image.open(L+"tail.png").convert("RGB")).astype(float).copy(); t=t  # tail sheet starts at x=0 here
wipe(t,300,460,117,139); wipe(t,380,402,24,50); wipe(t,0,175,403,425); wipe(t,68,92,310,336)
w=np.asarray(Image.open(L+"wing.png").convert("RGB")).astype(float)
for n,a in(("fuselage",f),("tail",t),("wing",w)): Image.fromarray(a.clip(0,255).astype("uint8")).save(f"{O}{n}.webp",quality=88,method=6)
for n in("fuselage","wing","tail"): Image.open(f"{M}{n}-normal.png").convert("RGB").resize((2048,2048),Image.LANCZOS).save(f"{O}{n}-n.webp",quality=92,method=6)
for n,p in(("interior",M+"Interior/Panel/c172p-panel/interior.png"),("panel",M+"Interior/Panel/c172p-panel/panel.png"),("parts",M+"Interior/Panel/c172p-panel/panel_parts.png")):
    if not os.path.exists(p): p=next(os.path.join(r,os.path.basename(p)) for r,_,fs in os.walk(M) if os.path.basename(p) in fs)
    i=Image.open(p).convert("RGB"); print(n,i.size); i.thumbnail((1024,1024)); i.save(f"{O}{n}.webp",quality=82,method=6)
