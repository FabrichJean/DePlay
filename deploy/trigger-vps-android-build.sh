#!/bin/sh
set -eu

HOST="${DEPLAY_VPS_HOST:-deplay-vps}"
APP_DIR="${DEPLAY_VPS_APP_DIR:-/opt/deplay}"
SSH_OPTS="${DEPLAY_VPS_SSH_OPTS:-}"
VERSION_NAME=""
VERSION_CODE=""
REMOTE_ARGS=""

usage() {
  echo "Usage: $0 [--manual] [--version 1.2.3] [--version-code 42]"
  echo "       $0 --version 1.2.3 --version-code 42"
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --manual)
      REMOTE_ARGS="$REMOTE_ARGS --manual"
      shift
      ;;
    --version|--version-name)
      [ "$#" -ge 2 ] || { echo "Missing value for $1" >&2; usage >&2; exit 2; }
      VERSION_NAME="$2"
      shift 2
      ;;
    --version=*)
      VERSION_NAME="${1#--version=}"
      shift
      ;;
    --version-code)
      [ "$#" -ge 2 ] || { echo "Missing value for $1" >&2; usage >&2; exit 2; }
      VERSION_CODE="$2"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      REMOTE_ARGS="$REMOTE_ARGS \"$1\""
      shift
      ;;
  esac
done

if [ -n "$VERSION_NAME" ]; then
  REMOTE_ARGS="--version $VERSION_NAME $REMOTE_ARGS"
fi
if [ -n "$VERSION_CODE" ]; then
  REMOTE_ARGS="--version-code $VERSION_CODE $REMOTE_ARGS"
fi

REMOTE_ENV=""
if [ -n "$VERSION_NAME" ]; then
  REMOTE_ENV="DEPLOY_VERSION_NAME='$(printf '%s' "$VERSION_NAME" | sed "s/'/'\\''/g")'"
fi
if [ -n "$VERSION_CODE" ]; then
  REMOTE_ENV="$REMOTE_ENV DEPLOY_VERSION_CODE='$(printf '%s' "$VERSION_CODE" | sed "s/'/'\\''/g")'"
fi

# Ce script lance le build Android release sur le VPS et affiche la sortie
# en temps réel depuis la machine distante.
# L'utilisateur distant doit avoir un accès sudo sans mot de passe vers /opt/deplay/deploy/update.sh.

ssh -tt $SSH_OPTS "$HOST" -- sh -lc "cd '$APP_DIR' && env PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin $REMOTE_ENV node ./deploy/android-release-build.mjs $REMOTE_ARGS"
