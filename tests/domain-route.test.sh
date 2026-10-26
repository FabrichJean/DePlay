#!/bin/sh
# Teste les fonctions de validation de deploy/domain-route.sh (sans nginx ni root) : sh tests/domain-route.test.sh
set -u
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp)
# Récupère le texte entre « # ───── validations » et « action= » (les fonctions seulement)
sed -n '/^# ───────────── validations/,/^action=/p' "$here/../deploy/domain-route.sh" | sed '$d' > "$tmp"
. "$tmp"
fail=0
ok()  { if "$@"; then :; else echo "FAIL (should be accepted): $*"; fail=1; fi; }
bad() { if "$@"; then echo "FAIL (should be refused): $*"; fail=1; fi; }
for d in monsite.com www.monsite.com a.b.c.example.org sub-domain.example.co.uk xn--e1afmkfd.xn--p1ai x.io 123.example.com; do ok valid_domain "$d"; done
for d in '' com localhost -a.com a-.com .a.com a.com. a..com 'a b.com' 'A.com' 'a.com/x' 'a.com;rm' 'a.com
b.com' '$(id).com' 'a_b.com' '1.2.3.4' 'a.1' 'a.c' "$(printf 'a%.0s' $(seq 1 64)).com" "$(printf 'a.%.0s' $(seq 1 130))com" '*.example.com' 'a.com:80'; do bad valid_domain "$d"; done
for n in abc my-site a1b2c3 "$(printf 'a%.0s' $(seq 1 40))"; do ok valid_name "$n"; done
for n in '' ab A-b 'a b' 'a.b' "$(printf 'a%.0s' $(seq 1 41))" 'a
b'; do bad valid_name "$n"; done
for p in 8100 9999 8555; do ok valid_port "$p"; done
for p in '' 80 8099 10000 81000 abc 8e3 '8100
'; do bad valid_port "$p"; done
for e in admin@fabrich.site a.b+c@example.org; do ok valid_email "$e"; done
for e in '' nope 'a@b' 'a b@c.com' 'a@b.com;id' 'a@b.com
c@d.com' '-x@y.com --foo'; do bad valid_email "$e"; done
rm -f "$tmp"
[ "$fail" -eq 0 ] && echo "domain-route validations: all good" || { echo "domain-route validations: FAILED"; exit 1; }
