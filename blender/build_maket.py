"""Membangun model 3D maket Smart Fire Detector dengan Blender (modul bpy).
v1.4: bentuk dan tata letak disesuaikan dengan foto miniatur fisik.

Jalankan dari root proyek:   python3 blender/build_maket.py
Hasil:
  blender/smart-fire-maket.blend   (file sumber, tekstur ter-pack)
  assets/models/maket.glb          (dimuat oleh js/maket-gl.js)

Konvensi yang dibaca JavaScript (jangan diubah tanpa mengubah maket-gl.js):
  - Empty "part_<id>" / properti kustom `part` = id komponen (gas, flame, pump, buzzer, lcd).
  - Empty "anchor_<id>"  = titik label + target kamera untuk komponen.
  - Empty "fx_fire", "fx_smoke_in", "fx_smoke_out", "fx_water", "fx_alarm" = titik efek.
  - Grup "grp_roof" / "grp_walls" = cangkang rumah (memudar untuk X-ray / zoom interior).
  - Mesh "LCD_Screen" = layar LCD (diberi tekstur canvas oleh JS).
  - Material berawalan "M_hose", "M_glass", "M_water" dipakai sebagai transparan.
Satuan: 1 unit = 1 meter model; sumbu Z ke atas (diekspor Y-up). Depan maket = -Y.
"""
import bpy, bmesh, math, random, os
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEX = os.path.join(ROOT, 'blender', 'textures')
BLEND = os.path.join(ROOT, 'blender', 'smart-fire-maket.blend')
GLB = os.path.join(ROOT, 'assets', 'models', 'maket.glb')
os.makedirs(os.path.dirname(GLB), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLL = bpy.data.collections.new('MAKET')
scene.collection.children.link(COLL)
rnd = random.Random(2024)

# ------------------------------------------------------------------ material
MATS, UVS = {}, {}
_img = {}


def image(fn, nc=False):
    if fn in _img:
        return _img[fn]
    im = bpy.data.images.load(os.path.join(TEX, fn + '.jpg'))
    im.colorspace_settings.name = 'Non-Color' if nc else 'sRGB'
    im.pack()
    _img[fn] = im
    return im


def mat(name, color=(0.8, 0.8, 0.8), tex=None, nrm=None, rough=0.7, metal=0.0, alpha=1.0,
        emit=None, estr=0.0, uvs=1.0, nstr=1.0, spec=None):
    m = bpy.data.materials.new('M_' + name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Alpha'].default_value = alpha
    if spec is not None:
        b.inputs['Specular IOR Level'].default_value = spec
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = image(tex)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (*color, 1)
    if nrm:
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = image(nrm, True)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = nstr
        nt.links.new(n.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = estr
    if alpha < 1.0:
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    MATS[name] = m
    UVS[name] = uvs
    return m


mat('base_cream', tex='base_cream', rough=0.85, uvs=0.6)
mat('wood_wall', tex='wood_wall', nrm='wood_wall_n', rough=0.62, uvs=1.0)
mat('wall_inner', color=(0.86, 0.78, 0.64), rough=0.9)
mat('wood_floor', tex='wood_floor', nrm='wood_floor_n', rough=0.5, uvs=1.0)
mat('wood_dark', tex='wood_dark', nrm='wood_dark_n', rough=0.55, uvs=2.0)
mat('wood_white', tex='wood_white', nrm='wood_white_n', rough=0.55, uvs=1.5)
mat('white_paint', color=(0.93, 0.93, 0.92), rough=0.4)
mat('shingle', tex='shingle', nrm='shingle_n', rough=0.78, uvs=1.3, nstr=1.2)
mat('gravel', tex='gravel', nrm='gravel_n', rough=0.95, uvs=1.4)
mat('leaf_a', tex='leaf_a', rough=0.7, uvs=1.2)
mat('leaf_b', tex='leaf_b', rough=0.7, uvs=1.2)
mat('leaf_c', tex='leaf_c', rough=0.75, uvs=1.2)
mat('soil', color=(0.25, 0.17, 0.11), rough=1.0)
mat('pebble_a', color=(0.78, 0.72, 0.62), rough=0.8)
mat('pebble_b', color=(0.52, 0.48, 0.43), rough=0.8)
mat('pebble_c', color=(0.9, 0.87, 0.8), rough=0.8)
mat('flower_pink', color=(0.92, 0.38, 0.55), rough=0.6)
mat('flower_yellow', color=(0.98, 0.8, 0.2), rough=0.6)
mat('flower_white', color=(0.97, 0.97, 0.94), rough=0.6)
mat('flower_purple', color=(0.5, 0.33, 0.75), rough=0.6)
mat('fabric_blue', tex='fabric_blue', nrm='fabric_blue_n', rough=0.95, uvs=2.5)
mat('fabric_red', tex='fabric_red', rough=0.95, uvs=2.5)
mat('fabric_white', color=(0.92, 0.92, 0.9), rough=0.95)
mat('concrete', tex='concrete', rough=0.9, uvs=1.5)
mat('metal', tex='metal_brushed', rough=0.35, metal=1.0, uvs=3.0)
mat('chrome', color=(0.85, 0.87, 0.9), rough=0.2, metal=1.0)
mat('gold', color=(0.95, 0.72, 0.25), rough=0.3, metal=1.0)
mat('black', color=(0.025, 0.025, 0.03), rough=0.5)
mat('pcb_blue', color=(0.015, 0.09, 0.42), rough=0.35)
mat('pump_body', color=(0.12, 0.2, 0.3), rough=0.45)
mat('ceramic', color=(0.95, 0.96, 0.97), rough=0.22)
mat('led_red', color=(0.8, 0.05, 0.05), emit=(1.0, 0.08, 0.05), estr=3.0)
mat('led_green', color=(0.05, 0.6, 0.1), emit=(0.1, 1.0, 0.2), estr=2.5)
mat('lamp_shade', color=(1.0, 0.9, 0.65), emit=(1.0, 0.82, 0.45), estr=1.2, rough=0.8)
mat('wire_red', color=(0.8, 0.05, 0.05), rough=0.5)
mat('wire_black', color=(0.03, 0.03, 0.03), rough=0.5)
mat('wire_yellow', color=(0.9, 0.75, 0.05), rough=0.5)
mat('wire_green', color=(0.05, 0.5, 0.15), rough=0.5)
mat('book_a', color=(0.6, 0.15, 0.12), rough=0.7)
mat('book_b', color=(0.12, 0.3, 0.55), rough=0.7)
mat('book_c', color=(0.85, 0.7, 0.2), rough=0.7)
mat('book_d', color=(0.2, 0.45, 0.28), rough=0.7)
mat('lcd_bezel', color=(0.02, 0.02, 0.025), rough=0.4)
mat('lcd_screen', color=(0.05, 0.25, 0.55), rough=0.2, emit=(0.1, 0.5, 1.0), estr=0.8)
mat('glass', color=(0.7, 0.88, 0.95), rough=0.05, alpha=0.28, spec=1.0)
mat('hose', color=(0.8, 0.93, 0.97), rough=0.08, alpha=0.5, spec=1.0)
mat('water', color=(0.25, 0.6, 0.9), rough=0.05, alpha=0.72, spec=1.0)

# ----------------------------------------------------------------- hierarchy


def empty(name, parent=None, loc=(0, 0, 0), part=None, kind='PLAIN_AXES', size=0.1):
    o = bpy.data.objects.new(name, None)
    o.empty_display_type = kind
    o.empty_display_size = size
    o.location = loc
    COLL.objects.link(o)
    if parent:
        o.parent = parent
    if part:
        o['part'] = part
    return o


ROOT_EMPTY = empty('MAKET')


def grp(name, parent=ROOT_EMPTY, part=None):
    return empty(name, parent, part=part)


# ------------------------------------------------------------- mesh builder
class MB:
    """Kumpulan bmesh per-material; menjadi satu objek per material, anak dari `parent`."""

    def __init__(s, name, parent):
        s.name, s.parent, s.bms = name, parent, {}

    def _bm(s, m):
        if m not in s.bms:
            s.bms[m] = bmesh.new()
        return s.bms[m]

    @staticmethod
    def _M(c, rot, scale):
        return (Matrix.Translation(c) @ Euler(rot).to_matrix().to_4x4()
                @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1)))

    def box(s, m, c, size, rot=(0, 0, 0), bevel=0.0):
        bm = s._bm(m)
        r = bmesh.ops.create_cube(bm, size=1.0, matrix=s._M(c, rot, size))
        if bevel > 0:
            edges = list({e for v in r['verts'] for e in v.link_edges})
            res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, profile=0.6, affect='EDGES')
            for f in res['faces']:
                f.smooth = True

    def cyl(s, m, c, r, h, segs=18, rot=(0, 0, 0), r2=None):
        bm = s._bm(m)
        r2 = r if r2 is None else max(r2, 0.002)
        res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r2,
                                    depth=h, matrix=s._M(c, rot, (1, 1, 1)))
        for v in res['verts']:
            for f in v.link_faces:
                if abs(f.normal.z) < 0.98 or r2 != r:
                    f.smooth = abs(f.normal.z) < 0.999 or r2 != r
        for v in res['verts']:
            for f in v.link_faces:
                if len(f.verts) == segs:
                    f.smooth = False

    def sphere(s, m, c, radii, sub=2, jitter=0.0, rot=(0, 0, 0)):
        bm = s._bm(m)
        if isinstance(radii, (int, float)):
            radii = (radii, radii, radii)
        res = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0, matrix=s._M(c, rot, radii))
        if jitter:
            for v in res['verts']:
                d = v.co - Vector(c)
                v.co = Vector(c) + d * (1.0 + jitter * (rnd.random() - 0.5))
        for v in res['verts']:
            for f in v.link_faces:
                f.smooth = True

    def lathe(s, m, c, profile, segs=28):
        """profile = [(radius, z), ...] dari bawah ke atas; badan putar mengelilingi sumbu Z."""
        bm = s._bm(m)
        rings = []
        for (r, z) in profile:
            rings.append([bm.verts.new((c[0] + r * math.cos(2 * math.pi * i / segs),
                                        c[1] + r * math.sin(2 * math.pi * i / segs), c[2] + z)) for i in range(segs)])
        for a, b in zip(rings, rings[1:]):
            for i in range(segs):
                j = (i + 1) % segs
                try:
                    f = bm.faces.new((a[i], a[j], b[j], b[i]))
                    f.smooth = True
                except ValueError:
                    pass
        if profile[0][0] > 0:
            bm.faces.new(rings[0][::-1])

    def prism(s, m, pts, c, plane='xz', thick=0.02):
        """Poligon (u,z) atau (y,z) diekstrusi `thick` di sumbu ketiga, berpusat di c."""
        bm = s._bm(m)

        def P(u, v, w):
            if plane == 'xz':
                return (c[0] + u, c[1] + w, c[2] + v)
            return (c[0] + w, c[1] + u, c[2] + v)
        a = [bm.verts.new(P(u, v, -thick / 2)) for (u, v) in pts]
        b = [bm.verts.new(P(u, v, thick / 2)) for (u, v) in pts]
        bm.faces.new(a[::-1])
        bm.faces.new(b)
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f.is_valid and not f.select or True][-(n + 2):])

    def tube(s, m, pts, r, segs=10):
        bm = s._bm(m)
        rings, prev_n = [], None
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            nrm = t.cross(ref).normalized() if prev_n is None else (prev_n - t * prev_n.dot(t)).normalized()
            prev_n = nrm
            bn = t.cross(nrm)
            rings.append([bm.verts.new(p + (nrm * math.cos(2 * math.pi * k / segs) + bn * math.sin(2 * math.pi * k / segs)) * r)
                          for k in range(segs)])
        for a, b in zip(rings, rings[1:]):
            for k in range(segs):
                f = bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
                f.smooth = True
        for ring in (rings[0], rings[-1]):
            bm.faces.new(ring)

    def finish(s):
        objs = []
        for m, bm in s.bms.items():
            uv = bm.loops.layers.uv.new('UVMap')
            k = UVS[m]
            for f in bm.faces:
                n = f.normal
                ax = max(range(3), key=lambda i: abs(n[i]))
                for l in f.loops:
                    p = l.vert.co
                    uvc = (p.x, p.y) if ax == 2 else (p.x, p.z) if ax == 1 else (p.y, p.z)
                    l[uv].uv = (uvc[0] * k, uvc[1] * k)
            me = bpy.data.meshes.new(s.name + '__' + m)
            bm.to_mesh(me)
            bm.free()
            me.materials.append(MATS[m])
            o = bpy.data.objects.new(s.name + '__' + m, me)
            COLL.objects.link(o)
            o.parent = s.parent
            objs.append(o)
        return objs


V = Vector


def pt(x, y, z):
    return V((x, y, z))


# ---- bahan tambahan v1.4 (meniru foto miniatur)
mat('ply', tex='plywood', nrm='plywood_n', rough=0.6, uvs=1.2, nstr=0.6)
mat('ply_dark', color=(0.1, 0.055, 0.03), rough=0.7)
mat('corr_v', tex='corr_v', nrm='corr_v_n', rough=0.5, uvs=1.0, nstr=0.3)
mat('corr_h', tex='corr_h', nrm='corr_h_n', rough=0.5, uvs=1.0, nstr=0.3)
mat('glass_dark', color=(0.2, 0.11, 0.05), rough=0.1, alpha=0.88, spec=1.0)
mat('leaf_dark', color=(0.03, 0.16, 0.05), rough=0.3)
mat('leaf_mid', color=(0.07, 0.3, 0.08), rough=0.28)
mat('leaf_light', color=(0.18, 0.44, 0.1), rough=0.28)
mat('stem', color=(0.06, 0.14, 0.05), rough=0.6)
mat('pebble_d', color=(0.95, 0.93, 0.88), rough=0.45)
mat('pebble_e', color=(0.86, 0.7, 0.62), rough=0.5)
mat('cup_white', color=(0.96, 0.96, 0.95), rough=0.2)
mat('figure_red', color=(0.82, 0.05, 0.05), rough=0.25)
mat('figure_white', color=(0.97, 0.97, 0.96), rough=0.3)
mat('mesh_gray', color=(0.5, 0.5, 0.48), rough=0.85)
mat('wire_orange', color=(0.95, 0.5, 0.05), rough=0.5)
mat('wire_purple', color=(0.3, 0.1, 0.6), rough=0.5)
mat('wire_gray', color=(0.75, 0.75, 0.75), rough=0.5)
mat('black_gloss', color=(0.012, 0.012, 0.014), rough=0.5)
SHOW_FURNITURE = True        # False = interior kosong seperti miniatur asli

# ============================================================ tata letak v1.4
# Mengikuti foto miniatur: papan putih besar > kotak dasar plastik karton (LCD di sisi depan) > taman berpagar
# putih; rumah triplek di kanan, tiang PVC putih dengan lengan nozzle hitam di kiri-belakang, cangkir hiasan
# di tengah, mangkuk bening berisi pompa + kerikil di kaki tiang, kerikil sungai putih di nampan triplek.
# Depan = -Y. Kiri-ke-kanan dari depan: tiang, cangkir, rumah.
BASE_H = 0.55
HX, HY = 1.55, 0.15                  # pusat rumah
W, D, WH, GH, T = 1.35, 1.3, 0.62, 0.5, 0.04
POLE = (-1.15, 0.5)
PH = 1.9                             # tinggi tiang
ARM = 1.9                            # panjang lengan nozzle
BOWL = (-1.85, 0.45)
FENCE_X, FENCE_Y = 2.5, 1.6
BOARD_Z = -BASE_H - 0.02


def L(x, y, z):
    return (HX + x, HY + y, z)


def curve(p0, p1, p2, p3, n=40):
    return [p0 * (1 - u) ** 3 + p1 * 3 * (1 - u) ** 2 * u + p2 * 3 * (1 - u) * u ** 2 + p3 * u ** 3 for u in [i / n for i in range(n + 1)]]


def rot_to(nrm):
    return V((0, 0, 1)).rotation_difference(nrm).to_matrix().to_4x4()


def leaf(self, m, c, nrm, size):
    """Daun boxwood bulat mengilap: koin cembung kecil menghadap `nrm`."""
    bm = self._bm(m)
    roll = Matrix.Rotation(rnd.random() * 6.28, 4, 'Z')
    M = Matrix.Translation(c) @ rot_to(nrm) @ roll @ Matrix.Diagonal((size, size * rnd.uniform(0.75, 1.0), size * 0.22, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=5, radius1=1.0, radius2=0.55, depth=1.0, matrix=M)


MB.leaf = leaf


def boxwood(mb, c, R, ls, stems=0, floor_z=None):
    """Bola boxwood artifisial: inti gelap + dua lapis daun kecil mengilap."""
    cx, cy, cz = c
    mb.sphere('leaf_dark', c, R * 0.82, 1)
    n = int(4 * math.pi * R * R / (math.pi * ls * ls) * 1.45)
    for _ in range(n):
        v = V((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1) - 0.15))
        if v.length < 1e-3:
            continue
        v.normalize()
        p = V(c) + v * R * rnd.uniform(0.86, 1.0)
        if floor_z is not None and p.z < floor_z + 0.01:
            continue
        mb.leaf(rnd.choice(['leaf_dark', 'leaf_mid', 'leaf_mid', 'leaf_light']), p, v, ls * rnd.uniform(0.8, 1.2))
    for k in range(stems):
        a = k / max(1, stems) * 6.28 + rnd.random()
        mb.cyl('stem', (cx + math.cos(a) * R * 0.18, cy + math.sin(a) * R * 0.18, (cz - R * 0.7) / 2 + (floor_z or 0) / 2), 0.012,
               max(0.05, cz - R * 0.6 - (floor_z or 0)), 6, rot=(math.sin(a) * 0.12, -math.cos(a) * 0.12, 0))


# ------------------------------------------------ papan putih + kotak dasar + LCD
g_base = grp('grp_base')
mb = MB('base', g_base)
mb.box('corr_v', (-0.4, -0.2, BOARD_Z - 0.0), (7.2, 4.8, 0.04), bevel=0.004)                  # papan alas
NX0, NX1, NY1 = 0.15, 0.8, -0.5        # lubang tangga di depan: x 0.15..0.8, y -1.7..-0.5
for (cx_b, cy_b, sx_b, sy_b) in [((-2.6 + NX0) / 2, 0, NX0 + 2.6, 3.4),              # blok kiri (tiang + mangkuk)
                                 ((NX1 + 2.6) / 2, 0, 2.6 - NX1, 3.4),                # blok kanan (rumah + LCD)
                                 ((NX0 + NX1) / 2, (NY1 + 1.7) / 2, NX1 - NX0, 1.7 - NY1)]:   # penghubung belakang
    mb.box('corr_h', (cx_b, cy_b, -BASE_H / 2), (sx_b, sy_b, BASE_H), bevel=0.01)
    mb.box('corr_v', (cx_b, cy_b, 0.004), (sx_b - 0.02, sy_b - 0.02, 0.012))
for k in range(3):                                                                          # tangga 3 anak tangga naik ke taman
    top = BOARD_Z + 0.02 + 0.18 * (k + 1)
    y0 = -1.7 + 0.4 * k
    mb.box('corr_h', ((NX0 + NX1) / 2, (y0 + NY1) / 2, (BOARD_Z + 0.02 + top) / 2), (NX1 - NX0 - 0.02, NY1 - y0, top - BOARD_Z - 0.02), bevel=0.006)
lcx, lcz = 1.8, -0.28
mb.box('black', (lcx, -1.705, lcz), (1.34, 0.012, 0.42), bevel=0.004)                           # bingkai LCD
mb.box('pcb_blue', (lcx, -1.68, lcz), (1.4, 0.02, 0.46))
for dx in (-0.62, 0.62):
    for dz in (-0.17, 0.17):
        mb.cyl('chrome', (lcx + dx, -1.713, lcz + dz), 0.012, 0.006, 10, rot=(math.pi / 2, 0, 0))
mb.finish()

# ------------------------------------------------------------ pagar bergerigi
g_fence = grp('grp_fence')
mb = MB('fence', g_fence)
PWID, PHGT, TIPH, PITCH, STRIP = 0.27, 0.36, 0.08, 0.37, 0.2
pent = [(-PWID / 2, 0), (PWID / 2, 0), (PWID / 2, PHGT), (0, PHGT + TIPH), (-PWID / 2, PHGT)]
for (x0, y0, x1, y1) in [(-FENCE_X, FENCE_Y, FENCE_X, FENCE_Y), (-FENCE_X, -FENCE_Y, NX0, -FENCE_Y), (NX1, -FENCE_Y, FENCE_X, -FENCE_Y),
                         (-FENCE_X, -FENCE_Y, -FENCE_X, FENCE_Y), (FENCE_X, -FENCE_Y, FENCE_X, FENCE_Y),
                         (NX0, -FENCE_Y, NX0, NY1), (NX1, -FENCE_Y, NX1, NY1)]:
    horiz = abs(y1 - y0) < 1e-6
    ln = abs(x1 - x0) if horiz else abs(y1 - y0)
    n = int(ln / PITCH)
    off = (ln - (n - 1) * PITCH) / 2
    mid = ((x0 + x1) / 2, (y0 + y1) / 2)
    if horiz:
        mb.box('corr_v', (mid[0], y0, STRIP / 2 + 0.004), (ln, 0.025, STRIP))
    else:
        mb.box('corr_v', (x0, mid[1], STRIP / 2 + 0.004), (0.025, ln, STRIP))
    for i in range(n):
        u = off + i * PITCH
        if horiz:
            mb.prism('corr_v', pent, (x0 + u, y0 + 0.0, 0.004), 'xz', 0.03)
        else:
            mb.prism('corr_v', pent, (x0, y0 + u, 0.004), 'yz', 0.03)
mb.finish()

# ------------------------------------------------------------ rumah triplek
g_house = grp('grp_house', part='gas')
g_walls = grp('grp_walls', g_house)
g_roof = grp('grp_roof', g_house)
g_int = grp('grp_interior', g_house)
mb = MB('walls', g_walls)
pent_wall = [(-W / 2, 0), (W / 2, 0), (W / 2, WH), (0, WH + GH), (-W / 2, WH)]
fy0, fy1 = HY - D / 2 + T / 2, HY + D / 2 - T / 2
def ztop(x):
    return WH + GH * (1 - abs(x) / (W / 2))


AX0, AX1, ACX, AR = -0.27, 0.07, -0.1, 0.17
arc = [(ACX + AR * math.cos(math.pi * (1 - k / 12)), 0.36 + AR * math.sin(math.pi * (1 - k / 12))) for k in range(13)]
WX0, WX1, WZ0, WZ1 = 0.27, 0.51, 0.27, 0.51


def FACADE(poly):
    mb.prism('ply', poly, (HX, fy0, 0), 'xz', T)


# fasad depan: segilima dengan lubang pintu lengkung dan jendela 2x2 yang benar-benar terbuka (seperti foto)
FACADE([(-W / 2, 0), (AX0, 0), (AX0, ztop(AX0)), (-W / 2, WH)])
FACADE(arc + [(AX1, ztop(AX1)), (0, WH + GH), (AX0, ztop(AX0))])
FACADE([(AX1, 0), (WX0, 0), (WX0, ztop(WX0)), (AX1, ztop(AX1))])
FACADE([(WX0, 0), (WX1, 0), (WX1, WZ0), (WX0, WZ0)])
FACADE([(WX0, WZ1), (WX1, WZ1), (WX1, ztop(WX1)), (WX0, ztop(WX0))])
FACADE([(WX1, 0), (W / 2, 0), (W / 2, WH), (WX1, ztop(WX1))])
mb.box('ply', (HX + (WX0 + WX1) / 2, fy0, (WZ0 + WZ1) / 2), (0.016, T * 0.8, WZ1 - WZ0))
mb.box('ply', (HX + (WX0 + WX1) / 2, fy0, (WZ0 + WZ1) / 2), (WX1 - WX0, T * 0.8, 0.016))
mb.prism('ply_dark', [(-W / 2 - 0.003, -0.001), (W / 2 + 0.003, -0.001), (W / 2 + 0.003, WH), (0, WH + GH + 0.004), (-W / 2 - 0.003, WH)], (HX, fy0 + T / 2 + 0.0005, 0), 'xz', 0.001)
yf = HY - D / 2 - 0.002
for (wx, wy, along) in [(HX - W / 2 - 0.002, HY + 0.1, 'y'), (HX + W / 2 + 0.002, HY + 0.1, 'y')]:      # jendela samping berkisi
    mb.box('glass_dark', (wx, wy, 0.36), (0.012, 0.34, 0.24))
    for k in (-0.085, 0.0, 0.085):
        mb.box('ply', (wx + (-0.004 if wx < HX else 0.004), wy + k, 0.36), (0.012, 0.022, 0.24))
    mb.box('ply', (wx + (-0.004 if wx < HX else 0.004), wy, 0.36), (0.012, 0.34, 0.022))
mb.box('glass_dark', (HX - 0.3, HY + D / 2 + 0.002, 0.36), (0.22, 0.012, 0.22))                        # jendela belakang
mb.box('ply', (HX - 0.3, HY + D / 2 + 0.006, 0.36), (0.018, 0.012, 0.22))
mb.box('ply', (HX - 0.3, HY + D / 2 + 0.006, 0.36), (0.22, 0.012, 0.018))
mb.finish()

mb = MB('roof', g_roof)
th = math.atan2(GH, W / 2)
ov, tr = 0.1, 0.03
half = W / 2 + ov
slen = half / math.cos(th)
APEX = WH + GH
for sgn in (-1, 1):
    ctr = V((HX + sgn * half / 2, HY, APEX - math.tan(th) * half / 2 + tr / 2 * math.cos(th)))
    rot = (0, sgn * th, 0)
    mb.box('ply', tuple(ctr), (slen, D + 0.16, tr), rot=rot)
    nrm = V((sgn * math.sin(th), 0, math.cos(th)))
    for yy in (-D / 2 + 0.12, D / 2 - 0.12):                               # celah laser-cut gelap
        mb.box('ply_dark', tuple(ctr + nrm * (tr / 2 + 0.0008) + V((0, yy, 0))), (0.32, 0.02, 0.002), rot=rot)
    for ey in (-1, 1):
        mb.box('ply_dark', tuple(ctr + V((0, ey * (D + 0.16) / 2, 0))), (slen, 0.004, tr + 0.002), rot=rot)
mb.box('ply', (HX, HY, APEX + 0.02), (0.05, D + 0.16, 0.05), rot=(0, math.pi / 4, 0))
mb.finish()

# interior: kosong seperti miniatur; furnitur kecil opsional (SHOW_FURNITURE)
g_fur = grp('grp_furniture', g_int)
mb = MB('furniture', g_fur)
FZ = 0.012
if SHOW_FURNITURE:
    mb.box('fabric_red', L(0.15, -0.2, FZ + 0.004), (0.5, 0.36, 0.008), bevel=0.003)
    mb.box('wood_dark', L(0.15, -0.2, FZ + 0.09), (0.26, 0.17, 0.02), bevel=0.003)
    for dx in (-0.11, 0.11):
        for dy in (-0.07, 0.07):
            mb.box('wood_dark', L(0.15 + dx, -0.2 + dy, FZ + 0.045), (0.02, 0.02, 0.09))
    mb.box('wood_dark', L(-0.36, 0.28, FZ + 0.04), (0.42, 0.58, 0.08), bevel=0.006)
    mb.box('fabric_white', L(-0.36, 0.26, FZ + 0.1), (0.4, 0.54, 0.05), bevel=0.015)
    mb.box('fabric_blue', L(-0.36, 0.14, FZ + 0.13), (0.41, 0.3, 0.02), bevel=0.01)
    mb.box('fabric_white', L(-0.36, 0.5, FZ + 0.15), (0.26, 0.1, 0.05), bevel=0.015)
    mb.box('wood_dark', L(-0.58, -0.35, FZ + 0.2), (0.12, 0.3, 0.4), bevel=0.004)
mb.finish()

# sensor MQ-2 (modul Flying-Fish) menempel miring di dinding belakang bagian dalam
g_gas = grp('part_gas', g_house, part='gas')
mb = MB('mq2', g_gas)
mx, mz = -0.1, 0.32
my = D / 2 - T - 0.012
tilt = (0, 0, math.radians(-12))
def MQ(dx, dy, dz):                       # titik pada modul miring, koordinat lokal modul
    v = Matrix.Rotation(math.radians(-12), 3, 'Y') @ V((dx, dy, dz))
    return L(mx + v.x, my + v.y, mz + v.z)
rotq = (0, math.radians(-12), 0)
mb.box('pcb_blue', MQ(0, 0, 0), (0.2, 0.012, 0.3), rot=rotq, bevel=0.004)
for dx, dz in ((-0.075, 0.12), (0.075, 0.12), (-0.075, -0.12), (0.075, -0.12)):                     # lubang baut
    mb.cyl('white_paint', MQ(dx, -0.0075, dz), 0.016, 0.003, 12, rot=(math.pi / 2, 0, math.radians(0)))
mb.cyl('chrome', MQ(0, -0.04, 0.03), 0.072, 0.07, 32, rot=(math.pi / 2, math.radians(0), 0))     # cincin logam
mb.cyl('mesh_gray', MQ(0, -0.077, 0.03), 0.062, 0.006, 32, rot=(math.pi / 2, 0, 0))
mb.cyl('black', MQ(0.02, -0.081, 0.03), 0.006, 0.003, 8, rot=(math.pi / 2, 0, 0))
for k in range(4):
    mb.cyl('gold', MQ(-0.045 + k * 0.03, -0.009, -0.145), 0.007, 0.018, 8, rot=(math.pi / 2, 0, 0))
mb.box('black', MQ(0, -0.012, -0.11), (0.15, 0.012, 0.024), rot=rotq)
mb.box('led_red', MQ(-0.07, -0.008, -0.07), (0.016, 0.006, 0.01), rot=rotq)
mb.box('led_green', MQ(-0.04, -0.008, -0.07), (0.016, 0.006, 0.01), rot=rotq)
for (wc, k) in (('wire_purple', 0.5), ('wire_gray', 1.5)):
    x = -0.045 + (k + 1) * 0.03
    p0 = V(MQ(x, -0.012, -0.15))
    path = curve(p0, p0 + V((0.0, -0.05, -0.12)), V(L(mx + (x * 1.0) + 0.1, my - 0.06, 0.1)), V(L(mx + x + 0.14, my - 0.04, FZ)), 24)
    mb.tube(wc, path, 0.005, 6)
mb.finish()

# ----------------------------------------------- tiang PVC + sensor api (flame)
g_flame = grp('part_flame', part='flame')
mb = MB('flame', g_flame)
PR = 0.1
mb.cyl('white_paint', (POLE[0], POLE[1], PH / 2 + 0.004), PR, PH, 36)
mb.cyl('chrome', (POLE[0], POLE[1], PH + 0.006), PR * 0.82, 0.012, 30)
mb.cyl('white_paint', (POLE[0], POLE[1], 0.02), PR * 1.35, 0.03, 30)
fz = 1.15
fy = POLE[1] - PR - 0.008
mb.box('pcb_blue', (POLE[0], fy, fz), (0.3, 0.012, 0.13), bevel=0.003)                              # PCB
mb.box('black', (POLE[0] + 0.03, fy - 0.012, fz + 0.025), (0.08, 0.016, 0.035))                      # IC LM393
for k in range(4):
    for sg in (-1, 1):
        mb.box('chrome', (POLE[0] + 0.0 + 0.0 + (k - 1.5) * 0.02 + 0.03, fy - 0.012, fz + 0.025 + sg * 0.021), (0.006, 0.006, 0.01))
mb.box('pcb_blue', (POLE[0] + 0.07, fy - 0.014, fz - 0.025), (0.05, 0.02, 0.05))                     # trimpot biru
mb.cyl('chrome', (POLE[0] + 0.07, fy - 0.026, fz - 0.025), 0.013, 0.006, 12, rot=(math.pi / 2, 0, 0))
mb.cyl('black', (POLE[0] + 0.215, fy - 0.01, fz + 0.0), 0.017, 0.14, 16, rot=(0, math.pi / 2, 0))   # LED IR menjorok ke kanan
mb.sphere('black', (POLE[0] + 0.285, fy - 0.01, fz), 0.017, 1)
mb.box('led_red', (POLE[0] - 0.05, fy - 0.01, fz - 0.04), (0.016, 0.006, 0.01))
mb.box('led_green', (POLE[0] - 0.08, fy - 0.01, fz - 0.04), (0.016, 0.006, 0.01))
for k in range(3):                                                                                  # header 3 pin kiri
    mb.cyl('gold', (POLE[0] - 0.12 - k * 0.0, fy - 0.01, fz + 0.04 - k * 0.04), 0.006, 0.02, 8, rot=(0, math.pi / 2, 0))
for k, wc in enumerate(('wire_orange', 'wire_yellow', 'wire_orange')):
    p0 = V((POLE[0] - 0.13, fy - 0.02, fz + 0.04 - k * 0.04))
    mb.tube(wc, curve(p0, p0 + V((-0.1, -0.02, 0)), V((POLE[0] - 0.22 + k * 0.05, fy - 0.1, 0.8)), V((POLE[0] - 0.12 + k * 0.1, fy - 0.12, 0.05)), 28), 0.005, 6)
mb.finish()
# ranting tanaman di ujung tiang (seperti foto)
mb = MB('polesprig', g_flame)
boxwood(mb, (POLE[0], POLE[1], PH + 0.1), 0.11, 0.05)
mb.finish()

# ----------------------------------- pompa (di mangkuk bening) + selang + lengan nozzle
g_pump = grp('part_pump', part='pump')
mb = MB('pump', g_pump)
bx_, by_ = BOWL
mb.lathe('glass', (bx_, by_, 0.0), [(0.0, 0.0), (0.34, 0.0), (0.41, 0.03), (0.46, 0.16), (0.462, 0.2), (0.45, 0.2), (0.448, 0.16), (0.4, 0.04), (0.0, 0.012)], 40)
mb.lathe('water', (bx_, by_, 0.0), [(0.0, 0.115), (0.43, 0.115)], 40)
mb.cyl('black_gloss', (bx_ + 0.12, by_ + 0.1, 0.08), 0.06, 0.1, 18)                                 # pompa submersible
mb.cyl('chrome', (bx_ + 0.12, by_ + 0.1, 0.14), 0.015, 0.03, 10)
mb.box('led_green', (bx_ + 0.18, by_ + 0.1, 0.11), (0.01, 0.01, 0.01))
H0 = V((bx_ + 0.12, by_ + 0.1, 0.14))
H3 = V((POLE[0] - 0.3, POLE[1], PH + 0.045))
hose = curve(H0, H0 + V((-0.05, 0.0, 0.5)), V((POLE[0] - 1.25, POLE[1] + 0.05, PH + 0.5)), H3 + V((-0.0, 0, 0)), 56)
# selang naik dari pompa, melengkung tinggi menuju ujung belakang lengan nozzle (seperti foto)
hose = curve(H0, V((bx_ - 0.35, by_ + 0.2, 1.7)), V((POLE[0] - 0.9, POLE[1], PH + 0.55)), H3, 60)
mb.tube('hose', hose, 0.034, 12)
mb.tube('water', hose, 0.012, 8)
ay = POLE[1]
a0, a1 = V((POLE[0] - 0.32, ay, PH + 0.045)), V((POLE[0] + ARM, ay, PH + 0.0))
mb.tube('black_gloss', [a0 + (a1 - a0) * (i / 10) for i in range(11)], 0.021, 10)
mb.cyl('black_gloss', (a1.x, a1.y, a1.z - 0.025), 0.02, 0.05, 10, r2=0.012)
mb.sphere('black_gloss', (a0.x, a0.y, a0.z), 0.026, 1)
mb.box('white_paint', (POLE[0], ay, PH + 0.03), (0.07, 0.07, 0.03), bevel=0.006)
mb.finish()
# kerikil di dalam mangkuk
mb = MB('bowlpebbles', g_pump)
for _ in range(70):
    a, r = rnd.random() * 6.28, math.sqrt(rnd.random()) * 0.38
    s = rnd.uniform(0.035, 0.06)
    mb.sphere(rnd.choice(['pebble_a', 'pebble_b', 'pebble_c', 'pebble_d']), (bx_ + math.cos(a) * r, by_ + math.sin(a) * r, 0.02 + s * 0.4), (s, s * rnd.uniform(0.7, 1.0), s * 0.55), 1, 0.2, rot=(0, 0, rnd.random() * 3))
mb.finish()

# ------------------------------------------------ buzzer hitam di jendela fasad (menjorok ke depan, seperti foto)
g_buz = grp('part_buzzer', part='buzzer')
mb = MB('buzzer', g_buz)
bzx, bzy, bzz = HX + 0.46, HY - D / 2, 0.37
mb.cyl('black_gloss', (bzx, bzy - 0.085, bzz), 0.062, 0.17, 24, rot=(math.pi / 2, 0, 0))
mb.cyl('black_gloss', (bzx, bzy - 0.175, bzz), 0.052, 0.02, 24, rot=(math.pi / 2, 0, 0), r2=0.047)
mb.cyl('black', (bzx, bzy - 0.186, bzz), 0.011, 0.004, 10, rot=(math.pi / 2, 0, 0))
mb.cyl('black', (bzx, bzy + 0.02, bzz - 0.06), 0.012, 0.05, 8, rot=(math.pi / 2, 0, 0))
mb.finish()

# ------------------------------------------------------------------------ LCD
g_lcd = grp('part_lcd', part='lcd')
me = bpy.data.meshes.new('LCD_Screen')
bm = bmesh.new()
sw, sh = 0.57, 0.14
sy = -1.7175
v = [bm.verts.new((lcx - sw, sy, lcz - sh)), bm.verts.new((lcx + sw, sy, lcz - sh)),
     bm.verts.new((lcx + sw, sy, lcz + sh)), bm.verts.new((lcx - sw, sy, lcz + sh))]
f = bm.faces.new((v[1], v[0], v[3], v[2]))
uv = bm.loops.layers.uv.new('UVMap')
for l, p in zip(f.loops, [(1, 0), (0, 0), (0, 1), (1, 1)]):
    l[uv].uv = p
bm.to_mesh(me)
bm.free()
me.materials.append(MATS['lcd_screen'])
lcd = bpy.data.objects.new('LCD_Screen', me)
COLL.objects.link(lcd)
lcd.parent = g_lcd
mb = MB('lcdframe', g_lcd)
mb.box('lcd_bezel', (lcx, -1.714, lcz), (1.2, 0.006, 0.3))
mb.finish()

def sprig(mb, x, y, z0, h, n):
    """Rumpun boxwood artifisial: batang tipis melengkung, tiap batang berujung gumpalan daun mengilap."""
    for _ in range(n):
        a, lean = rnd.random() * 6.28, rnd.uniform(0.15, 0.55)
        L_ = h * rnd.uniform(0.8, 1.2)
        base = V((x + rnd.uniform(-0.03, 0.03), y + rnd.uniform(-0.03, 0.03), z0))
        tip = base + V((math.cos(a) * math.sin(lean), math.sin(a) * math.sin(lean), math.cos(lean))) * L_
        mid = (base + tip) / 2 + V((0, 0, 0.02))
        mb.tube('stem', [base, mid, tip], 0.007, 5)
        boxwood(mb, tuple(tip + V((0, 0, 0.05))), rnd.uniform(0.11, 0.16), 0.052)


# ------------------------------------------------ nampan triplek + kerikil sungai
g_gar = grp('grp_garden')
mb = MB('tray', g_gar)
TRX, TRY, TRW, TRD = -0.05, -1.12, 2.3, 0.62
mb.box('ply', (TRX, TRY, 0.025), (TRW, TRD, 0.03), bevel=0.003)
mb.finish()
pm = ['pebble_a', 'pebble_b', 'pebble_c', 'pebble_d', 'pebble_d', 'pebble_a', 'pebble_e']
peb = MB('pebbles', g_gar)


def pebbles(cx, cy, rx, ry, n, z0, smin=0.045, smax=0.1, shape='rect'):
    for _ in range(n):
        if shape == 'rect':
            x, y = cx + rnd.uniform(-rx, rx), cy + rnd.uniform(-ry, ry)
        else:
            a, r = rnd.random() * 6.28, math.sqrt(rnd.random())
            x, y = cx + math.cos(a) * rx * r, cy + math.sin(a) * ry * r
        s = rnd.uniform(smin, smax)
        peb.sphere(rnd.choice(pm), (x, y, z0 + s * 0.42), (s * 1.3, s * rnd.uniform(0.62, 0.9), s * 0.58), 1, 0.2, rot=(0, 0, rnd.random() * 3.1))


pebbles(TRX, TRY, TRW / 2 - 0.08, TRD / 2 - 0.06, 120, 0.04, 0.06, 0.12)                 # nampan penuh kerikil
pebbles(HX, HY - D / 2 - 0.5, 0.8, 0.28, 55, 0.0, 0.06, 0.11)              # di depan rumah
pebbles(POLE[0], POLE[1], 0.34, 0.34, 28, 0.0, 0.04, 0.08, 'ellipse')        # kaki tiang
pebbles(-2.0, -0.9, 0.35, 0.35, 16, 0.0, 0.05, 0.09, 'ellipse')
pebbles(-1.1, -2.2, 1.0, 0.3, 120, BOARD_Z + 0.02, 0.06, 0.11)             # di papan, depan blok kiri
pebbles((NX0 + NX1) / 2, -2.05, 0.4, 0.22, 35, BOARD_Z + 0.02, 0.06, 0.11)   # kaki tangga
peb.finish()

# --------------------------------------------------- tanaman boxwood artifisial
mp = MB('plants', g_gar)
boxwood(mp, (-3.55, -0.5, BOARD_Z + 0.78), 1.0, 0.072, 0, BOARD_Z)          # bola besar di papan, kiri depan
for (x, y, h, n) in [(-2.15, 1.15, 0.42, 9), (-0.2, 1.22, 0.4, 9), (2.2, 1.1, 0.4, 8), (-2.2, -1.1, 0.3, 6), (2.3, -1.1, 0.3, 6),
                     (1.05, -1.0, 0.25, 5), (-1.2, -0.45, 0.28, 5), (0.65, 0.95, 0.3, 6), (0.55, 0.0, 0.25, 5), (1.0, 1.4, 0.35, 6)]:
    sprig(mp, x, y, 0.0, h, n)
for (x, y, h, n) in [(3.0, -2.05, 0.5, 8), (2.4, -2.1, 0.45, 7), (3.4, -1.55, 0.4, 7), (-2.9, -1.95, 0.4, 6)]:
    sprig(mp, x, y, BOARD_Z + 0.02, h, n)
mp.finish()

# ----------------------------------------------------------- anchor + efek
def anchor(n, pos):
    return empty(n, ROOT_EMPTY, pos, kind='SPHERE', size=0.05)


anchor('anchor_gas', L(mx, my - 0.06, 0.38))
anchor('anchor_flame', (POLE[0] + 0.1, fy - 0.03, fz))
anchor('anchor_pump', (BOWL[0], BOWL[1], 0.14))
anchor('anchor_buzzer', (bzx, bzy - 0.1, bzz))
anchor('anchor_lcd', (lcx, -1.72, lcz))
anchor('fx_fire', (POLE[0] + ARM * 0.55, POLE[1] - 0.15, 0.05))
anchor('fx_smoke_in', L(mx, my - 0.15, 0.5))
anchor('fx_smoke_out', (HX, HY, APEX + 0.25))
anchor('fx_water', (a1.x, a1.y, a1.z - 0.06))
anchor('fx_alarm', (bzx, bzy - 0.22, bzz))

# --------------------------------------------- pencahayaan/kamera (untuk .blend)
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 4
sun.rotation_euler = (math.radians(50), 0, math.radians(35))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
cam.location = (5.5, -7.0, 4.8)
cam.rotation_euler = (math.radians(58), 0, math.radians(40))
scene.collection.objects.link(cam)
scene.camera = cam
w = bpy.data.worlds.new('World')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.85, 0.9, 0.95, 1)
scene.world = w

# ------------------------------------------------------------------ simpan
bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True)
bpy.ops.object.select_all(action='DESELECT')
for o in COLL.objects:
    o.select_set(True)
bpy.context.view_layer.objects.active = ROOT_EMPTY
bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', use_selection=True, export_extras=True,
                          export_apply=True, export_yup=True, export_cameras=False, export_lights=False,
                          export_image_format='AUTO', export_materials='EXPORT')
print('OK', BLEND, os.path.getsize(BLEND) // 1024, 'KB |', GLB, os.path.getsize(GLB) // 1024, 'KB')
