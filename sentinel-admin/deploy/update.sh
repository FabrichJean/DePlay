#!/bin/sh
# Installe ou met à jour sentinel-admin (sentinel.fabrich.site) sur le VPS. À lancer en root :
#   sudo /opt/deplay/sentinel-admin/deploy/update.sh
#
# Ce dépôt est partagé avec Deplay (même checkout git : /opt/deplay) ; ce script ne fait jamais de git lui-même
# (c'est deploy/update.sh, à la racine, qui le fait pour tout le dépôt). Celui-ci s'occupe seulement de :
#   - séparer les droits : le code de sentinel-admin appartient à root (comme deploy/ côté Deplay), pas à son propre
#     compte de service, qui ne peut donc jamais le modifier lui-même ;
#   - installer les dépendances, migrer sa base (séparée de celle de Deplay), construire ;
#   - installer et (re)démarrer son service systemd.
#
# Si Deplay n'a pas déjà été mis à jour dans le même mouvement, lancez d'abord :
#   sudo /opt/deplay/deploy/update.sh
set -eu

APP=/opt/deplay/sentinel-admin
export PATH=/opt/node22/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
# Tout ce script tourne en root (dépendances, migrations, build) : le compte sentinel-admin ne fait qu'exécuter le
# résultat déjà construit, il n'a besoin d'écrire que dans /var/lib/sentinel-admin (sa base de données).

echo "==> compte et dossiers"
id sentinel-admin >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin sentinel-admin
install -d -m 700 -o sentinel-admin -g sentinel-admin /var/lib/sentinel-admin

if [ ! -f "$APP/.env" ]; then
  echo "Aucun $APP/.env : copiez deploy/env.example, renseignez-le (mot de passe avec scripts/hash-password.mjs), puis relancez." >&2
  exit 1
fi
chown root:root "$APP/.env"
chmod 600 "$APP/.env"

echo "==> droits du code (root, comme deploy/ côté Deplay : sentinel-admin ne peut jamais se modifier lui-même)"
chown -R root:root "$APP"
chmod -R go-w "$APP"

echo "==> dépendances"
(cd "$APP" && npm ci --no-audit --no-fund)

echo "==> client Prisma et migrations"
# SENTINEL_ADMIN_DATABASE_URL (dans .env) doit pointer vers /var/lib/sentinel-admin/sentinel.db, PAS vers un fichier
# sous $APP : ce dossier est root-owned après le build, le service (compte sentinel-admin) ne pourrait plus y écrire.
(cd "$APP" && . ./.env && npx prisma generate && npx prisma migrate deploy)

echo "==> build"
(cd "$APP" && npx nuxi build)
# Après le build : tout reste root, mais lisible (le service le lit en tant que sentinel-admin, ne l'écrit jamais)
chmod -R a+rX "$APP"

echo "==> service systemd"
install -m 644 "$APP/deploy/systemd/sentinel-admin.service" /etc/systemd/system/sentinel-admin.service
systemctl daemon-reload
systemctl enable sentinel-admin >/dev/null 2>&1 || true
systemctl restart sentinel-admin

sleep 3
echo "sentinel-admin : $(systemctl is-active sentinel-admin)"
echo "HTTP local : $(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3160/ || echo '?')"
echo
echo "N'oubliez pas, une seule fois : copier deploy/nginx/sentinel-admin.conf dans"
echo "/www/server/panel/vhost/nginx/, puis : nginx -t && nginx -s reload"
