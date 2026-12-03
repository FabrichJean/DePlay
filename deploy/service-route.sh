#!/bin/sh
# Route un web service publié vers son port local, ou retire cette route.
# Appelé par le worker via sudo, avec une seule commande autorisée (voir deploy/sudoers.example).
#
#   service-route.sh set    <nom> <port>
#   service-route.sh remove <nom>
#
# Sécurité : le nom et le port sont validés ici ; aucune autre commande n'est possible.
set -eu

NGINX=/www/server/nginx/sbin/nginx
VHOST_DIR=/www/server/panel/vhost/nginx
TEMPLATE=/opt/deplay/deploy/nginx/service.conf.tpl
RESERVED_FILE=/opt/deplay/config/reserved-names.txt
ENV_FILE=/opt/deplay/.env
# Certificat joker du domaine des sites : <CERT_BASE>/<SITE_DOMAIN>/fullchain.pem et privkey.pem
CERT_BASE=/www/server/panel/vhost/cert

die() { echo "service-route: $*" >&2; exit 1; }

action="${1:-}"
name="${2:-}"

# Domaine des sites : SITE_DOMAIN de /opt/deplay/.env, le même que l'app et le worker (sudo vide l'environnement, on le relit ici).
# Validé strictement : il finit dans server_name et dans un chemin de certificat.
site_domain=$(sed -n 's/^SITE_DOMAIN=//p' "$ENV_FILE" 2>/dev/null | tail -n 1 | tr -d "\"' \r")
case "$site_domain" in ''|*[!a-z0-9.-]*|.*|*.|*..*|-*|*.-*|*-.*) die "SITE_DOMAIN is missing or invalid in $ENV_FILE" ;; esac
case "$site_domain" in *.*) ;; *) die "SITE_DOMAIN must contain a dot" ;; esac
domain_re=$(printf '%s' "$site_domain" | sed 's/\./\\./g')

# Même règle que l'API pour le nom. Sans grep : grep valide ligne par ligne, un nom à plusieurs lignes passerait.
case "$name" in ''|*[!a-z0-9-]*) die "invalid name" ;; esac
[ "${#name}" -ge 3 ] && [ "${#name}" -le 40 ] || die "invalid name length"

# Noms réservés : jamais routés par un service (app, www, api…)
if [ -f "$RESERVED_FILE" ] && sed -e 's/#.*//' "$RESERVED_FILE" | tr -s ' \t' '\n' | grep -qx "$name"; then
  die "reserved name: $name"
fi

conf="$VHOST_DIR/deplay-svc-$name.conf"

# Le sous-domaine ne doit pas être servi par une autre configuration
check_not_taken() {
  taken=$(grep -El "server_name[^;]*[[:space:]]$name\.$domain_re" "$VHOST_DIR"/*.conf 2>/dev/null | grep -v "/deplay-svc-$name\.conf$" || true)
  [ -z "$taken" ] || die "$name.$site_domain is already served by: $taken"
}

case "$action" in
  set)
    port="${3:-}"
    case "$port" in ''|*[!0-9]*) die "port must be between 8100 and 9999" ;; esac
    [ "${#port}" -eq 4 ] && [ "$port" -ge 8100 ] && [ "$port" -le 9999 ] || die "port must be between 8100 and 9999"
    check_not_taken
    backup=""
    if [ -f "$conf" ]; then backup="$conf.bak"; cp "$conf" "$backup"; fi
    sed -e "s|__NAME__|$name|g" -e "s|__PORT__|$port|g" -e "s|__DOMAIN__|$site_domain|g" -e "s|__CERT_DIR__|$CERT_BASE/$site_domain|g" "$TEMPLATE" > "$conf"
    if "$NGINX" -t >/dev/null 2>&1; then
      "$NGINX" -s reload
      rm -f "$backup"
      echo "routed $name.$site_domain to port $port"
    else
      if [ -n "$backup" ]; then mv "$backup" "$conf"; else rm -f "$conf"; fi
      die "nginx refused the route for $name; previous state restored"
    fi
    ;;

  remove)
    [ -f "$conf" ] || { echo "nothing to remove for $name"; exit 0; }
    rm -f "$conf"
    "$NGINX" -t >/dev/null 2>&1 || die "nginx test failed after removing $name"
    "$NGINX" -s reload
    echo "removed route for $name"
    ;;

  *)
    die "usage: service-route.sh set <nom> <port> | remove <nom>"
    ;;
esac
