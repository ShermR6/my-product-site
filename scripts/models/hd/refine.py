"""Rounds off low-polygon surfaces. Every edge that should curve, going by the directions the surface faces at its
two ends, is split and its middle moved onto that curve (the PN-triangle method). Outlines and hard edges, such as
window openings, follow a smooth curve through their neighbours unless they turn a real corner. Edges are decided
once for all the faces that share them, so no gaps open up, and flat areas gain no triangles."""
import bpy, numpy as np
from mathutils import Vector
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
def weld(P, eps=2e-5): return np.unique(np.round(P / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True)[1:]
def edges(F):
    """unique edges, the edge of each triangle side, and for each edge its first two faces' sides (-1: none), and the number of faces"""
    e = np.sort(np.stack([F, np.roll(F, -1, 1)], 2).reshape(-1, 2), 1); U, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.reshape(-1)
    o = np.argsort(inv, kind="stable"); c = np.bincount(inv, minlength=len(U)); s = np.cumsum(c) - c
    return U, inv.reshape(-1, 3), np.stack([o[s], np.where(c > 1, o[np.minimum(s + 1, len(o) - 1)], -1)], 1), c
def chain(P, U, feat):
    """for feature edges: the direction of the smooth curve through each end"""
    T = np.repeat((P[U[:, 1]] - P[U[:, 0]])[:, None], 2, 1); at = {}
    for i in np.nonzero(feat)[0]:
        for v in U[i]: at.setdefault(int(v), []).append(int(i))
    for v, L in at.items():
        if len(L) != 2: continue
        i, j = L; a = U[i][0] + U[i][1] - v; b = U[j][0] + U[j][1] - v; d0 = P[v] - P[a]; d1 = P[b] - P[v]; l0, l1 = np.linalg.norm(d0), np.linalg.norm(d1)
        if min(l0, l1) < 1e-9 or d0 @ d1 < 0.62 * l0 * l1: continue      # a real corner
        t = d0 * l0 + d1 * l1; t /= np.linalg.norm(t)                       # the longer side counts for more, so straight runs stay straight
        for e, l, w in ((i, l0, a), (j, l1, b)): k = 0 if U[e][0] == v else 1; s = 1 if (w == b) == (k == 0) else -1; T[e, k] = t * l * s
    return T
def refine(P, F, N, UV, M, levels=3, tol=0.0012):
    """P points, F triangles, N and UV per triangle corner, M material per triangle"""
    for _ in range(levels):
        U, fe, two, cnt = edges(F); a, b = P[U[:, 0]], P[U[:, 1]]; e = b - a; L = np.linalg.norm(e, axis=1)
        fl = F.reshape(-1); nl = N.reshape(-1, 3); nx = lambda s: s - s % 3 + (s + 1) % 3
        def ends(s): f = fl[s] == U[:, 0]; n0, n1 = nl[s], nl[nx(s)]; return np.where(f[:, None], n0, n1), np.where(f[:, None], n1, n0)
        a1, b1 = ends(two[:, 0]); a2, b2 = ends(np.maximum(two[:, 1], 0)); same = lambda p, q: np.abs((p * q).sum(1)) > 0.995
        feat = (cnt < 2) | ~(same(a1, a2) & same(b1, b2))
        disp = (b1 * (e * b1).sum(1)[:, None] - a1 * (e * a1).sum(1)[:, None]) / 8
        T = chain(P, U, feat); disp[feat] = ((T[:, 0] - T[:, 1]) / 8)[feat]
        # Never further than a part of the narrowest face beside the edge, or long thin triangles would fold over.
        h = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1); side = lambda s: h[s // 3] / np.maximum(L, 1e-12)
        room = np.minimum(0.13 * L, 0.2 * np.minimum(side(two[:, 0]), np.where(two[:, 1] < 0, np.inf, side(np.maximum(two[:, 1], 0)))))
        d = np.linalg.norm(disp, axis=1); disp *= np.minimum(1, room / np.maximum(d, 1e-12))[:, None]; d = np.minimum(d, room)
        # Where the two ends face quite different ways there is no telling what lies between, so leave those alone.
        cut = (d > tol) & (L > 0.012) & ((a1 * b1).sum(1) > 0.3) & ((a2 * b2).sum(1) > 0.3)
        if not cut.any(): break
        new = np.full(len(U), -1); new[cut] = len(P) + np.arange(cut.sum()); P = np.concatenate([P, ((a + b) / 2 + disp)[cut]])
        nF, nN, nU, nM = [], [], [], []
        for f in range(len(F)):
            m = new[fe[f]]; c = [(F[f, k], N[f, k], UV[f, k]) for k in range(3)]
            if (m < 0).all(): T3 = [c]
            else:
                mid = []
                for k in range(3):
                    if m[k] < 0: mid.append(None); continue
                    p, q = c[k], c[(k + 1) % 3]; h = p[1] + q[1]      # plain blend: the surface keeps the shading its author gave it
                    mid.append((m[k], h / max(np.linalg.norm(h), 1e-9), (p[2] + q[2]) / 2))
                n = sum(x is not None for x in mid)
                if n == 3: T3 = [[c[0], mid[0], mid[2]], [mid[0], c[1], mid[1]], [mid[2], mid[1], c[2]], mid]
                elif n == 1: k = next(k for k in range(3) if mid[k]); T3 = [[c[k], mid[k], c[(k + 2) % 3]], [mid[k], c[(k + 1) % 3], c[(k + 2) % 3]]]
                else:
                    k = next(k for k in range(3) if mid[k] is None); A, B, C = c[k], c[(k + 1) % 3], c[(k + 2) % 3]; x, y = mid[(k + 1) % 3], mid[(k + 2) % 3]; T3 = [[x, C, y]]
                    l = lambda p, q: np.linalg.norm(P[p[0]] - P[q[0]])
                    T3 += [[A, B, x], [A, x, y]] if l(A, x) < l(B, y) else [[A, B, y], [B, x, y]]
            for t in T3: nF.append([v[0] for v in t]); nN.append([v[1] for v in t]); nU.append([v[2] for v in t]); nM.append(M[f])
        F, N, UV, M = np.array(nF), np.array(nN), np.array(nU), np.array(nM)
    return P, F, N, UV, M
def smooth(o, **kw):
    """Refine one Blender object in place; returns triangles before and after."""
    me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
    if not n: return 0, 0
    P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", P); P = P.reshape(-1, 3)
    tl = np.empty(n * 3, int); me.loop_triangles.foreach_get("loops", tl); tv = np.empty(n * 3, int); me.loop_triangles.foreach_get("vertices", tv); M = np.empty(n, int); me.loop_triangles.foreach_get("material_index", M)
    CN = np.empty(len(me.loops) * 3); me.corner_normals.foreach_get("vector", CN); UV = np.empty(len(me.loops) * 2); me.uv_layers["uv"].data.foreach_get("uv", UV)
    idx, inv = weld(P); F = inv.reshape(-1)[tv].reshape(-1, 3); ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
    P, F, N, U, M = refine(P[idx], F[ok], unit(CN.reshape(-1, 3)[tl].reshape(-1, 3, 3)[ok]), UV.reshape(-1, 2)[tl].reshape(-1, 3, 2)[ok], M[ok], **kw)
    x = bpy.data.meshes.new(me.name + "_r"); x.from_pydata(P.tolist(), [], F.tolist())
    for m in me.materials: x.materials.append(m)
    x.polygons.foreach_set("material_index", M.astype(np.int32)); x.polygons.foreach_set("use_smooth", np.ones(len(F), bool)); uv = x.uv_layers.new(name="uv"); uv.data.foreach_set("uv", U.reshape(-1).astype(np.float32))
    x.normals_split_custom_set(N.reshape(-1, 3).tolist()); o.data = x; return n, len(F)
def seals(objs, r, mat):
    """A thin dark bead round the edge of every window."""
    out = []
    for o in objs:
        me = o.data; P = np.array([v.co[:] for v in me.vertices]); me.calc_loop_triangles(); F = np.array([t.vertices[:] for t in me.loop_triangles]); idx, inv = weld(P); P = P[idx]; U, _, _, c = edges(inv.reshape(-1)[F]); E = U[c == 1]; at = {}
        for i, (a, b) in enumerate(E): at.setdefault(int(a), []).append(i); at.setdefault(int(b), []).append(i)
        left = set(range(len(E)))
        while left:
            i = left.pop(); path = [int(E[i][0]), int(E[i][1])]
            for end in (1, 0):
                while True:
                    v = path[-1] if end else path[0]; n = [j for j in at[v] if j in left]
                    if not n: break
                    left.discard(n[0]); w = int(E[n[0]][0] + E[n[0]][1] - v); path.append(w) if end else path.insert(0, w)
            loop = path[0] == path[-1]; path = path[:-1] if loop else path; Q = P[path]
            if np.linalg.norm(Q.max(0) - Q.min(0)) < 0.25: continue      # lamp lenses and the like
            cu = bpy.data.curves.new("seal", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = 0; s = cu.splines.new("POLY"); s.points.add(len(Q) - 1); s.points.foreach_set("co", np.c_[Q, np.ones(len(Q))].reshape(-1)); s.use_cyclic_u = loop; s.use_smooth = True
            ob = bpy.data.objects.new("seal", cu); bpy.context.scene.collection.objects.link(ob); bpy.ops.object.select_all(action="DESELECT"); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.convert(target="MESH"); ob = bpy.context.object
            ob.data.materials.clear(); ob.data.materials.append(mat)
            if not ob.data.uv_layers: ob.data.uv_layers.new(name="uv")
            ob.data.uv_layers[0].name = "uv"; out.append(ob)
    return out
