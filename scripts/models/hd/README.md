# Detailed models (public/models/hd)

Textured aircraft for the cards and the full-screen stage (`app/app/_lib/hd3d.ts`). Each one is a settings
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
| `paint`, `lights` | see below |

Roles: `paint` (gloss white, gets stripes and the registration), `metal`, `tyre`, `interior`, `glass`, `dark` (flat black),
`beacon` (glowing red), `hide`. Anything unmatched is `metal` if it has a texture, otherwise `dark`.
Without a texture, a part keeps its source colour.

`paint` turns the texture into clean white and keeps only its dark lines: brightness below `levels[0]` is black, above `levels[1]` white.

| `paint` key | What it draws |
|---|---|
| `stripe` | the three stripes along the fuselage: `front`, `aft` (x), `y`, `h` (half thickness of the main one), `bow` (curve), `slope`, `peak` (x where the curve is highest), `zmax` (ignore anything further out, such as the wings) |
| `reg` | the registration: centre `x`, `y`, text box `h`, greatest width `w`, `zmax` |
| `spinner` | everything ahead of `x` within `r` of (`y`, `z`); one entry covers both sides of a twin |
| `fin` | bands across the fin from x `front` backwards, at `y`, `h`; only above `ymin` and within `zmax` |
| `tips` | wing tips: outboard of `z` (measured at `x`), slanted by `sweep` |
| `bands` | extra tapered stripes, such as wheel covers and engine cowlings: `front`, `aft`, `y`, `h`, and the range `z0`..`z1` of distance from the centreline |

Lights: `left`, `right`, `tail`, `beacon` and a list of `landing`, each [x, y, z] just outside the surface.

The textures stay separate files because the site's security policy blocks reading pictures packed inside a .glb.
