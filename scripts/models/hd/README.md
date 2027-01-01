# Detailed models (public/models/hd)

Textured models for the cards and the full-screen stage (`app/app/_lib/hd3d.ts`). So far: the Cessna 172.

Needs Blender 5.x and Python with Pillow and numpy. In a working folder holding these three scripts:

1. Clone https://github.com/c172p-team/c172p into `src` and make a folder called `web`.
2. `python textures.py` makes the web textures, without the stripes and logo (the app draws the stripes in the aircraft's colour).
3. `blender -b --python export.py` joins the parts, bakes soft shadows (`web/ao.png`, and `web/ground.png` for the floor) and writes `web/raw.glb`. Save both as `.webp`.
4. `npx @gltf-transform/cli@4 quantize web/raw.glb web/c172.glb --quantize-position 16 --quantize-normal 10 --quantize-texcoord 14`
5. Copy `c172.glb` and the `.webp` files to `public/models/hd/c172/` and raise `V` in `hd3d.ts`.

The textures stay separate files because the site's security policy blocks reading pictures packed inside a .glb.
