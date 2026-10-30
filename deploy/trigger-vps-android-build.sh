#!/bin/sh
set -eu

HOST="${DEPLAY_VPS_HOST:-deplay-vps}"
APP_DIR="${DEPLAY_VPS_APP_DIR:-/opt/deplay}"
SSH_OPTS="${DEPLAY_VPS_SSH_OPTS:-}"

# Utilisation :
#   ./deploy/trigger-vps-android-build.sh
#   ./deploy/trigger-vps-android-build.sh --manual
#   DEPLAY_VPS_HOST='user@host' ./deploy/trigger-vps-android-build.sh
#
# Ce script lance le build Android release sur le VPS et affiche la sortie
# en temps réel depuis la machine distante.
# L'utilisateur distant doit avoir un accès sudo sans mot de passe vers la commande node.

ssh -tt $SSH_OPTS "$HOST" -- bash -lc "cd '$APP_DIR' && sudo -n env PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin node ./deploy/android-release-build.mjs \"\$@\""
