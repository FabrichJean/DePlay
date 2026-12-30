#!/bin/sh
# Teste deploy/backup.sh dans un dossier temporaire : base occupée, échec, rotation. À lancer : sh tests/backup.test.sh
set -eu
SCRIPT="$(cd "$(dirname "$0")/.." && pwd)/deploy/backup.sh"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }
mkdir -p "$T/app/prisma" "$T/app/storage/projects" "$T/out"
echo SECRET=1 > "$T/app/.env"; echo hello > "$T/app/storage/projects/a.txt"
DB="$T/app/prisma/dev.db"
sqlite3 "$DB" 'CREATE TABLE Project(id); INSERT INTO Project VALUES (1);'
run() { DEPLAY_APP_DIR="$T/app" DEPLAY_BACKUP_DIR="$T/out" DEPLAY_BACKUP_KEEP=2 sh "$SCRIPT"; }
lock() { python3 -c 'import sqlite3,sys,time
c=sqlite3.connect(sys.argv[1],isolation_level=None); c.execute("BEGIN EXCLUSIVE"); print("locked",flush=True); time.sleep(float(sys.argv[2]))' "$DB" "$1" > "$T/lock" & 
  LOCK=$!; until grep -q locked "$T/lock" 2>/dev/null; do sleep 0.1; done; }

# Deux bonnes sauvegardes anciennes, trois échecs plus récents, et un dossier à ne pas toucher
for d in 20200101-000000 20200102-000000; do mkdir "$T/out/$d"; cp "$DB" "$T/out/$d/dev.db"; echo x > "$T/out/$d/env"; done
for d in 20200103-000000 20200104-000000 20200105-000000; do mkdir "$T/out/$d"; : > "$T/out/$d/dev.db"; done
mkdir "$T/out/20200106-000000"; : > "$T/out/20200106-000000/dev.db"; echo keep > "$T/out/20200106-000000/note"

# 1. Base verrouillée trop longtemps : échec, rien de perdu, aucun reste
: > "$T/lock"; lock 30
if DEPLAY_BACKUP_WAIT_MS=100 run 2>/dev/null; then fail "should fail while locked"; fi
kill "$LOCK"; wait "$LOCK" 2>/dev/null || true
[ -s "$T/out/20200101-000000/dev.db" ] || fail "a failed backup removed a good one"
[ -z "$(ls -d "$T/out"/.partial-* 2>/dev/null)" ] || fail "partial folder left"
[ ! -e "$T/app/storage/backup-status.json" ] || fail "failure reported as success"

# 2. Base verrouillée quelques secondes : la sauvegarde attend puis réussit
: > "$T/lock"; lock 3; run >/dev/null; wait "$LOCK"
new=$(ls -d "$T/out"/2* | sort | tail -1)
[ "$(sqlite3 "$new/dev.db" 'SELECT count(*) FROM Project')" = 1 ] || fail "copy is not usable"
tar -tzf "$new/files.tar.gz" | grep -q projects/a.txt || fail "files missing"

# 3. Rotation : seules les sauvegardes complètes comptent
[ -s "$T/out/20200102-000000/dev.db" ] || fail "good backup removed because of empty ones"
[ ! -e "$T/out/20200101-000000" ] || fail "oldest backup not rotated"
[ ! -e "$T/out/20200104-000000" ] || fail "empty failure not cleaned"
[ -f "$T/out/20200106-000000/note" ] || fail "removed a folder holding something else"
grep -q '"count":2' "$T/app/storage/backup-status.json" || fail "wrong count"
echo "backup: all good"
