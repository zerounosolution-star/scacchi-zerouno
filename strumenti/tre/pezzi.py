"""
I PEZZI IN 3D (22.12.2026)

  blender --background --factory-startup --python strumenti/tre/pezzi.py -- <cartella di uscita> [foto]

Costruisce i sei pezzi di uno Staunton disegnato da noi: corpi torniti da un
profilo, tagli fatti con le booleane, il cavallo scolpito con una funzione di
distanza. Calcola quanto ogni punto resta in ombra (occlusione) e scrive tutto
in un file solo, piccolo: pezzi.bin + pezzi.json.

Unita': 1 = una casa della scacchiera. L'asse alto e' Z in Blender, Y nel gioco.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cavallo

ARG = sys.argv[sys.argv.index('--') + 1:]
USCITA = ARG[0]
FOTO = 'foto' in ARG
GIRI = 40  # spicchi del tornio


# ---------------------------------------------------------------- il profilo

def curva(punti, passi=5):
    """Catmull-Rom centripeta che passa per tutti i punti."""
    p = [np.array(q, float) for q in punti]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    fuori = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1:i + 3]
        t0 = 0.0
        t1 = t0 + max(np.linalg.norm(p1 - p0) ** 0.5, 1e-4)
        t2 = t1 + max(np.linalg.norm(p2 - p1) ** 0.5, 1e-4)
        t3 = t2 + max(np.linalg.norm(p3 - p2) ** 0.5, 1e-4)
        for k in range(passi):
            t = t1 + (t2 - t1) * k / passi
            a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
            a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
            a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
            b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
            b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
            fuori.append(tuple((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2))
    fuori.append(tuple(p[-2]))
    return fuori


def toro(r, y, R, passi=7):
    """Un anello tondo sporgente."""
    return [(r + R * math.cos(a), y + R * math.sin(a)) for a in np.linspace(-math.pi / 2, math.pi / 2, passi)]


def palla(y, R, da=-65, passi=12):
    return [(R * math.cos(a), y + R * math.sin(a)) for a in np.linspace(math.radians(da), math.pi / 2, passi)]


def smussa(punti, raggio=0.0075):
    """Ogni spigolo vivo prende un piccolo raggio: e' li' che la luce fa il filo."""
    puliti = [punti[0]]
    for q in punti[1:]:
        if math.dist(q, puliti[-1]) > 1e-4:
            puliti.append(q)
    fuori = [puliti[0]]
    for i in range(1, len(puliti) - 1):
        a, b, c = (np.array(puliti[i + d], float) for d in (-1, 0, 1))
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        angolo = math.degrees(math.acos(np.clip(np.dot(u, v) / (lu * lv), -1, 1)))
        if angolo > 152:
            fuori.append(tuple(b)); continue
        s = min(raggio, lu * 0.45, lv * 0.45)
        p, q = b + u / lu * s, b + v / lv * s
        for t in (0, 0.5, 1):
            fuori.append(tuple((1 - t) ** 2 * p + 2 * t * (1 - t) * b + t * t * q))
    fuori.append(puliti[-1])
    return [(max(r, 0.0), y) for r, y in fuori]


def sfoltisci(p, eps=0.0008):
    """Toglie i punti del profilo che non cambiano la forma (Douglas-Peucker)."""
    if len(p) < 3: return list(p)
    a, b = np.array(p[0]), np.array(p[-1]); e = b - a; l = np.linalg.norm(e)
    q = np.array(p[1:-1]) - a
    d = np.abs(q[:, 0] * e[1] - q[:, 1] * e[0]) / l if l > 1e-9 else np.linalg.norm(q, axis=1)
    i = int(np.argmax(d))
    if d[i] < eps: return [p[0], p[-1]]
    return sfoltisci(p[:i + 2], eps)[:-1] + sfoltisci(p[i + 1:], eps)


def piede(R, alto, collo, y_collo):
    """La base di tutti i pezzi: zoccolo, gola, campana, anello."""
    k = alto
    return [(0, 0), (R - 0.02, 0), (R, 0.018), (R, 0.018 + 0.066 * k), (R - 0.016, 0.034 + 0.066 * k),
            (R - 0.036, 0.038 + 0.066 * k), (R - 0.036, 0.054 + 0.066 * k)] + \
        curva([(collo + 0.022 + (R - 0.060 - collo) * f, 0.054 + 0.066 * k + (y_collo - 0.094 - 0.066 * k) * t)
               for f, t in ((1, 0), (0.965, 0.26), (0.80, 0.55), (0.42, 0.82), (0, 1))]) + \
        [(collo + 0.012, y_collo - 0.034)] + toro(collo + 0.006, y_collo - 0.016, 0.0165)


PROFILI = {
    'p': piede(0.300, 0.85, 0.150, 0.262) + curva([(0.142, 0.264), (0.118, 0.33), (0.101, 0.405), (0.097, 0.455), (0.104, 0.485)]) +
         [(0.155, 0.492)] + curva([(0.155, 0.492), (0.170, 0.505), (0.155, 0.518)]) + [(0.112, 0.524), (0.092, 0.532)] + palla(0.640, 0.136, -58, 15),
    'r': piede(0.352, 1.0, 0.222, 0.322) + curva([(0.212, 0.326), (0.186, 0.42), (0.172, 0.53), (0.176, 0.615), (0.190, 0.66)]) +
         [(0.236, 0.668)] + curva([(0.236, 0.668), (0.250, 0.681), (0.236, 0.694)]) + [(0.216, 0.700), (0.216, 0.712)] +
         curva([(0.216, 0.712), (0.226, 0.76), (0.246, 0.80)], 4) + [(0.256, 0.808), (0.256, 0.948), (0.172, 0.948), (0.172, 0.868), (0.0, 0.856)],
    'b': piede(0.335, 1.0, 0.168, 0.318) + curva([(0.158, 0.322), (0.128, 0.43), (0.106, 0.56), (0.101, 0.66), (0.108, 0.715)]) +
         [(0.166, 0.724)] + curva([(0.166, 0.724), (0.182, 0.738), (0.166, 0.752)]) + [(0.124, 0.760)] + toro(0.116, 0.776, 0.014) + [(0.104, 0.794)] +
         curva([(0.104, 0.796), (0.140, 0.842), (0.158, 0.905), (0.147, 0.985), (0.108, 1.065), (0.062, 1.118), (0.036, 1.136)], 6) + palla(1.179, 0.062, -44, 12),
    'q': piede(0.372, 1.12, 0.196, 0.352) + curva([(0.184, 0.356), (0.152, 0.48), (0.126, 0.64), (0.116, 0.78), (0.122, 0.875), (0.136, 0.915)]) +
         [(0.196, 0.926)] + curva([(0.196, 0.926), (0.214, 0.941), (0.196, 0.956)]) + [(0.154, 0.965)] + toro(0.146, 0.983, 0.016) + [(0.134, 1.003)] +
         curva([(0.134, 1.004), (0.140, 1.07), (0.160, 1.16), (0.196, 1.25), (0.226, 1.302)]) + [(0.232, 1.308), (0.222, 1.318), (0.188, 1.300)] +
         curva([(0.186, 1.300), (0.160, 1.335), (0.112, 1.366), (0.062, 1.382), (0.036, 1.386)], 5) + palla(1.441, 0.070, -52, 12),
    'k': piede(0.388, 1.2, 0.208, 0.372) + curva([(0.196, 0.376), (0.164, 0.50), (0.138, 0.67), (0.126, 0.83), (0.131, 0.955), (0.146, 1.005)]) +
         [(0.208, 1.016)] + curva([(0.208, 1.016), (0.228, 1.032), (0.208, 1.048)]) + [(0.166, 1.058)] + toro(0.158, 1.077, 0.017) + [(0.146, 1.098)] +
         curva([(0.146, 1.099), (0.152, 1.165), (0.172, 1.25), (0.199, 1.325), (0.216, 1.362)]) + [(0.226, 1.370), (0.226, 1.388), (0.212, 1.396)] +
         curva([(0.210, 1.396), (0.170, 1.424), (0.110, 1.448), (0.058, 1.460)], 5) + [(0.040, 1.463)] + toro(0.026, 1.478, 0.014, 6) + [(0.0, 1.494)],
}
PROFILI['n'] = piede(0.350, 1.0, 0.252, 0.286) + [(0.236, 0.292), (0.0, 0.292)]


def tornio(nome, profilo, giri=GIRI):
    bm = bmesh.new()
    anelli = []
    for r, y in profilo:
        if r < 1e-5:
            anelli.append([bm.verts.new((0, 0, y))])
        else:
            anelli.append([bm.verts.new((r * math.cos(2 * math.pi * k / giri), r * math.sin(2 * math.pi * k / giri), y)) for k in range(giri)])
    for a, b in zip(anelli, anelli[1:]):
        for k in range(giri):
            j = (k + 1) % giri
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], b[j], b[k]))
            elif len(b) == 1: bm.faces.new((a[k], a[j], b[0]))
            else: bm.faces.new((a[k], a[j], b[j], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return oggetto(nome, bm)


def oggetto(nome, bm):
    me = bpy.data.meshes.new(nome)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(nome, me)
    bpy.context.collection.objects.link(ob)
    return ob


def scatola(nome, dim, pos, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos, rotation=rot)
    ob = bpy.context.object; ob.name = nome; ob.scale = dim
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def sfera(pos, r, seg=28):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=pos)
    return bpy.context.object


def applica(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def booleana(ob, altro, op):
    m = ob.modifiers.new('b', 'BOOLEAN'); m.operation = op; m.object = altro; m.solver = 'EXACT'
    applica(ob)
    bpy.data.objects.remove(altro, do_unlink=True)


def smusso(ob, larghezza, angolo=38, segmenti=2):
    m = ob.modifiers.new('s', 'BEVEL'); m.width = larghezza; m.segments = segmenti
    m.limit_method = 'ANGLE'; m.angle_limit = math.radians(angolo); m.use_clamp_overlap = True
    applica(ob)


def unisci(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    return obs[0]


def croce():
    """
    La croce del re: bracci che si allargano, come nelle serie da torneo. Piu' grande del
    vero: sul telefono si guarda quasi dall'alto, ed e' l'unica cosa che distingue re e donna.
    """
    s, l = 0.040, 0.082
    A, B, y0 = 0.150, 0.168, 1.630
    p = [(-s, -s), (-l, -A), (l, -A), (s, -s), (B, -l), (B, l), (s, s), (l, A), (-l, A), (-s, s), (-B, l), (-B, -l)]
    bm = bmesh.new()
    d = 0.050
    fr = [bm.verts.new((x, -d, y0 + z)) for x, z in p]
    re = [bm.verts.new((x, d, y0 + z)) for x, z in p]
    bm.faces.new(fr); bm.faces.new(list(reversed(re)))
    for i in range(len(p)):
        j = (i + 1) % len(p)
        bm.faces.new((fr[j], fr[i], re[i], re[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = oggetto('croce', bm)
    smusso(ob, 0.008, 30, 3)
    return ob


def pezzo(t):
    corpo = tornio(t, sfoltisci(smussa(PROFILI[t])), 32 if t == 'p' else GIRI)
    if t == 'r':
        for k in range(3):
            booleana(corpo, scatola('taglio', (0.9, 0.082, 0.2), (0, 0, 0.880 + 0.1), (0, 0, math.pi / 3 * k + math.pi / 6)), 'DIFFERENCE')
        smusso(corpo, 0.006, 50, 2)
    if t == 'q':
        for k in range(9):
            a = 2 * math.pi * k / 9
            booleana(corpo, sfera((0.250 * math.cos(a), 0.250 * math.sin(a), 1.346), 0.080, 16), 'DIFFERENCE')
        smusso(corpo, 0.004, 50, 2)
    if t == 'b':
        booleana(corpo, scatola('taglio', (0.4, 0.058, 0.20), (0, -0.108, 1.052), (math.radians(52), 0, 0)), 'DIFFERENCE')
        smusso(corpo, 0.004, 50, 2)
    if t == 'k':
        corpo = unisci([corpo, croce()])
    if t == 'n':
        corpo = unisci([corpo, cavallo.testa(bpy)])
    return corpo


# ---------------------------------------------------------------- l'ombra propria

def raggi(n):
    """Direzioni sparse bene sulla mezza sfera, pesate col coseno."""
    fuori = []
    for i in range(n):
        u, v = (i + 0.5) / n, (i * 0.61803398875) % 1
        r = math.sqrt(u); f = 2 * math.pi * v
        fuori.append((r * math.cos(f), r * math.sin(f), math.sqrt(1 - u)))
    return fuori


def occlusione(verts, norms, tris, n=72):
    """Quanta luce arriva a ogni punto, col pezzo posato sulla scacchiera."""
    g = 3.0
    v = [tuple(p) for p in verts] + [(-g, -g, -0.002), (g, -g, -0.002), (g, g, -0.002), (-g, g, -0.002)]
    k = len(verts)
    f = [tuple(int(i) for i in t) for t in tris] + [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    bvh = BVHTree.FromPolygons(v, f)
    R = raggi(n)
    ao = np.zeros(len(verts))
    for i, (p, nn) in enumerate(zip(verts, norms)):
        N = Vector(nn); P = Vector(p) + N * 0.0035
        T = N.orthogonal().normalized(); B = N.cross(T)
        libero = 0.0
        for a, b, c in R:
            colpo = bvh.ray_cast(P, T * a + B * b + N * c, 1.1)
            libero += 1.0 if colpo[0] is None else min(1.0, (colpo[3] / 1.1) ** 0.8) * 0.85
        ao[i] = libero / n
    return ao


# ---------------------------------------------------------------- dal modello al file

def estrai(ob, t):
    """Vertici, normali e triangoli. Le normali seguono la superficie; gli spigoli veri restano spigoli."""
    me = ob.data
    for p in me.polygons: p.use_smooth = True
    try: me.set_sharp_from_angle(angle=math.radians(52))
    except AttributeError: pass
    m = ob.modifiers.new('t', 'TRIANGULATE'); m.keep_custom_normals = True
    applica(ob)
    me = ob.data
    norm = np.zeros(len(me.loops) * 3); me.corner_normals.foreach_get('vector', norm); norm = norm.reshape(-1, 3)
    vi = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', vi)
    co = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    mappa, verts, norms, idx = {}, [], [], []
    for l in range(len(vi)):
        q = tuple(np.round(norm[l] * 40).astype(int))
        chiave = (int(vi[l]),) + q
        if chiave not in mappa:
            mappa[chiave] = len(verts); verts.append(co[vi[l]]); norms.append(norm[l])
        idx.append(mappa[chiave])
    tri = np.array(idx).reshape(-1, 3)
    v = np.array(verts)
    area = np.linalg.norm(np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]), axis=1)
    return v, np.array(norms), tri[area > 1e-9]


def scrivi(pezzi):
    """Interi piccoli: posizioni a 16 bit, normali a 8, ombra a 8. Y in alto."""
    blob, indice = bytearray(), {}
    for t, (v, n, tri, ao) in pezzi.items():
        v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1); n = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1)
        minimo, massimo = v.min(0), v.max(0)
        q = np.round((v - minimo) / (massimo - minimo) * 65535).astype('<u2')
        nq = np.clip(np.round(n / np.linalg.norm(n, axis=1, keepdims=True) * 127), -127, 127).astype('i1')
        aq = np.clip(np.round(ao * 255), 0, 255).astype('u1')
        voce = {'vertici': len(v), 'triangoli': len(tri), 'min': [round(float(x), 5) for x in minimo], 'max': [round(float(x), 5) for x in massimo]}
        for nome, dati in (('pos', np.concatenate([q, np.zeros((len(q), 1), '<u2')], 1)),
                           ('nor', np.concatenate([nq, aq[:, None].view('i1')], 1)), ('tri', tri.astype('<u2'))):
            while len(blob) % 4: blob.append(0)
            voce[nome] = len(blob); blob += dati.tobytes()
        indice[t] = voce
    os.makedirs(USCITA, exist_ok=True)
    open(os.path.join(USCITA, 'pezzi.bin'), 'wb').write(blob)
    json.dump(indice, open(os.path.join(USCITA, 'pezzi.json'), 'w'), separators=(',', ':'))
    print('PESO', len(blob), {t: (i['vertici'], i['triangoli']) for t, i in indice.items()})


def foto(obs):
    """Una foto svelta di controllo: forma, non materiali."""
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'MATCAP'
    try: sc.display.shading.studio_light = 'clay_brown.exr'
    except TypeError: pass
    sc.display.shading.show_cavity = True
    sc.display.shading.show_object_outline = False
    for i, ob in enumerate(obs): ob.location.x = (i - 2.5) * 0.92
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); bpy.context.collection.objects.link(cam)
    cam.data.type = 'PERSP'; cam.data.lens = 85
    sc.camera = cam
    sc.render.resolution_x, sc.render.resolution_y = 1500, 560
    for nome, pos, mira in (('fronte', (0, -13.5, 3.2), (0, 0, 0.72)), ('gioco', (0, -9.5, 9.5), (0, 0, 0.5))):
        cam.location = pos
        cam.rotation_euler = (Vector(mira) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(USCITA, f'foto-{nome}.png')
        bpy.ops.render.render(write_still=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
obs, pezzi = [], {}
for t in 'prnbqk':
    ob = pezzo(t)
    v, n, tri = estrai(ob, t)
    pezzi[t] = (v, n, tri, np.ones(len(v)) if FOTO else occlusione(v, n, tri))
    obs.append(ob)
if FOTO: foto(obs)
scrivi(pezzi)
