# Image du shell des projets Node.js (et des sites) : Node 22 + les outils d'un poste de développement
# Construite sur le VPS par : podman build -t localhost/deplay-shell:node22 deploy/runtimes/shell-node
FROM docker.io/library/node:22-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends git openssh-client ca-certificates curl less nano vim-tiny procps unzip jq \
 && rm -rf /var/lib/apt/lists/*
