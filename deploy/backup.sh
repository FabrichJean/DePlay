#!/bin/sh
# Sauvegarde de Deplay : base SQLite (copie cohérente), .env (avec la clé de chiffrement des variables), fichiers des projets
# uploadés et des buckets. Les dossiers de travail des shells, les builds et le cache se refont et ne sont pas sauvegardés.
# Les bases MySQL sont sauvegardées par leurs copies quotidiennes (database-backups, faites par le worker), pas par leurs fichiers bruts.
# À lancer en root (deplay-backup.timer, chaque nuit). Garde les 14 dernières sauvegardes dans /var/backups/deplay (mode 700).
# Attention : la clé et les données sont dans la même sauvegarde ; pour une copie hors du serveur, chiffrer l'archive ou séparer le .env.
set -eu

APP=${DEPLAY_APP_DIR:-/opt/deplay}
DEST=${DEPLAY_BACKUP_DIR:-/var/backups/deplay}
KEEP=${DEPLAY_BACKUP_KEEP:-14}

umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"
final="$DEST/$(date +%Y%m%d-%H%M%S)"
# Dossier provisoire, renommé à la fin : une sauvegarde interrompue ne peut jamais passer pour une bonne
dir="$DEST/.partial-$$"
mkdir "$dir"
trap 'rm -rf "$dir"' EXIT

# L'application et le worker écrivent en permanence : on attend que la base se libère, et on recommence si besoin
try=1
until sqlite3 -cmd ".timeout ${DEPLAY_BACKUP_WAIT_MS:-30000}" "$APP/prisma/dev.db" ".backup '$dir/dev.db'" && [ -s "$dir/dev.db" ]; do
  [ "$try" -lt 5 ] || { echo "backup: database still busy after $try attempts" >&2; exit 1; }
  try=$((try + 1))
  rm -f "$dir/dev.db"
  sleep 2
done
[ "$(sqlite3 "$dir/dev.db" 'PRAGMA integrity_check')" = "ok" ] || { echo "backup: integrity check failed" >&2; exit 1; }
[ -n "$(sqlite3 "$dir/dev.db" "SELECT 1 FROM sqlite_master WHERE type='table' AND name='Project'")" ] || { echo "backup: the copy has no Project table" >&2; exit 1; }
cp "$APP/.env" "$dir/env"
# service-data : dossiers /data des web services Docker (fichiers de sous-UID, lisibles par root ; absent tant qu'aucun service Docker n'a tourné)
set --
for name in projects buckets announcements service-data database-backups; do
  if [ -d "$APP/storage/$name" ]; then set -- "$@" "$name"; fi
done
if [ "$#" -gt 0 ]; then
  # Code 1 : un fichier a changé pendant la lecture (normal, les services tournent). Au-delà : archive incomplète.
  code=0
  tar -C "$APP/storage" -czf "$dir/files.tar.gz" "$@" || code=$?
  [ "$code" -le 1 ] || { echo "backup: archive failed (tar $code)" >&2; exit 1; }
fi
mv "$dir" "$final"
trap - EXIT
dir="$final"

# Anciens échecs : dossiers qui ne contiennent qu'une base vide. rmdir refuse tout dossier qui contient autre chose.
for old in "$DEST"/2[0-9]*-*; do
  if [ -f "$old/dev.db" ] && [ ! -s "$old/dev.db" ] && [ "$(ls -A "$old")" = "dev.db" ]; then rm -f "$old/dev.db"; rmdir "$old"; fi
done

# Rotation : on garde les plus récentes. Seules les sauvegardes complètes comptent, un échec n'en chasse jamais une bonne.
complete() {
  for one in "$DEST"/2[0-9]*-*; do if [ -s "$one/dev.db" ] && [ -f "$one/env" ]; then echo "$one"; fi; done
}
complete | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do rm -rf "$old"; done
echo "backup: $dir ($(du -sh "$dir" | cut -f1))"

# État lisible par l'application (page Sécurité de l'administration) : date, taille, nombre de sauvegardes gardées. Aucun secret.
status="$APP/storage/backup-status.json"
count=$(complete | wc -l | tr -d ' ')
size=$(du -sk "$dir" | cut -f1)
printf '{"at":"%s","name":"%s","kilobytes":%s,"count":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$dir")" "$size" "$count" > "$status.tmp"
chmod 644 "$status.tmp"
mv "$status.tmp" "$status"
