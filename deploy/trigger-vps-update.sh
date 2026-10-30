#!/bin/sh
set -eu

HOST="${DEPLAY_VPS_HOST:-deplay@ondeplay.fabrich.site}"
APP_DIR="${DEPLAY_VPS_APP_DIR:-/opt/deplay}"
SSH_OPTS="${DEPLAY_VPS_SSH_OPTS:-}"

# Utilisation :
#   DEPLAY_VPS_HOST='user@host' ./deploy/trigger-vps-update.sh
#   ./deploy/trigger-vps-update.sh --no-dep
#
# Ce script déclenche simplement la mise à jour distante via update.sh, sans webhook.

if [ "$#" -gt 0 ]; then
  set -- "$@"
  remote_args="$(printf '%s ' "$@")"
else
  remote_args=""
fi

ssh $SSH_OPTS "$HOST" "sudo $APP_DIR/deploy/update.sh $remote_args"
