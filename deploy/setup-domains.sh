#!/bin/sh
# Active les domaines personnalisés sur le VPS (monsite.com avec certificat Let's Encrypt). À lancer UNE FOIS, en root :
#   sudo /opt/deplay/deploy/setup-domains.sh
#
# Ce que fait ce script (rien d'autre) :
#   1. installe certbot (paquet Ubuntu) s'il manque ; son minuteur systemd renouvelle les certificats ;
#   2. crée le dossier des défis Let's Encrypt (/www/wwwroot/deplay-acme) ;
#   3. ajoute un crochet qui recharge nginx après chaque renouvellement ;
#   4. autorise le compte « deplay » à lancer UN SEUL script en root, sans mot de passe : deploy/domain-route.sh
#      (il valide lui-même les domaines, noms et ports ; voir deploy/sudoers.example) ;
#   5. vérifie le résultat.
# Il ne touche ni à nginx (hors rechargement par le crochet), ni aux autres sites, ni aux certificats existants.
# Prérequis : les ports 80 et 443 du serveur sont joignables depuis Internet (le défi HTTP-01 passe par le port 80).
set -eu

[ "$(id -u)" -eq 0 ] || { echo "À lancer en root : sudo $0" >&2; exit 1; }

APP=/opt/deplay
SCRIPT="$APP/deploy/domain-route.sh"
ACME_ROOT=/www/wwwroot/deplay-acme
NGINX=/www/server/nginx/sbin/nginx
SUDOERS=/etc/sudoers.d/deplay-domains

[ -x "$SCRIPT" ] || { echo "$SCRIPT est introuvable ou non exécutable : mettez d'abord Deplay à jour (update.sh)." >&2; exit 1; }
[ -x "$NGINX" ] || { echo "nginx est introuvable ($NGINX)." >&2; exit 1; }

echo "==> certbot"
if ! command -v certbot >/dev/null 2>&1; then
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq certbot
fi
certbot --version
systemctl enable --now certbot.timer >/dev/null 2>&1 || echo "(le minuteur certbot n'a pas pu être activé : vérifiez « systemctl list-timers | grep certbot »)"

echo "==> dossier des défis"
mkdir -p "$ACME_ROOT"
chmod 755 "$ACME_ROOT"

echo "==> rechargement de nginx après renouvellement"
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
cat > /etc/letsencrypt/renewal-hooks/deploy/deplay-reload-nginx.sh <<HOOK
#!/bin/sh
$NGINX -t >/dev/null 2>&1 && $NGINX -s reload
HOOK
chmod 755 /etc/letsencrypt/renewal-hooks/deploy/deplay-reload-nginx.sh

echo "==> droit sudo minimal pour le worker"
tmp=$(mktemp)
echo "deplay ALL=(root) NOPASSWD: $SCRIPT" > "$tmp"
chmod 440 "$tmp"
visudo -cf "$tmp" >/dev/null || { rm -f "$tmp"; echo "Le fichier sudoers généré est invalide : abandon." >&2; exit 1; }
mv "$tmp" "$SUDOERS"
chown root:root "$SUDOERS"

echo "==> vérification"
su -s /bin/sh deplay -c "sudo -n $SCRIPT ready"
echo
echo "Domaines personnalisés prêts. Ils apparaissent dans l'onglet « Domains » de chaque projet (le worker les prend en compte en moins d'une minute)."
echo "Facultatif : DEPLAY_ACME_EMAIL=<adresse> dans /opt/deplay/.env pour recevoir les avis d'expiration de Let's Encrypt."
