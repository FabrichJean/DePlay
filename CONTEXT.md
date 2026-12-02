# Deplay — document de contexte

Ce document résume l'état du projet pour reprendre le travail sans l'historique de la conversation.
Il ne contient aucun secret : les clés sont dans `.env`, qu'il ne faut ni lire ni afficher.

## 1. Le projet

**Deplay** est une plateforme de déploiement de sites, inspirée de Vercel. L'utilisateur crée un projet
(depuis un dépôt Git ou un upload de fichiers), le worker le construit, puis publie le résultat sur une URL.

- Propriétaire : Fabrich (`hei.fabrich.2@gmail.com`).
- Domaines : `deplay.fabrich.site` = site public (landing, statique via nginx) ; `ondeplay.fabrich.site` = plateforme (application Nuxt) ; chaque site publié a `<projet>.fabrich.site`.
- Versionné par Git depuis le 2026-10-26, dépôt GitHub `FabrichJean/DePlay` (autonomie complète : commit/push/déploiement sans demande explicite, voir §7). Le checkout `/opt/deplay` sur le VPS peut diverger de GitHub en historique (voir §9) : vérifier avant de compter sur `git pull`/`merge` depuis le serveur.
- Interface en anglais, commentaires de code en français, échanges avec l'utilisateur en français.

## 2. Stack technique

| Élément | Choix |
|---|---|
| Framework | Nuxt 4.4.5 (Nitro 2.13, Vite 7, Vue 3.5) — `srcDir: '.'` (pas de dossier `app/`) |
| Auth | `@clerk/nuxt` 3.1.9 (clés **live** en production depuis au moins le 2026-11-07, `pk_live_…`/`sk_live_…` ; dev garde ses propres clés de test en local) |
| Base | SQLite via Prisma **6.19** (Prisma 7 non utilisé) — `prisma/dev.db` |
| Worker | Script Node autonome `worker/build-worker.mjs` (hors Nuxt) |
| Node | 22 requis (certaines dépendances l'exigent) |
| Docker | isolation des builds (`BUILD_ISOLATION=docker`) |
| Style | CSS maison, variables dans `assets/css/main.css`, thème bleu |

Commandes :
- `npm run dev` — développement
- `npm run build` puis `node --env-file=.env .output/server/index.mjs` — production locale
- `npm run worker` — worker de build (un processus à part, à garder lancé)
- `npm run db:migrate`, `npm run db:seed`, `npm run db:claim -- user_xxx`

## 3. Architecture

```
Navigateur ──► Nuxt (pages/, components/, API server/api/)
                 │
                 ├── Prisma ──► prisma/dev.db (SQLite)
                 └── storage/projects/<nom>/   (fichiers uploadés)

Worker (processus séparé) ──► lit les déploiements "building" dans la base
   ├── prépare le code : copie storage/ ou git clone (dossier temporaire storage/builds/<nom>-xxxx)
   ├── supprime les liens symboliques
   ├── lance installCommand puis buildCommand (sh -c, dans la racine du projet)
   └── publie : serveur Nitro (.output/server/index.mjs) ou statique, sur 127.0.0.1:<port>
```

Le worker et l'application ne communiquent que par la base de données.

### Modèles Prisma (`prisma/schema.prisma`)

- **Project** : `id`, `ownerId` (identifiant Clerk, nullable), `name` (unique, 3–40 caractères `[a-z0-9-]`),
  `source` (`git` | `upload`), `repository`, `branch`, `preset` (`nuxt|next|vite|static`),
  `rootDirectory`, `installCommand`, `buildCommand`, `outputDirectory`, `fileCount`, `url`, `status`
  (`live|building|attention`), statistiques, `sparkline`.
- **Deployment** : `id`, `projectId` (sans clé étrangère), `status` (`building|deployed|failed`), `url`,
  `buildDir` (dossier publié, pour la reprise après redémarrage), `steps`, `logs`, `info`, `server`, `metrics`
  — ces colonnes complexes sont des chaînes JSON, car SQLite ne gère pas `Json`.

Les enums sont des chaînes validées côté serveur.

## 4. Routes API (`server/api/`)

Toutes exigent une connexion Clerk (401 sinon) et vérifient la propriété du projet (404 si ce n'est pas le sien).

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/projects` | Liste des projets de l'utilisateur + usage (donnée de démo) |
| POST | `/api/projects/website` | Création (JSON pour Git, multipart pour upload). Crée le projet, écrit les fichiers, crée le premier déploiement |
| GET | `/api/projects/[id]` | Détail d'un projet |
| DELETE | `/api/projects/[id]` | Supprime projet, déploiements et fichiers (le worker arrête le site, voir §6) |
| GET | `/api/projects/[id]/deployment` | Dernier déploiement du projet |
| POST | `/api/projects/[id]/redeploy` | Crée un déploiement en attente (409 si un build est en cours) |
| GET | `/api/deployments/[id]` | Détail d'un déploiement (propriété vérifiée via le projet) |
| POST | `/api/projects/[id]/upload` | Nouvelle version des fichiers d'un site uploadé (archive zip) + déploiement — utilisé par la CLI |
| GET | `/api/cli/whoami` | Vérification du jeton par la CLI |
| GET / POST | `/api/tokens` | Jetons CLI de l'utilisateur — **session Clerk uniquement** |
| DELETE | `/api/tokens/[id]` | Révocation d'un jeton CLI — session Clerk uniquement |

**Jetons CLI** : `Authorization: Bearer dpl_…` est résolu par `server/middleware/api-token.ts` (empreinte SHA-256
dans la table `ApiToken`) ; `requireUser` accepte alors le jeton à la place de la session. La CLI elle-même est
dans `cli/` (paquet npm `deplay-cli`, publié séparément).

Utilitaires serveur importants (`server/utils/`) : `require-user.ts`, `owner.ts` (`currentUserId`, `assertOwner`),
`db.ts` (client Prisma), `project-mapper.ts`, `deployment-mapper.ts`, `initial-deployment.ts`,
`project-storage.ts` (écriture des uploads, avec refus des chemins `..`), `workspace-usage.ts` (usage réel : stockage, trafic et visites des 14 derniers jours).

Limite d'upload : **200 Mo** (constante dans la route et dans le formulaire).

## 5. Pages et composants

- `pages/index.vue` — liste des projets (grille/liste, filtres, recherche) ; landing si non connecté (`components/landing/LandingHero.vue`).
- `pages/new/website.vue` — assistant de création en 3 étapes (`components/website/` : `WizardStepper`, `StepRepository`, `StepConfigure`, `StepReview`).
  Après création, redirection vers `/projects/<id>`.
- `pages/projects/[id].vue` — détail du projet : dernier déploiement (`DeploymentDetails` en mode `compact`), bouton Redeploy, rafraîchissement toutes les 3 s pendant un build.
- `pages/deployments/[id].vue` — détail d'un déploiement (mise en page complète avec colonne latérale).
- `components/projects/ProjectMenu.vue` — menu « … » des cartes : Visit, Manage, Redeploy, Delete (avec confirmation).
- `layouts/default.vue` — sidebar et barre supérieure seulement si connecté ; `AppTopbar` contient les boutons Clerk.
- `constants/reserved-names.ts` — noms de projet interdits (`deplay`, `app`, `www`, `mail`, `api`, `ftp`, `admin`, `static`, `assets`, `epta`…). Ce fichier a été modifié par l'utilisateur ; il faut garder son contenu.

## 6. Le worker (`worker/build-worker.mjs`)

- Boucle toutes les 3 s : traite le plus ancien déploiement `building`.
- Au démarrage : **reprend** les sites `deployed` (dossier `buildDir` ou déduit des logs), en gardant le même port quand c'est possible. Ne republie que le plus récent de chaque projet.
- À chaque cycle : **arrête** les sites dont le déploiement a été supprimé en base, et supprime leur dossier.
- Redéploiement : arrête l'ancien site du projet, réutilise son port, publie le nouveau, puis supprime les anciens dossiers de build.
- Un dossier uploadé qui contient un seul sous-dossier est « remonté » à la racine (`flattenSingleFolder`).
- Environnement minimal pour les commandes (`buildEnv()` : PATH, HOME, LANG, CI, GIT_TERMINAL_PROMPT) — pas de secrets.
- Liens symboliques supprimés après la préparation ; le serveur statique refuse de servir un fichier dont le chemin réel sort du dossier publié.
- Variable `WORKER_ONLY_DEPLOYMENT_ID` : ne traite qu'un déploiement (tests).
- Variable `DEPLOY_WORK_DIR` : dossier de build (par défaut `storage/builds`).
- Timeout de commande : 10 minutes.

**Limite majeure** : les commandes du projet tournent directement sur la machine, avec les droits de l'utilisateur
(`sh -c`). Un script malveillant peut lire les fichiers de la machine. Voir §8.


**Modes de l'URL** (variable `SITE_MODE`) :
- `port` (développement local) : `http://localhost:<port>`, serveur Node local.
- `subdomain` (VPS) : `https://<nom>.fabrich.site`. Site statique copié dans `DEPLOY_SITES_DIR/<nom>` (lecture pour `www`), serveur Nitro sur un port 8100–9999, puis `sudo -n nginx-site.sh install-static|install-node`. Le worker supprime aussi les configurations nginx des projets supprimés (`cleanupOrphanSites`).

**Isolation** (`BUILD_ISOLATION`) : `docker` par défaut (clone, install et build dans un conteneur, sans secret) ; `none` uniquement en local.
En production, la commande `docker` appelée par le worker est en réalité **Podman rootless** : `/opt/deplay/bin/docker`
(en tête du `PATH` des services) est un script d'une ligne qui `exec /usr/bin/podman "$@"`. Podman est rootless par
nature (pas de démon, namespaces utilisateur via `/etc/subuid`/`subgid`) — plus simple à opérer qu'un vrai `dockerd`
rootless, qui lui exige un démon par utilisateur. Voir §8 et §9 (vérifié de nouveau le 2026-11-07).

## 6 bis. Le shell des projets (`worker/shell-gateway.mjs`)

Terminal dans la plateforme (`pages/shell/[id].vue`, xterm.js). Processus séparé (`npm run shell`, `deplay-shell.service`, port 3200, nginx `/shell-ws`).

- Billet : `POST /api/projects/:id/shell` (session Clerk uniquement, propriétaire) crée une ligne `ShellTicket` (condensat SHA-256, 60 s, usage unique, jeton GitHub éventuel pour le premier clone). Le navigateur ouvre le WebSocket et envoie `{t:'auth', ticket}` ; le serveur consomme le billet, revérifie le propriétaire et l'origine (`SHELL_ALLOWED_ORIGINS`).
- Protocole : texte JSON. Client → serveur : `auth`, `{t:'i',d}` (saisie), `{t:'r',c,r}` (taille). Serveur → client : binaire = sortie du terminal ; `msg`, `ready`, `exit`, `reset`.
- Terminal : `worker/pty-bridge.py` (pseudo-terminal Python, sans dépendance native) lance `docker run -it` (podman) ; mêmes réglages de sécurité que les builds, `/work` = dossier de travail du projet (`storage/workspaces/<id>`), `/home/dev` = dossier personnel du compte (`storage/workspaces/.home/<compte>`).
- Dossier de travail permanent : projet uploadé = copie des sources ; projet Git = clone à la première ouverture. `POST /api/projects/:id/workspace/apply` (uploadés) remplace les sources par le dossier de travail puis redéploie ; `GET .../workspace` donne l'état ; la réinitialisation passe par le serveur de shell (`mode:'reset'`) car les fichiers peuvent appartenir à un autre utilisateur de l'hôte.
- Onglets : plusieurs terminaux par session (6 au plus), un `docker exec` chacun dans le même conteneur ; la session finit avec le dernier onglet.
- Limites : 1 session (un projet) par compte, 4 en tout, 15 min sans frappe, 2 h au plus, 2 Go (travail + personnel), coupure automatique. Verrou `storage/workspaces/<id>.session` pendant une session.
- Non testé en local : le chemin Docker/podman réel (pas de démon sur le poste de développement). Testé avec un faux `docker` et en `SHELL_ISOLATION=none` (développement seulement, refusé en production). En production, confirmé fonctionnel (§8, 2026-11-07).

## 6 ter. Les buckets (`server/utils/bucket.ts`, `server/api/buckets/`, `pages/buckets/[id].vue`)

Projet de type `bucket` : stockage de fichiers avec explorateur. Fichiers dans `storage/buckets/<id du projet>/` (`NUXT_BUCKETS_DIR`), jamais exécutés ni déployés. Détails et sécurité : `deploy/README.md` (section « Buckets »).

- API (session Clerk ou jeton CLI, propriétaire) : `POST /api/buckets`, `GET [id]/info|list|search|file|zip|shares`, `PUT [id]/file?path=` (envoi en flux, fichier temporaire dans `.uploads/` puis renommage atomique, quota vérifié sous verrou par bucket), `POST [id]/ops` (mkdir, rename, move, copy, delete), `POST [id]/shares`, `DELETE [id]/shares/:id`. Lien public : `GET /s/:jeton` (`server/routes/s/[token].get.ts`, table `BucketShare`).
- Comptabilité : `Project.sourceBytes` et `fileCount` tenus à jour à chaque modification (donc dans le quota du compte via `storageUsed`), recomptés depuis le disque au plus toutes les 10 minutes (`reconcileUsage`).
- nginx : `proxy_cache off` est indispensable (aaPanel active `proxy_cache` pour tout nginx : sans cela Range et If-None-Match sont retirés des requêtes et les lecteurs vidéo, les reprises et les 304 cassent).
- Tests : suite d'API de 109 contrôles et suite d'interface de 50 contrôles (Playwright, session Clerk de développement par jeton de connexion), scripts non versionnés ; à refaire en cas de gros changement.

## 6 quater. L'administration (`server/api/admin/`, `pages/admin/`, `server/utils/admin*.ts`, `audit.ts`, `account.ts`, `platform.ts`, `control.ts`)

Console du propriétaire de la plateforme, sous `/admin`. Détails d'exploitation : `deploy/README.md` (section « Administration »). Analyse de sécurité : `SECURITY.md`.

- **Accès** : `requireAdmin(event)` (`server/utils/admin.ts`). Administrateurs = `DEPLAY_ADMIN_IDS` / `DEPLAY_ADMIN_EMAILS` dans `.env`. Session Clerk seulement (jamais un jeton CLI) ; tout autre appelant reçoit un 404. Les pages `pages/admin/**` ne font que rediriger : la vérification est côté serveur à chaque requête. Un compte administrateur ne peut être ni suspendu, ni banni, ni supprimé depuis l'administration (`assertNotAdminTarget`).
- **Données** (migration `admin_space`) : `Account` (suspension, restrictions shell/liens, limites propres au compte, note), `AuditLog` (chaîné par SHA-256, `id` entier autoincrémenté, jamais modifié ni supprimé par le code), `PlatformSetting` (annonce, pauses), `RuntimeSnapshot` (état du worker et du serveur de shell), `ControlCommand` (ordres), `Project.suspendedAt|suspendedReason|suspendedBy`.
- **Comptes** : vivent chez Clerk. `server/utils/clerk-users.ts` les lit (cache 60 s) pour les noms, e-mails et dates. Suspension : `assertNotSuspended` dans `requireUser` / `requireSessionUser` (liste en mémoire rafraîchie toutes les 5 s par `server/plugins/account-state.ts`) ; seul `/api/platform` répond à un compte suspendu.
- **Projets suspendus** : `status = suspended` + `suspendedAt` rempli. `assertActive(project)` (423) bloque les écritures, `loadBucket` bloque les buckets (sauf `info`), `/s/:jeton` répond 404. Le worker (`enforceSuspended`, `resumeSuspended`) met hors ligne et remet en ligne. `markProject` (worker) ne remplace jamais le statut `suspended`.
- **Limites par compte** : `limitsFor(userId)` remplace les lectures directes de `limits` dans les routes ; le worker lit `Account` (`quotaFor`, `maxBuilds`). `/api/platform` donne au navigateur les limites de son compte.
- **Pauses** : `assertNotPaused('builds'|'shells'|'uploads')` ; le worker ne prend plus de build quand `controls.buildsPaused`.
- **Worker et serveur de shell** : `publishSnapshot` (5 s) et `processCommands` (2 à 3 s). Commandes : worker `cancel-build` ; shell `kill-session`, `kill-owner`, `stop-link`, `ban-ip`, `unban-ip`. L'application attend le résultat 8 s (`sendCommand`) ou n'attend pas (`queueCommand`). Le serveur de shell refuse aussi un billet émis avant une suspension ou une restriction.
- **Stockage** (`admin-storage.ts`) : détecte les restes sans propriétaire ; ne supprime que ce qu'il vient de détecter, après confirmation du nom.
- **Confirmations** : les actions destructrices exigent le nom exact de la cible, revérifié par le serveur (`requireConfirmation`).
- **Ce que l'administration ne fait pas** : lire des fichiers de buckets (noms et tailles seulement), afficher la valeur d'une variable d'environnement (les noms seulement), se faire passer pour un utilisateur, utiliser le jeton GitHub d'un compte.
- Tests : 217 contrôles d'API et d'interface, 61 contrôles avec le vrai worker et le vrai serveur de shell, scripts non versionnés.

## 6 quinquies. Déploiement automatique, retour arrière, notifications, tâches planifiées, domaines personnalisés

Migrations `auto_deploy_rollback_notifications_cron` et `custom_domains`. Tout est opt-in par projet ou par compte ; les panneaux sont sous le détail du projet (`components/project/Project*.vue`, `pages/projects/[id].vue`), les notifications dans Réglages (`components/settings/NotificationSettings.vue`).

- **Webhook GitHub** (`server/api/hooks/github/[id].post.ts`, `server/utils/github-webhook.ts`) : public mais signé. Secret par projet (`Project.webhookSecret`, chiffré, affiché une seule fois), HMAC SHA-256 du corps brut, comparaison à temps constant ; projet inconnu / désactivé = 404, signature fausse = 401, JSON obligatoire, 1 Mo au plus, 30 livraisons / 10 min / projet. Un push sur la branche du projet crée un déploiement (`build.trigger = webhook`, commit court dans `Deployment.commit`) ; un déploiement déjà en attente absorbe les pushes suivants ; pause des builds = 503 (GitHub peut rejouer) ; projet ou compte suspendu = refusé. `WebhookDelivery.deliveryId` est unique : une livraison rejouée est reconnue. Le jeton GitHub vient de Clerk côté serveur (`githubToken`).
- **Branche principale** : avant le clone, le worker interroge le dépôt (`git ls-remote --symref … HEAD refs/heads/*`, dans le bac à sable, avec le jeton GitHub s'il existe). Si la branche du projet existe, elle est utilisée ; si elle n'existe pas (ou est vide), le worker prend la branche par défaut du dépôt, l'écrit dans `Project.branch` (les déploiements suivants et le webhook l'utilisent) et le dit dans le journal. Un dépôt sans aucun commit donne une erreur claire. Si `ls-remote` échoue (dépôt privé sans jeton…), le clone se fait tel quel et donne sa propre erreur. Le shell (`shell-gateway.mjs`) retombe sur un clone sans `--branch`. `PUT /api/projects/[id]/branch` et le champ « Branch to deploy » du panneau Git permettent de changer la branche à la main.
- **Retour arrière** (`rollback.post.ts`, `history.get.ts`, `rollback()` dans le worker) : un déploiement `build.rollbackOf = <id>` que le worker republie sans cloner ni construire. Sites : le worker garde une copie du dossier publié (`storage/releases/<projet>/<déploiement>`, `RELEASES_DIR`) et supprime le dossier de build ; `Deployment.buildDir` pointe sur cette copie. Services : le dossier de build complet est conservé. Rétention : `releasesKept` (3) et `serviceReleasesKept` (1) dans `config/limits.json`, `pruneReleases` garde les N plus récentes racines distinctes (un retour arrière partage le dossier de la version restaurée ; `reconcileRunning` ne supprime un dossier que si plus aucun déploiement ne l'utilise). Un build d'un même projet à la fois. Un build échoué supprime son dossier de travail et, pour un service, relance la version précédente si le conteneur a été arrêté (`recoverPreviousService`).
- **Notifications** (`worker/notify.mjs`, `server/utils/monitor.ts`, `server/plugins/background.ts`, `server/api/notifications/`) : le worker et l'application déposent des lignes `Notification` (selon `NotificationPref`), l'application les envoie toutes les 10 s avec reprises (1 min, 5 min, 30 min, puis abandon). E-mail par SMTP (`DEPLAY_SMTP_URL`, nodemailer) vers l'adresse principale **vérifiée** de Clerk ; webhook Slack / Discord / JSON, adresse chiffrée. Protection contre le SSRF : https seulement, port 443, pas d'identifiants ni d'IP littérale, résolution vérifiée **au moment de la connexion** (adresses privées, locales, réservées et celles de la machine refusées), pas de redirection. 30 notifications par heure et par compte au plus. Événements : `build.failed`, `build.succeeded`, `site.down`, `site.recovered`, `cron.failed`.
- **Surveillance** (`monitor.ts`) : une requête par minute sur l'adresse publique de chaque site ou service `live` ; « down » après 3 échecs de suite, « recovered » au premier succès ; totaux par heure (`HealthHour`, 8 jours). Alertes de la plateforme (`DEPLAY_ALERT_EMAIL` / `DEPLAY_ALERT_WEBHOOK`) : worker ou shell muet, disque ≥ 90 %, sauvegarde de plus de 36 h, certificat qui expire dans moins de 10 jours ; deux constats de suite avant d'alerter, rappel toutes les 12 h, message de retour à la normale.
- **Tâches planifiées** (`worker/cron.mjs`, `server/utils/cron-jobs.ts`, boucle `runCronJobs` du worker) : cron à 5 champs en UTC, au plus 5 par service, écart minimal `cronMinIntervalMinutes`. Le worker appelle le chemin du service sur `127.0.0.1:<port>` (jamais ailleurs) avec `x-deplay-cron-secret` ; le même secret est donné au service dans `DEPLAY_CRON_SECRET` (au prochain démarrage). Verrou par `updateMany`, pas de chevauchement, 30 exécutions gardées, notification au premier échec de suite (pas pour une exécution manuelle).
- **Domaines personnalisés** (`worker/domains.mjs`, `deploy/domain-route.sh`, `deploy/setup-domains.sh`, `server/api/projects/[id]/domains/`, `pages/admin/domains.vue`) : `CustomDomain` (pending → issuing → active, ou error). Preuve de propriété par un TXT `_deplay-challenge.<domaine>` = `deplay-verify=<jeton>`, vérification que le domaine pointe vers le serveur, puis `domain-route.sh` (sudo, une seule commande autorisée) : nginx en HTTP, certificat Let's Encrypt (certbot, défi HTTP-01, dossier `/www/wwwroot/deplay-acme`), nginx en HTTPS. Le script valide tout (domaine, nom, port, e-mail), refuse un domaine déjà servi par une autre configuration et restaure l'état précédent si nginx refuse. La configuration suit le projet (port du service, suspension) ; les domaines supprimés sont nettoyés d'après `storage/domain-routes.json`. Le renouvellement est celui de `certbot.timer`. Tant que `setup-domains.sh` n'a pas été lancé, la fonction est indisponible (l'interface l'indique).
- Tests : `npm test` (cron, notifications et SSRF, validations et flux du script nginx dans un bac à sable) ; suites d'intégration non versionnées (webhook, retour arrière, notifications SMTP, cron, domaines avec faux DNS), 142 + 77 contrôles.

## 6 sexies. La page Overview (`pages/index.vue`, `components/overview/`, `server/api/overview.get.ts`)

Une seule route d'API en plus des projets, déploiements et services : `/api/overview` (`types/overview.ts`) calcule pour le compte connecté le trafic sur 14 jours UTC (journaux nginx via `siteTraffic`), les déploiements par jour et le taux de réussite, la disponibilité sur 24 h (`ProjectHealth`/`HealthHour`), les domaines (en erreur, certificat à moins de 14 jours), les tâches cron en échec, les canaux de notification actifs et les quotas. La page en tire : bandeau de 6 chiffres, liste « Needs attention » (site en panne, **dernier** build du projet échoué — un build raté suivi d'un succès n'alerte plus —, service arrêté seulement si le projet est en ligne, domaine, certificat, cron, notifications éteintes ; 5 visibles puis « Show more »), graphes trafic et déploiements (survol = détail du jour), projets filtrables, activité, disponibilité par site, ressources. Chaque source se charge séparément (bandeau d'avertissement si l'une échoue), rafraîchie toutes les 30 s. Les 5xx ne sont comptées que sur la fenêtre entière : le journal nginx n'est pas ventilé par jour ici. Les composants enfants n'utilisent pas la classe `.panel` (la page la définit et le CSS scoped de la page l'applique aux racines des composants enfants) : `.ov-panel`.

## 6 septies. Pages Usage et listes (`pages/usage`, `pages/websites|webservices|shells|buckets`, `components/usage/`, `components/projects/`)

Même langage visuel que l'Overview : `ListHead.vue` (titre, bouton de création, ligne de chiffres `types/list.ts`) puis `ProjectBrowser.vue` (recherche, filtres d'état avec compteurs, tri, vue liste ou cartes mémorisée dans le navigateur, état vide avec bouton de création). Les quatre pages de liste ne sont plus que des enveloppes : filtre par type, chiffres, texte. `ProjectRow.vue` est une ligne dont le lien couvre tout sauf « Visit » et le menu (`ProjectMenu`) ; elle affiche **Down** (surveillance, `/api/overview`) ou **Stopped** (conteneur, `/api/services`) au lieu de « Live » quand c'est le cas, et « Ready » pour un shell ou un bucket. `useListExtras()` charge la surveillance et l'état des conteneurs et rafraîchit la liste toutes les 30 s (onglet visible). Usage : `/api/usage` (`types/usage.ts`) donne le stockage par type et par projet (sources + site publié + fichiers de bucket, comme le quota), le trafic et les déploiements des 14 jours par projet ; les graphes de trafic et de déploiements sont ceux de l'Overview (`/api/overview`). Les composants enfants ne doivent pas reprendre une classe définie par la page parente (`.panel`, `.grid`…) : le CSS scoped de la page s'applique à leur racine.

## 6 octies. Nouveautés de la barre latérale (`server/utils/news.ts`, `pages/admin/news.vue`, `components/layout/WhatsNew.vue`)

Les entrées de la carte « What's new » sont gérées dans l'administration (onglet **News**) : `GET/POST /api/admin/news`, `PATCH/DELETE /api/admin/news/[id]`, toutes derrière `requireAdmin` (404 sinon) et écrites dans le journal d'audit (`news.create|update|delete`). Stockage : `PlatformSetting` clé `news` (JSON `{items}`) ; tant qu'elle n'existe pas, `DEFAULT_NEWS` s'affiche, et la première modification enregistre la liste complète. Les utilisateurs reçoivent les entrées **publiées** dans l'ordre choisi par l'administration (glisser-déposer, `PUT /api/admin/news/order` ; la date n'est qu'une étiquette ; 5 au plus) dans `/api/platform` (`news`), sans le champ `published`. Validation côté serveur : titre 80 caractères, texte 200, date réelle `YYYY-MM-DD`, icône dans `NEWS_ICONS`, lien = chemin interne `/…` (pas `//`) ou https sans identifiants (jamais `javascript:` ni http), 20 entrées au plus ; l'action « palette » vide le lien ; « nouvel onglet » seulement pour un lien externe. Les ids fermés par un utilisateur sont dans son cookie `deplay-news-dismissed` : modifier une entrée ne la remontre pas, il faut en créer une nouvelle. `<component :is>` ne résout pas un composant par son nom en chaîne : `resolveComponent('NuxtLink')`.

## 6 nonies. Historique des connexions (`server/utils/sessions.ts`, `server/utils/admin-sessions.ts`, `server/api/admin/sessions*`, `pages/admin/sessions.vue`)

Table `AuthSession` (migration `auth_sessions`) : une ligne par session Clerk. **Création** : `touchSession` (appelée par `requireSessionUser` et `/api/platform`) écrit la ligne la première fois que l'application voit passer la session, puis au plus une fois par minute et par session (`lastSeenAt`, adresse IP via `x-real-ip`) ; jamais bloquant, jamais en erreur ; en cas d'échec d'écriture la requête suivante réessaie. Le navigateur et le système viennent de l'en-tête User-Agent (`parseAgent`) : Clerk renvoie `latest_activity: null` pour ces sessions ; si Clerk donne un appareil ou un lieu, il complète. **Heure exacte de la connexion** : `createdAt` de la session chez Clerk (`getSession`, une fois à la création). **Fin de session** : aucune tâche de fond ne parle à Clerk ; `syncSessions` relit l'état des sessions encore ouvertes quand l'administration ouvre la page (40 au plus par appel, fréquence réduite pour les sessions inactives, jamais plus de 6 s d'attente) et note la fin avec l'heure donnée par Clerk, donc exacte même si lue plus tard. Clerk met `removed` quand l'utilisateur se déconnecte (affiché « Signed out »), `ended` pareil, `expired` (heure d'expiration), `revoked` (révocation par un administrateur ou l'utilisateur), `replaced`, `abandoned` ; `deleted` si la session n'existe plus chez Clerk. Durée : fin − début (temps d'inactivité compris) ; session ouverte : depuis le début. Conservation : un an (`pruneSessions` toutes les 24 h), précisé dans la politique de confidentialité. Page `/admin/sessions` (dans l'onglet Audit, `AuditTabs.vue`) : sessions ou événements, filtres état / compte / recherche (nom ou e-mail via Clerk, adresse, navigateur, lieu) / dates, export CSV ou JSON (journalisé dans l'audit : `sessions.export`). Non couvert : les tentatives de connexion échouées (Clerk les garde dans son tableau de bord) et le lieu géographique.

## 6 decies. Annonces en fenêtre (`server/utils/announcements.ts`, `server/utils/announcement-history.ts`, `server/api/announcements/`, `server/api/admin/announcements*`, `pages/admin/announcements/`, `components/announcement/`)

Tables `Announcement`, `AnnouncementMedia` (plusieurs fichiers, ordonnés), `AnnouncementView` (un résumé par compte : première et dernière vue, nombre d'affichages, fermeture, clic, délai avant l'action, diapositives vues) et `AnnouncementEvent` (journal brut), migration `announcements`. **Administration** : onglet Announcements (liste, puis page de l'annonce : texte 1 500 caractères, lien https ou chemin interne, texte du bouton, fenêtre d'affichage facultative, fichiers, aperçu, publier / retirer, chiffres, historique par compte ou par événement, export CSV / JSON). États : brouillon → publiée → terminée (retirée) ; republier garde l'historique ; une annonce déjà vue ne peut ni repasser en brouillon ni être supprimée (on la termine). Chaque action est dans le journal d'audit (`announcement.*`). **Fichiers** : jusqu'à 8 par annonce, PNG / JPEG / WebP (8 Mo), GIF (12 Mo), MP4 / WebM (30 Mo) ; le type est lu dans les premiers octets (jamais le nom ni l'en-tête : un SVG renommé en .png est refusé), stockés dans `storage/announcements/<id>/` (`ANNOUNCEMENTS_DIR`, sauvegardés par `backup.sh`) et servis par `GET /api/announcements/[id]/media/[mediaId]` (session requise, brouillon réservé à l'administrateur, `nosniff`, CSP `sandbox`, requêtes `Range` pour les vidéos). **Côté utilisateur** : `AnnouncementHost` (layout par défaut) demande `/api/announcements/pending` 1,5 s après le chargement : l'annonce en cours la plus récente que le compte n'a ni fermée ni suivie ; seulement vue, elle revient après une heure ; trois au plus par chargement de page. Fenêtre `AnnouncementModal` : diaporama (flèches, points, glisser, clavier), Échap / clic à l'extérieur / bouton = fermeture, focus piégé, texte échappé (jamais de HTML). `POST /api/announcements/[id]/event` (`viewed`, `closed` avec `via`, `clicked`) : une action sans affichage préalable est ignorée, deux affichages à moins de 10 minutes comptent pour un, 60 événements au plus par compte et annonce, délai de l'action fourni par le navigateur (borné) ; le clic est envoyé avec `keepalive` avant de quitter la page. Le journal brut est effacé après un an (`pruneSessions`), le résumé par compte reste avec l'annonce. L'ordre des fichiers se change par glisser-déposer (`PUT /api/admin/announcements/[id]/media/order`). Distinct de la bannière de Settings (`announcement`) et des nouveautés de la barre latérale (`news`).

**Audience et annonce de bienvenue.** `Announcement.audience` vaut `everyone` ou `new` (comptes créés depuis `newUserDays` jours, 14 par défaut, 1 à 365 ; la date d'inscription vient de Clerk via `getUserSummary`, lue seulement s'il existe une annonce `new` en cours ; si Clerk ne répond pas, elle n'est pas montrée). Une annonce `new` passe avant les autres dans `/api/announcements/pending`. La migration `20261026160000_announcement_audience` crée l'annonce par défaut `welcomedefault` (publiée, `new`, 14 jours, lien vers `/new/website`) ; l'administration peut la modifier, la terminer ou la remplacer. Les identifiants d'annonce ne contiennent que des lettres et des chiffres (les routes refusent le reste). **Médias de bienvenue** : 8 diapositives (5 images JPEG et 3 GIF tirés des scènes du film, voir `video/welcome-assets.py`) versionnées dans `deploy/welcome/` avec `manifest.json` (ordre et descriptions) ; `server/plugins/welcome-media.ts` les copie une seule fois dans le stockage de l'annonce `welcomedefault` 5 s après le démarrage (marqueur `PlatformSetting` `welcomeMedia` ; rien n'est rejoué si l'administration a déjà ajouté ses fichiers ou retiré ceux-ci). La migration `welcome_body` donne le texte d'usage (étapes 1 à 3) tant que l'administration n'a pas modifié l'ancien. La fenêtre est plus large (760 px) quand l'annonce a des images, et les diapositives suivantes se chargent à la demande.

## 6 undecies. Étape « Check & optimize » du formulaire (`utils/project-analysis.mjs`, `utils/github-snapshot.mjs`, `utils/upload-snapshot.ts`, `server/api/projects/analyze.post.ts`, `components/website/StepCheck.vue`)

Le formulaire de création d'un site ou d'un web service (`pages/new/website.vue`) a une étape de plus entre « Environment variables » et « Review & deploy » : Deplay lit le projet, le compare aux réglages saisis et dit ce qui ferait échouer le déploiement, avec un correctif en un clic. Elle ne crée rien.

- **Analyseur pur** (`project-analysis.mjs`, sans réseau, 56 tests dans `tests/project-analysis.test.mjs`) : `analyze(instantané, réglages)` renvoie des constats `{ id, level, title, detail, fixes[], edit }` (`error` = échec quasi certain, bloque l'étape ; `warn` ; `info` ; `ok` = contrôle réussi), la pile détectée, des réglages recommandés et leurs écarts avec les réglages actuels. Un correctif (`fix.patch`) est un morceau de configuration que le formulaire applique tel quel (champs `type, runtime, preset, rootDirectory, install/build/start/outputDirectory, branch, name`, ou `envAdd`: noms de variables à ajouter vides). Les erreurs sont réservées aux échecs certains ; ce qui est seulement risqué est un avertissement. Une erreur de type (« c'est un serveur Node, pas un site ») retire les erreurs de commande qu'elle explique.
- **Ce qui est vérifié** : dépôt (accessible, vide, branche, archivé, très gros, sous-modules, Git LFS, liens symboliques supprimés par le worker, `.env` versionné, `node_modules` versionné), dossier racine (existe, contient un projet, monorepo et workspaces, candidats proposés), type (site statique ou service : Node serveur déposé comme site, Next.js sans `output: 'export'`, SvelteKit sans adapter-static, Astro en mode serveur, Nuxt `build` au lieu de `generate`, routes serveur Nuxt, Python sur un site, Hugo / Jekyll / PHP / Go / Dockerfile non pris en charge, site statique déployé en service), commandes (scripts `npm run X` inexistants, gestionnaire de paquets et fichier de verrouillage, commandes `sudo` / `apt` / `docker`, installation absente, `node-sass` et autres paquets à compiler), version de Node (`engines`, `.nvmrc` contre l'image Node 22), sortie (dossier par cadre de travail : Nuxt `.output/public`, Next `out`, Vite `outDir` lu dans `vite.config`, Astro, Angular lu dans `angular.json`, CRA, Gatsby, Docusaurus, VitePress, Eleventy…, `index.html` présent sans build), service (commande de démarrage, fichier lancé, serveur de développement, **port fixe** et `localhost` lus dans le fichier d'entrée, uvicorn / gunicorn absents de `requirements.txt`, runtime), variables (`.env.example` non renseigné, valeurs vides, PORT / HOST / NODE_ENV écrasés, variables de build publiées dans le site), compte (nom pris ou réservé avec suggestions, 2 web services, stockage, file d'attente, builds en pause).
- **Deux sources, une seule analyse** : dépôt GitHub → `githubSnapshot` (jeton de l'utilisateur : dépôt, branche, **arbre complet en un appel**, puis seulement les fichiers utiles, par vagues ; branche absente = on analyse la branche par défaut ; une panne de GitHub ne passe jamais pour un défaut du projet, l'étape ne bloque alors pas) ; fichiers déposés → le navigateur envoie la liste des chemins (dossier racine retiré comme le fait le worker) et le contenu des quelques fichiers utiles, jamais le code. Les valeurs des variables d'environnement ne sont pas envoyées, seulement leurs noms. `POST /api/projects/analyze` : 30 analyses par minute et par compte.
- **Interface** (`StepCheck.vue`) : refait l'analyse à chaque modification des réglages (300 ms) ; « To fix before deploying » / « To review » / « Good to know » / contrôles réussis repliés, tableau des réglages recommandés (appliquer un par un ou tout), « Continue » bloqué (« Fix the N problems ») tant qu'une erreur reste ; un correctif qui change le framework ne remplace pas les commandes qu'il apporte (`applyingFix`). La création côté serveur (`website.post.ts`) ne refait pas l'analyse.
- **Indices dans les journaux de build** (`buildHint` dans le worker) : après « Build failed », une ligne « Hint: » pour les échecs courants (script manquant, dossier de sortie absent, ERESOLVE, node-gyp, mémoire, port du service).
- **Détection de la branche** : voir « Branche principale » plus haut.

## 6 duodecies. Surveillance d'intrusion et d'abus (`deploy/sentinel/`, `worker/security-events.mjs`, `worker/content-scan.mjs`, `server/utils/security.ts`, `server/api/admin/threats*`, `pages/admin/threats.vue`)

Détection seulement (rien n'est bloqué). Détail et limites : `SECURITY.md` § 4 bis.

- **Table `SecurityEvent`** (migration `security_events`) : un constat = un fait (`fingerprint` unique) ; les répétitions s'additionnent (`count`), la gravité ne baisse jamais, un constat résolu qui revient plus de 2 h après est rouvert. États open / acknowledged / resolved / ignored ; « ignorer » enregistre une règle (type + sujet, `PlatformSetting security.ignore`) : les constats de même type et de même sujet arrivent déjà ignorés. Nettoyage : 90 jours (traités), 180 jours (tous).
- **Sentinelle** (`deploy/sentinel/sentinel.mjs` + `lib.mjs`, service `deploy/systemd/deplay-sentinel.service`, installé et redémarré par `update.sh`) : root, bac à sable, code propriété de root. Chaque contrôle tourne à son rythme sans attendre les autres (journaux SSH 5 s, web 10 s, processus et réseau 30 s, intégrité 5 min, SUID et durcissement 1 h). Sortie dans `/var/lib/deplay-sentinel/` (`root:deplay`, setgid, fichiers 0640) : `events.jsonl` (rotation à 5 Mo, numéro de séquence), `heartbeat.json` (toutes les 5 s), `posture.json`, `state.json` (références apprises au premier démarrage : adresses et clés SSH de l'historique `auth.log*`, écouteurs, empreintes ; **les changements ensuite sont des alertes, jamais l'état initial**). Variables : `SENTINEL_DIR`, `SENTINEL_WEB_LOG_DIRS` (défaut `/www/wwwlogs`, `/var/log/deplay-sites`), `SENTINEL_TRUSTED_IPS`, `SENTINEL_SKIP` (essai). `node sentinel.mjs --once` fait un tour complet sans rien écrire.
- **Application** : `ingestSentinel` (toutes les 10 s, curseur `security.cursor`, entrées validées par `sanitizeEvent`, conteneur retrouvé par son identifiant via `podman ps` pour nommer le projet), signaux agrégés en mémoire (`securitySignal`, écrits seulement au seuil), contrôles toutes les 5 min (`runAppChecks` : chaîne d'audit toutes les 30 min, comptes multi-pays ou multi-adresses, sentinelle muette). Alertes (`alertEvent`, via `notifyPlatform`) pour critical et high, 12 par heure au plus ; résumé toutes les 6 h pour le reste. Les alertes n'arrivent que si `DEPLAY_ALERT_EMAIL` (et SMTP) ou `DEPLAY_ALERT_WEBHOOK` sont réglés.
- **Contenu** : le worker analyse un site après sa publication et un service avant son démarrage (`scanProject`, jamais bloquant), et tous les sites chaque nuit ou sur demande (`POST /api/admin/threats/scan` dépose `security.scanRequest`, le worker la lit).
- **Administration** : onglet Threats (+ pastille), `GET /api/admin/threats`, `PATCH /api/admin/threats/[id]`, `POST …/bulk`, `…/scan`, `GET …/count` ; la page Security reprend l'état de la sentinelle et le bilan de durcissement du serveur.
- **Tests** : `tests/sentinel.test.mjs` (règles sur de vraies lignes de journaux), `tests/content-scan.test.mjs`.

## 6 terdecies. Application Android et téléchargement (`android/`, `server/utils/app-download.ts`, `app-settings.ts`, `server/api/app/`, `server/routes/dl/`, `server/api/admin/app*`, `pages/admin/android.vue`)

- **L'application** (`android/`, voir `android/README.md`) : client natif Kotlin / Compose de l'API existante, avec un jeton CLI `dpl_…` (aucune route serveur n'a été ajoutée pour elle). Lecture et relance de build seulement. La clé de signature (`android/deplay-release.jks`, `keystore.properties`) n'est pas dans Git : à sauvegarder, sans elle une mise à jour ne s'installe pas sur l'ancienne version.
- **Modèles** (migration `app_downloads`) : `AppRelease` (une version = un fichier APK dans `storage/app-releases/`, `APP_RELEASES_DIR` pour le déplacer ; une seule `published` à la fois) et `AppLink` (un lien émis = une ligne ; c'est aussi le journal de suivi). Règles dans `PlatformSetting` clé `appDownload` (`enabled`, `requireAccount`, `linkMinutes` 10, `maxDownloadsPerLink` 3, `linksPerIpPerHour` 20).
- **Le lien n'est jamais fixe** : le site public (`deplay.fabrich.site`, section `#android` de `index.html`) appelle `GET /api/app/info` (version, taille, SHA-256) puis, au clic, `POST /api/app/link`. Chaque appel émet `https://ondeplay.fabrich.site/dl/<jeton>` : jeton aléatoire de 32 octets (seule l'empreinte SHA-256 est stockée), durée courte, nombre d'usages limité, et **lié à la session du navigateur** par le cookie `dpl_vs` (HttpOnly, 12 h, empreinte stockée). Copié dans un autre navigateur, le lien répond 403. Un compte connecté est enregistré avec le lien ; `requireAccount` rend la connexion obligatoire (401 `data.code = 'sign-in'`).
- **CORS et CSRF** : `server/middleware/app-cors.ts` n'ouvre que `/api/app/*`, uniquement aux origines de `DEPLAY_LANDING_ORIGINS` (défaut `https://deplay.fabrich.site`), avec cookies. `csrf.ts` laisse passer ces seules écritures quand l'origine est exactement celle-là.
- **Téléchargement** (`/dl/[token]`) : 404 jeton inconnu (15 essais en 10 min = constat `app.dl-guess`), 410 retiré / expiré / épuisé / version dépubliée, 403 autre session, 503 désactivé, 429 trop de requêtes. Reprise `Range` gérée ; le compteur d'usages ne bouge qu'au début d'un téléchargement (pas à une reprise) ; `completedAt` n'est écrit que si le dernier octet part (un téléchargement coupé reste « Started »). nginx : `location /dl/` sans mise en tampon.
- **Administration** (onglet Android) : règles, dépôt d'un APK (vérifié : archive ZIP, `AndroidManifest.xml` compilé, signature présente ; 150 Mo au plus ; SHA-256 calculé ici), publication / retrait / suppression (nom de version à retaper), téléchargement direct pour test, chiffres 24 h / 7 j / 30 j, tableau des liens (état, compte, adresse, appareil, filtres, `?user=<id>`), retrait d'un lien ou de tous les liens actifs. Tout est dans le journal d'audit (`app.settings`, `app.release.*`, `app.link.revoke`, `app.links.revoke-all`). Les lignes `AppLink` sont purgées après 180 jours (`pruneAppLinks`).
- **Piège** : l'analyse des exports de `server/utils/` par Nuxt (mlly) saute la déclaration qui suit un `export const X: Type = { … }` ; garder les fonctions avant ces constantes (voir `app-settings.ts`).

## 6 quaterdecies. Équipes de projet (`server/utils/access.ts`, `team.ts`, `utils/team-roles.mjs`, `server/api/projects/[id]/team*`, `server/api/invites/`, `components/project/ProjectTeam.vue`, `pages/invite/[token].vue`)
Un projet a un **propriétaire** (`Project.ownerId`) et des **membres** (`ProjectMember`, rôle `viewer` ou `developer`). Trois niveaux :
`viewer` lit (projet, versions, journaux, disponibilité, fichiers des buckets) ; `developer` déploie, redéploie, revient en arrière,
ouvre un shell, gère le workspace, les fichiers et les tâches planifiées ; `owner` seul gère variables d'environnement, domaines,
déploiement automatique, équipe, suppression (et la création de projets depuis un dossier de shell).
- `assertAccess(project, userId, 'viewer'|'developer'|'owner')` remplace `assertOwner` sur les routes partagées (404 sans accès, 403 si le rôle ne suffit pas). `assertOwner` reste pour les routes réservées au propriétaire.
- Les quotas et limites sont ceux du **propriétaire** (`limitsFor(project.ownerId)`, `storageUsed(project.ownerId)`) ; un redéploiement par un membre clone avec le jeton GitHub du propriétaire ; les variables d'environnement ne sont chargées dans un shell que pour le propriétaire.
- Deux façons d'ajouter quelqu'un : par **e-mail d'un compte Clerk existant** (`POST …/team/members`), ou par **lien d'invitation à usage unique** (`POST …/team/invites`, jeton `dpi_…` valable 7 jours, seule l'empreinte SHA-256 est stockée, montré une fois). La page `/invite/<jeton>` fonctionne sans compte : connexion ou inscription Clerk avec `redirect_url`, puis `POST /api/invites/<jeton>/accept` (usage unique garanti par un `updateMany` conditionnel).
- L'administration peut aussi attribuer / retirer un membre (`/api/admin/projects/[id]/team*`, tracé dans l'audit : `project.member-add`, `project.member-remove`).
- 10 membres + invitations en attente au plus par projet. Suppression d'un projet ou d'un compte : adhésions et invitations nettoyées. Le transfert d'un projet laisse l'équipe en place.
- Les listes (`/api/projects`, `/api/deployments`) incluent les projets partagés (champ `role`) ; l'usage, le quota et les compteurs de limites ne comptent que les projets dont le compte est propriétaire. Pas encore partagés : vue d'ensemble, page des web services, notifications (elles restent pour le propriétaire).

## 7. Décisions et contraintes

- **Développement sur Mac, production sur VPS Ubuntu** avec Docker. Le même code doit tourner partout ; seule la configuration change.
- Le worker ne doit jamais tourner en root. Ne pas donner au groupe `docker` les droits d'un utilisateur sans contrôle (équivalent root) : isolation rootless obligatoire — faite via Podman en production (§6/§8), pas via `dockerd` rootless (plus lourd, un démon par utilisateur, inutile ici).
- Les sites publiés ne doivent pas être exposés par port : **sous-domaine + nginx**.
- Les fichiers stockés ne doivent pas être lus ni affichés par l'agent (`storage/` peut contenir des projets entiers).
- **Autonomie complète depuis le 2026-10-26** : commit, push (`FabrichJean/DePlay` sur GitHub), déploiement VPS et rechargement nginx sans demande explicite. Jamais de trailer `Co-Authored-By` Claude dans les commits. Toujours `git add` des chemins précis, jamais un dossier entier ou `-A` (d'autres sessions modifient le même arbre en parallèle).
- Ne pas modifier les fichiers que l'utilisateur a changés sur le disque sans le signaler.
- Les diagnostics de l'éditeur (`Cannot find name 'ref'`, `~/types/...`) sont normaux : les auto-imports Nuxt ne sont connus qu'après un build. Vérifier par `npx nuxi build`.

## 8. Sécurité : état

**Fait**
- Routes privées protégées par Clerk ; propriété des projets (`ownerId`), 404 pour un projet d'un autre utilisateur.
- Builds dans Docker (`BUILD_ISOLATION=docker`) : conteneur sans privilèges, système de fichiers en lecture seule, seul le dossier de build monté, limites de mémoire, CPU et processus.
- Environnement minimal pour le code du projet (`buildEnv()`), sans secret du worker.
- Liens symboliques supprimés après la préparation ; service statique qui refuse les chemins réels hors du dossier publié.
- Chemins d'upload validés (pas de `..`), limite de 200 Mo, dossiers inutiles exclus.
- Noms réservés lus dans `config/reserved-names.txt` (source unique, à la création et dans `nginx-site.sh`), plus une vérification nginx à l'exécution.
- **Isolation rootless pour l'utilisateur `deplay`** (vérifié le 2026-11-07) : `deplay` n'est pas, et n'a jamais été,
  dans le groupe `docker` (équivaut à root) — `uid=997(deplay) gid=987(deplay) groups=987(deplay)`. Les conteneurs
  tournent via **Podman rootless** (`/opt/deplay/bin/docker` → `podman`, voir §6), avec `/etc/subuid`/`subgid`
  (`deplay:362144:65536`) et `Delegate=yes` directement sur `deplay-worker.service`/`deplay-shell.service` (cgroup v2
  délégué au service, pas besoin d'une session utilisateur ouverte). Confirmé en lançant un conteneur réel comme
  `deplay` ; un vrai service client tournait déjà au même moment.

**À faire**
1. Limiter le réseau du conteneur de build (aucune restriction pour l'instant : accès Internet complet).
2. `npm ci --ignore-scripts` si le projet n'en a pas besoin.
3. En-têtes de sécurité : déjà présents dans les modèles nginx (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`) ; reste à évaluer une CSP.
4. Filtrer jetons et clés dans les logs enregistrés.
5. Quotas de taille par projet et par utilisateur.

## 9. Déploiement VPS

**Serveur** : `deplay-vps` (alias SSH local, voir `~/.ssh/config`), Ubuntu 24.04 LTS, Docker 29 classique installé mais
inutilisé par Deplay (isolation réelle = Podman rootless, §6/§8), nginx géré par aaPanel (`/www/server/nginx`, vhosts
dans `/www/server/panel/vhost/nginx/`). Domaine `fabrich.site`. Le VPS héberge aussi, de façon totalement séparée :
`sentinel-admin` (`sentinel.fabrich.site`, dépôt bare propre sur le VPS, voir son propre README) et le honeypot SSH
sur le port 22 (`deploy/honeypot/`) — le vrai sshd est sur un port non standard (voir `deploy/ssh/10-deplay-port.conf`
pour la valeur actuelle, migré plusieurs fois ; `~/.ssh/config` local a toujours la bonne valeur).

**État au 2026-11-07 (vérifié en direct, pas déduit d'anciennes notes)**
- `/opt/deplay` est un vrai dépôt git (`git log` fonctionne), propriété `deplay:deplay`, mais `deploy/` et `config/`
  sont `root:root` (`deplay` ne peut pas remplacer un script exécuté en root — la correction prévue a bien été faite ;
  pas besoin du `chattr +i` envisagé comme solution temporaire, non posé).
- `.env` pointe correctement vers `/opt/deplay` (`DATABASE_URL`, `NUXT_PROJECTS_STORAGE_DIR`) et `SITE_MODE=subdomain`
  (le mode utilisé en production, pas `port`). Clés Clerk **live** (`pk_live_…`/`sk_live_…`).
- Application principale : **PM2** (pas un service systemd — `deplay-app.service` existe dans `/etc/systemd/system/`
  mais est inactif/désactivé, c'est une relique d'une approche antérieure, jamais réellement utilisée). Joignable
  (`ondeplay.fabrich.site`, `deplay.fabrich.site`, port local 3100 derrière nginx).
- `deplay-worker.service` et `deplay-shell.service` : actifs et activés au démarrage. Le worker peut s'arrêter sans
  redémarrage automatique s'il sort proprement (code 0) après une erreur non gérée (vu le 2026-11-06, panne Prisma/
  SQLite ponctuelle) : vérifier `systemctl is-active deplay-worker` de temps en temps, ce n'est pas auto-réparé.
- nginx : vhosts `deplay-app.conf`, `deplay-landing.conf`, `deplay-sites.conf`, plus un par service/domaine
  personnalisé créé à la volée (`deplay-svc-<projet>.conf`) — généré et rechargé par `deploy/service-route.sh` et
  `deploy/domain-route.sh` (sudo, scripts dédiés qui ont remplacé l'ancien `nginx-site.sh`).
- Sudo pour `deplay` : seulement `service-route.sh` et `domain-route.sh` (`NOPASSWD`, voir `sudo -l -U deplay`) —
  pas de règle plus large.
- Ports : 3100 (app, local seulement) et plusieurs ports actifs entre 8100 et 9999 (un par site/service en ligne) ;
  règle ufw 3100/tcp absente (jamais nécessaire, nginx fait le proxy). `/www/wwwroot/deplay-sites` : `deplay:www`, 755.
- SSH : **durci**, pas « encore actif » comme le disait une note plus ancienne — `sshd -T` confirme
  `passwordauthentication no` et `permitrootlogin without-password` (clé uniquement). Honeypot + sentinelle en place
  (voir §6 duodecies et `sentinel-admin`).
- Domaines personnalisés : mécanisme en place et actif (`setup-domains.sh` lancé), `storage/domain-routes.json`
  existe (vide actuellement — aucun domaine personnalisé actif pour l'instant, mais la fonction marche).
- Sauvegarde (`deplay-backup.timer`/`.service`) et renouvellement de certificat (`certbot.timer`) : actifs, tournent
  quotidiennement.
- **Problème connu réel** : le checkout git `/opt/deplay` peut diverger de l'historique GitHub (hash différents pour
  des commits au message identique, origine non élucidée — repéré le 2026-10-30) ; `deploy/update.sh` utilise un
  merge *fast-forward only* pour ne jamais écraser quoi que ce soit en cas de divergence, donc il s'arrête net plutôt
  que de choisir à la place de l'opérateur. Si `update.sh` refuse de merger : vérifier avant de forcer quoi que ce
  soit (`git merge-base --is-ancestor HEAD origin/main`), ne jamais `reset --hard`/force-push sans un diff regardé.

**Procédure** : [deploy/README.md](deploy/README.md). Modèle de configuration : [deploy/env.example](deploy/env.example).

## 10. État fonctionnel

**Fonctionne (vérifié par tests API, build ou test de worker)**
- Création de projets Git et upload, avec premier déploiement en attente.
- Worker en mode `port` : build statique, publication, échec propre, reprise au redémarrage, arrêt à la suppression, port conservé au redéploiement, nettoyage des anciens builds, non-régression après les modifications de mode.
- Isolation rootless (Podman) : testée et confirmée en production le 2026-11-07, un service client tournait déjà dessus.
- Routes privées refusent les appels non connectés (401).

**Non testé par l'agent spécifiquement (mais fonctionnement en production qui le suppose déjà)**
- Mode `subdomain` : c'est le mode réellement utilisé en production (`SITE_MODE=subdomain`, plusieurs sites en ligne) — fonctionne manifestement, mais aucun test automatisé dédié ne le couvre.
- Parcours complet dans le navigateur avec session Clerk, et propriété entre deux comptes : des comptes réels utilisent la plateforme en production, mais ce scénario précis n'a pas de suite de tests dédiée.

**Limites connues**
- Les sites publiés dépendent du worker : arrêt du worker = sites arrêtés (repris au redémarrage).
- Seuls les sites Nuxt (serveur Nitro) et statiques sont pris en charge.
- Dépôts Git publics uniquement.
- Le contenu du CMS (`eptaadmin-prefetch`) est figé au moment du build.
- Un redéploiement d'upload réutilise les fichiers stockés.
- Usage du workspace et statistiques : données de démo.
- Les projets sans propriétaire sont invisibles jusqu'à `npm run db:claim -- user_xxx`.
- Risque : si le worker du VPS pointe vers une autre base, le nettoyage des configurations nginx supprimera les sites en ligne.

## 11. Données de test

- Base seedée : 6 projets de démo, et un déploiement `todo-maaster` lié à `fabrich-profile`. Relancer `npm run db:seed` est sans risque.
- Projets utilisateur présents : `mada`, `finalmada` (déployés localement). Leur dossier de build peut être supprimé par un redéploiement.
- Ne pas laisser de projets de test (`worker-test`, `delete-port-test`, etc.) : ils ont été supprimés.
- Ne jamais lancer `pkill -f worker/build-worker.mjs` : cela arrête aussi le worker de l'utilisateur. Cibler le PID avec la variable `WORKER_ONLY_DEPLOYMENT_ID` dans `ps eww`.

## 12. Fichiers à connaître

- `nuxt.config.ts` — `srcDir`, `runtimeConfig.projectsStorageDir`, exclusions de surveillance (`storage/`, `worker/`, `prisma/*.db*`) : sans elles, `spawn EBADF`.
- `.env` — `DATABASE_URL` (chemin absolu), `NUXT_PROJECTS_STORAGE_DIR` (chemin absolu), clés Clerk et CMS. **Ne pas afficher.**
- `prisma/seed.mjs` — démo + rattrapage des déploiements initiaux.
- `prisma/claim.mjs` — rattachement des projets sans propriétaire.
- `components/deployment/DeploymentLogs.vue` — terminal (hauteur fixe, auto-scroll).
- `components/deployment/DeploymentDetails.vue` — détail partagé, mode `compact` pour la page projet.

## Annexe. Glisser-déposer (`components/admin/SortableList.vue`)

Liste réordonnable sans dépendance, utilisée par les nouvelles et les fichiers d'une annonce. Pointeur (souris et tactile, `setPointerCapture`) : la ligne attrapée suit le pointeur, les autres s'écartent (transforms calculés sur les positions mesurées au début du glisser, centres des lignes), défilement automatique près des bords, pose animée puis remise à zéro des transforms sans animation. Clavier : Espace/Entrée soulève, ↑ ↓ déplacent, Espace/Entrée posent, Échap ou la perte du focus annulent ; annonces en `aria-live`. Le parent reçoit `reorder(ids)` une seule fois, à la pose, et enregistre : le serveur n'accepte qu'une permutation exacte des identifiants existants (409 si la liste a changé entre-temps, `applyOrder` dans `server/utils/news.ts`). Un clic sans déplacement n'envoie rien. Les lignes de hauteurs différentes sont gérées (le seuil de passage est le centre de chaque ligne).
