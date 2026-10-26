#!/bin/sh
# Assemble les images et la musique en MP4 (H.264 + AAC), puis en tire la version légère pour le site.
#   ./build.sh [fr|en]     (défaut : fr)
# Prérequis : python3 render.py sfx && python3 music.py && LANG_VIDEO=<lang> python3 render.py frames
set -e
lang=${1:-fr}
cd "$(dirname "$0")"
ffmpeg -loglevel error -stats -y \
  -framerate 30 -i "out/frames-$lang/%05d.jpg" \
  -i out/music.wav \
  -vf "format=yuv420p" \
  -c:v libx264 -preset slow -crf 16 -tune grain -movflags +faststart \
  -af "loudnorm=I=-16:TP=-1.5:LRA=11,alimiter=limit=0.71:attack=2:release=40:level=disabled" -c:a aac -b:a 192k \
  -shortest "out/deplay-film-$lang.mp4"
echo "-> out/deplay-film-$lang.mp4"
# Version pour le site : 1280×720, bien plus légère (c'est celle qui est publiée dans public/landing-hero-concept/film/)
ffmpeg -loglevel error -stats -y -i "out/deplay-film-$lang.mp4" \
  -vf "scale=1280:720:flags=lanczos" \
  -c:v libx264 -preset slow -crf 27 -movflags +faststart \
  -c:a aac -b:a 128k "out/deplay-film-$lang-web.mp4"
echo "-> out/deplay-film-$lang-web.mp4"
