#!/usr/bin/env bash
# dpl : processus en arrière plan dans un shell Deplay.
# Écrit par le serveur de shell dans ~/.deplay-bin/dpl à chaque ouverture de session.
#
#   dpl start [-n nom] <commande...>   lance la commande détachée du terminal (elle survit à la fermeture d'un onglet)
#   dpl ps                             liste les processus
#   dpl logs <nom> [-f]                affiche (ou suit) la sortie
#   dpl stop <nom|all>                 arrête
#   dpl restart <nom>                  relance avec la même commande, dans le même dossier
#
# Les processus vivent dans le conteneur de la session : ils s'arrêtent quand le dernier onglet se ferme.
set -u

DIR="${DPL_DIR:-$HOME/.deplay-jobs}"

die() { printf 'dpl: %s\n' "$*" >&2; exit 1; }

usage() {
  cat <<'HELP'
dpl — background processes for this shell

  dpl start [-n name] <command...>   run a command detached from the terminal
  dpl ps                             list processes
  dpl logs <name> [-f]               show (or follow) the output
  dpl stop <name|all>                stop a process
  dpl restart <name>                 run it again (same command, same folder)

Examples:
  dpl start -n web npm start
  dpl start -n api "node server.js --port 3000 && echo done"
  dpl logs web -f

Processes run as long as this shell session does (until the last tab is closed).
To put a server online, use "Create public link" on the Shell page, or Ctrl+] in `deplay shell`.
HELP
}

pid_of()  { [ -f "$DIR/$1.pid" ] && cat "$DIR/$1.pid" 2>/dev/null; }

# Vivant seulement si ce numéro de processus porte bien notre marque : un numéro réutilisé après un redémarrage ne compte pas
alive() {
  local pid
  pid=$(pid_of "$1") || return 1
  [ -n "$pid" ] && [ -r "/proc/$pid/environ" ] && tr '\0' '\n' < "/proc/$pid/environ" 2>/dev/null | grep -qx "DPL_JOB=$1"
}

valid_name() { [[ "$1" =~ ^[A-Za-z0-9._-]{1,40}$ ]]; }

launch() { # nom, dossier, commande...
  local name=$1 cwd=$2; shift 2
  mkdir -p "$DIR" || die "cannot create $DIR"
  alive "$name" && die "\"$name\" is already running (dpl stop $name first)"
  : > "$DIR/$name.log"
  printf '%s' "$cwd" > "$DIR/$name.cwd"
  printf '%q ' "$@" > "$DIR/$name.cmd"
  printf '%s ' "$@" > "$DIR/$name.show"
  rm -f "$DIR/$name.pid"
  # setsid : nouvelle session, le processus ne reçoit pas le signal de fermeture du terminal. Le fichier .pid est écrit par le processus lui-même.
  (
    cd "$cwd" || exit 1
    DPL_JOB="$name" setsid nohup bash -c 'echo $$ > "$1"; shift; exec "$@"' _ "$DIR/$name.pid" "$@" >> "$DIR/$name.log" 2>&1 < /dev/null &
  ) 2>/dev/null
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do [ -s "$DIR/$name.pid" ] && break; sleep 0.1; done
  sleep 0.3
  if alive "$name"; then
    printf 'started %s (pid %s) · logs: dpl logs %s -f\n' "$name" "$(pid_of "$name")" "$name"
  else
    printf 'dpl: "%s" stopped right away. Output:\n' "$name" >&2
    tail -n 20 "$DIR/$name.log" >&2
    exit 1
  fi
}

cmd_start() {
  local name=""
  while [ $# -gt 0 ]; do
    case "$1" in
      -n|--name) [ $# -ge 2 ] || die "missing name after $1"; name=$2; shift 2 ;;
      --) shift; break ;;
      -*) die "unknown option $1" ;;
      *) break ;;
    esac
  done
  [ $# -ge 1 ] || { usage >&2; exit 2; }
  if [ -z "$name" ]; then
    name=$(basename "${1%% *}")
    case "$name" in
      npm|npx|yarn|pnpm|node|python|python3|bash|sh) [ $# -ge 2 ] && [[ "$1" != *[[:space:]]* ]] && name="$name-$(basename "$2")" ;;
    esac
    name=$(printf '%s' "$name" | tr -c 'A-Za-z0-9._\n-' '_' | cut -c1-30)
    local base=$name n=1
    while alive "$name"; do n=$((n + 1)); name="$base-$n"; done
  fi
  valid_name "$name" || die "invalid name \"$name\" (letters, digits, . _ - up to 40)"
  # Un seul argument avec des espaces : une ligne de shell (pipes, &&, variables)
  if [ $# -eq 1 ] && [[ "$1" == *[[:space:]]* ]]; then set -- bash -c "$1"; fi
  launch "$name" "$PWD" "$@"
}

cmd_ps() {
  local found=0 f name pid state since cmd
  printf '%-20s %-8s %-10s %-9s %s\n' NAME PID STATE UPTIME COMMAND
  for f in "$DIR"/*.pid; do
    [ -e "$f" ] || continue
    found=1
    name=$(basename "$f" .pid); pid=$(cat "$f" 2>/dev/null)
    if alive "$name"; then state=running; since=$(ps -o etime= -p "$pid" 2>/dev/null | tr -d ' '); else state=exited; since=-; fi
    cmd=$(cat "$DIR/$name.show" 2>/dev/null)
    printf '%-20s %-8s %-10s %-9s %s\n' "$name" "${pid:--}" "$state" "${since:--}" "${cmd:0:60}"
  done
  [ "$found" = 1 ] || echo "(no process — start one with: dpl start <command>)"
}

cmd_logs() {
  local name="" follow=0 a
  for a in "$@"; do case "$a" in -f|--follow) follow=1 ;; *) name=$a ;; esac; done
  [ -n "$name" ] || die "usage: dpl logs <name> [-f]"
  [ -f "$DIR/$name.log" ] || die "no such process: $name"
  if [ "$follow" = 1 ]; then tail -n 50 -f "$DIR/$name.log"; else tail -n 200 "$DIR/$name.log"; fi
}

stop_one() {
  local name=$1 pid i
  if ! alive "$name"; then echo "$name is not running"; rm -f "$DIR/$name.pid"; return 0; fi
  pid=$(pid_of "$name")
  # Le processus est chef de son groupe : on arrête tout le groupe (npm et les processus qu'il a lancés)
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
  for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do alive "$name" || break; sleep 0.25; done
  if alive "$name"; then kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null; echo "$name killed"; else echo "$name stopped"; fi
  rm -f "$DIR/$name.pid"
}

cmd_stop() {
  [ $# -ge 1 ] || die "usage: dpl stop <name|all>"
  local f name
  if [ "$1" = all ]; then
    for f in "$DIR"/*.pid; do [ -e "$f" ] || continue; stop_one "$(basename "$f" .pid)"; done
  else
    [ -e "$DIR/$1.pid" ] || [ -e "$DIR/$1.cmd" ] || die "no such process: $1"
    stop_one "$1"
  fi
}

cmd_restart() {
  [ $# -eq 1 ] || die "usage: dpl restart <name>"
  local name=$1 cwd saved
  [ -f "$DIR/$name.cmd" ] || die "no such process: $name"
  cwd=$(cat "$DIR/$name.cwd" 2>/dev/null || echo "$PWD")
  saved=$(cat "$DIR/$name.cmd")
  stop_one "$name" >/dev/null
  eval "set -- $saved"
  launch "$name" "$cwd" "$@"
}

case "${1:-help}" in
  start|run)   shift; cmd_start "$@" ;;
  ps|ls|list)  cmd_ps ;;
  logs|log)    shift; cmd_logs "$@" ;;
  stop|kill)   shift; cmd_stop "$@" ;;
  restart)     shift; cmd_restart "$@" ;;
  help|-h|--help) usage ;;
  *) usage >&2; exit 2 ;;
esac
