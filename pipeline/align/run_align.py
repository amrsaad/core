#!/usr/bin/env python3
"""Rechenlauf der erzwungenen Ausrichtung, Teil 1 (nur akustisches Modell, KEIN Text).

Aufruf (Workflow align.yml):  python3 pipeline/align/run_align.py run --jobs jobs/align.json --chunk I --chunks N --pub keys/align.pub --out work/out
Selbsttest ohne Netz und ohne Modell:  python3 pipeline/align/run_align.py selftest

Je Folge: Datei einmal laden, Dauer und Bitratenart prüfen, je Fenster exakt schneiden (16 kHz mono, 3 s Rand), Emissionen von
torchaudio.pipelines.MMS_FA als int8-Log-Wahrscheinlichkeiten, Pausen und Einsätze (5-ms-Pegel, wie silence.yml), seekShift gegen den alten
Schnitt (-ss vor -i), optional Versatztest K2 (5 Mal 0,8 s Stille eingefügt, Emissionen erneut). Das Ergebnis wird hybrid verschlüsselt
(AES-256-GCM, Schlüssel mit RSA-OAEP/SHA-256 und keys/align.pub) und als eine Datei abgelegt. Unverschlüsselt bleibt nur stats.json (Zahlen).

Datenschutz: In Logs, Fehlertexten und Artefakten stehen nur Zähler und Hash-IDs, nie eine URL. Audio wird am Ende gelöscht und nie hochgeladen.
Paketformat (nach Entschlüsselung JSON, UTF-8):
  {"v":1,"model":"MMS_FA","labels":[...echte Liste des Modells ohne Stern...],"hop":<s je Frame>,"scale":<Skala>,"normalize":bool,"torch":"..","torchaudio":"..",
   "jobs":[{"id":..,"len":..,"probe":{...},"windows":[{"a","b","cutA","cutB","T","V","em":<zlib+base64 int8>,"ref","sil":{"24":[],"30":[],"36":[]},"onsets":[..],
   "seekShift","seekConf","k2":{"inserts":[..],"gap":0.8,"T":..,"em":..}}],"err":[{"w":i,"err":".."}]}]}
Verpackung: b'ALG1' | u16 Länge | RSA-OAEP-verpackter AES-Schlüssel | 12 Byte Nonce | AES-GCM (AAD = b'ALG1')."""
import argparse, base64, gzip, hashlib, json, os, random, shutil, struct, subprocess, sys, time, zlib
import numpy as np

SR = 16000
HOP = 320                # Samples je Frame des Modells (20 ms)
MARGIN_S = 3.0           # Rand vor und nach dem Fenster
SCALE = 0.16             # int8-Quantisierung der Log-Wahrscheinlichkeiten: Wert * SCALE (untere Grenze etwa -20,3)
CHUNK_S = 30             # Emissionen in Stücken von 30 s mit 2 s Überlappung (Speicher), CHUNK_S * SR muss ein Vielfaches von HOP sein
OVERLAP_S = 2
K2_INSERTS = 5
K2_GAP_S = 0.8
LEN_TOL_S = 1.0
SEEK_LAG_S = 20.0
MAGIC = b'ALG1'


# ---------- Schnitt ----------

def cut_cmd(path, a, dur, exact=True):
    """exact=True: -ss NACH -i (dekodiert bis zur Stelle, sample-genau). exact=False: -ss VOR -i (schneller Sprung, so schnitten die alten Läufe)."""
    head = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-nostdin']
    tail = ['-t', str(round(dur, 3)), '-vn', '-ac', '1', '-ar', str(SR), '-f', 's16le', '-']
    ss = ['-ss', str(round(a, 3))]
    return head + (['-i', path] + ss if exact else ss + ['-i', path]) + tail


def cut(path, a, dur, exact=True, timeout=900):
    try:
        r = subprocess.run(cut_cmd(path, a, dur, exact), capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None
    if r.returncode != 0 or not r.stdout:
        return None
    return np.frombuffer(r.stdout, dtype=np.int16).astype(np.float32) / 32768.0


def window_cut(a, b, total):
    """Schnittgrenzen mit Rand. total = Dauer der Datei (oder None)."""
    ca = max(0.0, a - MARGIN_S)
    cb = b + MARGIN_S if total is None else min(total, b + MARGIN_S)
    return ca, cb


# ---------- Messungen auf dem Schnitt ----------

def pauses_onsets(x, a):
    """Wie silence.yml: Pausen (10-ms-Pegel, Referenz 95. Perzentil, Stille = 24/30/36 dB darunter, mindestens 0,2 s) und akustische Einsätze (5-ms-Pegel).
    Zeiten = a + Position. Rückgabe (ref, sil, onsets) oder None bei zu wenig Audio."""
    n = len(x) // 160
    if n < 100:
        return None
    db = 20 * np.log10(np.sqrt((x[:n * 160].reshape(n, 160) ** 2).mean(axis=1)) + 1e-7)
    ref = float(np.percentile(db, 95))
    sil = {'24': [], '30': [], '36': []}
    for rel in (24, 30, 36):
        low = db < ref - rel
        i = 0
        while i < n:
            if low[i]:
                j = i
                while j < n and low[j]:
                    j += 1
                if j - i >= 20:
                    sil[str(rel)].append([round(a + i * 0.01, 2), round(a + j * 0.01, 2)])
                i = j
            else:
                i += 1
    m5 = len(x) // 80
    d5 = 20 * np.log10(np.sqrt((x[:m5 * 80].reshape(m5, 80) ** 2).mean(axis=1)) + 1e-7)
    sp = d5 > ref - 40
    onsets, quiet, k = [], 0, 0
    while k < m5:
        if sp[k]:
            j = k
            while j < m5 and sp[j]:
                j += 1
            if quiet >= 30 and j - k >= 8:
                onsets.append(round(a + k * 0.005, 3))
            quiet = 0
            k = j
        else:
            quiet += 1
            k += 1
    return round(ref, 1), sil, onsets


def seek_shift(x, y, lag_s=SEEK_LAG_S):
    """Kreuzkorrelation der 10-ms-Hüllkurven. x = exakter Schnitt, y = Schnitt mit -ss vor -i, beide ab derselben angeforderten Zeit.
    Ergebnis d in Sekunden: y[t] entspricht x[t + d], also positiv = der alte Schnitt beginnt d Sekunden später im Audio als angefordert.
    Rückgabe (d, Korrelationskoeffizient am Maximum) oder (None, None)."""
    def env(z):
        n = len(z) // 160
        e = np.sqrt((z[:n * 160].reshape(n, 160) ** 2).mean(axis=1))
        return e - e.mean()
    if x is None or y is None:
        return None, None
    ex, ey = env(x), env(y)
    if len(ex) < 50 or len(ey) < 50:
        return None, None
    n = len(ex) + len(ey)
    r = np.fft.irfft(np.fft.rfft(ex, n) * np.conj(np.fft.rfft(ey, n)), n)
    L = int(lag_s * 100)
    lags = np.arange(-L, L + 1)
    vals = r[lags % n]
    k = int(np.argmax(vals))
    norm = float(np.sqrt((ex ** 2).sum() * (ey ** 2).sum())) or 1.0
    return round(float(lags[k]) * 0.01, 2), round(float(vals[k]) / norm, 3)


def insert_silence(x, positions_s, gap_s=K2_GAP_S):
    """Fügt je Position (Sekunden ab Schnittanfang, Originalzeitachse) gap_s Stille ein. Länge neu = alt + gap * Zahl."""
    pos = sorted(int(round(p * SR)) for p in positions_s)
    out, last = [], 0
    for p in pos:
        out += [x[last:p], np.zeros(int(round(gap_s * SR)), dtype=np.float32)]
        last = p
    out.append(x[last:])
    return np.concatenate(out)


def k2_positions(job_id, a, n, length_s):
    """Fünf zufällige, aber reproduzierbare Stellen (mindestens 1 s vom Rand und 1 s voneinander)."""
    rnd = random.Random(f'{job_id}:{a}')
    for _ in range(1000):
        p = sorted(round(rnd.uniform(1.0, max(1.0, length_s - 1.0)), 2) for _ in range(n))
        if all(q - p_ >= 1.0 for p_, q in zip(p, p[1:])):
            return p
    return [round(1.0 + i * (length_s - 2.0) / max(1, n), 2) for i in range(n)]


# ---------- Emissionen ----------

def stitch_emissions(run, n_samples, ch=CHUNK_S * SR, ov=OVERLAP_S * SR, hop=HOP):
    """Emissionen in Stücken: run(start, stop) -> (Frames, V) für die Samples [start, stop). Gewertet wird nur der Kern jedes Stücks, die
    Überlappung dient als Kontext. ch und ov sind Vielfache von hop, damit die Frames auf dasselbe Raster fallen wie bei einem Durchgang."""
    assert ch % hop == 0 and ov % hop == 0
    if n_samples <= ch + 2 * ov:
        return run(0, n_samples)
    parts, s0 = [], 0
    while s0 < n_samples:
        s1 = min(n_samples, s0 + ch)
        r0, r1 = max(0, s0 - ov), min(n_samples, s1 + ov)
        em = run(r0, r1)
        first = (s0 - r0) // hop
        parts.append(em[first:] if s1 >= n_samples else em[first:first + (s1 - s0) // hop])
        s0 = s1
    return np.concatenate(parts)


def quantize(logp):
    return np.clip(np.round(np.asarray(logp, dtype=np.float32) / SCALE), -127, 0).astype(np.int8)


def enc_em(q):
    return base64.b64encode(zlib.compress(np.ascontiguousarray(q, dtype=np.int8).tobytes(), 9)).decode('ascii')


class Model:
    """Hüllklasse um torchaudio.pipelines.MMS_FA. Wird nur im echten Lauf geladen (torch/torchaudio nur dort installiert)."""

    def __init__(self):
        import torch, torchaudio
        self.torch = torch
        torch.set_num_threads(os.cpu_count() or 2)
        bundle = torchaudio.pipelines.MMS_FA
        try:
            labels = list(bundle.get_labels(star=None))
        except TypeError:
            labels = [c for c in bundle.get_labels() if c != '*']
        try:
            self.model = bundle.get_model(with_star=False)
        except TypeError:
            self.model = bundle.get_model()
        self.model.eval()
        self.labels = labels
        self.normalize = bool(getattr(bundle, '_normalize_waveform', True))
        self.sr = int(bundle.sample_rate)
        self.versions = {'torch': torch.__version__, 'torchaudio': torchaudio.__version__}
        assert self.sr == SR, 'Abtastrate des Modells'

    def emissions(self, x):
        """x: float32 mono 16 kHz. Rückgabe Log-Wahrscheinlichkeiten (Frames, V) als float32 (Normalisierung über das ganze Fenster)."""
        torch = self.torch
        if self.normalize:
            x = (x - x.mean()) / (x.std() + 1e-7)

        def run(r0, r1):
            with torch.inference_mode():
                w = torch.from_numpy(np.ascontiguousarray(x[r0:r1]))[None, :]
                em = self.model(w)[0]
                em = torch.log_softmax(em, dim=-1)[0]
            return em.numpy().astype(np.float32)
        return stitch_emissions(run, len(x))


# ---------- Verschlüsselung ----------

def encrypt_package(plain, pub_pem):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    key, nonce = os.urandom(32), os.urandom(12)
    pub = serialization.load_pem_public_key(pub_pem)
    wrapped = pub.encrypt(key, padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return MAGIC + struct.pack('>H', len(wrapped)) + wrapped + nonce + AESGCM(key).encrypt(nonce, plain, MAGIC)


def _decrypt_for_selftest(blob, priv_pem):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    (n,) = struct.unpack('>H', blob[4:6])
    priv = serialization.load_pem_private_key(priv_pem, password=None)
    key = priv.decrypt(blob[6:6 + n], padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
    return AESGCM(key).decrypt(blob[6 + n:18 + n], blob[18 + n:], MAGIC)


# ---------- Verteilung auf Matrix-Einträge (gleiche Regel wie chunk_jobs im privaten Repo) ----------

def job_weight(job):
    return 30 + sum(b - a + 2 * MARGIN_S for a, b in job['windows'])


def chunk_jobs(jobs, n_max=20):
    n = max(1, min(n_max, len(jobs)))
    bins, load = [[] for _ in range(n)], [0.0] * n
    for j in sorted(jobs, key=lambda j: (-job_weight(j), j['id'])):
        i = min(range(n), key=lambda k: (load[k], k))
        bins[i].append(j)
        load[i] += job_weight(j)
    return [sorted(b, key=lambda j: j['id']) for b in bins]


# ---------- Datei prüfen und laden ----------

def download(url, path):
    """Mit curl, URL nie in Ausgabe. -s ohne -S: keine Fehlertexte (die enthalten Hostnamen). Rückgabe: Exit-Code."""
    r = subprocess.run(['curl', '-f', '-s', '-L', '--retry', '3', '--max-time', '900', '-A', 'Mozilla/5.0', '-o', path, url], capture_output=True)
    return r.returncode


def probe(path):
    """Dauer, Codec und Bitratenart. CBR/VBR aus den Paketgrößen der ersten 300 Pakete (konstant = CBR), soweit ffprobe es hergibt."""
    out = {'duration': None, 'codec': None, 'bitrate': None, 'kind': 'unknown'}
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,bit_rate:stream=codec_name', '-of', 'json', path], capture_output=True, timeout=120)
        d = json.loads(r.stdout or b'{}')
        out['duration'] = float(d['format']['duration'])
        out['bitrate'] = int(d['format']['bit_rate']) if d['format'].get('bit_rate') else None
        out['codec'] = (d.get('streams') or [{}])[0].get('codec_name')
        r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-read_intervals', '%+#300', '-show_entries', 'packet=size', '-of', 'csv=p=0', path],
                           capture_output=True, timeout=120)
        sizes = [int(s) for s in r.stdout.decode().split() if s.strip().isdigit()]
        if len(sizes) >= 20:
            out['kind'] = 'cbr' if max(sizes) - min(sizes) <= 2 else 'vbr'
    except Exception as e:  # nur der Typ, kein Text
        out['err'] = type(e).__name__
    return out


# ---------- Hauptlauf ----------

def run(args):
    jobs_all = json.load(open(args.jobs, encoding='utf8'))
    mine = chunk_jobs(jobs_all)[args.chunk] if args.chunk < len(chunk_jobs(jobs_all)) else []
    pub = open(args.pub, 'rb').read()
    os.makedirs(args.out, exist_ok=True)
    work = os.path.join(args.out, '..', 'audio')
    os.makedirs(work, exist_ok=True)
    model = Model()
    package = {'v': 1, 'model': 'MMS_FA', 'labels': model.labels, 'hop': HOP / SR, 'scale': SCALE, 'normalize': model.normalize, **model.versions, 'jobs': []}
    stats = {'chunk': args.chunk, 'chunks': args.chunks, 'jobs': [], 'torch': model.versions}
    t_start = time.time()
    for job in mine:
        jid = job['id']
        sj = {'id': jid, 'windows': len(job['windows']), 'done': 0, 'err': {}, 'seek': []}
        pj = {'id': jid, 'len': job.get('len'), 'windows': [], 'err': []}
        stats['jobs'].append(sj)
        package['jobs'].append(pj)
        path = os.path.join(work, 'audio')
        if os.path.exists(path):
            os.remove(path)
        code = download(job['audio'], path)
        if code != 0 or not os.path.exists(path):
            sj['err']['download'] = code
            print(f'{jid}: Download fehlgeschlagen (curl {code})', flush=True)
            continue
        pr = probe(path)
        sj['probe'] = {k: pr.get(k) for k in ('duration', 'codec', 'bitrate', 'kind')}
        pj['probe'] = sj['probe']
        if pr['duration'] is None:
            sj['err']['probe'] = 1
            print(f'{jid}: ffprobe ohne Dauer', flush=True)
            continue
        if job.get('len') is not None and abs(pr['duration'] - job['len']) > LEN_TOL_S:
            sj['err']['length'] = round(pr['duration'] - job['len'], 1)
            print(f'{jid}: Länge weicht ab um {sj["err"]["length"]} s', flush=True)
            continue
        for wi, (a, b) in enumerate(job['windows']):
            t0 = time.time()
            try:
                ca, cb = window_cut(a, b, pr['duration'])
                x = cut(path, ca, cb - ca, exact=True)
                if x is None or len(x) < SR:
                    sj['err']['cut'] = sj['err'].get('cut', 0) + 1
                    pj['err'].append({'w': wi, 'err': 'cut'})
                    continue
                ro = pauses_onsets(x, ca)
                y = cut(path, ca, cb - ca, exact=False)
                sh, conf = seek_shift(x, y)
                em = model.emissions(x)
                w = {'a': a, 'b': b, 'cutA': round(ca, 3), 'cutB': round(ca + len(x) / SR, 3), 'marginBefore': round(a - ca, 3), 'marginAfter': round(cb - b, 3),
                     'T': int(em.shape[0]), 'V': int(em.shape[1]), 'em': enc_em(quantize(em)), 'seekShift': sh, 'seekConf': conf}
                if ro:
                    w['ref'], w['sil'], w['onsets'] = ro
                if wi in (job.get('k2') or []):
                    ins = k2_positions(jid, a, K2_INSERTS, len(x) / SR)
                    em2 = model.emissions(insert_silence(x, ins))
                    w['k2'] = {'inserts': ins, 'gap': K2_GAP_S, 'T': int(em2.shape[0]), 'em': enc_em(quantize(em2))}
                pj['windows'].append(w)
                sj['done'] += 1
                sj['seek'].append(sh)
                print(f'{jid} Fenster {wi}: {len(x) / SR:.0f} s, {time.time() - t0:.0f} s Rechenzeit, seekShift {sh}', flush=True)
            except Exception as e:
                sj['err']['window'] = sj['err'].get('window', 0) + 1
                pj['err'].append({'w': wi, 'err': type(e).__name__})
                print(f'{jid} Fenster {wi}: Fehler {type(e).__name__}', flush=True)
        if os.path.exists(path):
            os.remove(path)
    plain = json.dumps(package, separators=(',', ':')).encode('utf8')
    blob = encrypt_package(plain, pub)
    open(os.path.join(args.out, f'al-{args.chunk}.bin'), 'wb').write(blob)
    stats['seconds'] = round(time.time() - t_start)
    stats['bytes'] = len(blob)
    stats['done'] = sum(j['done'] for j in stats['jobs'])
    json.dump(stats, open(os.path.join(args.out, 'stats.json'), 'w'), indent=1)
    shutil.rmtree(work, ignore_errors=True)
    print(f'Eintrag {args.chunk}: {len(mine)} Folgen, {stats["done"]} Fenster, {len(blob)} Byte, {stats["seconds"]} s', flush=True)


# ---------- Selbsttest ----------

def selftest():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    n_ok = 0

    def check(cond, name):
        nonlocal n_ok
        if not cond:
            raise SystemExit(f'SELBSTTEST ROT: {name}')
        n_ok += 1

    # Verschlüsselung: Rundlauf, Manipulation fällt auf, Paket enthält den Klartext nicht
    priv = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    pub_pem = priv.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo)
    priv_pem = priv.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    plain = json.dumps({'x': list(range(100))}).encode()
    blob = encrypt_package(plain, pub_pem)
    check(blob[:4] == MAGIC and plain not in blob, 'Paketkopf')
    check(_decrypt_for_selftest(blob, priv_pem) == plain, 'Rundlauf')
    bad = bytearray(blob)
    bad[-1] ^= 1
    try:
        _decrypt_for_selftest(bytes(bad), priv_pem)
        check(False, 'Manipulation unbemerkt')
    except Exception as e:
        check(type(e).__name__ == 'InvalidTag', 'Manipulation: InvalidTag')
    # Schnittparameter
    c = cut_cmd('f', 12.3456, 80.0, exact=True)
    check(c.index('-i') < c.index('-ss'), '-ss nach -i bei exaktem Schnitt')
    check(c[c.index('-ss') + 1] == '12.346' and c[c.index('-ar') + 1] == '16000' and c[c.index('-ac') + 1] == '1', 'Schnittwerte')
    c = cut_cmd('f', 5, 10, exact=False)
    check(c.index('-ss') < c.index('-i'), '-ss vor -i beim alten Schnitt')
    check(window_cut(1.0, 10.0, 100.0) == (0.0, 13.0) and window_cut(50.0, 99.0, 100.0) == (47.0, 100.0), 'Rand')
    # Quantisierung
    lp = np.log(np.array([[0.9, 0.05, 0.05], [1e-12, 0.5, 0.5]], dtype=np.float32))
    q = quantize(lp)
    back = q.astype(np.float32) * SCALE
    check(q.dtype == np.int8 and q.max() <= 0 and q.min() >= -127, 'int8-Bereich')
    check(np.abs(back[0] - lp[0]).max() <= SCALE / 2 + 1e-6 and back[1, 0] >= -20.4, 'Quantisierungsfehler')
    raw = zlib.decompress(base64.b64decode(enc_em(q)))
    check(np.frombuffer(raw, dtype=np.int8).reshape(q.shape).tolist() == q.tolist(), 'enc_em')
    # Stückelung gleich Durchgang
    x = np.random.RandomState(1).randn(SR * 100).astype(np.float32)

    def fake(r0, r1):
        seg = x[r0:r1]
        n = (len(seg) - 400) // HOP + 1
        return np.stack([seg[i * HOP:i * HOP + 400].sum(keepdims=False) * np.ones(2, np.float32) for i in range(n)])
    whole = fake(0, len(x))
    check(np.allclose(stitch_emissions(fake, len(x)), whole), 'Stückelung')
    # Stille einfügen
    y = insert_silence(x[:SR * 10], [2.0, 5.0])
    check(len(y) == SR * 10 + 2 * int(K2_GAP_S * SR) and np.all(y[2 * SR:2 * SR + int(0.8 * SR)] == 0), 'insert_silence')
    p = k2_positions('jx', 1.0, 5, 90.0)
    check(len(p) == 5 and p == k2_positions('jx', 1.0, 5, 90.0) and all(q - r >= 1.0 for r, q in zip(p, p[1:])), 'k2_positions')
    # seekShift
    env = np.abs(np.random.RandomState(2).randn(SR * 40)).astype(np.float32) * (1 + np.sin(np.arange(SR * 40) / 3000.0) ** 2)
    late = env[int(1.5 * SR):]
    d, cf = seek_shift(env[:SR * 30], late[:SR * 30])
    check(d is not None and abs(d - 1.5) <= 0.02 and cf > 0.5, f'seekShift {d}')
    # Verteilung
    jobs = [{'id': f'j{i:02d}', 'windows': [[0, 10 + i]] * (1 + i % 3)} for i in range(50)]
    ch = chunk_jobs(jobs)
    check(len(ch) == 20 and sorted(j['id'] for b in ch for j in b) == sorted(j['id'] for j in jobs) and ch == chunk_jobs(jobs), 'chunk_jobs')
    # Pausen und Einsätze auf künstlichem Signal: 1 s Ton, 1 s Stille, 1 s Ton
    t = np.arange(SR) / SR
    tone = (0.3 * np.sin(2 * np.pi * 220 * t)).astype(np.float32)
    sig = np.concatenate([tone, np.zeros(SR, np.float32), tone, np.zeros(SR, np.float32)])
    ref, sil, ons = pauses_onsets(sig, 10.0)
    check(any(abs(s[0] - 11.0) < 0.05 for s in sil['24']) and len(ons) == 1 and abs(ons[0] - 12.0) < 0.05, f'Pausen/Einsätze {ons}')
    print(f'Selbsttest grün: {n_ok} Prüfungen')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('run')
    r.add_argument('--jobs', required=True)
    r.add_argument('--chunk', type=int, required=True)
    r.add_argument('--chunks', type=int, required=True)
    r.add_argument('--pub', required=True)
    r.add_argument('--out', required=True)
    sub.add_parser('selftest')
    a = ap.parse_args()
    selftest() if a.cmd == 'selftest' else run(a)
