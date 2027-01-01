"""Write each detailed aircraft's file version into hdList.ts, and the credits.   python stamp.py [id ...]  (default: all built)"""
import os, sys, json, glob, hashlib, re
H = os.path.dirname(os.path.abspath(__file__)); SITE = os.path.join(H, "..", "..", ".."); HD = os.path.join(SITE, "public", "models", "hd")
ids = sys.argv[1:] or sorted(d for d in os.listdir(HD) if os.path.exists(f"{HD}/{d}/spec.json")); rows, cred = [], []
for i in ids:
    h = hashlib.sha1()
    for f in sorted(glob.glob(f"{HD}/{i}/*")): h.update(os.path.basename(f).encode() + open(f, "rb").read())
    rows.append(f'  {i}: "{h.hexdigest()[:8]}",\n'); c = json.load(open(f"{H}/aircraft/{i}.json", encoding="utf8")); s = c["source"]
    cred.append(f'hd/{i + "/":<12}{c["label"]}\n               from {s["url"]}\n               by {s["authors"]} ({s["license"]})')
open(f"{SITE}/app/app/_lib/hdList.ts", "w", encoding="utf8", newline="\n").write('''// Written by scripts/models/hd/stamp.py. Do not edit by hand.
/** Model ids (see modelList.ts) that also have a detailed version in /models/hd, with the version of its files. */
const HD: Record<string, string> = {
''' + "".join(rows) + '''};

export const hasHd = (id?: string | null) => !!id && id in HD;
export const hdVersion = (id: string) => HD[id] ?? "0";
''')
open(f"{SITE}/public/models/hd/CREDITS.txt", "w", encoding="utf8", newline="\n").write('''Detailed aircraft models used by the FinalPing web app
======================================================

Made from open-source FlightGear aircraft, and offered under the same licences
as the originals (see ../COPYING.txt for the GNU GPL, version 2).

What was changed: small cockpit and ground parts left out; painted stripes,
registrations and logos removed from the textures; textures made smaller; soft
shadows baked (ao.webp, ground.webp); turned to face +X and scaled to a common
size. The scripts and settings that do this are in the site's source under
scripts/models/hd/.

''' + "\n\n".join(cred) + "\n")
print(len(ids), "aircraft stamped")
