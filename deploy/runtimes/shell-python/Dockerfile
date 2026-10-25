# Image du shell des projets Python : l'image du runtime (Python 3.12 + ffmpeg) + les outils d'un poste de développement
# Construite sur le VPS, après localhost/deplay-python:3.12-ffmpeg :
#   podman build -t localhost/deplay-shell:python3.12 deploy/runtimes/shell-python
FROM localhost/deplay-python:3.12-ffmpeg
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client ca-certificates curl less nano vim-tiny procps unzip jq \
 && rm -rf /var/lib/apt/lists/*
