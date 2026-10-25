#!/bin/sh
# Pare-feu sortant des conteneurs (shells, builds, web services).
#
# Les conteneurs podman rootless sortent par un processus de l'utilisateur « deplay » (slirp4netns) : leurs connexions
# partent du serveur lui-même. Sans ce filtre, un conteneur atteint l'adresse publique du serveur sur des ports que le pare-feu
# ferme à Internet (administration LiteSpeed, IMAP/POP...), et les réseaux privés (autres conteneurs Docker, réseau du fournisseur).
#
# Règles (uniquement pour les connexions de l'utilisateur deplay) :
#   - vers les adresses du serveur : seuls les ports 80 et 443 passent (le site de la plateforme, les projets)
#   - vers les réseaux privés et l'adresse de métadonnées (10/8, 172.16/12, 192.168/16, 100.64/10, 169.254/16, fc00::/7) : refusé
#   - le reste d'Internet (npm, GitHub, pip...) : autorisé
# Le loopback (127.0.0.1) n'est pas touché : le worker et nginx parlent aux services par là.
#
# Usage : deplay-egress.sh apply | remove | status    (en root ; apply est sans danger à répéter)
set -eu

CHAIN=DEPLAY_EGRESS
DEPLAY_UID=$(id -u deplay)

reject() { # famille, arguments de règle
  fw=$1; shift
  "$fw" -A "$CHAIN" "$@" -p tcp -j REJECT --reject-with tcp-reset
  "$fw" -A "$CHAIN" "$@" -p udp -j REJECT
}

apply_family() {
  fw=$1; own=$2; private=$3
  command -v "$fw" >/dev/null 2>&1 || return 0
  "$fw" -N "$CHAIN" 2>/dev/null || true
  "$fw" -F "$CHAIN"
  for addr in $own; do
    "$fw" -A "$CHAIN" -d "$addr" -p tcp -m multiport --dports 80,443 -j RETURN
    reject "$fw" -d "$addr"
  done
  for net in $private; do
    reject "$fw" -d "$net"
  done
  "$fw" -C OUTPUT -m owner --uid-owner "$DEPLAY_UID" -j "$CHAIN" 2>/dev/null \
    || "$fw" -I OUTPUT 1 -m owner --uid-owner "$DEPLAY_UID" -j "$CHAIN"
}

remove_family() {
  fw=$1
  command -v "$fw" >/dev/null 2>&1 || return 0
  while "$fw" -C OUTPUT -m owner --uid-owner "$DEPLAY_UID" -j "$CHAIN" 2>/dev/null; do
    "$fw" -D OUTPUT -m owner --uid-owner "$DEPLAY_UID" -j "$CHAIN"
  done
  "$fw" -F "$CHAIN" 2>/dev/null || true
  "$fw" -X "$CHAIN" 2>/dev/null || true
}

case "${1:-}" in
  apply)
    # Adresses du serveur lui-même ; les ponts de conteneurs (docker0, br-*...) sont des réseaux privés, traités plus bas
    own4=$(ip -4 -o addr show scope global | awk '$2 !~ /^(docker|br-|veth|virbr|cni|podman)/ {print $4}' | cut -d/ -f1 | sort -u)
    own6=$(ip -6 -o addr show scope global | awk '$2 !~ /^(docker|br-|veth|virbr|cni|podman)/ {print $4}' | cut -d/ -f1 | sort -u)
    apply_family iptables "$own4" "10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 100.64.0.0/10 169.254.0.0/16"
    apply_family ip6tables "$own6" "fc00::/7"
    echo "deplay-egress: rules applied (uid $DEPLAY_UID)"
    ;;
  remove)
    remove_family iptables
    remove_family ip6tables
    echo "deplay-egress: rules removed"
    ;;
  status)
    iptables -S "$CHAIN" 2>/dev/null || echo "no IPv4 rules"
    ip6tables -S "$CHAIN" 2>/dev/null || echo "no IPv6 rules"
    ;;
  *)
    echo "usage: $0 apply|remove|status" >&2
    exit 2
    ;;
esac
