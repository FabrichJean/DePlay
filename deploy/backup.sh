#!/bin/sh
# Sauvegarde de Deplay : base SQLite (copie cohérente), .env (avec la clé de chiffrement des variables), fichiers des projets
# uploadés et des buckets. Les dossiers de travail des shells, les builds et le cache se refont et ne sont pas sauvegardés.
# Les bases MySQL sont sauvegardées par leurs copies quotidiennes (database-backups, faites par le worker), pas par leurs fichiers bruts.
# À lancer en root (deplay-backup.timer, chaque nuit). Garde les 14 dernières sauvegardes dans /var/backups/deplay (mode 700).
# Attention : la clé et les données sont dans la même sauvegarde ; pour une copie hors du serveur, chiffrer l'archive ou séparer le .env.
set -eu

APP=/opt/deplay
DEST=${DEPLAY_BACKUP_DIR:-/var/backups/deplay}
KEEP=${DEPLAY_BACKUP_KEEP:-14}

umask 077
mkdir -p "$DEST"
chmod 700 "$DEST"
dir="$DEST/$(date +%Y%m%d-%H%M%S)"
mkdir "$dir"

sqlite3 "$APP/prisma/dev.db" ".backup '$dir/dev.db'"
[ "$(sqlite3 "$dir/dev.db" 'PRAGMA integrity_check')" = "ok" ] || { echo "backup: integrity check failed" >&2; exit 1; }
cp "$APP/.env" "$dir/env"
# service-data : dossiers /data des web services Docker (fichiers de sous-UID, lisibles par root ; absent tant qu'aucun service Docker n'a tourné)
tar -C "$APP/storage" -czf "$dir/files.tar.gz" projects buckets announcements $( [ -d "$APP/storage/service-data" ] && echo service-data ) $( [ -d "$APP/storage/database-backups" ] && echo database-backups ) 2>/dev/null || true

# Rotation : on garde les plus récentes
ls -1d "$DEST"/2[0-9]*-* 2>/dev/null | sort -r | tail -n +"$((KEEP + 1))" | while read -r old; do rm -rf "$old"; done
echo "backup: $dir ($(du -sh "$dir" | cut -f1))"

# État lisible par l'application (page Sécurité de l'administration) : date, taille, nombre de sauvegardes gardées. Aucun secret.
status="$APP/storage/backup-status.json"
count=$(ls -1d "$DEST"/2[0-9]*-* 2>/dev/null | wc -l | tr -d ' ')
size=$(du -sk "$dir" | cut -f1)
printf '{"at":"%s","name":"%s","kilobytes":%s,"count":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(basename "$dir")" "$size" "$count" > "$status.tmp"
chmod 644 "$status.tmp"
mv "$status.tmp" "$status"
