"""
IL CAVALLO: l'unico pezzo che non si fa al tornio.

Come gli intagliatori: si parte dalla sagoma di profilo, si decide quanto e'
spesso il legno in ogni punto, poi si scavano criniera, occhio, narice e bocca.
Il muso guarda verso -Y in Blender (davanti, nel gioco: verso l'avversario del Bianco lo gira il gioco).
"""
import math
import numpy as np

# Sagoma: u = avanti (muso), z = alto. In senso antiorario partendo dal petto in basso.
SAGOMA = [
    (0.200, 0.262), (0.222, 0.345), (0.214, 0.420), (0.176, 0.490), (0.128, 0.552), (0.104, 0.602),
    # sotto la gola, mandibola e muso
    (0.112, 0.640), (0.150, 0.652), (0.200, 0.646), (0.246, 0.634), (0.284, 0.640), (0.312, 0.664), (0.326, 0.700), (0.322, 0.738),
    # dorso del naso, fronte
    (0.300, 0.776), (0.262, 0.822), (0.222, 0.872), (0.186, 0.924), (0.156, 0.966),
    # ciuffo e orecchie
    (0.134, 1.000), (0.122, 1.052), (0.100, 1.096), (0.072, 1.072), (0.052, 1.030),
    # collo dietro, criniera
    (0.006, 1.020), (-0.058, 0.988), (-0.118, 0.934), (-0.168, 0.862), (-0.206, 0.774), (-0.230, 0.674), (-0.240, 0.570), (-0.236, 0.470), (-0.226, 0.380), (-0.206, 0.262),
]


def chiusa(punti, passi=10):
    p = np.array(punti, float); n = len(p); fuori = []
    for i in range(n):
        a, b, c, d = p[(i - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]
        for t in np.linspace(0, 1, passi, endpoint=False):
            fuori.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(fuori)


def distanza(poli, U, Z):
    """Distanza con segno dalla sagoma: positiva dentro."""
    d = np.full(U.shape, 1e9); dentro = np.zeros(U.shape, bool)
    n = len(poli)
    for i in range(n):
        a, b = poli[i], poli[(i + 1) % n]
        e = b - a; w0, w1 = U - a[0], Z - a[1]
        t = np.clip((w0 * e[0] + w1 * e[1]) / max(e @ e, 1e-12), 0, 1)
        d = np.minimum(d, (w0 - t * e[0]) ** 2 + (w1 - t * e[1]) ** 2)
        c = ((a[1] <= Z) & (b[1] > Z)) | ((b[1] <= Z) & (a[1] > Z))
        with np.errstate(divide='ignore', invalid='ignore'):
            x = a[0] + (Z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])
        dentro ^= c & (U < x)
    return np.where(dentro, np.sqrt(d), -np.sqrt(d))


def gobba(U, Z, u, z, ru, rz, rot=0.0):
    c, s = math.cos(rot), math.sin(rot)
    x, y = (U - u) * c + (Z - z) * s, -(U - u) * s + (Z - z) * c
    return np.exp(-((x / ru) ** 2 + (y / rz) ** 2))


def tratto(U, Z, punti, largo):
    """Un solco che segue una linea spezzata, sfumato ai lati."""
    d = np.full(U.shape, 1e9)
    for a, b in zip(punti, punti[1:]):
        a, b = np.array(a), np.array(b); e = b - a
        t = np.clip(((U - a[0]) * e[0] + (Z - a[1]) * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, np.hypot(U - a[0] - t * e[0], Z - a[1] - t * e[1]))
    return np.exp(-(d / largo) ** 2)


def liscia(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def spessore(U, Z, d):
    """Mezzo spessore del legno in ogni punto del profilo."""
    # Il collo e' largo in basso, la testa stretta, il muso piu' stretto ancora
    w = 0.212 - 0.075 * liscia(0.32, 0.78, Z) - 0.022 * liscia(0.80, 1.05, Z)
    muso = liscia(0.13, 0.30, U) * liscia(0.58, 0.66, Z)
    w = w - 0.040 * muso
    R = 0.120 - 0.030 * liscia(0.55, 0.8, Z)
    k = np.clip(d / R, 0, 1)
    h = w * np.sqrt(np.clip(1 - (1 - k) ** 2, 0, 1))

    # Guancia, arcata dell'occhio, narice, muscolo del collo
    h += 0.030 * gobba(U, Z, 0.128, 0.735, 0.062, 0.066)
    h += 0.026 * gobba(U, Z, 0.170, 0.872, 0.042, 0.020, -0.75)
    h += 0.014 * gobba(U, Z, 0.288, 0.712, 0.028, 0.034)
    h -= 0.014 * gobba(U, Z, 0.222, 0.768, 0.034, 0.050, 0.6)
    h += 0.020 * gobba(U, Z, 0.060, 0.500, 0.075, 0.150, 0.25)
    # L'occhio: un incavo con la pupilla in rilievo
    h -= 0.040 * gobba(U, Z, 0.166, 0.834, 0.030, 0.021, -0.6)
    h += 0.050 * gobba(U, Z, 0.166, 0.834, 0.0155, 0.0135, -0.6)
    # Narice e bocca
    h += 0.012 * gobba(U, Z, 0.292, 0.726, 0.026, 0.022, 0.5)
    h -= 0.046 * gobba(U, Z, 0.298, 0.720, 0.012, 0.016, 0.5)
    h -= 0.034 * tratto(U, Z, [(0.330, 0.682), (0.284, 0.676), (0.240, 0.684), (0.214, 0.700)], 0.0085)
    # La mandibola si stacca dal collo
    h -= 0.026 * tratto(U, Z, [(0.104, 0.612), (0.076, 0.660), (0.064, 0.720), (0.078, 0.786), (0.098, 0.826)], 0.016)

    # La criniera: una fascia dietro, incisa a ciocche che scendono
    lungo = np.clip((Z - 0.30) / 0.75, 0, 1)
    schiena = distanza_schiena(U, Z)
    fascia = 1 - liscia(0.085, 0.108, schiena)
    fascia *= liscia(0.30, 0.38, Z) * (1 - liscia(0.985, 1.03, Z))
    fase = (Z * 1.0 + schiena * 0.95) * 2 * math.pi / 0.098
    ciocche = np.abs(np.sin(fase / 2)) ** 0.62
    h += fascia * (0.002 + 0.028 * ciocche)
    h -= 0.020 * np.exp(-((schiena - 0.100) / 0.0085) ** 2) * liscia(0.32, 0.40, Z) * (1 - liscia(0.97, 1.01, Z))
    return h, lungo


SCHIENA = None


def distanza_schiena(U, Z):
    d = np.full(U.shape, 1e9)
    p = SCHIENA
    for a, b in zip(p, p[1:]):
        e = b - a
        t = np.clip(((U - a[0]) * e[0] + (Z - a[1]) * e[1]) / (e @ e), 0, 1)
        d = np.minimum(d, np.hypot(U - a[0] - t * e[0], Z - a[1] - t * e[1]))
    return d


def testa(bpy, passo=0.0058, bersaglio=5600):
    global SCHIENA
    import openvdb
    poli = chiusa(SAGOMA)
    SCHIENA = chiusa(SAGOMA, 4)[4 * 23:4 * 33]
    m = 4
    u = np.arange(-0.27 - m * passo, 0.36 + m * passo, passo)
    z = np.arange(0.262, 1.13 + m * passo, passo)
    y = np.arange(-0.27 - m * passo, 0.27 + m * passo, passo)
    U, Z = np.meshgrid(u, z, indexing='ij')
    d = distanza(poli, U, Z)
    h, _ = spessore(U, Z, d)
    h = np.where(d > 0, np.maximum(h, 0.0), d * 1.6)
    # f < 0 dentro. Lungo la larghezza il pezzo e' simmetrico
    F = np.abs(y)[None, None, :] - h[:, :, None]
    F = np.where(d[:, :, None] > 0, F, np.sqrt(np.maximum(F, 0) ** 2 + (d[:, :, None]) ** 2))

    # Le orecchie si separano: un cuneo tolto nel mezzo, in alto
    G = np.sqrt((y[None, None, :] / 0.034) ** 2 + (np.maximum(1.040 - Z, -1)[:, :, None] / 0.052) ** 2)
    cuneo = np.where(Z[:, :, None] > 1.040, np.abs(y)[None, None, :] / 0.034, G)
    F = np.maximum(F, (1 - cuneo) * 0.034)
    # Il fondo piatto entra nella base
    F = np.maximum(F, (0.284 - Z)[:, :, None])
    # Due passate di carta vetrata
    for _ in range(2):
        for asse in range(3):
            F = (np.roll(F, 1, asse) + 2 * F + np.roll(F, -1, asse)) / 4
    F[0], F[-1], F[:, 0], F[:, -1], F[:, :, 0], F[:, :, -1] = (passo,) * 6

    g = openvdb.FloatGrid(passo * 4)
    g.copyFromArray(np.clip(F, -passo * 4, passo * 4).astype(np.float32))
    punti, tri, quad = g.convertToPolygons(0.0, 0.0)
    co = np.stack([-(y[0] + punti[:, 2] * passo), -(u[0] + punti[:, 0] * passo), z[0] + punti[:, 1] * passo], 1)
    me = bpy.data.meshes.new('testa')
    facce = [tuple(int(i) for i in f) for f in quad] + [tuple(int(i) for i in f) for f in tri]
    me.from_pydata([tuple(c) for c in co], [], facce); me.validate(); me.update()
    alto = bpy.data.objects.new('testa', me); bpy.context.collection.objects.link(alto)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    bpy.context.view_layer.objects.active = alto
    n = sum(len(p.vertices) - 2 for p in me.polygons)
    mod = alto.modifiers.new('d', 'DECIMATE'); mod.ratio = min(1, bersaglio / n); mod.use_symmetry = True; mod.symmetry_axis = 'X'
    bpy.ops.object.modifier_apply(modifier='d')
    print('TESTA', n, '->', sum(len(p.vertices) - 2 for p in alto.data.polygons))
    return alto
