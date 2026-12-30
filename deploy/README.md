# Déploiement sur le VPS (Ubuntu, Docker, nginx aaPanel)

Ce dossier contient les fichiers à installer sur le VPS. Rien n'est copié automatiquement.

## Architecture

- `https://deplay.fabrich.site` → nginx → site public statique (`/www/wwwroot/deplay-landing`, `deploy/nginx/deplay-landing.conf`), rempli par `update.sh`. Les anciennes adresses de l'application (`/projects`, `/sign-in`, `/api`…) y sont redirigées vers la plateforme.
- `https://ondeplay.fabrich.site` → nginx → application Nuxt sur `127.0.0.1:3100` (`deplay-app.service`) : connexion, tableau de bord, API.
- `https://<projet>.fabrich.site` → nginx → dossier statique `/www/wwwroot/deplay-sites/<projet>` (un seul bloc nginx, `deploy/nginx/deplay-sites.conf`).
- Le worker (`deplay-worker.service`) construit les projets dans Docker, puis copie le résultat statique dans ce dossier. Il n'appelle plus nginx ni sudo.
- Seuls les sites statiques sont acceptés : Nuxt doit être généré (`nuxt generate`), Next exporté (`output: 'export'`).
- Certificat : le wildcard de `fabrich.site` couvre `*.fabrich.site`, aucun certificat par projet.

## Automatisation Android

- `deploy/android-release-build.mjs` compile la release Android (`./gradlew assembleRelease`), publie automatiquement la version dans `storage/app-releases/` et met à jour le statut dans `PlatformSetting.key = "androidBuildStatus"`.
- `deploy/update.sh` déclenche ce script après un `git pull`/`git merge` sur le VPS si des fichiers `android/**` ont changé. Le lancement se fait en arrière-plan et n'empêche pas la fin du script de mise à jour.
- `deploy/trigger-vps-update.sh` est la commande locale pour forcer la mise à jour distante depuis un poste de travail : `./deploy/trigger-vps-update.sh` ou `DEPLAY_VPS_HOST='user@host' ./deploy/trigger-vps-update.sh --no-dep`.
- La page d'administration `/admin/android` lit ce statut via `/api/admin/app` et affiche la progression, la version en cours et le résultat final.

## Installation (une fois)

1. **Utilisateur dédié**
   ```bash
   sudo useradd --system --create-home --shell /usr/sbin/nologin deplay
   sudo usermod -aG docker deplay   # voir la note sur Docker rootless ci-dessous
   ```
2. **Fichiers** : copier le projet dans `/opt/deplay` (sans `node_modules` ni `storage/`), puis
   ```bash
   cd /opt/deplay && sudo -u deplay npm ci && sudo -u deplay npm run build
   sudo -u deplay npx prisma migrate deploy
   ```
   Les fichiers `config/reserved-names.txt` et `config/limits.json` doivent être présents dans `/opt/deplay/config/` : ils sont lus par l'application et par le worker.
3. **Secrets** : créer `/opt/deplay/.env` (clés Clerk de production, `DATABASE_URL`, `NUXT_PROJECTS_STORAGE_DIR=/opt/deplay/storage/projects`, clés CMS), puis
   ```bash
   sudo chown deplay:deplay /opt/deplay/.env && sudo chmod 600 /opt/deplay/.env
   ```
4. **Services systemd**
   ```bash
   sudo cp deploy/systemd/*.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now deplay-app deplay-worker   # deplay-shell : voir la section dédiée
   ```
5. **nginx**
   ```bash
   sudo cp deploy/nginx/deplay-app.conf deploy/nginx/deplay-landing.conf /www/server/panel/vhost/nginx/
   sudo /www/server/nginx/sbin/nginx -t && sudo /www/server/nginx/sbin/nginx -s reload
   ```
6. **Sites statiques** : créer le dossier servi par nginx, puis installer le bloc unique.
   ```bash
   sudo mkdir -p /www/wwwroot/deplay-sites && sudo chown deplay:deplay /www/wwwroot/deplay-sites
   sudo cp deploy/nginx/deplay-sites.conf /www/server/panel/vhost/nginx/
   sudo /www/server/nginx/sbin/nginx -t && sudo /www/server/nginx/sbin/nginx -s reload
   ```
   Le worker écrit dans ce dossier directement : aucune règle sudo n'est nécessaire pour publier.

   **Migration depuis l'ancien modèle** (un fichier nginx par site) : supprimer les `deplay-<projet>.conf` des sites, en gardant `deplay-app.conf`, puis recharger nginx. Vérifier la liste avant de supprimer :
   ```bash
   ls /www/server/panel/vhost/nginx/deplay-*.conf
   ```
   Puis supprimer uniquement les fichiers des projets (jamais `deplay-app.conf`), recharger, et retirer `/etc/sudoers.d/deplay` si la règle `nginx-site.sh` y est encore.

## Shell des projets (terminal dans la plateforme)

Page `/shell/<projet>` : un terminal dans un conteneur jetable, avec le dossier de travail permanent du projet (`/work`) et un dossier personnel par compte (`~`, conservé : npm, git, historique). Réservé au propriétaire du projet, depuis une session Clerk (un jeton CLI n'ouvre jamais de shell).

- Le navigateur demande un billet à l'application (`POST /api/projects/:id/shell`, valable 1 minute, usage unique, seul son condensat est en base), puis se connecte en WebSocket à `wss://ondeplay.fabrich.site/shell-ws`. nginx transmet à `deplay-shell.service` (`worker/shell-gateway.mjs`, `127.0.0.1:3200`). L'application et ce serveur ne se parlent que par la base.
- Le conteneur a les réglages de sécurité des builds (utilisateur non root, aucune capacité, système de fichiers en lecture seule hors `/work`, `/home/dev` et `/tmp`, 1 Go, 1 CPU, 256 processus) et aucun port entrant. Il garde l'accès sortant au réseau, comme les builds.
- Projet de type shell (`type = 'shell'`, menu « New project » → Shell, page `/shells`) : un dossier de travail et son terminal, sans build ni déploiement (limite `maxShellProjectsPerUser` dans `config/limits.json`, 3 par compte). Vide, ou cloné depuis GitHub à la première ouverture. Il n'a ni Apply, ni Pull, ni Deploy ; on y utilise « Deploy a folder » pour mettre une application en ligne. Supprimer un projet supprime aussi son dossier de travail (refusé tant qu'un shell est ouvert).
- « Deploy a folder » : un dossier du dossier de travail qui contient une application (`package.json`, `requirements.txt`, `main.py`, jusqu'à 2 niveaux) devient un nouveau web service uploadé (fichiers sans `node_modules` ni `.git`, commandes proposées d'après `package.json`, variables du projet copiées si demandé). Le projet du shell n'est pas modifié ; l'application doit écouter sur `PORT`. Comme Apply, la lecture des fichiers se fait shell fermé.
- Onglets : la page peut ouvrir plusieurs terminaux (6 au plus, `SHELL_MAX_TABS`). Ils partagent le même conteneur (un `docker exec` par onglet) : un serveur lancé dans l'un est visible depuis les autres. Le conteneur est supprimé quand le dernier onglet se ferme.
- Limites : une session (un projet ouvert) par compte, 4 en tout, coupée après 15 minutes sans frappe ou 2 heures, ou si le dossier de travail + le dossier personnel dépassent 2 Go (variables `SHELL_*` de `env.example`).
- Projet uploadé : le dossier de travail est une copie des fichiers. « Apply to project » (page du shell) remplace les sources par son contenu (sans `node_modules`, `.git`, ni le dossier de sortie du framework) et redéploie. « Pull from project » fait l'inverse : le dossier de travail redevient identique aux sources du projet (à utiliser après un déploiement par la CLI). L'application retient l'empreinte des sources à la dernière synchronisation (`storage/workspaces/<id>.sync.json`) : si le projet a changé depuis, la page l'indique et « Apply » refuse d'écraser sans confirmation. Pendant un Apply ou un Pull, un marqueur `<id>.sync-lock` empêche l'ouverture d'un shell sur le dossier.
- Projet Git : cloné à la première ouverture avec le jeton GitHub de l'utilisateur. Pour pousser, la case « Allow git push » (désactivée par défaut) place ce jeton dans l'environnement du shell pour la session seulement (variables `GIT_CONFIG_*`, rien n'est écrit sur disque) ; sans elle, le jeton n'est jamais dans le shell. Il faut ensuite redéployer le projet (pas de webhook). L'identité git (`user.name`, `user.email`) reste à définir une fois dans le dossier personnel.
- Les variables d'environnement du projet sont disponibles dans le shell. Un script lancé dans le shell (ex. `postinstall` d'une dépendance) peut les lire : c'est le comportement d'un poste local.

**Installation** (après le premier déploiement qui contient cette fonction) :

1. Prérequis : `python3` sur le serveur (pont de pseudo-terminal `worker/pty-bridge.py`, sans dépendance native) et le port 3200 libre (`ss -ltnp | grep 3200`).
2. Construire les images, **en tant que `deplay`** (les images podman rootless sont propres à l'utilisateur). Pour Python, l'image du runtime doit exister avant :
   ```bash
   sudo -u deplay podman build -t localhost/deplay-shell:node22 deploy/runtimes/shell-node
   sudo -u deplay podman build -t localhost/deplay-shell:python3.12 deploy/runtimes/shell-python
   ```
3. Ajouter les variables `SHELL_*` de `deploy/env.example` à `/opt/deplay/.env`.
4. Installer et démarrer le service :
   ```bash
   sudo cp deploy/systemd/deplay-shell.service /etc/systemd/system/
   sudo systemctl daemon-reload && sudo systemctl enable --now deplay-shell
   ```
5. Recharger nginx avec `deploy/nginx/deplay-app.conf` (nouveau bloc `location /shell-ws`).
6. Vérifier : `curl http://127.0.0.1:3200/healthz` répond `ok`, puis ouvrir un shell depuis la plateforme.

`update.sh` redémarre ensuite `deplay-shell` à chaque mise à jour (les shells ouverts se ferment). Sauvegarder aussi `/opt/deplay/storage/workspaces` si le travail fait dans les shells compte.

## Points d'attention

- **Lecture par nginx** : l'utilisateur `www` doit pouvoir lire les dossiers des sites. Le worker donne `755` aux fichiers publiés.
- **Quotas et limites** : `config/limits.json` (700 Mo par compte, 3 builds simultanés, 1 par compte). Chaque build tourne dans un conteneur de 1 CPU et 1 Go.
- **Docker** : le groupe `docker` équivaut à des droits root. Préférer **Docker rootless** pour l'utilisateur `deplay`.
- **Ports** : 3000 (todo), 3001 (webhook), 3334 (epta), 8091 (déploiement madascribe), 8888 (android-builder) sont déjà utilisés. Ne pas les attribuer aux projets.
- **DNS** : `ondeplay.fabrich.site` est couvert par le wildcard `*.fabrich.site` (aucun enregistrement à ajouter si le wildcard existe déjà).
- **Clerk** : l'application est sur `https://ondeplay.fabrich.site`. Dans le tableau de bord Clerk, ajouter ce domaine aux origines et aux URL de redirection autorisées, et vérifier que le domaine de l'instance de production permet des cookies sur ce sous-domaine. Facultatif : `NUXT_PUBLIC_CLERK_AFTER_SIGN_OUT_URL=https://deplay.fabrich.site` pour revenir à la landing après la déconnexion.
- **Sauvegardes** : `/opt/deplay/prisma/dev.db` et `/opt/deplay/storage/projects` (les fichiers uploadés).

## Vérifications

```bash
systemctl status deplay-app deplay-worker deplay-shell
curl -I https://deplay.fabrich.site        # landing
curl -I https://ondeplay.fabrich.site      # plateforme
curl -I https://deplay.fabrich.site/projects   # doit répondre 308 vers ondeplay
sudo /www/server/nginx/sbin/nginx -t
```


## Sécurité du shell et des conteneurs

- **Filtre sortant** (`deploy/firewall/deplay-egress.sh`, unité `deploy/systemd/deplay-egress.service`) : les conteneurs rootless sortent par un processus de l'utilisateur `deplay`, donc depuis le serveur lui-même. Sans filtre, un conteneur atteint l'adresse publique du serveur sur des ports fermés à Internet (administration LiteSpeed, IMAP/POP…) et les réseaux privés (ponts Docker, réseau du fournisseur, métadonnées `169.254.169.254`). Le script ajoute une chaîne `DEPLAY_EGRESS` (iptables et ip6tables) pour l'uid de `deplay` : vers le serveur lui-même seuls les ports 80/443 passent, les réseaux privés sont refusés, le reste d'Internet reste ouvert, le loopback n'est pas touché. `deplay-egress.sh apply|remove|status` ; `update.sh` le relance à chaque mise à jour. Pour qu'il survive à un redémarrage : `cp deploy/systemd/deplay-egress.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now deplay-egress`. Retour arrière : `deploy/firewall/deplay-egress.sh remove`.
- **Disque** : `storage/workspaces` est un volume ext4 de taille fixe (`/opt/deplay/shell-data.img`, 16 Go, monté `nodev,nosuid`, ligne `nofail` dans `/etc/fstab`) : les shells ne peuvent pas remplir le disque du serveur. Création : `truncate -s 16G shell-data.img && mkfs.ext4 -m 0 -F shell-data.img`, puis monter avec `-o loop,nodev,nosuid` sur `storage/workspaces` (arrêter `deplay-shell`, déplacer le contenu existant). En plus : 2 Go par session (contrôle toutes les 10 s) et 1 Go au plus par fichier (`ulimit fsize` du conteneur).
- **nginx** : `/shell-ws` est limité par adresse IP (30 nouvelles connexions par minute, 20 ouvertes, réponse 429). Le serveur de shell ajoute ses propres limites (`SHELL_IP_RATE`, `SHELL_IP_OPEN`) et bloque 5 minutes une adresse après 10 faux billets.
- **Secrets** : les variables d'environnement du projet ne sont plus dans le shell par défaut (case « Load the project's environment variables », par onglet) ; le jeton GitHub non plus (case « Allow git push ») ; un billet jamais utilisé perd son jeton dès son expiration.
- **CLI** : `deplay shell <projet>` (cli/) ouvre le même WebSocket depuis un terminal local. Il faut un jeton créé avec l'accès au shell (Réglages → CLI tokens, désactivé par défaut) ; un jeton sans cette option reçoit une 403. Un jeton CLI n'obtient jamais le jeton GitHub ni les variables du projet, et ne peut pas appliquer, récupérer ni déployer un dossier (session du navigateur seulement). Le serveur de shell accepte une connexion sans en-tête `Origin` (client non navigateur) : seul le billet à usage unique l'authentifie. Le journal d'audit note `via=cli:<nom du jeton>`.
- **Liens publics d'aperçu** : un serveur lancé dans un shell peut être mis en ligne en `https://<nom>.fabrich.site` (bouton « Create public link » de la page du shell, `Ctrl+]` ou `deplay share` dans la CLI). Le nom se choisit (3 à 40 caractères, avec ou sans préfixe) ; sans nom, c'est un code aléatoire `sh-<code>`. Avant la création, le serveur de shell vérifie le nom (format, mots d'hameçonnage, noms réservés de `config/reserved-names.txt`, projets Deplay, autres liens, et tout autre site déjà servi par nginx) ainsi que le serveur de l'utilisateur (une requête locale sur le port). Une durée peut être choisie (15, 30, 60, 120 minutes), sinon le lien dure autant que la session (2 h au plus). Le conteneur publie une liste de ports (`SHELL_PREVIEW_PORTS`) sur 127.0.0.1 seulement (plage 20000-20990, propre à chaque session). Routage : dans `deploy/nginx/deplay-sites.conf`, un sous-domaine qui n'a ni site publié ni configuration propre (un site aaPanel, un web service : noms exacts, prioritaires) est confié au serveur d'aperçu (`worker/shell-preview.mjs`, 127.0.0.1:3300, bloc `@preview`), qui répond 404 si aucun lien ne porte ce nom. Un lien ne peut donc jamais remplacer un site existant, et un site créé ensuite prend la place d'un lien du même nom. Le lien meurt avec la session, 3 par session, révocable. Protections : page d'avertissement avant le premier affichage dans un navigateur (désactivable par lien, ou pour tous avec `SHELL_PREVIEW_ALLOW_NO_WARNING=0`), cookies de la plateforme (Clerk, `deplay*`) jamais transmis au serveur de l'utilisateur, `Domain=` retiré des cookies qu'il dépose, `noindex`, limites de débit, de connexions et de taille d'envoi (nginx et serveur d'aperçu). Les noms de projet commençant par `sh-` sont interdits. Le serveur de l'utilisateur doit écouter sur `0.0.0.0` (pas seulement localhost). **Limite connue** : ces pages sont servies sous `*.fabrich.site`, comme les sites et services publiés, avec un nom qui peut ressembler à un site officiel ; pour une séparation complète vis-à-vis des cookies de la plateforme, il faudrait un domaine distinct pour le contenu des utilisateurs. Installation nginx : copier `deploy/nginx/deplay-sites.conf` (il remplace l'ancien `deplay-previews.conf`, à supprimer, car les deux définissent les mêmes zones de limites), `nginx -t`, recharger.
- **Processus en arrière plan** : la commande `dpl` (script `worker/dpl.sh`, copié dans `~/.deplay-bin/dpl` à chaque session, déjà dans le PATH) lance une commande détachée du terminal : `dpl start [-n nom] <commande>`, `dpl ps`, `dpl logs <nom> [-f]`, `dpl stop <nom|all>`, `dpl restart <nom>`. Le suivi (pid, journal, commande) est dans `/work/.deplay/jobs` (ignoré par Apply, Pull et Deploy a folder). Les processus survivent à la fermeture d'un onglet mais pas à la fin de la session (dernier onglet fermé, inactivité, durée maximale) : le conteneur est supprimé.
- **Journal** : `journalctl -u deplay-shell | grep audit` donne, pour chaque onglet ouvert, le projet, le compte, l'adresse IP et les accès accordés (git push, variables), ainsi que les billets refusés et les adresses bloquées.
- **Limite connue** : l'isolation reste celle du noyau (podman rootless, seccomp, aucune capacité). Un runtime renforcé (gVisor, Kata) serait l'étape suivante.


## Buckets (stockage de fichiers)

- Un bucket est un projet de type `bucket` (menu « New project » → Bucket, pages `/buckets` et `/buckets/<id>`). Ses fichiers sont dans `storage/buckets/<id du projet>/` (variable `NUXT_BUCKETS_DIR` pour les mettre ailleurs, sur le même disque que `storage/buckets/.uploads`). Rien n'y est exécuté, ils ne sont jamais déployés.
- Explorateur : parcourir, rechercher, trier, envoyer (fichiers, dossiers, glisser-déposer, reprise sur conflit), aperçu (image, PDF, audio, vidéo, texte), renommer, déplacer, copier, supprimer, télécharger (zip pour un dossier ou une sélection), liens publics.
- Limites (`config/limits.json`) : `maxBucketsPerUser` (3), `maxBucketFileBytes` (100 Mo par fichier), `maxBucketFiles` (20 000 par bucket). Le contenu compte dans le quota de stockage du compte (`storageQuotaBytes`) comme les sites : les compteurs `sourceBytes` et `fileCount` du projet sont tenus à jour à chaque modification et recomptés depuis le disque au plus toutes les 10 minutes.
- Envois : le corps de la requête est écrit en flux dans `storage/buckets/.uploads/` (jamais en mémoire), puis placé par un renommage atomique après vérification de la taille et du quota ; les fichiers temporaires abandonnés sont supprimés au démarrage et toutes les heures. nginx doit laisser passer `client_max_body_size` ≥ 100 Mo sans mise en tampon du corps (déjà le cas dans `deplay-app.conf`).
- Sécurité : les chemins sont validés segment par segment (pas de `.`, `..`, `/`, `\`, caractères de contrôle, 255 octets au plus, 32 niveaux), les liens symboliques ne sont jamais suivis ni listés, les fichiers sont servis avec `X-Content-Type-Options: nosniff`, le texte et le HTML sont affichés en `text/plain` et le SVG avec un CSP `sandbox` (rien ne s'exécute jamais depuis un bucket), les types inconnus sont téléchargés. Chaque bucket n'est accessible qu'à son propriétaire (session ou jeton CLI).
- Liens publics : `https://<plateforme>/s/<jeton aléatoire de 32 caractères>` (table `BucketShare`), durée au choix (1 h, 1 jour, 7 jours, 30 jours, sans expiration), 50 par bucket, révocables. Le lien suit le fichier quand il est renommé ou déplacé et disparaît avec lui. Ouverts à tous, limités à 240 requêtes par minute et par adresse, servis avec `Cross-Origin-Resource-Policy: cross-origin` (utilisables comme ressource d'une autre application) et un cache public de 60 s.
- Sauvegarde : `storage/buckets/` fait partie des données à sauvegarder avec `prisma/dev.db` et `.env`.

## Bases MySQL des web services

- Onglet « Database » d'un web service, réservé à son propriétaire connecté dans le navigateur (ni l'équipe, ni les jetons CLI). Une base par service, gérée par `worker/databases.mjs` (table `Database`).
- **Isolation** : une instance MySQL 8.4 (conteneur `deplay-db-<projet>`) par service, sans port publié, sur un réseau `--internal` partagé avec ce seul service. Le service sort par son propre réseau (`deplay-egress-<projet>`).
- **Mots de passe** : générés par le worker, chiffrés avec `DEPLAY_SECRETS_KEY`, jamais affichés ni écrits dans un journal. Le service reçoit `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DATABASE_URL`… au démarrage (liste : `utils/database.mjs`) ; elles remplacent celles du projet. Elles n'existent ni pendant le build, ni dans les shells.
- **Limites** (`config/limits.json`) : `maxDatabasesPerUser`, `maxDatabasesPlatform` (tout le serveur, administrateurs compris), `maxDatabaseBytes`, `databaseMemory`, `databaseCpus`. La taille est vérifiée environ chaque minute ; au-delà, la base n'accepte que lectures et suppressions.
- **Sauvegardes** : `storage/database-backups/<base>/`, une par jour (7 gardées), reprises par `backup.sh`. Après une suppression, elles restent 7 jours ; les restaurer est alors une opération manuelle.
- Les données sont dans le volume Podman `deplay-db-<projet>` de l'utilisateur `deplay`. Ne jamais lancer `podman volume prune` ni `podman system prune --volumes`.
- **Mise à jour de MySQL** : `podman pull docker.io/library/mysql:8.4` en tant que `deplay`, puis `podman rm -f` des conteneurs `deplay-db-*` : le worker les relance avec la nouvelle image, sur les mêmes données.

## Secrets, sauvegardes et durcissement

- **`DEPLAY_SECRETS_KEY`** (`.env`, 32 octets en base64, `openssl rand -base64 32`) chiffre les variables d'environnement des projets en base. `update.sh` lance `prisma/encrypt-env.mjs` (idempotent) pour chiffrer l'existant. À garder en copie séparée.
- **Sauvegardes** : `deploy/backup.sh` (base, `.env`, projets envoyés, buckets) chaque nuit par `deplay-backup.timer`, 14 jours dans `/var/backups/deplay` (700). Installation : copier les unités de `deploy/systemd/` dans `/etc/systemd/system/`, puis `systemctl daemon-reload && systemctl enable --now deplay-backup.timer`. Test : `systemctl start deplay-backup.service`.
- **Sauvegarde en échec** : si la base est occupée, le script attend et recommence (5 essais). Un échec ne laisse aucun dossier et ne fait jamais supprimer une bonne sauvegarde. À vérifier avec `systemctl status deplay-backup` et `journalctl -u deplay-backup`.
- **Mise à jour et Podman** : `update.sh` lance un conteneur d'essai avant de redémarrer le worker, et réinitialise Podman s'il ne démarre plus rien. S'il reste en panne, le worker n'est pas relancé, pour ne pas déclasser les versions en ligne. Ne jamais mettre `PrivateTmp=true` sur un service qui lance podman.
- **Base** : `prisma/dev.db` en 600 et `prisma/` en 750 (réappliqué par `update.sh`) : les autres sites du serveur ne doivent pas pouvoir la lire.
- **CSRF** : `server/middleware/csrf.ts` refuse les écritures de l'API venues d'une autre origine (les jetons CLI `dpl_` sont exemptés).
- **nginx** : `deplay-app.conf` ajoute les en-têtes de sécurité et limite le débit de l'API (zone `deplay_api`).
- Politique de divulgation : [SECURITY.md](../SECURITY.md).

## Administration

L'espace d'administration (`/admin` sur la plateforme) gère les comptes, les projets, les déploiements, les conteneurs, les shells, les buckets, les jetons, le stockage, le journal d'audit, la sécurité et le système. Il n'y a rien à installer en plus : la migration `admin_space` crée les tables, `update.sh` la joue.

- **Désigner les administrateurs** : `DEPLAY_ADMIN_IDS` (identifiants Clerk) et/ou `DEPLAY_ADMIN_EMAILS` (adresse principale vérifiée chez Clerk) dans `/opt/deplay/.env`, puis `sudo /opt/deplay/deploy/update.sh --no-dep` (ou `pm2 reload deploy/ecosystem.config.cjs --only deplay-app --update-env`). Sans ces variables, `/api/admin` répond 404 à tout le monde. Un jeton CLI n'ouvre jamais l'administration, même celui d'un administrateur. Activer l'authentification à deux facteurs sur ces comptes dans Clerk (la page Sécurité le signale).
- **Comment l'application parle au worker et au serveur de shell** : par la base, comme avant. Le worker et le serveur de shell publient leur état toutes les 5 secondes (`RuntimeSnapshot`, lu par les pages Système, Shells, Déploiements) et lisent toutes les 2 à 3 secondes les ordres de l'administration (`ControlCommand` : annuler un build, fermer un shell, fermer un lien, bloquer une adresse). Aucun nouveau port n'est ouvert.
- **Suspension** : un compte ou un projet suspendu a `Project.status = suspended`. Le worker arrête le conteneur du service, retire sa route nginx et remplace le dossier du site par une page d'information (`/www/wwwroot/deplay-sites/<nom>/.deplay-suspended` en est le marqueur) ; les fichiers restent intacts. Lever la suspension remet `suspendedAt` à vide : le worker republie le projet depuis son dernier déploiement (une dizaine de secondes). Les comptes suspendus ont leur API fermée (403), leur shell fermé et leurs buckets illisibles, liens publics compris.
- **Pauses** (page Réglages) : déploiements, shells, envois. Une pause refuse les nouvelles actions (503 avec un message) sans toucher à ce qui tourne.
- **Limites par compte** : le quota de stockage, le nombre de services, de shells, de buckets et de builds simultanés se changent compte par compte (table `Account`) ; `config/limits.json` reste la valeur par défaut.
- **Journal d'audit** : chaque action est écrite dans `AuditLog` avec l'administrateur, son adresse, la cible et le détail. Les lignes sont chaînées par empreinte SHA-256 : la page Audit vérifie la chaîne, un export CSV ou JSON est possible. Le journal protège contre une modification ou un retrait accidentel ou naïf ; quelqu'un qui peut écrire dans la base peut recalculer la chaîne. Pour une garantie forte, exporter régulièrement le journal hors du serveur.
- **Sauvegardes** : `backup.sh` écrit `storage/backup-status.json` (lu par les pages Système et Sécurité).

## Application Android (téléchargement)

Le site public propose l'APK ; la plateforme émet un lien par visiteur.

- **Fichiers** : `storage/app-releases/` (créé au premier dépôt, `APP_RELEASES_DIR` pour le changer). Ils sont dans `storage/` : couverts par `backup.sh` comme le reste et jamais servis par nginx directement.
- **nginx** : `location /dl/` de `deploy/nginx/deplay-app.conf` (sans mise en tampon). À copier comme les autres fichiers (`nginx -t` puis rechargement). Sans lui, les téléchargements marchent quand même, mais nginx les copie d'abord dans un fichier temporaire.
- **Migration** : `20261029200000_app_downloads` (deux tables), appliquée par `update.sh`.
- **Déposer une version** : Administration → Android → Upload version (APK signé, nom de version obligatoire), puis Publish. Tant qu'aucune version n'est publiée, le site n'affiche ni bouton ni lien « Android ».
- **Variables optionnelles** : `DEPLAY_LANDING_ORIGINS` (origines autorisées à demander un lien, défaut `https://deplay.fabrich.site`), `DEPLAY_APP_URL` (adresse de base des liens émis, défaut déduite de la requête).
- **Retirer l'application en urgence** : Administration → Android → décocher « Offer the download on the site » (tous les liens s'arrêtent) ou « Withdraw all active links ».

## Notifications, alertes, déploiement automatique, tâches planifiées

- **Webhook GitHub** : rien à installer. Le point d'entrée `POST /api/hooks/github/<id-projet>` est public mais refuse toute livraison sans signature valide. L'utilisateur l'active projet par projet. Le nginx de la plateforme (`deplay-app.conf`) applique déjà la limite de débit par adresse sur `/api/`.
- **Retour arrière** : le worker garde une copie du site publié dans `storage/releases/` (`DEPLOY_RELEASES_DIR` pour changer le dossier) : 3 versions précédentes par site, 1 par service (dossier de build complet : prévoir de la place). Le dossier est inclus dans la sauvegarde nocturne si `storage/` l'est ; il se vide tout seul (`cleanupOrphanReleases`).
- **E-mail** : renseigner `DEPLAY_SMTP_URL` (et `DEPLAY_MAIL_FROM`) dans `.env`, puis `update.sh` (ou `pm2 reload … --update-env`). Sans eux, seul le webhook est proposé aux utilisateurs. Test : Réglages → Notifications → « Send a test ». Un fournisseur SMTP transactionnel (ou le SMTP d'une messagerie) suffit.
- **Alertes de la plateforme** : `DEPLAY_ALERT_EMAIL` et/ou `DEPLAY_ALERT_WEBHOOK`. Elles sont envoyées par l'application : si l'application elle-même tombe, aucune alerte ne part ; une surveillance externe de `https://ondeplay.fabrich.site/api/platform` reste utile.
- **Tâches planifiées** : exécutées par le worker (`systemctl status deplay-worker`). Si le worker est arrêté, les tâches ne tournent pas ; au retour, chaque tâche en retard s'exécute une fois.
- **Surveillance des sites** : l'application interroge les adresses publiques depuis le serveur lui-même (il doit donc résoudre ses propres sous-domaines).

## Domaines personnalisés (une fois)

La fonction s'active par un script à lancer **une fois, en root**, parce qu'elle installe certbot et donne au worker le droit de lancer un seul script en root :

```sh
sudo /opt/deplay/deploy/update.sh          # (sans --no-dep : nodemailer est une nouvelle dépendance)
sudo /opt/deplay/deploy/setup-domains.sh
```

`setup-domains.sh` : installe `certbot` (paquet Ubuntu, son minuteur renouvelle les certificats), crée `/www/wwwroot/deplay-acme`, ajoute un crochet qui recharge nginx après un renouvellement, et écrit `/etc/sudoers.d/deplay-domains` (`deplay ALL=(root) NOPASSWD: /opt/deplay/deploy/domain-route.sh`, validé par `visudo`). Il vérifie ensuite que le worker peut lancer `domain-route.sh ready`. Les ports 80 et 443 doivent être joignables depuis Internet (défi HTTP-01).

- **Ce que fait `domain-route.sh`** (seule commande root du worker pour les domaines) : valide le domaine, le nom, le port et l'e-mail ; refuse `fabrich.site` et ses sous-domaines et tout domaine déjà servi par une autre configuration nginx ; écrit `/www/server/panel/vhost/nginx/deplay-domain-<domaine>.conf` ; `nginx -t` avant chaque rechargement, état précédent restauré en cas de refus ; certificat par `certbot certonly --webroot` ; `remove` supprime la configuration et le certificat.
- **Côté utilisateur** : onglet « Domains » du projet. Il ajoute le domaine, crée le TXT `_deplay-challenge.<domaine>` et pointe le domaine vers le serveur (A / AAAA, ou CNAME vers `<projet>.fabrich.site` pour un sous-domaine). Le worker vérifie toutes les 30 s à 2 min, puis émet le certificat (4 essais, puis état « error » avec la raison ; « Check again » relance).
- **Adresses données aux utilisateurs** : celles de `ondeplay.fabrich.site` (DNS), ou `DEPLAY_SERVER_IPS`.
- **Administration** : onglet « Domains » (liste, état, expiration, retrait avec audit). Une alerte de la plateforme prévient si un certificat expire dans moins de 10 jours.
- **Dépannage** : `sudo -u deplay sudo -n /opt/deplay/deploy/domain-route.sh ready` ; `journalctl -u deplay-worker | grep -i domain` ; `certbot certificates` ; `systemctl list-timers | grep certbot`.

## Messages aux scanners et bannière SSH

Deux petits dispositifs de dissuasion, avec une touche d'humour (aucune donnée n'est exposée, tout reste dans les journaux).

- **Web** : `deploy/nginx/deplay-decoy.conf` répond **404** avec un message (et l'adresse du visiteur) aux chemins que les scanners cherchent
  (`/.env`, `/.git`, `/wp-login.php`, `/phpmyadmin`, `/ecp`…). Toujours un 404 : un 200 déclencherait l'alerte « fichier sensible exposé ».
  À copier dans `/www/server/panel/vhost/deplay-snippets/decoy.conf` ; chaque bloc HTTPS de `deplay-app.conf`, `deplay-landing.conf` et
  `deplay-sites.conf` l'inclut. Après modification : `nginx -t && nginx -s reload`.
- **SSH** : `deploy/ssh/deplay-banner` (texte) et `deploy/ssh/70-deplay-banner.conf` à copier dans `/etc/ssh/` et `/etc/ssh/sshd_config.d/`.
  Valider avec `sshd -t`, puis `systemctl reload ssh` (les sessions ouvertes restent). La sentinelle signale ce changement dans `/etc/ssh` :
  c'est normal, à marquer comme résolu.

## Honeypot SSH (faux shell sur le port 22)

Le vrai sshd est déplacé sur un autre port, choisi et gardé **hors du dépôt** (`deploy/ssh/10-deplay-port.conf.example` est un modèle avec un port
factice ; le vrai fichier, avec le vrai port, n'existe que dans `/etc/ssh/sshd_config.d/` sur le VPS — migré de 2222 le 2026-10-30, voir `~/.ssh/config`
en local pour la valeur actuelle) ; le port 22 est repris par
`deploy/honeypot/honeypot.mjs`, un faux serveur SSH (bibliothèque `ssh2`) qui accepte presque n'importe quel mot de passe (le
premier essai échoue toujours, pour rester crédible), ouvre un faux shell qui n'exécute jamais rien, et répond à chaque
commande tapée par un avertissement différent, avec humour, de plus en plus étrange au fil de la session
(`deploy/honeypot/jokes.mjs`). Chaque session (identifiants essayés, commandes tapées) est journalisée dans
`/var/lib/deplay-honeypot/sessions.jsonl`, lue par la sentinelle (`scanHoneypot` dans `deploy/sentinel/lib.mjs`) qui en fait
un constat **critical** dans Threats dès la connexion réussie, mis à jour à chaque commande : aucune ambiguïté possible, ce
port n'a aucun usage légitime.

- **Compte dédié** : `deplay-honeypot`, système, sans domicile, sans droit. `update.sh` le crée, installe le service
  systemd (`deploy/systemd/deplay-honeypot.service`, bac à sable comparable à la sentinelle, seule capacité accordée :
  `CAP_NET_BIND_SERVICE` pour écouter le port 22 sans être root) et sa dépendance (`deploy/honeypot/node_modules`, à part de
  celle de l'application).
- **⚠️ Déplacer le vrai sshd est volontairement manuel** : une erreur de configuration SSH peut couper l'accès au serveur,
  `update.sh` n'y touche jamais. **Piège rencontré en production (29/10/2026) à ne pas reproduire** : sur un système récent,
  `ssh.socket` (systemd) tient lui-même les sockets d'écoute, et un générateur (`systemd-ssh-generator`) lit tout seul les
  lignes `Port` de `sshd_config` pour les reproduire dans `/run/systemd/generator/ssh.socket.d/`. Un `override.conf` ajouté à
  la main dans `/etc/systemd/system/ssh.socket.d/` (pour « ajouter » le port 2222) crée alors un **doublon** avec ce que le
  générateur a déjà produit → `ssh.socket` échoue à démarrer (`Result: resources`) → le port 22 se libère → le honeypot (qui
  retente toutes les 5 s) le prend à la place du vrai sshd. **Ne jamais créer ce fichier** : le seul réglage nécessaire est
  `Port` dans `sshd_config.d/`, rien d'autre. Et `systemctl reload ssh` ne suffit pas pour qu'un *nouveau* port soit écouté :
  il faut `systemctl restart ssh.socket` (sans risque pour les connexions déjà ouvertes : `KillMode=process` sur `ssh.service`
  ne touche pas les processus déjà établis, seulement le futur service).
  1. Copier `deploy/ssh/10-deplay-port.conf.example` vers `/etc/ssh/sshd_config.d/10-deplay-port.conf` en remplaçant le port
     factice par le nouveau port choisi (gardé hors du dépôt), avec l'ancien port **en plus** du nouveau dans un premier temps
     (plusieurs lignes `Port` sont additives) : `sshd -t && systemctl daemon-reload && systemctl restart ssh.socket`.
  2. Dans **une deuxième session**, vérifier que `ssh -p <nouveau port> deplay-vps` fonctionne, sans fermer la première.
  3. Seulement alors, retirer l'ancien port du fichier (ne garder que le nouveau) : `sshd -t && systemctl daemon-reload &&
     systemctl restart ssh.socket`. Le honeypot (port 22) n'est pas concerné par ce changement, pas besoin d'y toucher.
  4. Mettre à jour `~/.ssh/config` (`Port <nouveau port>` sur l'alias du serveur) et l'ouverture du pare-feu (`ufw allow
     <nouveau port>/tcp` **et** la règle équivalente côté pare-feu de l'hébergeur si le VPS en a un séparé d'ufw, ex. Contabo) ;
     retirer l'ancien port du pare-feu seulement une fois la bascule confirmée.
  5. **2026-10-30** : migré de 2222 vers un nouveau port en suivant exactement cette procédure (firewall Contabo déjà ouvert
     par avance). Référence : le port 22 reste le honeypot dans tous les cas, migré ou non.
- **Dépannage** : `journalctl -u deplay-honeypot` ; `tail -f /var/lib/deplay-honeypot/sessions.jsonl` ; `systemctl status deplay-honeypot`.
