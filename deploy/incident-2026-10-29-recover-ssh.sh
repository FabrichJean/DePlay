#!/bin/sh
# Script de secours pour un incident précis du 29 octobre 2026 : une tentative de migration du port SSH a laissé
# ssh.socket en échec, et le honeypot (deploy/honeypot/) a saisi le port 22 à la place du vrai sshd.
# Lancé depuis la console VNC du fournisseur (aucun accès SSH disponible à ce moment-là) :
#   curl -s https://raw.githubusercontent.com/FabrichJean/DePlay/main/deploy/incident-2026-10-29-recover-ssh.sh | sh
# Sans danger à relire avant de lancer : ne fait que défaire mon changement et redémarrer le vrai sshd.
set -x

echo "=== avant ==="
systemctl status ssh.socket --no-pager -l
ss -tlnp | grep ':22 '

echo "=== correction ==="
rm -f /etc/systemd/system/ssh.socket.d/override.conf
systemctl stop deplay-honeypot
systemctl disable deplay-honeypot
systemctl daemon-reload
systemctl restart ssh.socket

echo "=== après ==="
systemctl status ssh.socket --no-pager -l
ss -tlnp | grep ':22 '

echo "=== terminé : montrez tout ce texte, du haut jusqu'ici ==="
