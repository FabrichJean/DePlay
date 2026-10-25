# Film Deplay

Film de présentation de Deplay (marketing et thèse), 2 minutes 20, 1920×1080, 30 images par seconde, 120 BPM.
Il est entièrement généré : une page HTML dont chaque image est calculée à partir du temps, une bande-son synthétisée, puis ffmpeg.

## Fabriquer le film

Prérequis : Python 3 avec `numpy` et `playwright` (Chromium installé), ffmpeg.

```sh
python3 render.py sfx                          # événements sonores déclarés par la page
python3 music.py                               # musique et bruitages -> out/music.wav
python3 render.py frames --workers 7           # les 4200 images -> out/frames-fr/
./build.sh fr                                  # -> out/deplay-film-fr.mp4
```

Version anglaise : `LANG_VIDEO=en python3 render.py frames --workers 7 && ./build.sh en`.

Aperçu dans un navigateur, sans rendu : ouvrir `index.html?lang=fr` (espace = pause, flèches = ±1 s, `?t=42` pour fixer l'instant).
Images fixes pour contrôler une scène : `python3 render.py still 12 40 90` (écrit dans `out/stills/`).

## Où modifier quoi

| Fichier | Rôle |
|---|---|
| `copy.js` | tous les textes, en français et en anglais |
| `scenes-a.js`, `scenes-b.js`, `scenes-d.js`, `scenes-c.js` (dans cet ordre : l'ordre de création règle l'empilement) | les scènes (a : accroche à flux, b : console et CLI, d : shell et buckets, c : arguments à conclusion) (temps en battements : 1 mesure = 4 battements = 2 s) |
| `video.css` | l'apparence (mêmes jetons que le site) |
| `engine.js` | le moteur : pistes d'animation, transitions, HUD, pulsation sur le tempo |
| `music.py` | la musique : sections par mesure, basse, nappes, arpège, bruitages |

Changer la durée d'une scène décale les suivantes : mettre aussi à jour `TOTAL_BARS` (engine.js) et `SECTIONS` (music.py).

## Ce que le film montre, et ce qu'il ne montre pas

- Les chiffres (700 Mo, 2 Go et 2 vCPU par build, 1 Go et 1 vCPU par service, 2 services, 1 build par compte, 3 builds en parallèle) viennent de `config/limits.json` et de `deploy/env.example`.
- La console et le terminal sont des maquettes animées, signalées « Illustration » à l'écran. Les lignes de journal reprennent les vrais messages du worker ; les horodatages, tailles de fichiers et noms de dépôts sont d'exemple.
- Aucun témoignage, aucune statistique d'usage, aucun nom de client.
