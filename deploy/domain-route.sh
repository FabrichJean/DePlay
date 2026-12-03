#!/bin/sh
# Domaines personnalisés : configuration nginx et certificat Let's Encrypt d'un domaine (monsite.com).
# Appelé par le worker via sudo, avec une seule commande autorisée (voir deploy/sudoers.example et deploy/setup-domains.sh).
#
#   domain-route.sh ready
#   domain-route.sh set    <domaine> static <nom-du-site>
#   domain-route.sh set    <domaine> proxy  <port> <nom-du-projet>
#   domain-route.sh cert   <domaine> [<e-mail>]        obtient le certificat (HTTP-01) ; « set » relancé ensuite passe le domaine en HTTPS
#   domain-route.sh expiry <domaine>                   date de fin du certificat (ISO), ou « none »
#   domain-route.sh remove <domaine>                   retire la configuration et le certificat
#
# Sécurité : le domaine, le nom, le port et l'e-mail sont validés ici avant toute écriture ; aucune autre commande n'est possible.
# Un domaine déjà servi par une autre configuration nginx (un autre site du serveur) est refusé, et l'ancien état est restauré si nginx refuse la nouvelle.
set -eu

NGINX=/www/server/nginx/sbin/nginx
VHOST_DIR=/www/server/panel/vhost/nginx
SITES_ROOT=/www/wwwroot/deplay-sites
ACME_ROOT=/www/wwwroot/deplay-acme
LE_LIVE=/etc/letsencrypt/live
LOG_DIR=/var/log/deplay-sites
ENV_FILE=/opt/deplay/.env

die() { echo "domain-route: $*" >&2; exit 1; }

# ───────────── validations ─────────────

# Domaine : minuscules, chiffres, tirets et points ; au moins deux étiquettes de 1 à 63 caractères ; extension alphabétique ; 253 caractères au plus.
# Sans grep : grep valide ligne par ligne, une valeur à plusieurs lignes passerait.
valid_domain() {
  d="$1"
  case "$d" in ''|*[!a-z0-9.-]*|.*|*.|*..*|-*|*.-*|*-.*) return 1 ;; esac
  [ "${#d}" -le 253 ] || return 1
  case "$d" in *.*) ;; *) return 1 ;; esac
  oldifs="$IFS"; IFS=.
  last=""
  for label in $d; do
    [ -n "$label" ] && [ "${#label}" -le 63 ] || { IFS="$oldifs"; return 1; }
    last="$label"
  done
  IFS="$oldifs"
  case "$last" in *[!a-z]*) case "$last" in xn--*) ;; *) return 1 ;; esac ;; esac
  [ "${#last}" -ge 2 ] || return 1
  return 0
}

valid_name() {
  case "$1" in ''|*[!a-z0-9-]*) return 1 ;; esac
  [ "${#1}" -ge 3 ] && [ "${#1}" -le 40 ]
}

valid_port() {
  case "$1" in ''|*[!0-9]*) return 1 ;; esac
  [ "${#1}" -eq 4 ] && [ "$1" -ge 8100 ] && [ "$1" -le 9999 ]
}

valid_email() {
  case "$1" in ''|*[!A-Za-z0-9.@_+-]*) return 1 ;; esac
  case "$1" in *@*.*) ;; *) return 1 ;; esac
  [ "${#1}" -le 120 ]
}

action="${1:-}"
domain="${2:-}"

# Domaine des sites : SITE_DOMAIN de /opt/deplay/.env, le même que l'app et le worker (sudo vide l'environnement, on le relit ici).
# Validé strictement : il finit dans server_name et dans un chemin de certificat.
PLATFORM_DOMAIN=$(sed -n 's/^SITE_DOMAIN=//p' "$ENV_FILE" 2>/dev/null | tail -n 1 | tr -d "\"' \r")
valid_domain "$PLATFORM_DOMAIN" || die "SITE_DOMAIN is missing or invalid in $ENV_FILE"

if [ "$action" != "ready" ]; then
  valid_domain "$domain" || die "invalid domain"
  # Le domaine de la plateforme et ses sous-domaines ont leurs propres règles : jamais ici
  case "$domain" in "$PLATFORM_DOMAIN"|*."$PLATFORM_DOMAIN") die "$domain belongs to the platform" ;; esac
fi

conf="$VHOST_DIR/deplay-domain-$domain.conf"
cert_dir="$LE_LIVE/$domain"

# Le domaine ne doit pas être servi par une autre configuration du serveur
check_not_taken() {
  esc=$(printf '%s' "$domain" | sed 's/\./\\./g')
  taken=$(grep -El "server_name([^;]*[[:space:]])?$esc([[:space:]]|;)" "$VHOST_DIR"/*.conf 2>/dev/null | grep -v "/deplay-domain-$esc\.conf$" || true)
  [ -z "$taken" ] || die "$domain is already served by: $taken"
}

reload_or_restore() {
  backup="$1"
  if "$NGINX" -t >/dev/null 2>&1; then
    "$NGINX" -s reload
    [ -z "$backup" ] || rm -f "$backup"
  else
    if [ -n "$backup" ]; then mv "$backup" "$conf"; else rm -f "$conf"; fi
    die "nginx refused the configuration for $domain; previous state restored"
  fi
}

# Ce que le domaine sert : un site statique (dossier du site) ou un service (port local)
location_block() {
  kind="$1"; target="$2"
  if [ "$kind" = static ]; then
    cat <<EOF
    root $SITES_ROOT/$target;
    index index.html;
    autoindex off;
    location ~ /\. { deny all; }
    location / { try_files \$uri \$uri/ /index.html; }
EOF
  else
    cat <<EOF
    client_max_body_size 20m;
    location / {
        proxy_pass http://127.0.0.1:$target;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
EOF
  fi
}

write_conf() {
  kind="$1"; target="$2"; label="$3"
  tmp="$conf.new"
  {
    echo "# Généré par deploy/domain-route.sh : domaine personnalisé $domain (projet $label). Ne pas modifier à la main."
    if [ -f "$cert_dir/fullchain.pem" ] && [ -f "$cert_dir/privkey.pem" ]; then
      cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root $ACME_ROOT; default_type text/plain; }
    location / { return 301 https://\$host\$request_uri; }
}

server {
    listen 443 ssl;
    listen [::]:443 ssl;
    http2 on;
    server_name $domain;

    ssl_certificate     $cert_dir/fullchain.pem;
    ssl_certificate_key $cert_dir/privkey.pem;

    add_header X-Content-Type-Options "nosniff" always;
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

EOF
      location_block "$kind" "$target"
      cat <<EOF

    access_log $LOG_DIR/deplay-$label.log combined;
    error_log  /www/wwwlogs/deplay-domain-$domain.error.log;
}
EOF
    else
      # Pas encore de certificat : le site répond en HTTP (et le défi Let's Encrypt aboutit)
      cat <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location ^~ /.well-known/acme-challenge/ { root $ACME_ROOT; default_type text/plain; }

    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

EOF
      location_block "$kind" "$target"
      cat <<EOF

    access_log $LOG_DIR/deplay-$label.log combined;
}
EOF
    fi
  } > "$tmp"
  mv "$tmp" "$conf"
}

case "$action" in
  ready)
    [ -x "$NGINX" ] || die "nginx not found"
    command -v certbot >/dev/null 2>&1 || die "certbot is not installed (run deploy/setup-domains.sh)"
    [ -d "$ACME_ROOT" ] || die "$ACME_ROOT is missing (run deploy/setup-domains.sh)"
    echo ok
    ;;

  set)
    kind="${3:-}"
    case "$kind" in
      static)
        target="${4:-}"
        valid_name "$target" || die "invalid site name"
        label="$target"
        ;;
      proxy)
        target="${4:-}"; label="${5:-}"
        valid_port "$target" || die "port must be between 8100 and 9999"
        valid_name "$label" || die "invalid project name"
        ;;
      *) die "kind must be static or proxy" ;;
    esac
    check_not_taken
    backup=""
    if [ -f "$conf" ]; then backup="$conf.bak"; cp "$conf" "$backup"; fi
    write_conf "$kind" "$target" "$label"
    reload_or_restore "$backup"
    echo "configured $domain ($kind $target)"
    ;;

  cert)
    email="${3:-}"
    [ -f "$conf" ] || die "configure $domain first (set)"
    [ -d "$ACME_ROOT" ] || die "$ACME_ROOT is missing"
    if [ -n "$email" ]; then
      valid_email "$email" || die "invalid e-mail"
      contact="--email $email"
    else
      contact="--register-unsafely-without-email"
    fi
    # shellcheck disable=SC2086
    certbot certonly --webroot -w "$ACME_ROOT" -d "$domain" --cert-name "$domain" --non-interactive --agree-tos $contact --keep-until-expiring --no-eff-email 2>&1 | tail -n 12 >&2 || die "the certificate could not be obtained"
    [ -f "$cert_dir/fullchain.pem" ] || die "the certificate could not be obtained"
    # Le worker relance « set » ensuite : en présence du certificat, la configuration passe en HTTPS
    echo "certificate ready for $domain"
    ;;

  expiry)
    if [ -f "$cert_dir/fullchain.pem" ]; then
      end=$(openssl x509 -enddate -noout -in "$cert_dir/fullchain.pem" | sed 's/^notAfter=//')
      date -u -d "$end" +%Y-%m-%dT%H:%M:%SZ
    else
      echo none
    fi
    ;;

  remove)
    if [ -f "$conf" ]; then
      rm -f "$conf"
      "$NGINX" -t >/dev/null 2>&1 || die "nginx test failed after removing $domain"
      "$NGINX" -s reload
    fi
    if [ -d "$cert_dir" ]; then
      certbot delete --cert-name "$domain" --non-interactive >/dev/null 2>&1 || true
    fi
    echo "removed $domain"
    ;;

  *)
    die "usage: domain-route.sh ready | set <domaine> static <nom> | set <domaine> proxy <port> <nom> | cert <domaine> [<e-mail>] | expiry <domaine> | remove <domaine>"
    ;;
esac
