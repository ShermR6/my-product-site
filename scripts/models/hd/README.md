# Detailed models (public/models/hd)

Textured aircraft for the cards and the full-screen stage (`app/app/_lib/hd3d.ts`; its glow, creases and blur are in `camera3d.ts`). Each one is a settings
file, `aircraft/<id>.json`, built from an open-source FlightGear model. `aircraft/c172.json` is the finished example.

Needs Blender 5.x, Python with Pillow and numpy, and Node.

## Steps

1. Put the unpacked source aircraft in a folder `SRC` (from FGAddon, or https://mirrors.ibiblio.org/flightgear/ftp/Aircraft-trunk/<name>.zip).
2. Look inside it: `python look.py objects <file.ac>`, `python look.py offsets <main.xml>`, `python look.py textures <out.png> <images>`.
3. Write `aircraft/<id>.json`.
4. `python make.py <id> --src SRC --work WORK` (about 15 s; add `--tex` to redo only textures, paint and lights, about 3 s).
   It writes `public/models/hd/<id>/` and `WORK/<id>/parts.txt`, the list of every part in the app's axes.
5. Check it from every angle, adjust, repeat. `stamp.py` then writes the file versions into `app/app/_lib/hdList.ts` and the credits.

## Axes

- **Source (in `parts`)**: x aft, y right, z up, in the source's units. An .ac file's own y is up and z is left; the tools convert that.
- **App (in `paint`, `lights` and parts.txt)**: x forward, y up, z right. Every aircraft is scaled so its longer side is 11.32,
  stands on y = -1.37 and is centred on x = -1.975. Read positions from parts.txt; do not work them out from the source.

## Settings

| Key | What it is |
|---|---|
| `label`, `source` | name; `url`, `authors`, `license` for the credits |
| `root` | folder inside SRC that holds the model |
| `turn` | degrees about the vertical, if the nose does not already point to -x in the source |
| `parts` | .ac files: `ac`, and optional `at` [x,y,z], `rot` [roll,pitch,yaw] in degrees, `scale`, `prefix` for names, `hide` / `only` (regex on object names) |
| `roles` | `[regex, role]`, first match wins, searched in `object\|material\|texture file\|ac file` |
| `textures` | by file name without extension: `file` (another livery), `normal` (rivet map), `size`, `wipe` / `wipeX` (remove painted stripes, logos and registrations by blending down / across the box), `fill` ([x0,y0,x1,y1,"#rrggbb"]). Boxes are fractions of the image, from the top left |
| `thin` | `[regex, ratio]`: simplify over-detailed small parts |
| `sharp` | regex of parts that should not be rounded off |
| `seal` | thickness of the rubber round the windows (0.01; 0 for none) |
| `paint`, `lights` | see below |

`refine.py` rounds off everything seen from outside: edges that should curve are split and moved onto the curve, window
outlines included. It keeps the source's own shading. `make.py` prints the triangles before and after.

Base each scheme on a real one for that type, running nose to tail; the source's own `Liveries` are good references.

Roles: `paint` (gloss white, gets stripes and the registration), `metal`, `tyre`, `interior`, `glass`, `dark` (flat black),
`beacon` (glowing red), `hide`. Anything unmatched is `metal` if it has a texture, otherwise `dark`.
Without a texture, a part keeps its source colour.

`paint` turns the texture into clean white and keeps only its dark lines: brightness below `levels[0]` is black, above `levels[1]` white.

| `paint` key | What it draws |
|---|---|
| `livery` | the paint scheme, drawn on the side view. `shapes` is a list of `[ink, path]`, later ones on top: ink is `main` (the aircraft's colour), `deep` (its dark shade), `grey` or `white`; the path is SVG, in (distance behind x = 0, height), so x is the app's x with the sign flipped. `zmax`: ignore anything further from the centreline, such as the wings. `aft`, `wing`: behind / further out than this, paint only upright surfaces, so the tailplane and wing roots stay white. `wheels`: everything below this height is a wheel cover and takes the scheme too |
| `reg` | the registration: centre `x`, `y`, text box `h` (the letters are 0.56 of it), greatest width `w`, `zmax`; `ink: "white"` on a coloured band; `slant` leans the letters |
| `spinner` | everything ahead of `x` within `r` of (`y`, `z`); one entry covers both sides of a twin |
| `tips` | coloured wing tips: everything outboard of `z` |
| `bands` | extra tapered stripes, such as on engine cowlings: `front`, `aft`, `y`, `h`, and the range `z0`..`z1` of distance from the centreline |

Lights: `left`, `right`, `tail`, `beacon` and a list of `landing`, each [x, y, z] just outside the surface.

The textures stay separate files because the site's security policy blocks reading pictures packed inside a .glb.
