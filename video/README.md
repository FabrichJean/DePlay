# Film Deplay

Film de présentation de Deplay (marketing et thèse), 2 minutes 44, 1920×1080, 30 images par seconde, 120 BPM.
Il est entièrement généré : une page HTML dont chaque image est calculée à partir du temps, une bande-son synthétisée, puis ffmpeg.

## Fabriquer le film

Prérequis : Python 3 avec `numpy` et `playwright` (Chromium installé), ffmpeg.

```sh
python3 render.py sfx                          # événements sonores déclarés par la page
python3 music.py                               # musique et bruitages -> out/music.wav
python3 render.py frames --workers 7           # les 4920 images -> out/frames-fr/
./build.sh fr                                  # -> out/deplay-film-fr.mp4
```

Version anglaise : `LANG_VIDEO=en python3 render.py frames --workers 7 && ./build.sh en`.

Aperçu dans un navigateur, sans rendu : ouvrir `index.html?lang=fr` (espace = pause, flèches = ±1 s, `?t=42` pour fixer l'instant).
Images fixes pour contrôler une scène : `python3 render.py still 12 40 90` (écrit dans `out/stills/`).

## Où modifier quoi

| Fichier | Rôle |
|---|---|
| `copy.js` | tous les textes, en français et en anglais |
| `scenes-a.js`, `scenes-b.js`, `scenes-d.js`, `scenes-e.js`, `scenes-c.js` (dans cet ordre : l'ordre de création règle l'empilement) | les scènes (a : accroche à flux, b : console et CLI, d : shell et buckets, e : domaine personnalisé, push et retour arrière, surveillance et alertes, c : arguments à conclusion) (temps en battements : 1 mesure = 4 battements = 2 s) |
| `video.css` | l'apparence (mêmes jetons que le site) |
| `engine.js` | le moteur : pistes d'animation, transitions, HUD, pulsation sur le tempo |
| `music.py` | la musique : sections par mesure, basse, nappes, arpège, bruitages |

Changer la durée d'une scène décale les suivantes : mettre aussi à jour `TOTAL_BARS` et `PULSE` (engine.js), `BARS`, `SECTIONS`, `RISERS`, `ROLLS` et `IMPACTS` (music.py) et `DURATION` (render.py).

## Ce que le film montre, et ce qu'il ne montre pas

- Les chiffres (700 Mo, 2 Go et 2 vCPU par build, 1 Go et 1 vCPU par service, 2 services, 1 build par compte, 3 builds en parallèle) viennent de `config/limits.json` et de `deploy/env.example`.
- Les domaines (3 par projet, 5 par compte), les 3 versions gardées pour le retour arrière, la surveillance chaque minute (« en panne » après 3 échecs de suite) et les alertes (e-mail, webhook Slack ou Discord) viennent de `config/limits.json`, de `worker/notify.mjs` et de `server/utils/monitor.ts`. Les libellés des panneaux sont ceux de l'application ; noms de domaine, commits, dates et durées sont d'exemple.
- La console et le terminal sont des maquettes animées, signalées « Illustration » à l'écran. Les lignes de journal reprennent les vrais messages du worker ; les horodatages, tailles de fichiers et noms de dépôts sont d'exemple.
- Aucun témoignage, aucune statistique d'usage, aucun nom de client.

## Film court vertical (TikTok), avec voix off

Version de 50 s en 1080×1920, une scène par phrase de la voix. La voix est synthétisée avec [Piper](https://github.com/rhasspy/piper) (`pip install piper-tts`), les voix se téléchargent depuis
https://huggingface.co/rhasspy/piper-voices dans `voices/` (`fr_FR-siwis-medium`, `en_US-lessac-medium` ; fichiers `.onnx` et `.onnx.json`, ignorés par git).

```sh
python3 voice.py fr                                   # voix + calendrier des scènes (out/voice-short-fr.wav, out/short-timing-fr.js)
LANG_VIDEO=fr python3 render-short.py sfx             # bruitages
FILM=short LANG_VIDEO=fr python3 music.py             # musique plus discrète (out/music-short-fr.wav)
LANG_VIDEO=fr python3 render-short.py frames --workers 7
./build-short.sh fr                                   # -> out/deplay-short-fr.mp4 (musique qui baisse sous la voix, -15 LUFS)
```

Aperçu : `short.html?lang=fr` (espace = pause). Images fixes : `LANG_VIDEO=fr python3 render-short.py still 3.9 30`.

| Fichier | Rôle |
|---|---|
| `short.json` | le texte de chaque scène : `say` (prononcé, avec les graphies qui aident la voix : « Deploï », « Guite-heub », « H T T P S ») et `show` (sous-titres) |
| `voice.py` | synthèse Piper, durée de chaque phrase, début et fin de chaque scène (sur un temps de 0,5 s) |
| `scenes-short.js`, `short.css`, `short.html` | les scènes verticales (mêmes fenêtres et mêmes classes `nw-*` que le film) ; zones : titre en haut, fenêtre au milieu, sous-titres vers 1310 px, bas de l'écran libre pour l'interface de TikTok |
| `render-short.py`, `build-short.sh` | rendu des images, assemblage image + voix + musique |

Pour changer une phrase : modifier `short.json`, relancer `voice.py` (les durées, donc le calendrier, se recalculent), puis le rendu. Si un mot est mal prononcé, changer seulement son `say`.
