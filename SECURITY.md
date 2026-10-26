# Sécurité de Deplay

État au 26 octobre 2026, après l'audit global (code, configuration du serveur, essais réels). Ce document dit ce qui est protégé, comment, ce qui a été corrigé, et ce qui reste ouvert.

## 1. Qui peut attaquer quoi

| Acteur | Ce qu'il peut tenter |
|---|---|
| Visiteur anonyme | Les pages publiques, les liens publics (`/s/…`, aperçus), l'API sans session, le WebSocket du shell |
| Utilisateur de Deplay malveillant | Exécuter du code (build, web service, shell), lire ou écrire hors de son espace, épuiser les ressources, atteindre le serveur depuis un conteneur |
| Site publié malveillant | Du JavaScript sous `*.fabrich.site` qui vise les visiteurs connectés à Deplay |
| Attaquant réseau | Les ports ouverts du serveur (Deplay partage la machine avec d'autres services) |
| Composant compromis | Un site PHP du serveur qui lit la base de Deplay, une dépendance piégée |

## 2. Ce qui est en place

- **Authentification** : Clerk (session) ou jeton CLI `dpl_…` (condensat SHA-256 en base, jamais le jeton). Les endpoints de `server/api/` exigent un utilisateur ; la seule route publique de contenu est `/s/<jeton>` (lien de fichier d'un bucket). Un projet d'un autre compte est traité comme inexistant (404). Le shell exige une session ou un jeton CLI créé avec l'accès au shell, et un jeton CLI n'obtient jamais le jeton GitHub ni les variables du projet.
- **CSRF** (`server/middleware/csrf.ts`) : toute écriture de l'API venue d'une autre origine ou marquée `same-site`/`cross-site` par le navigateur est refusée (403), sauf les jetons `dpl_`. Nécessaire parce que des cookies Clerk sont partagés avec `*.fabrich.site` (voir §4).
- **Secrets en base** : variables d'environnement chiffrées (AES-256-GCM, clé `DEPLAY_SECRETS_KEY`, valeurs `enc1:…`), jetons CLI et billets de shell hachés, jeton GitHub effacé dès qu'il est lu ou à l'expiration du billet. La base est en mode 600 (dossier 750), le `.env` en 600.
- **Exécution** : chaque build, web service et shell tourne dans un conteneur sans droit root : utilisateur non privilégié, aucune capacité, `no-new-privileges`, système en lecture seule, mémoire, CPU et processus plafonnés. Les conteneurs ne peuvent pas joindre les ports du serveur lui-même (hors 80 et 443), les réseaux privés ni l'adresse de métadonnées (`deploy/firewall/deplay-egress.sh`).
- **Shell** : billet à usage unique de 60 s (jamais dans l'URL), origine vérifiée pour les navigateurs, limites par adresse (débit, connexions, blocage après faux billets), une session par compte, durées et disque plafonnés, journal d'audit (`journalctl -u deplay-shell | grep audit`), accès GitHub et variables du projet seulement sur demande.
- **Liens publics d'aperçu** : page d'avertissement par défaut, noms vérifiés (réservés, mots d'hameçonnage, autres sites), cookies de la plateforme jamais transmis au serveur de l'utilisateur, `Domain=` retiré des cookies qu'il dépose, limites de débit.
- **Buckets** : chemins validés segment par segment, liens symboliques jamais suivis, envoi en flux avec plafond, quota, jamais d'exécution (HTML et texte servis en `text/plain`, `nosniff`, CSP en bac à sable).
- **nginx** : HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, débit par adresse sur l'API, `proxy_cache off` (le cache global d'aaPanel mélangeait les clés des aperçus et retirait `Range`).
- **Serveur** : sauvegardes chaque nuit (`deplay-backup.timer`, 14 jours, base vérifiée par `integrity_check`), script `service-route.sh` (seule commande root du worker) à validation stricte.

## 3. Corrigé pendant l'audit

| Constat | Gravité | Correction |
|---|---|---|
| Base `dev.db` lisible par les autres utilisateurs du serveur, donc par les sites PHP d'aaPanel | Élevée | Mode 600, dossier 750, réappliqué par `update.sh` |
| Variables d'environnement stockées en clair alors que le site annonçait « chiffrées » | Élevée | Chiffrement AES-256-GCM, migration `prisma/encrypt-env.mjs`, vérifié en production |
| Écritures possibles depuis un site publié vers l'API (même domaine, cookies envoyés) | Moyenne | Middleware CSRF, vérifié en production (403) |
| Dépendances : avis critiques et hauts (simple-git, nitro, vite…) | Moyenne | Nuxt 4.6.2 ; restent 2 avis sur des outils de build (`deepmerge-ts`, `node-forge`), absents de l'exécution |
| Aucune sauvegarde | Moyenne | Timer quotidien, première sauvegarde vérifiée |
| En-têtes de sécurité absents, aucun débit sur l'API | Faible | Ajoutés (`deplay-app.conf`, `deplay-landing.conf`) |
| `service-route.sh` : un nom à plusieurs lignes passait la validation par `grep` | Faible | Validation par `case` et longueur |
| Cache nginx partagé entre aperçus, `Range` retiré | Moyenne | `proxy_cache off` |
| Conteneurs capables de joindre les ports internes du serveur | Moyenne | Filtre sortant |

## 4. Restes à traiter

1. **Cookies Clerk sur tout `*.fabrich.site`** : un cookie de session Clerk est partagé par domaine parent, pas `HttpOnly`. Un site publié, un service ou un aperçu peut donc lire ce cookie chez un visiteur connecté à Deplay. Le CSRF et le retrait des cookies côté aperçu réduisent les dégâts, ils ne suppriment pas la cause. **Correctif réel** : séparer les domaines, soit en passant le domaine de production de Clerk à `ondeplay.fabrich.site` (DNS Clerk et clés à refaire), soit en servant le contenu des utilisateurs depuis un autre domaine. À faire par le propriétaire du compte Clerk et du DNS.
2. **Mises à jour du système** : des mises à jour de sécurité restent en attente (noyau, openssh-server, sudo, systemd…) et les mises à jour automatiques sont désactivées. Non appliquées par l'audit. Commande : `apt-get update && unattended-upgrade -d`, puis un redémarrage pour le noyau. Attention : plusieurs applications tiers tournent à la main sur ce serveur partagé et ne repartiraient pas seules après un redémarrage — vérifier la liste avant d'en planifier un. L'état exact (nombre, services) est à relire sur le serveur, pas ici.
3. **Ports ouverts à Internet qui ne sont pas à Deplay** : d'autres services tiers partagent cette machine et exposent leurs propres ports (dont du FTP en clair et le panneau d'administration serveur). Restreindre l'accès à ces panneaux à des adresses connues, remplacer FTP par SFTP, ne publier le reste que derrière nginx. Liste exacte à relire sur le serveur (`ss -tlnp`, règles ufw), pas ici.
4. **SSH** : `fail2ban` à vérifier (actif ou non ; sans risque direct tant que le mot de passe est désactivé), `X11Forwarding` à désactiver s'il est encore actif.
5. **Sauvegardes hors du serveur** : les sauvegardes locales protègent d'une erreur, pas de la perte de la machine. Copier `/var/backups/deplay` ailleurs, en chiffré, et garder une copie séparée de `DEPLAY_SECRETS_KEY`.
6. **Isolation** : les conteneurs partagent le noyau de l'hôte (podman sans root, aucune capacité). Pour de nombreux utilisateurs non fiables, ajouter gVisor ou Kata.
7. **Liens publics des buckets** : le jeton est lisible en base (c'est un secret partagé par nature) ; la base est en 600.
8. **Comptes** : activer l'authentification à deux facteurs dans Clerk, au moins pour le propriétaire.
9. **Journal** : l'audit existe pour le shell et les aperçus, pas pour l'API ; aucune alerte automatique.

## 5. Procédures

- **Clé des variables perdue** : les variables chiffrées sont perdues, il faut les ressaisir. Générer une nouvelle clé (`openssl rand -base64 32`), la mettre dans `.env`, redémarrer.
- **Restaurer** : copier `dev.db` depuis `/var/backups/deplay/<date>/` vers `prisma/dev.db` (services arrêtés) et extraire `files.tar.gz` dans `storage/`.
- **Suspicion de fuite** : révoquer les jetons (Réglages), arrêter les liens publics (`deplay share --stop`, ou fermer les shells), changer les variables sensibles, consulter `journalctl -u deplay-shell | grep audit`.

## 6. Comment c'est vérifié

Suites d'essais rejouables (non versionnées) : 109 contrôles d'API des buckets (chemins piégés, liens symboliques, quota, envois simultanés), 50 contrôles d'interface (Playwright), 14 contrôles du chiffrement et du CSRF, essais de bout en bout en production (build avec variable chiffrée, liens publics, aperçus, `Range`, accès aux ports depuis un conteneur). Les données de test sont supprimées après chaque essai.
