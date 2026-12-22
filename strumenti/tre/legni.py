"""
I LEGNI E LE PIETRE DELLA SCACCHIERA IN 3D (22.12.2026)

  python strumenti/tre/legni.py <cartella di uscita> [lato in punti]

Niente fotografie e niente scaricato: venature, anelli e pori nascono da rumore
stirato lungo la fibra. Un file per ciascuno dei tre temi del gioco, piu' il
piano del tavolo e la grana che i pezzi leggono nello shader.
"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

USCITA = sys.argv[1]
LATO = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
QUI = os.path.dirname(os.path.abspath(__file__))
os.makedirs(USCITA, exist_ok=True)
rng = np.random.default_rng(101)


def rumore(h, w, sy, sx, seme):
    """Rumore morbido e ripetibile, con grana sy x sx punti (stirato se diversi). Media 0, scarto 1."""
    r = np.random.default_rng(seme).standard_normal((h, w))
    fy, fx = np.fft.fftfreq(h)[:, None], np.fft.rfftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi ** 2) * ((fy * sy) ** 2 + (fx * sx) ** 2))
    n = np.fft.irfft2(np.fft.rfft2(r) * g, s=(h, w))
    return (n - n.mean()) / n.std()


def mischia(a, b, t):
    return a + (b - a) * np.clip(t, 0, 1)[..., None]


def rgb(e):
    return np.array([int(e[i:i + 2], 16) for i in (1, 3, 5)], float)


def legno(h, w, seme, chiaro, medio, scuro, anelli=9.0, pori=0.0, fiamma=1.0, raggi=0.0, scala=1.0):
    """Una tavola: la fibra corre lungo l'altezza. Colori sRGB 0-255."""
    y, x = np.mgrid[0:h, 0:w].astype(float)
    k = 256 * scala
    r = np.random.default_rng(seme)
    # Il taglio passa a lato del midollo: da qui le fiamme al centro della tavola
    cx, incl = w * r.uniform(0.25, 0.75), r.uniform(-0.10, 0.10)
    storto = rumore(h, w, 150 * scala, 60 * scala, seme + 1) * 0.10 * fiamma + rumore(h, w, 48 * scala, 16 * scala, seme + 2) * 0.022
    u = (x - cx) / k + incl * (y - h / 2) / k + storto
    v = 0.34 + 0.16 * np.sin((y / k) * 0.8 + r.uniform(0, 6)) * fiamma
    d = np.sqrt(u ** 2 + v ** 2) * anelli
    f = d % 1.0
    # Primavera chiara che si scurisce piano, estate stretta e scura, stacco netto
    banda = np.where(f < 0.80, (f / 0.80) ** 2.4, 1 - (np.maximum(f - 0.80, 0) / 0.20) ** 0.7)
    forza = 0.62 + 0.38 * np.sin(np.floor(d) * 12.9898 + seme) ** 2
    fibra = rumore(h, w, 90 * scala, 0.9, seme + 3) * 0.55 + rumore(h, w, 34 * scala, 1.8, seme + 4) * 0.45
    larga = rumore(h, w, 260 * scala, 70 * scala, seme + 5)
    t = 0.40 + 0.34 * (banda - 0.4) * forza + 0.105 * fibra + 0.10 * larga
    c = np.where((t < 0.5)[..., None], mischia(chiaro, medio, t * 2), mischia(medio, scuro, (t - 0.5) * 2))
    if pori:
        p = rumore(h, w, 11 * scala, 0.75, seme + 6)
        c *= 1 - pori * np.clip((p - 1.25) / 1.2, 0, 1)[..., None] * (0.55 + 0.45 * banda)[..., None]
    if raggi:
        p = rumore(h, w, 2.0, 7 * scala, seme + 7)
        c *= 1 + raggi * np.clip((p - 1.3) / 1.4, 0, 1)[..., None]
    c *= 1 + 0.012 * rumore(h, w, 0.6, 0.6, seme + 8)[..., None]
    return np.clip(c, 0, 255)


def pietra(h, w, seme, fondo, nube, vena, vene=0.7, scala=1.0):
    """Marmo o onice: nuvole e vene sottili che si spezzano."""
    a = rumore(h, w, 70 * scala, 70 * scala, seme) * 0.7 + rumore(h, w, 26 * scala, 26 * scala, seme + 1) * 0.3
    c = mischia(fondo, nube, 0.5 + 0.34 * a)
    for i, (s, largo, quanto) in enumerate(((95, 0.030, 1.0), (52, 0.040, 0.55), (24, 0.050, 0.28))):
        n = rumore(h, w, s * scala, s * 0.7 * scala, seme + 10 + i) + 0.22 * rumore(h, w, 14 * scala, 14 * scala, seme + 20 + i)
        m = np.clip(0.55 + 0.5 * rumore(h, w, 120 * scala, 120 * scala, seme + 30 + i), 0, 1)
        c = mischia(c, vena, np.exp(-(n / largo) ** 2) * m * quanto * vene)
        c = mischia(c, vena, np.exp(-(n / (largo * 5)) ** 2) * m * quanto * vene * 0.22)
    return np.clip(c * (1 + 0.010 * rumore(h, w, 0.7, 0.7, seme + 40)[..., None]), 0, 255)


# --- I tre temi del gioco, detti in materia ----------------------------------
TEMI = {
    # Avorio & Noce: acero e noce
    'classic': dict(
        chiara=lambda h, w, s: legno(h, w, s, rgb('#E6D5B2'), rgb('#D3BB90'), rgb('#B69568'), 7.5, 0.05, 1.0, 0.05),
        scura=lambda h, w, s: legno(h, w, s, rgb('#7E5C41'), rgb('#61432E'), rgb('#40291B'), 9.0, 0.42, 1.1),
        bordo=lambda h, w, s: legno(h, w, s, rgb('#4C3323'), rgb('#382418'), rgb('#23150D'), 7.0, 0.45, 0.8),
        filo=rgb('#1A0E07'), filetto=rgb('#CBA362'), lettere=rgb('#D6B478')),
    # Onice & Pietra: marmo chiaro e ardesia venata
    'onyx': dict(
        chiara=lambda h, w, s: pietra(h, w, s, rgb('#DEDAD0'), rgb('#C6C1B6'), rgb('#8E877B'), 0.6),
        scura=lambda h, w, s: pietra(h, w, s, rgb('#4E5357'), rgb('#3A3E42'), rgb('#A39F96'), 0.5),
        bordo=lambda h, w, s: pietra(h, w, s, rgb('#1E2022'), rgb('#141517'), rgb('#8A7C62'), 0.45),
        filo=rgb('#0E0F10'), filetto=rgb('#B59A62'), lettere=rgb('#C9AE78')),
    # Verde Torneo: acero e legno tinto di verde
    'club': dict(
        chiara=lambda h, w, s: legno(h, w, s, rgb('#EEE4C2'), rgb('#DFD0A2'), rgb('#C4AE78'), 7.5, 0.05, 1.0, 0.05),
        scura=lambda h, w, s: legno(h, w, s, rgb('#748A52'), rgb('#5B7041'), rgb('#3F5230'), 9.0, 0.34, 1.0),
        bordo=lambda h, w, s: legno(h, w, s, rgb('#4A3320'), rgb('#362415'), rgb('#21150B'), 7.0, 0.45, 0.8),
        filo=rgb('#10150B'), filetto=rgb('#BFA45E'), lettere=rgb('#D5C48C')),
}
LARGO = 9.0      # la tavola intera, in case: 8 di gioco e mezza di bordo per parte


def scacchiera(nome):
    t = TEMI[nome]; n = LATO; k = n / LARGO; b = int(round(k * 0.5)); s = (n - 2 * b) / 8
    img = np.zeros((n, n, 3))
    # Il bordo: quattro listelli tagliati a 45 gradi, ognuno con la fibra nel suo verso
    lung = t['bordo'](n, b + 2, 900)
    yy, xx = np.mgrid[0:n, 0:n]
    for giro in range(4):
        pezza = np.zeros((n, n, 3)); pezza[:, :b + 2] = np.roll(lung, giro * 377, 0)
        m = (xx <= yy) & (xx <= n - 1 - yy) & (xx < b + 2)
        img = np.where(np.rot90(m, giro)[..., None], np.rot90(pezza, giro), img)
    # Le case: ognuna ritagliata in un punto diverso di una tavola grande
    G = int(np.ceil(s)) + 2
    tavole = {c: [t[c](G * 5, G * 4, 100 * i + (7 if c == 'chiara' else 51)) for i in (1, 2)] for c in ('chiara', 'scura')}
    for r in range(8):
        for c in range(8):
            tipo = 'chiara' if (r + c) % 2 == 0 else 'scura'
            tav = tavole[tipo][rng.integers(2)]
            y0, x0 = rng.integers(tav.shape[0] - G), rng.integers(tav.shape[1] - G)
            q = tav[y0:y0 + G, x0:x0 + G]
            if rng.random() < 0.5: q = q[::-1]
            if rng.random() < 0.5: q = q[:, ::-1]
            q = q * rng.uniform(0.94, 1.05)
            a0, a1 = int(round(b + r * s)), int(round(b + (r + 1) * s)); c0, c1 = int(round(b + c * s)), int(round(b + (c + 1) * s))
            img[a0:a1, c0:c1] = q[:a1 - a0, :c1 - c0]
    # Le giunte fra una casa e l'altra: un filo appena piu' scuro
    g = np.abs(((xx - b) / s + 0.5) % 1 - 0.5) * s, np.abs(((yy - b) / s + 0.5) % 1 - 0.5) * s
    dentro = (xx >= b - 1) & (xx <= n - b) & (yy >= b - 1) & (yy <= n - b)
    f = np.exp(-(np.minimum(*g) / (k * 0.0065)) ** 2) * dentro
    img *= (1 - 0.34 * f)[..., None]
    # Il filetto chiaro fra il campo e il bordo, fra due fili scuri
    d = np.maximum(np.abs(xx - (n - 1) / 2), np.abs(yy - (n - 1) / 2)) - (n / 2 - b)
    img = mischia(img, t['filo'], np.clip(1.4 - np.abs(d - k * 0.030) / (k * 0.030) * 1.15, 0, 1) * 0.92)
    img = mischia(img, t['filetto'], np.clip(1.6 - np.abs(d - k * 0.030) / (k * 0.0125), 0, 1) * 0.90)
    im = Image.fromarray(np.clip(img, 0, 255).astype('uint8'))
    # Lettere e numeri, intarsiati: quelli in basso li legge il Bianco, quelli in alto il Nero
    velo = Image.new('L', (n * 2, n * 2), 0); de = ImageDraw.Draw(velo)
    font = ImageFont.truetype(os.path.join(QUI, '..', '..', 'assets', 'caratteri', 'cormorant-garamond-latin.woff2'), int(k * 0.255 * 2))
    try: font.set_variation_by_axes([700])
    except Exception: pass
    m = b * 0.50
    for i in range(8):
        p = b + (i + 0.5) * s
        de.text((p * 2, (n - m) * 2), 'abcdefgh'[i], 255, font, 'mm'); de.text((m * 2, p * 2), '87654321'[i], 255, font, 'mm')
    giu = velo.transpose(Image.ROTATE_180)
    velo2 = Image.new('L', velo.size, 0); de = ImageDraw.Draw(velo2)
    for i in range(8):
        p = b + (i + 0.5) * s
        de.text((p * 2, (n - m) * 2), 'hgfedcba'[i], 255, font, 'mm'); de.text((m * 2, p * 2), '12345678'[i], 255, font, 'mm')
    giu = velo2.transpose(Image.ROTATE_180)
    tutti = Image.fromarray(np.maximum(np.array(velo), np.array(giu))).resize((n, n), Image.LANCZOS)
    im.paste(Image.new('RGB', (n, n), tuple(int(v) for v in t['lettere'])), (0, 0), tutti.point(lambda v: int(v * 0.86)))
    im.save(os.path.join(USCITA, f'scacchiera-{nome}.webp'), quality=84, method=6)
    return im


def tavolo():
    n = 1024
    t = legno(n, n, 4242, rgb('#5B3B26'), rgb('#40281A'), rgb('#26160D'), 5.0, 0.5, 0.9, 0.0, 1.0)
    # Tre assi affiancate, perche' un piano vero e' fatto di assi
    for i, x in enumerate((0, 341, 683)):
        t[:, x:x + 342][:, :min(342, n - x)] *= (0.92, 1.06, 0.99)[i]
        t[:, max(0, x - 1):x + 1] *= 0.55
    # Ripetibile: si sfuma il bordo su se stesso
    m = 96; r = np.linspace(0, 1, m)[:, None, None]
    t[:m] = t[:m] * r + np.roll(t, m, 0)[:m] * (1 - r)
    Image.fromarray(np.clip(t, 0, 255).astype('uint8')).save(os.path.join(USCITA, 'tavolo.webp'), quality=78, method=6)


def grana():
    """Quattro rumori ripetibili in un file: R nuvole, G fibra stirata in verticale, B pori, A niente."""
    n = 256
    def otto(a): return np.clip(127.5 + 48 * a, 0, 255).astype('uint8')
    g = np.stack([otto(rumore(n, n, 14, 14, 1) * 0.75 + rumore(n, n, 5, 5, 2) * 0.35), otto(rumore(n, n, 26, 0.9, 3)), otto(rumore(n, n, 5, 0.7, 4))], 2)
    Image.fromarray(g).save(os.path.join(USCITA, 'grana.png'), optimize=True)


if __name__ == '__main__':
    quali = sys.argv[3].split(',') if len(sys.argv) > 3 else ['classic', 'onyx', 'club', 'tavolo', 'grana']
    for q in quali:
        {'tavolo': tavolo, 'grana': grana}.get(q, lambda: scacchiera(q))()
    print({f: os.path.getsize(os.path.join(USCITA, f)) for f in sorted(os.listdir(USCITA)) if f.endswith(('webp', 'png'))})
