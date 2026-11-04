#!/bin/sh
# Met à jour Deplay sur le VPS depuis origin/main. À lancer en root : sudo /opt/deplay/deploy/update.sh
#
# Options :
#   --no-dep   ne réinstalle pas les dépendances (à utiliser si package.json et package-lock.json n'ont pas changé)
#   --help     affiche cette aide
#
# Règles :
#   - le dépôt du VPS doit être propre : aucune modification faite à la main (sinon le script s'arrête)
#   - ne touche jamais aux données : .env, storage/, prisma/dev.db et les sauvegardes restent hors Git
#   - deploy/ et config/ appartiennent à root (lus en root par les scripts) ; le reste appartient à deplay
#   - build, migrations et client Prisma sont faits en tant que deplay, pour éviter les dossiers créés par root
#
# Étapes : vérification, code, droits, dépendances, client Prisma, build, migrations, site public, redémarrage app (pm2), worker et serveur de shell.
set -eu

NO_DEP=0
for arg in "$@"; do
  case "$arg" in
    --no-dep) NO_DEP=1 ;;
    --help|-h)
      sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) echo "option inconnue : $arg (voir --help)" >&2; exit 2 ;;
  esac
done

APP=/opt/deplay
export PATH=/opt/deplay/bin:/opt/node22/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
RUN_AS_DEPLAY="su -s /bin/sh deplay -c"

cd "$APP"

# Le dépôt appartient à deplay après les droits : git lancé en root doit l'accepter
git config --global --get-all safe.directory 2>/dev/null | grep -qx "$APP" || git config --global --add safe.directory "$APP"

echo "==> vérification du dépôt"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Le dépôt du VPS contient des modifications non commitées :" >&2
  git status --short --untracked-files=no >&2
  echo "Arrêt : commitez ou retirez ces modifications avant de mettre à jour." >&2
  exit 1
fi

echo "==> code"
git fetch --quiet origin main
# Fusion en avant seulement : si le dossier a été modifié à la main, le script s'arrête au lieu d'écraser
git merge --ff-only origin/main
echo "version : $(git log -1 --oneline)"

# Le worker appelle « docker » via PATH=/opt/deplay/bin : ce dossier doit pointer vers le shim podman du dépôt,
# sinon c'est le vrai Docker (socket refusé à deplay) qui est lancé et tous les builds échouent
[ "$(readlink "$APP/bin" 2>/dev/null)" = "$APP/deploy/bin" ] || { rm -rf "$APP/bin"; ln -s "$APP/deploy/bin" "$APP/bin"; }

# Podman rootless doit utiliser runc : crun (installé avec podman par apt) ne peut pas écrire dans le cgroup délégué
# depuis un service système (« crun: writing file …/cgroup.procs: Permission denied »), ce qui casse tous les shells
# et les builds. Réglage idempotent, sans toucher aux autres options du fichier.
PODMAN_CONF=/home/deplay/.config/containers/containers.conf
if [ -f "$PODMAN_CONF" ] && ! grep -qE '^runtime *= *"runc"' "$PODMAN_CONF"; then
  if grep -q '^\[engine\]' "$PODMAN_CONF"; then
    echo "ATTENTION : $PODMAN_CONF a déjà une section [engine] sans runtime = \"runc\" ; à régler à la main"
  else
  printf '\n[engine]\nruntime = "runc"\n' >> "$PODMAN_CONF"
  chown deplay:deplay "$PODMAN_CONF"
  echo "podman : runtime épinglé sur runc"
  fi
fi

after_android_change=false
needs_full_app_build=true

if git rev-parse --verify HEAD@{1} >/dev/null 2>&1; then
  changed_paths=$(git diff --name-only HEAD@{1} HEAD)
  if git diff --name-only HEAD@{1} HEAD -- android | grep -q .; then after_android_change=true; fi
else
  changed_paths=$(git ls-tree -r --name-only HEAD)
  if git diff --name-only HEAD -- android | grep -q .; then after_android_change=true; fi
fi

if [ -n "$changed_paths" ] && ! printf '%s\n' "$changed_paths" | grep -qvE '^(android/|$)'; then
  needs_full_app_build=false
fi

# L'APK se construit sur le Mac du développeur (la clé de signature n'est pas sur le VPS : une build ici sortirait non signée) puis se
# publie depuis l'administration. Le build automatique d'ici est donc désactivé ; deploy/android-release-build.mjs reste utilisable à la main
# sur une machine qui possède android/keystore.properties.
if [ "$after_android_change" = true ]; then
  echo "Sources Android modifiées : l'APK se construit en local (cd android && ./gradlew assembleRelease) puis se publie dans Administration → Android."
else
  echo "Android sources inchangées."
fi

if [ "$needs_full_app_build" = false ]; then
  echo "modification Android-only détectée : build Nuxt complet ignoré."
fi

echo "==> droits"
chown -R deplay:deplay "$APP"
chown -R root:root "$APP/deploy" "$APP/config"
# Aucun de ces fichiers ne doit pouvoir être modifié par un autre que root (ils sont lancés en root : sudo, sentinelle)
chmod -R go-w "$APP/deploy" "$APP/config"
chmod 755 "$APP/deploy/service-route.sh" "$APP/deploy/update.sh" "$APP/deploy/firewall/deplay-egress.sh" "$APP/deploy/backup.sh"
# La base contient des secrets (variables, jetons) : lisible par deplay seulement
chmod 750 "$APP/prisma"
chmod 600 "$APP"/prisma/dev.db* 2>/dev/null || true

if [ "$needs_full_app_build" = true ]; then
  if [ "$NO_DEP" -eq 1 ]; then
    echo "==> dépendances : ignorées (--no-dep)"
  else
    echo "==> dépendances"
    $RUN_AS_DEPLAY "cd $APP && . ./.env && PATH=/opt/node22/bin:\$PATH npm ci --no-audit --no-fund"
  fi

  echo "==> client Prisma"
  $RUN_AS_DEPLAY "cd $APP && . ./.env && PATH=/opt/node22/bin:\$PATH npx prisma generate"

  echo "==> build"
  $RUN_AS_DEPLAY "cd $APP && . ./.env && PATH=/opt/node22/bin:\$PATH npx nuxi build"

  echo "==> migrations"
  $RUN_AS_DEPLAY "cd $APP && . ./.env && PATH=/opt/node22/bin:\$PATH npx prisma migrate deploy"
else
  echo "==> build Nuxt complet : ignoré (Android-only change détectée)"
  echo "==> client Prisma : ignoré (Android-only change détectée)"
  echo "==> migrations : ignorées (Android-only change détectée)"
fi

echo "==> variables chiffrées"
# Chiffre les variables d'environnement encore en clair (sans effet si DEPLAY_SECRETS_KEY n'est pas définie : voir deploy/env.example)
if grep -q '^DEPLAY_SECRETS_KEY=' "$APP/.env"; then
  $RUN_AS_DEPLAY "cd $APP && . ./.env && PATH=/opt/node22/bin:\$PATH node prisma/encrypt-env.mjs"
else
  echo "attention : DEPLAY_SECRETS_KEY manque dans .env, les variables des projets restent en clair" >&2
fi

echo "==> site public"
# Landing servie par nginx (deploy/nginx/deplay-landing.conf) : copie des fichiers statiques
LANDING=/www/wwwroot/deplay-landing
mkdir -p "$LANDING"
rm -rf "$LANDING"/*
cp -R "$APP/public/landing-hero-concept/." "$LANDING/"
cp "$APP/public/favicon.svg" "$LANDING/favicon.svg"
chmod -R a+rX "$LANDING"

echo "==> sentinelle de sécurité"
# Surveillance en root, en lecture seule (deploy/sentinel/) : son dossier de sortie est lisible par deplay (l'application affiche et alerte), jamais modifiable par lui
install -d -m 2750 -o root -g deplay /var/lib/deplay-sentinel
chmod 2750 /var/lib/deplay-sentinel
install -m 644 "$APP/deploy/systemd/deplay-sentinel.service" /etc/systemd/system/deplay-sentinel.service
systemctl daemon-reload
systemctl enable deplay-sentinel >/dev/null 2>&1 || true
systemctl restart deplay-sentinel || echo "attention : la sentinelle de sécurité n'a pas démarré (journalctl -u deplay-sentinel)" >&2

echo "==> honeypot SSH"
# Faux shell sur le port 22 (deploy/honeypot/) : compte système dédié, sans domicile, sans droit (voir le service systemd
# pour le détail du bac à sable). Le vrai sshd est déplacé à la main (deploy/ssh/10-deplay-port.conf, deploy/README.md) :
# ce n'est jamais fait ici, une erreur de script sur la configuration SSH pourrait couper l'accès au serveur.
id deplay-honeypot >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin deplay-honeypot
# 2770 et non 2750 : à la différence de la sentinelle (root écrit, deplay lit), ici c'est l'inverse, le honeypot
# (compte deplay-honeypot) doit pouvoir créer et écrire son propre journal ; root le lit via CAP_DAC_READ_SEARCH.
install -d -m 2770 -o root -g deplay-honeypot /var/lib/deplay-honeypot
chmod 2770 /var/lib/deplay-honeypot
if [ ! -f /var/lib/deplay-honeypot/host.key ]; then
  ssh-keygen -t ed25519 -f /var/lib/deplay-honeypot/host.key -N '' -q -C deplay-honeypot
  chown root:deplay-honeypot /var/lib/deplay-honeypot/host.key
  chmod 640 /var/lib/deplay-honeypot/host.key
fi
if [ ! -d "$APP/deploy/honeypot/node_modules" ]; then
  (cd "$APP/deploy/honeypot" && PATH=/opt/node22/bin:$PATH npm install --omit=dev --no-audit --no-fund)
  chmod -R go-w "$APP/deploy/honeypot"
fi
install -m 644 "$APP/deploy/systemd/deplay-honeypot.service" /etc/systemd/system/deplay-honeypot.service
systemctl daemon-reload
systemctl enable deplay-honeypot >/dev/null 2>&1 || true
systemctl restart deplay-honeypot || echo "attention : le honeypot SSH n'a pas démarré (journalctl -u deplay-honeypot)" >&2

echo "==> redémarrage"
if [ "$needs_full_app_build" = true ]; then
  # reload avec le fichier de configuration : relit .env (pm2 restart ne le relit pas)
  pm2 reload deploy/ecosystem.config.cjs --only deplay-app --update-env >/dev/null
  systemctl restart deplay-worker
  # Serveur de shell : absent tant que son unité n'est pas installée (deploy/README.md). Le redémarrer ferme les shells ouverts.
  if systemctl cat deplay-shell >/dev/null 2>&1; then systemctl restart deplay-shell; fi
else
  echo "redémarrage de l'app ignoré : changement Android-only détecté"
fi

# Filtre sortant des conteneurs (deploy/firewall/deplay-egress.sh) : règles idempotentes, relues à chaque mise à jour
if [ -x "$APP/deploy/firewall/deplay-egress.sh" ]; then "$APP/deploy/firewall/deplay-egress.sh" apply || echo "attention : le filtre sortant des conteneurs n'a pas pu être appliqué" >&2; fi

sleep 5
echo "app : HTTP $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/)"
echo "worker : $(systemctl is-active deplay-worker)"
echo "sentinelle : $(systemctl is-active deplay-sentinel)"
echo "honeypot : $(systemctl is-active deplay-honeypot)"
if systemctl cat deplay-shell >/dev/null 2>&1; then echo "shell : $(systemctl is-active deplay-shell)"; fi
