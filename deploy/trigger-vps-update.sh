#!/bin/sh
set -eu

HOST="${DEPLAY_VPS_HOST:-deplay@ondeplay.fabrich.site}"
APP_DIR="${DEPLAY_VPS_APP_DIR:-/opt/deplay}"
SSH_OPTS="${DEPLAY_VPS_SSH_OPTS:-}"

# Utilisation :
#   DEPLAY_VPS_HOST='user@host' ./deploy/trigger-vps-update.sh
#   ./deploy/trigger-vps-update.sh --no-dep
#
# Ce script déclenche la mise à jour distante via update.sh et affiche la sortie en temps réel.
# L'utilisateur distant doit avoir un accès sudo sans mot de passe vers /opt/deplay/deploy/update.sh.

# -- : force le reste à être interprété comme arguments de la commande distante, pas comme ceux de ssh.
if [ "$#" -gt 0 ]; then
  ssh -tt $SSH_OPTS "$HOST" -- sudo -n "$APP_DIR/deploy/update.sh" "$@"
else
  ssh -tt $SSH_OPTS "$HOST" -- sudo -n "$APP_DIR/deploy/update.sh"
fi
