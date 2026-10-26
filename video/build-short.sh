#!/bin/sh
# Assemble le film court vertical : images + voix off (Piper) + musique qui baisse sous la voix -> MP4 1080×1920, H.264 + AAC.
#   ./build-short.sh [fr|en]     (défaut : fr)
# Prérequis : python3 voice.py <lang> ; LANG_VIDEO=<lang> python3 render-short.py sfx ; FILM=short LANG_VIDEO=<lang> python3 music.py ;
#             LANG_VIDEO=<lang> python3 render-short.py frames --workers 7
set -e
lang=${1:-fr}
cd "$(dirname "$0")"
total=$(python3 -c "import json;print(json.loads(open('out/short-timing-$lang.js').read().split('=',1)[1])['total'])")
ffmpeg -loglevel error -stats -y \
  -framerate 30 -i "out/frames-short-$lang/%05d.jpg" \
  -i "out/voice-short-$lang.wav" \
  -i "out/music-short-$lang.wav" \
  -filter_complex "[0:v]format=yuv420p[v];\
[1:a]aresample=44100,pan=stereo|c0=c0|c1=c0,asplit=2[voice][key];\
[2:a]volume=0.55[bed];\
[bed][key]sidechaincompress=threshold=0.012:ratio=10:attack=15:release=400:makeup=1[ducked];\
[ducked][voice]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-15:TP=-2:LRA=9,alimiter=limit=0.79:level=disabled[a]" \
  -map "[v]" -map "[a]" -t "$total" \
  -c:v libx264 -preset slow -crf 18 -movflags +faststart -c:a aac -b:a 192k \
  "out/deplay-short-$lang.mp4"
echo "-> out/deplay-short-$lang.mp4"
