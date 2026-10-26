#!/usr/bin/env python3
"""Bande-son du film, synthétisée (aucun échantillon, aucun droit à gérer).

120 BPM, la mineur (Am - F - C - G, une mesure par accord), 70 mesures = 140 s.
Les sections suivent les scènes : kick, clap, hats, basse, nappes et arpège entrent et sortent aux
mêmes mesures que les changements de scène. Les bruitages (impacts, tics, souffles) sont posés aux
instants que la page déclare dans out/sfx.json (python3 render.py sfx).

  python3 music.py        écrit out/music.wav
  FILM=short LANG_VIDEO=fr python3 music.py    bande-son du film court vertical (out/music-short-<lang>.wav), plus discrète
                                                pour laisser la place à la voix : sections, durée et bruitages viennent du calendrier de la voix
"""
import json
import os
import wave
from pathlib import Path

import numpy as np

SR = 44100
BPM = 120
BEAT = 60 / BPM
BAR = BEAT * 4
BARS = 82
SHORT = os.environ.get("FILM") == "short"
LANG = os.environ.get("LANG_VIDEO", "fr")
OUT = Path(__file__).resolve().parent / "out"
if SHORT:
    # durée = celle de la voix (voice.py écrit out/short-timing-<lang>.js : « window.SHORT = {...} »)
    BARS = int(np.ceil(json.loads((OUT / f"short-timing-{LANG}.js").read_text().split("=", 1)[1])["total"] / BAR)) + 1
DUR = BARS * BAR
rng = np.random.default_rng(7)
N = int((DUR + 3) * SR)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def tt(seconds):
    return np.arange(int(seconds * SR)) / SR


def put(buf, at, sig, gain=1.0):
    i = int(at * SR)
    if i >= len(buf) or i < 0:
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i] * gain


def hp(x):
    return x - np.concatenate(([0.0], x[:-1]))


# ───────────── instruments ─────────────
def kick():
    t = tt(0.42)
    f = 46 + 140 * np.exp(-t * 30)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7.5) * np.minimum(1, t * 900)
    click = rng.standard_normal(len(t)) * np.exp(-t * 700) * 0.22
    return np.tanh((body + click) * 1.7) * 0.95


def clap():
    t = tt(0.28)
    n = hp(rng.standard_normal(len(t)))
    env = sum(np.exp(-np.maximum(t - d, 0) * 45) * (t >= d) for d in (0, 0.011, 0.022)) * 0.5
    return n * env * 0.55


def hat(open_=False):
    t = tt(0.32 if open_ else 0.07)
    n = hp(hp(rng.standard_normal(len(t))))
    return n * np.exp(-t * (16 if open_ else 95)) * 0.5


def bass_note(freq, dur):
    t = tt(dur)
    s = np.sin(2 * np.pi * freq * t) + 0.38 * np.sin(4 * np.pi * freq * t) + 0.2 * np.sin(6 * np.pi * freq * t)
    s += 0.5 * np.sin(np.pi * freq * t)  # sub, une octave plus bas
    env = np.minimum(1, t * 250) * np.exp(-t * 3.0) * np.minimum(1, (dur - t) * 60)
    return np.tanh(s * 1.3) * env


def pad_chord(notes, dur, side):
    t = tt(dur)
    s = np.zeros(len(t))
    for n in notes:
        for det in (-0.0045, 0.0, 0.0045):
            f = midi(n) * (1 + det * (1 if side else -1))
            s += np.sin(2 * np.pi * f * t + side) + 0.28 * np.sin(4 * np.pi * f * t + 0.6)
    env = np.minimum(1, t / 0.45) * np.minimum(1, (dur - t) / 0.7)
    return s * env**2 / (len(notes) * 3)


def pluck(freq, dur=0.34):
    t = tt(dur)
    s = np.sin(2 * np.pi * freq * t) + 0.5 * np.sin(4 * np.pi * freq * t) * np.exp(-t * 18) + 0.22 * np.sin(6 * np.pi * freq * t) * np.exp(-t * 28)
    return s * np.minimum(1, t * 600) * np.exp(-t * 11)


def noise_riser(dur):
    t = tt(dur)
    n = rng.standard_normal(len(t))
    # bruit dont la brillance monte : mélange passe-haut croissant
    x = n * (t / dur) ** 2.2
    f = 180 * (14 ** (t / dur))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) * (t / dur) ** 2.5 * 0.25
    return (hp(x) * 0.55 + tone) * np.minimum(1, (dur - t) * 40 + 0.0)


def impact():
    t = tt(1.8)
    boom = np.sin(2 * np.pi * np.cumsum(38 + 90 * np.exp(-t * 6)) / SR) * np.exp(-t * 2.4)
    air = hp(rng.standard_normal(len(t))) * np.exp(-t * 3.2) * 0.25
    return np.tanh((boom + air) * 1.4) * 0.8


def sfx_hit():
    t = tt(0.5)
    thump = np.sin(2 * np.pi * np.cumsum(55 + 150 * np.exp(-t * 28)) / SR) * np.exp(-t * 10)
    snap = hp(rng.standard_normal(len(t))) * np.exp(-t * 90) * 0.3
    return np.tanh((thump + snap) * 1.5) * 0.55


def sfx_tick():
    t = tt(0.07)
    return (np.sin(2 * np.pi * 2600 * t) + 0.4 * np.sin(2 * np.pi * 3900 * t)) * np.exp(-t * 75) * 0.22


def sfx_whoosh(dur=0.95):
    t = tt(dur)
    n = rng.standard_normal(len(t))
    # passe-bas dont la coupure monte puis redescend, moins un passe-bas lent
    cut = 0.01 + 0.5 * np.sin(np.pi * t / dur) ** 2
    y = np.zeros(len(t))
    z = 0.0
    for i in range(len(t)):
        z += cut[i] * (n[i] - z)
        y[i] = z
    y = y - np.convolve(y, np.ones(400) / 400, mode="same")
    return y * np.sin(np.pi * t / dur) ** 1.5 * 3.2


# ───────────── arrangement ─────────────
CHORDS = [  # (basse, accord) : Am, F, C, G
    (45, [57, 60, 64]),
    (41, [53, 57, 60]),
    (48, [60, 64, 67]),
    (43, [55, 59, 62]),
]
# (mesure de début, mesure de fin, kick, clap, hats 8e/16e, basse, nappes, arpège 0/8/16)
SECTIONS = [
    (0, 2, 0.0, 0, 0, 0.0, 1.0, 8),
    (2, 6, 0.7, 0, 8, 0.6, 0.6, 8),
    (6, 8, 1.0, 1, 16, 1.0, 1.0, 16),
    (8, 10, 0.0, 0, 8, 0.5, 1.2, 16),
    (10, 16, 0.95, 1, 16, 0.9, 0.8, 16),
    (16, 24, 0.75, 0, 8, 0.6, 1.0, 8),
    (24, 30, 0.95, 1, 16, 1.0, 0.7, 16),
    (30, 36, 0.9, 1, 16, 0.9, 0.8, 16),   # le shell
    (36, 40, 0.8, 0, 8, 0.7, 1.0, 8),      # les buckets : un peu plus aéré
    (40, 44, 0.9, 1, 16, 0.9, 0.9, 16),    # le domaine
    (44, 48, 0.95, 1, 16, 1.0, 0.8, 16),   # le push et le retour arrière
    (48, 52, 0.85, 0, 8, 0.8, 1.0, 8),     # la surveillance : un peu plus posé
    (52, 60, 0.95, 1, 16, 0.9, 0.8, 16),   # les arguments
    (60, 63, 0.0, 0, 0, 0.5, 1.3, 8),
    (63, 69, 1.0, 1, 16, 1.1, 0.7, 16),
    (69, 75, 0.6, 0, 8, 0.5, 1.1, 8),
    (75, 78, 1.0, 1, 16, 1.0, 0.8, 16),
    (78, 82, 0.0, 0, 0, 0.0, 1.4, 8),
]
RISERS = [(4, 6), (23, 24), (29, 30), (35, 36), (39, 40), (43, 44), (47, 48), (51, 52), (59, 60), (61.2, 63), (73, 75), (76.7, 77.75)]
ROLLS = [5, 59, 74]  # mesures de roulement de claps avant une chute
IMPACTS = [6, 10, 24, 30, 36, 40, 44, 48, 52, 63, 75, 78]
if SHORT:
    # une section par scène : le kick entre à la 3e mesure (après l'accroche), les nappes tiennent tout le film, la fin retombe
    last = BARS
    SECTIONS = [
        (0, 2, 0.0, 0, 0, 0.0, 1.0, 0),
        (2, 4, 0.7, 0, 8, 0.6, 1.0, 8),
        (4, last - 5, 0.8, 1, 8, 0.8, 0.9, 8),
        (last - 5, last - 1, 0.5, 0, 8, 0.6, 1.0, 8),
        (last - 1, last + 1, 0.0, 0, 0, 0.0, 1.2, 0),
    ]
    RISERS = [(3, 4)]
    ROLLS = []
    IMPACTS = [4, last - 5]


def section(bar):
    for s in SECTIONS:
        if s[0] <= bar < s[1]:
            return s
    return SECTIONS[-1]


drums = np.zeros(N)
bass = np.zeros(N)
padL, padR = np.zeros(N), np.zeros(N)
arpL, arpR = np.zeros(N), np.zeros(N)
fx = np.zeros(N)
duck_depth = np.zeros(N)

K, C, H, HO = kick(), clap(), hat(), hat(True)
for bar in range(BARS):
    _, _, kk, cl, hats, bs, pd, arp = section(bar)
    t0 = bar * BAR
    root, chord = CHORDS[bar % 4]
    if kk:
        i0, i1 = int(t0 * SR), int((t0 + BAR) * SR)
        duck_depth[i0:i1] = 0.55 * kk
        for b in range(4):
            put(drums, t0 + b * BEAT, K, kk)
    if cl:
        for b in (1, 3):
            put(drums, t0 + b * BEAT, C, 0.8)
    if hats:
        step = BEAT / (hats / 4)
        for s in range(hats):
            accent = 1.0 if s % (hats // 4) == 0 else 0.55
            if hats == 8 and s % 2 == 0:
                continue  # 8 pas = contretemps seulement
            put(drums, t0 + s * step, H, 0.5 * accent)
        put(drums, t0 + 3.5 * BEAT, HO, 0.45)
    if bs:
        pattern = [1, 0, 0, 1, 1, 0, 0, 1] if hats != 16 else [1, 0, 1, 1, 1, 0, 1, 1]
        for s, on in enumerate(pattern):
            if on:
                put(bass, t0 + s * BEAT / 2, bass_note(midi(root), BEAT * 0.45), 0.55 * bs)
    if pd:
        put(padL, t0 - 0.05, pad_chord([n for n in chord] + [chord[0] + 12], BAR + 0.7, 0), 0.5 * pd)
        put(padR, t0 - 0.05, pad_chord([n for n in chord] + [chord[0] + 12], BAR + 0.7, 1), 0.5 * pd)
    if arp:
        step = BEAT * 4 / arp
        notes = [n + 12 for n in chord] + [chord[0] + 24]
        order = [0, 2, 1, 3, 0, 2, 1, 3] if arp == 8 else [0, 1, 2, 1, 3, 2, 1, 2, 0, 1, 2, 1, 3, 2, 3, 1]
        for s in range(arp):
            f = midi(notes[order[s % len(order)]])
            vel = 0.7 if s % 4 == 0 else 0.42
            p = pluck(f)
            put(arpL, t0 + s * step, p, vel)
            put(arpR, t0 + s * step + 0.011, p, vel * 0.9)

for bar in ROLLS:
    t0 = bar * BAR
    for s in range(16):
        put(drums, t0 + s * BEAT / 4, C, 0.2 + 0.7 * (s / 15))

for a, b in RISERS:
    put(fx, a * BAR, noise_riser((b - a) * BAR), 0.9)
for bar in IMPACTS:
    put(fx, bar * BAR, impact(), 0.9)

# sidechain : les nappes, la basse et l'arpège s'effacent sous chaque kick
phase = (np.arange(N) / SR) % BEAT
duck = 1 - duck_depth * np.exp(-phase * 9)
bass *= duck
padL *= duck
padR *= duck
arpL *= 0.5 + 0.5 * duck
arpR *= 0.5 + 0.5 * duck


def echo(x, delay, fb, times):
    y = x.copy()
    d = int(delay * SR)
    for k in range(1, times + 1):
        y[k * d :] += x[: -k * d] * (fb**k)
    return y


arpL = echo(arpL, BEAT * 0.75, 0.42, 3)
arpR = echo(arpR, BEAT * 0.75, 0.42, 3)

# réverbération douce sur nappes et arpège
t = tt(1.7)
ir = rng.standard_normal(len(t)) * np.exp(-t * 3.0)
ir /= np.abs(ir).sum()
size = 1 << int(np.ceil(np.log2(N + len(ir))))
IR = np.fft.rfft(ir, size)


def reverb(x):
    return np.fft.irfft(np.fft.rfft(x, size) * IR, size)[:N]


wetL = reverb(padL * 0.6 + arpL * 0.5)
wetR = reverb(padR * 0.6 + arpR * 0.5)

# bruitages calés sur l'image
sfx_bus = np.zeros(N)
events_path = OUT / (f"sfx-short-{LANG}.json" if SHORT else "sfx.json")
events = json.loads(events_path.read_text()) if events_path.exists() else []
HIT, TICK = sfx_hit(), sfx_tick()
whoosh_cache = [sfx_whoosh(), sfx_whoosh(0.7)]
kinds = {"hit": 0, "tick": 0, "whoosh": 0}
for e in events:
    kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    if e["kind"] == "hit":
        put(sfx_bus, e["t"], HIT, 0.7)
    elif e["kind"] == "tick":
        put(sfx_bus, e["t"], TICK, 0.8)
    elif e["kind"] == "whoosh":
        put(sfx_bus, e["t"] - 0.35, whoosh_cache[int(e["t"] * 10) % 2], 0.55)

left = drums * 1.0 + bass * 0.9 + padL * 0.55 + arpL * 0.5 + wetL * 0.7 + fx * 0.6 + sfx_bus
right = drums * 1.0 + bass * 0.9 + padR * 0.55 + arpR * 0.5 + wetR * 0.7 + fx * 0.6 + sfx_bus
if SHORT:  # sous la voix : batterie et arpège plus discrets (le mixage final ajoute un ducking sous la voix)
    left = drums * 0.55 + bass * 0.7 + padL * 0.6 + arpL * 0.3 + wetL * 0.7 + fx * 0.4 + sfx_bus * 0.8
    right = drums * 0.55 + bass * 0.7 + padR * 0.6 + arpR * 0.3 + wetR * 0.7 + fx * 0.4 + sfx_bus * 0.8

mix = np.stack([left, right], axis=1)[: int(DUR * SR)]
# fondus : entrée courte, sortie sur les 1,4 dernières secondes (comme l'image)
n = len(mix)
fade_in = np.minimum(1, np.arange(n) / (0.04 * SR))
fade_out = np.minimum(1, (n - np.arange(n)) / (1.5 * SR))
mix *= (fade_in * fade_out)[:, None]
peak = np.abs(mix).max()
mix = np.tanh(mix / peak * 1.25) / np.tanh(1.25) * 0.89
pcm = (np.clip(mix, -1, 1) * 32767).astype(np.int16)
OUT.mkdir(exist_ok=True)
with wave.open(str(OUT / (f"music-short-{LANG}.wav" if SHORT else "music.wav")), "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

rms = np.sqrt((mix**2).mean(axis=1))
per_bar = [float(rms[int(b * BAR * SR) : int((b + 1) * BAR * SR)].mean()) for b in range(BARS)]
print(f"music.wav : {n / SR:.1f} s | pic {np.abs(mix).max():.2f} | événements sonores {kinds}")
print("RMS par section :", {f"{s[0]}-{s[1]}": round(float(np.mean(per_bar[s[0]:s[1]])), 3) for s in SECTIONS})
