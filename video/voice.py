#!/usr/bin/env python3
"""Voix off du film court (TikTok) avec Piper, et calendrier des scènes qui en découle.

  python3 voice.py [fr|en]

Lit short.json (texte prononcé « say » et texte affiché « show » de chaque scène), synthétise chaque phrase avec la voix Piper indiquée
(voices/<voix>.onnx, à télécharger depuis https://huggingface.co/rhasspy/piper-voices), puis écrit :
  out/voice-short-<lang>.wav         la voix, placée sur la ligne de temps du film (22,05 kHz, mono)
  out/short-timing-<lang>.js         le calendrier lu par short.html (début, durée de la voix, fin de chaque scène)

Le texte « say » est écrit pour être bien prononcé (« Deploï », « Guite-heub », « H T T P S » : Piper lit les sigles lettre par lettre
quand elles sont séparées). Le texte « show » est celui des sous-titres.
"""
import json
import sys
import wave
from pathlib import Path

import numpy as np
from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
LEAD = 0.30        # silence avant la voix, au début d'une scène
GAP = 0.55         # silence entre la fin d'une voix et la scène suivante
MIN_SCENE = 3.5    # durée minimale d'une scène
TAIL = 2.6         # temps de repos après la dernière phrase
BEAT = 0.5         # les scènes commencent sur un temps (120 BPM)


def ceil_beat(x):
    return np.ceil(x / BEAT - 1e-9) * BEAT


def main():
    lang = sys.argv[1] if len(sys.argv) > 1 else "fr"
    cfg = json.loads((ROOT / "short.json").read_text())[lang]
    voice = PiperVoice.load(str(ROOT / "voices" / f"{cfg['voice']}.onnx"))
    rate = voice.config.sample_rate
    OUT.mkdir(exist_ok=True)
    syn = SynthesisConfig(length_scale=cfg.get("length_scale", 1.0))

    clips = []
    for i, seg in enumerate(cfg["segments"]):
        path = OUT / f"voice-short-{lang}-{i}.wav"
        with wave.open(str(path), "wb") as w:
            voice.synthesize_wav(seg["say"], w, syn_config=syn)
        with wave.open(str(path)) as w:
            pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
        clips.append(pcm)
        path.unlink()

    starts, t = [], 0.0
    for i, clip in enumerate(clips):
        starts.append(t)
        dur = len(clip) / rate
        last = i == len(clips) - 1
        t = ceil_beat(t + max(MIN_SCENE, LEAD + dur + (TAIL if last else GAP)))
    total = t

    track = np.zeros(int((total + 1) * rate), dtype=np.float32)
    segs = []
    for i, clip in enumerate(clips):
        at = starts[i] + LEAD
        track[int(at * rate): int(at * rate) + len(clip)] += clip
        end = starts[i + 1] if i + 1 < len(clips) else total
        segs.append({"scene": cfg["segments"][i]["scene"], "start": starts[i], "voice": round(len(clip) / rate, 3), "voiceAt": at, "end": end, "show": cfg["segments"][i]["show"]})
    peak = float(np.abs(track).max()) or 1.0
    track = track / peak * 0.92
    with wave.open(str(OUT / f"voice-short-{lang}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((np.clip(track, -1, 1) * 32767).astype(np.int16).tobytes())
    (OUT / f"short-timing-{lang}.js").write_text("window.SHORT = " + json.dumps({"lang": lang, "total": total, "segs": segs}, ensure_ascii=False) + "\n")
    for s in segs:
        print(f"{s['scene']:8} {s['start']:6.1f} → {s['end']:6.1f} s   voix {s['voice']:5.1f} s")
    print(f"durée totale : {total:.1f} s")


if __name__ == "__main__":
    main()
