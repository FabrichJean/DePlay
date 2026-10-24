#!/bin/sh
# usage: sheet.sh out.png t1 t2 ... (jusqu'à 9 instants) : planche-contact 3x3 des images rendues
out=$1; shift
rm -f out/stills/*.png
python3 render.py still "$@" >/dev/null
ffmpeg -loglevel error -y -pattern_type glob -i 'out/stills/fr_*.png' -vf "scale=640:360,tile=3x3:padding=6:color=0x222222" -frames:v 1 "$out"
