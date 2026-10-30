#!/bin/sh
# Script de secours pour l'incident du 30 octobre 2026 : le nouveau contrôle SSH de sentinel-admin
# (deploy/control-agent.mjs, page Settings) a été utilisé pour désactiver le vrai SSH (port 2222) — ce qui
# l'arrête ET coupe toute session en cours — puis l'ancien script de secours du 29 octobre a été lancé par
# réflexe : il arrête ET désactive aussi le honeypot (port 22), qui tournait jusque-là normalement. Résultat :
# plus rien n'écoute ni sur 22 ni sur 2222.
# Sans danger à relire avant de lancer : ne fait que réactiver les deux services SSH et montrer leur état.
#
# Lancé depuis la console VNC du fournisseur (aucun accès SSH disponible à ce moment-là) :
#   curl -s https://raw.githubusercontent.com/FabrichJean/DePlay/main/deploy/incident-2026-10-30-recover-ssh.sh | sh
set -x

echo "=== avant ==="
systemctl status ssh.socket --no-pager -l
systemctl status deplay-honeypot --no-pager -l
journalctl -u ssh.socket -n 30 --no-pager
ss -tlnp | grep -E ':22 |:2222 '
echo "--- validation sshd_config ---"
/usr/sbin/sshd -t
echo "--- conf écrite par sentinel-control ---"
cat /etc/ssh/sshd_config.d/99-sentinel-admin.conf 2>/dev/null || echo "(absente)"
echo "--- adresses générées par systemd pour ssh.socket ---"
cat /run/systemd/generator/ssh.socket.d/addresses.conf 2>/dev/null || echo "(absente)"

echo "=== correction ==="
systemctl unmask ssh.socket ssh.service 2>/dev/null
systemctl unmask deplay-honeypot 2>/dev/null
systemctl reset-failed ssh.socket ssh.service deplay-honeypot 2>/dev/null
systemctl daemon-reload
systemctl enable --now ssh.socket
systemctl enable --now deplay-honeypot

echo "=== après ==="
systemctl status ssh.socket --no-pager -l
systemctl status deplay-honeypot --no-pager -l
ss -tlnp | grep -E ':22 |:2222 '

echo "=== terminé : montrez tout ce texte, du haut jusqu'ici ==="
