"""Membuat tekstur prosedural seamless (albedo + normal) untuk model maket.
Jalankan: python3 blender/make_textures.py   -> menulis blender/textures/*.jpg
Hanya butuh numpy + Pillow. Seed tetap supaya hasil dapat diulang.
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)


def pnoise(n, beta=2.0, seed=None):
    """Noise periodik 1/f^beta (seamless) dinormalisasi 0..1."""
    r = np.random.default_rng(seed) if seed is not None else rng
    f = np.fft.fftfreq(n)
    fx, fy = np.meshgrid(f, f)
    k = np.sqrt(fx ** 2 + fy ** 2)
    k[0, 0] = 1
    spec = (r.normal(size=(n, n)) + 1j * r.normal(size=(n, n))) / (k ** (beta / 2))
    spec[0, 0] = 0
    a = np.real(np.fft.ifft2(spec))
    a -= a.min()
    return a / a.max()


def lerp(c0, c1, t):
    c0 = np.array(c0, float) / 255
    c1 = np.array(c1, float) / 255
    return c0 + (c1 - c0) * t[..., None]


def normal_from_height(h, strength=2.5):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    nz = np.ones_like(h)
    ln = np.sqrt(gx ** 2 + gy ** 2 + nz ** 2)
    n = np.stack([-gx / ln, gy / ln, nz / ln], -1)
    return n * 0.5 + 0.5


def save(name, arr, q=90):
    img = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))
    img.save(os.path.join(OUT, name + '.jpg'), quality=q, optimize=True)
    print('tekstur', name, os.path.getsize(os.path.join(OUT, name + '.jpg')) // 1024, 'KB')


def planks(n, count, c0, c1, gap=0.012, grain=18, seed=0, ring=6):
    """Papan kayu horizontal: tiap papan punya warna sedikit beda + urat kayu."""
    y = np.arange(n)[:, None] / n
    x = np.arange(n)[None, :] / n
    idx = np.floor(y * count).astype(int) % count
    r = np.random.default_rng(seed)
    tone = r.uniform(0.0, 1.0, count)[idx[:, 0]][:, None] * np.ones((1, n))
    off = r.uniform(0, 1, count)[idx[:, 0]][:, None]
    wob = pnoise(n, 3.2, seed + 1)
    # urat memanjang: noise di-stretch pada sumbu x
    base = pnoise(n, 2.4, seed + 2)
    stretched = np.roll(base, 0, 1)
    streak = 0.5 + 0.5 * np.sin(((y * count * ring) + wob * 3.0 + off * 9) * 2 * np.pi)
    fine = pnoise(n, 1.2, seed + 3)
    h = 0.45 * streak + 0.35 * stretched + 0.2 * fine
    t = np.clip(0.55 * h + 0.45 * tone, 0, 1)
    col = lerp(c0, c1, t)
    fy = (y * count) % 1.0
    seam = np.minimum(fy, 1 - fy)
    edge = np.clip(seam / gap, 0, 1)[:, :1] * np.ones((1, n))
    col *= (0.55 + 0.45 * edge[..., None])
    height = h * 0.4 + edge * 0.6
    # sambungan papan acak
    for i in range(count):
        cx = int(r.uniform(0, n))
        rows = (idx[:, 0] == i)
        col[rows, cx:cx + 2] *= 0.6
        height[rows, cx:cx + 2] -= 0.3
    return col, height


def shingles(n, rows, cols, seed=3):
    r = np.random.default_rng(seed)
    y = np.arange(n)[:, None] / n
    x = np.arange(n)[None, :] / n
    ri = np.floor(y * rows).astype(int)
    shift = r.uniform(0, 1, rows)[ri[:, 0]][:, None]
    xs = (x * cols + shift) % cols
    ci = np.floor(xs).astype(int)
    tone = r.uniform(0, 1, (rows, cols))[ri[:, 0][:, None] % rows, ci % cols]
    fy = (y * rows) % 1.0
    fxp = xs % 1.0
    grain = pnoise(n, 2.2, seed + 1)
    t = np.clip(0.55 * tone + 0.45 * grain, 0, 1)
    col = lerp((104, 66, 38), (170, 118, 70), t)
    # bayangan ujung bawah sirap + celah vertikal
    shade = 0.55 + 0.45 * np.clip(fy * 1.6, 0, 1)
    gap = np.clip(np.minimum(fxp, 1 - fxp) / 0.03, 0, 1)
    col *= (shade * (0.6 + 0.4 * gap))[..., None]
    h = shade * 0.7 + gap * 0.3 + grain * 0.15
    return col, h


def gravel(n, seed=5):
    r = np.random.default_rng(seed)
    pts = r.uniform(0, 1, (900, 2))
    cols = r.uniform(0, 1, 900)
    yy, xx = np.mgrid[0:n, 0:n] / n
    best = np.full((n, n), 9.0)
    second = np.full((n, n), 9.0)
    which = np.zeros((n, n), int)
    for i, (px, py) in enumerate(pts):
        dx = np.abs(xx - px); dx = np.minimum(dx, 1 - dx)
        dy = np.abs(yy - py); dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx ** 2 + dy ** 2)
        m = d < best
        second = np.where(m, best, np.minimum(second, d))
        which = np.where(m, i, which)
        best = np.where(m, d, best)
    edge = np.clip((second - best) * 90, 0, 1)
    tone = cols[which]
    col = lerp((150, 140, 125), (232, 224, 208), tone)
    spec = pnoise(n, 1.0, seed + 1)
    col *= (0.82 + 0.3 * spec)[..., None]
    col *= (0.45 + 0.55 * edge)[..., None]
    h = np.clip(1 - best * 34, 0, 1) * 0.8 + edge * 0.2
    return np.clip(col, 0, 1), h


def leaf(n, c0, c1, seed):
    a = pnoise(n, 2.6, seed)
    b = pnoise(n, 1.1, seed + 1)
    t = np.clip(0.65 * a + 0.35 * b, 0, 1)
    col = lerp(c0, c1, t)
    # urat daun halus
    v = 0.5 + 0.5 * np.sin(np.arange(n)[None, :] / n * 2 * np.pi * 28 + a * 6)
    col *= (0.88 + 0.12 * v)[..., None]
    return col, a * 0.6 + b * 0.4


def fabric(n, c0, c1, seed):
    y, x = np.mgrid[0:n, 0:n]
    w = 0.5 + 0.25 * np.sin(x * 2 * np.pi / 4) + 0.25 * np.sin(y * 2 * np.pi / 4)
    t = np.clip(0.6 * w + 0.4 * pnoise(n, 1.5, seed), 0, 1)
    return lerp(c0, c1, t), w


def cream(n, seed):
    a = pnoise(n, 1.6, seed)
    return lerp((236, 230, 218), (250, 247, 240), a), a * 0.3


def brushed(n, seed):
    base = pnoise(n, 2.2, seed)
    line = pnoise(n, 0.2, seed + 1)
    t = 0.6 * line + 0.4 * base
    return lerp((150, 154, 160), (205, 209, 214), t), t * 0.2


def concrete(n, seed):
    a = pnoise(n, 2.0, seed)
    b = pnoise(n, 0.9, seed + 1)
    return lerp((150, 150, 148), (205, 203, 198), 0.5 * a + 0.5 * b), a * 0.5 + b * 0.5


def write_pair(name, col, h, nstrength=2.0, normal=True):
    save(name, col)
    if normal:
        save(name + '_n', normal_from_height(h, nstrength), q=88)


N = 1024
c, h = planks(N, 8, (150, 98, 52), (214, 160, 98), seed=1, ring=5)
write_pair('wood_wall', c, h, 3.0)
c, h = planks(N, 6, (96, 60, 32), (160, 106, 60), gap=0.018, seed=11, ring=4)
write_pair('wood_floor', c, h, 3.0)
c, h = planks(512, 4, (70, 42, 24), (118, 76, 44), gap=0.02, seed=21, ring=7)
write_pair('wood_dark', c, h, 2.0)
c, h = planks(512, 10, (232, 232, 228), (252, 252, 250), gap=0.01, seed=31, grain=8, ring=3)
write_pair('wood_white', c, h, 1.5)
c, h = shingles(N, 8, 6)
write_pair('shingle', c, h, 3.5)
c, h = gravel(N)
write_pair('gravel', c, h, 5.0)
c, h = leaf(512, (38, 98, 34), (110, 178, 72), 41)
write_pair('leaf_a', c, h, 1.5, normal=False)
c, h = leaf(512, (22, 78, 40), (74, 140, 70), 43)
write_pair('leaf_b', c, h, 1.5, normal=False)
c, h = leaf(512, (92, 138, 40), (170, 200, 84), 45)
write_pair('leaf_c', c, h, 1.5, normal=False)
c, h = fabric(512, (62, 86, 112), (112, 140, 170), 51)
write_pair('fabric_blue', c, h, 2.0)
c, h = fabric(512, (150, 60, 50), (206, 108, 90), 53)
write_pair('fabric_red', c, h, 2.0, normal=False)
c, h = cream(512, 61)
write_pair('base_cream', c, h, 1.0, normal=False)
c, h = brushed(512, 71)
write_pair('metal_brushed', c, h, 1.0, normal=False)
c, h = concrete(512, 81)
write_pair('concrete', c, h, 2.0, normal=False)


# ---- tekstur tambahan v1.4: meniru foto miniatur (triplek laser-cut + plastik karton bergelombang)
def plywood(n, seed):
    y = np.arange(n)[:, None] / n
    wob = pnoise(n, 3.0, seed)
    base = pnoise(n, 2.0, seed + 1)
    fine = pnoise(n, 0.6, seed + 2)
    streak = 0.5 + 0.5 * np.sin((y * 38 + wob * 5.0) * 2 * np.pi)
    t = np.clip(0.35 * streak + 0.35 * base + 0.3 * fine, 0, 1)
    col = lerp((226, 200, 156), (246, 228, 190), t)
    col *= (0.96 + 0.04 * np.sin((y * 150 + wob * 9) * 2 * np.pi))[..., None]
    return col, t * 0.5


def corrugated(n, seed, vertical=True, flutes=16):
    """Plastik karton: warna putih sedikit kelabu, alur gelombang halus."""
    x = np.arange(n)[None, :] / n if vertical else np.arange(n)[:, None] / n
    wave = 0.5 + 0.5 * np.cos(x * flutes * 2 * np.pi) * np.ones((n, n))
    dirt = pnoise(n, 2.4, seed)
    t = np.clip(0.55 * dirt + 0.45 * (1 - wave), 0, 1)
    col = lerp((244, 244, 242), (218, 221, 223), t)
    return col, wave


c, h = plywood(N, 91)
write_pair('plywood', c, h, 1.2)
c, h = corrugated(512, 93, True)
write_pair('corr_v', c, h, 3.0)
c, h = corrugated(512, 95, False)
write_pair('corr_h', c, h, 3.0)
