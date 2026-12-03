#!/bin/sh
# Fait tourner deploy/domain-route.sh dans un bac à sable (faux nginx et faux certbot, chemins remplacés) : sh tests/domain-route-flow.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
box=$(mktemp -d)
trap 'rm -rf "$box"' EXIT
mkdir -p "$box/vhost" "$box/sites/mysite" "$box/acme" "$box/le" "$box/log" "$box/bin"

# nginx : « -t » échoue si le fichier $box/nginx-fails existe ; « -s reload » est journalisé
cat > "$box/bin/nginx" <<NG
#!/bin/sh
echo "nginx \$*" >> "$box/nginx.log"
[ "\$1" = "-t" ] && [ -f "$box/nginx-fails" ] && exit 1
exit 0
NG
# certbot : crée un certificat dans le dossier « live » (ou échoue si $box/certbot-fails existe)
cat > "$box/bin/certbot" <<CB
#!/bin/sh
echo "certbot \$*" >> "$box/certbot.log"
[ -f "$box/certbot-fails" ] && { echo "Challenge failed" >&2; exit 1; }
if [ "\$1" = delete ]; then rm -rf "$box/le/\$3"; exit 0; fi
dom=""
while [ \$# -gt 0 ]; do [ "\$1" = "-d" ] && dom="\$2"; shift; done
mkdir -p "$box/le/\$dom"
openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj "/CN=\$dom" -keyout "$box/le/\$dom/privkey.pem" -out "$box/le/\$dom/fullchain.pem" 2>/dev/null
exit 0
CB
chmod +x "$box/bin/nginx" "$box/bin/certbot"

sed -e "s|^NGINX=.*|NGINX=$box/bin/nginx|" -e "s|^VHOST_DIR=.*|VHOST_DIR=$box/vhost|" -e "s|^SITES_ROOT=.*|SITES_ROOT=$box/sites|" \
    -e "s|^ACME_ROOT=.*|ACME_ROOT=$box/acme|" -e "s|^LE_LIVE=.*|LE_LIVE=$box/le|" -e "s|^LOG_DIR=.*|LOG_DIR=$box/log|" -e "s|^ENV_FILE=.*|ENV_FILE=$box/env|" "$here/../deploy/domain-route.sh" > "$box/route.sh"
printf 'SITE_DOMAIN="fabrich.site"\n' > "$box/env"
chmod +x "$box/route.sh"
export PATH="$box/bin:$PATH"
fail=0
check() { if [ "$1" = ok ]; then :; else echo "FAIL: $2"; fail=1; fi; }
run() { sh "$box/route.sh" "$@" >"$box/out" 2>"$box/err"; }
expect_ok()  { if run "$@"; then check ok; else check no "should succeed: $* ($(cat "$box/err"))"; fi; }
expect_die() { if run "$@"; then check no "should be refused: $*"; else check ok; fi; }

expect_ok ready
rm -rf "$box/acme"; expect_die ready; mkdir -p "$box/acme"

# domaine statique : HTTP d'abord (défi ACME + contenu), pas de HTTPS sans certificat
expect_ok set monsite.test static mysite
c="$box/vhost/deplay-domain-monsite.test.conf"
[ -f "$c" ] && grep -q "server_name monsite.test;" "$c" && grep -q "acme-challenge" "$c" && grep -q "root $box/sites/mysite;" "$c" && ! grep -q "listen 443" "$c" && grep -q "deplay-mysite.log" "$c"; check "$([ $? -eq 0 ] && echo ok || echo no)" "static http config"
grep -q "nginx -s reload" "$box/nginx.log"; check "$([ $? -eq 0 ] && echo ok || echo no)" "nginx reloaded after set"

# certificat puis HTTPS
expect_ok cert monsite.test ops@example.org
grep -q -- "--email ops@example.org" "$box/certbot.log" && grep -q -- "-d monsite.test" "$box/certbot.log" && grep -q -- "--webroot" "$box/certbot.log"; check "$([ $? -eq 0 ] && echo ok || echo no)" "certbot called with webroot, domain and e-mail"
expect_ok set monsite.test static mysite
grep -q "listen 443 ssl;" "$c" && grep -q "ssl_certificate     $box/le/monsite.test/fullchain.pem" "$c" && grep -q "return 301 https" "$c" && grep -q "acme-challenge" "$c"; check "$([ $? -eq 0 ] && echo ok || echo no)" "https config with redirect after the certificate exists"
if date -u -d "2030-01-01" +%Y >/dev/null 2>&1; then
  expect_ok expiry monsite.test; case "$(cat "$box/out")" in 20??-??-??T??:??:??Z) check ok ;; *) check no "expiry format: $(cat "$box/out")" ;; esac
fi
expect_ok expiry nocert.test; [ "$(cat "$box/out")" = none ]; check "$([ $? -eq 0 ] && echo ok || echo no)" "expiry of a domain without certificate is none"

# service : proxy
expect_ok set svc.test proxy 8555 myproj
grep -q "proxy_pass http://127.0.0.1:8555;" "$box/vhost/deplay-domain-svc.test.conf" && grep -q "deplay-myproj.log" "$box/vhost/deplay-domain-svc.test.conf"; check "$([ $? -eq 0 ] && echo ok || echo no)" "proxy config"
expect_ok set svc.test proxy 8777 myproj
grep -q "127.0.0.1:8777" "$box/vhost/deplay-domain-svc.test.conf" && ! grep -q "8555" "$box/vhost/deplay-domain-svc.test.conf"; check "$([ $? -eq 0 ] && echo ok || echo no)" "port change rewrites the config"

# refus
expect_die set 'bad domain.com' static mysite
expect_die set 'a.com;x' static mysite
expect_die set fabrich.site static mysite
expect_die set app.fabrich.site static mysite
expect_die set x.test static 'ab'
expect_die set x.test static 'a/b'
expect_die set x.test proxy 80 myproj
expect_die set x.test proxy 8100 'bad name'
expect_die set x.test weird mysite
expect_die cert x.test            # pas de configuration
expect_die cert monsite.test 'bad mail'
expect_die frobnicate monsite.test
expect_die remove ''
ls "$box/vhost" | grep -q 'x.test'; [ $? -ne 0 ]; check "$([ $? -eq 0 ] && echo ok || echo no)" "refused requests wrote nothing"

# un domaine déjà servi par une autre configuration est refusé
printf 'server {\n    listen 80;\n    server_name other.test www.taken.test;\n}\n' > "$box/vhost/other.conf"
expect_die set other.test static mysite
expect_die set www.taken.test static mysite
expect_ok set taken.test static mysite     # « taken.test » n'est pas « www.taken.test » : autre nom
expect_ok set free.test static mysite

# nginx refuse : l'état précédent est restauré
cp "$c" "$box/before.conf"
touch "$box/nginx-fails"
expect_die set monsite.test static otherzz
cmp -s "$c" "$box/before.conf"; check "$([ $? -eq 0 ] && echo ok || echo no)" "previous config restored when nginx refuses"
expect_die set brandnew.test static mysite
[ ! -f "$box/vhost/deplay-domain-brandnew.test.conf" ]; check "$([ $? -eq 0 ] && echo ok || echo no)" "no config left when nginx refuses a new domain"
rm -f "$box/nginx-fails"

# certbot échoue
touch "$box/certbot-fails"; expect_die cert free.test; rm -f "$box/certbot-fails"

# retrait
expect_ok remove monsite.test
[ ! -f "$c" ] && [ ! -d "$box/le/monsite.test" ]; check "$([ $? -eq 0 ] && echo ok || echo no)" "remove deletes the config and the certificate"
expect_ok remove monsite.test

[ "$fail" -eq 0 ] && echo "domain-route flow: all good" || { echo "domain-route flow: FAILED"; exit 1; }
