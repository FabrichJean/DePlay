# sentinel-admin — sentinel.fabrich.site

Surveillance de sécurité du serveur, **séparée de l'application Deplay** : code, compte système, processus, base de
données et domaine à part. Si Deplay (son application, sa base, ses secrets) était un jour compromis, l'historique de
sécurité gardé ici reste intact et continue de s'écrire, parce qu'il vient en direct des mêmes sources root que la
page Threats de Deplay (`/var/lib/deplay-sentinel/`, `/var/lib/deplay-honeypot/`), jamais de l'application elle-même.

## Pourquoi un site à part

- **Rayon d'explosion réduit** : un compte compromis (celui de Deplay, ou un site publié) ne donne pas automatiquement
  accès à la surveillance de sécurité ni à son historique.
- **Authentification propre** : un seul mot de passe partagé (pas de compte Clerk, pas de lien avec les comptes
  utilisateurs de Deplay), haché avec scrypt, session signée par HMAC. Voir `server/utils/auth.ts`.
- **Base de données propre** (`prisma/schema.prisma`, SQLite séparée) : `SentinelEvent` (mêmes constats que Threats,
  plus la source `honeypot`), `HoneypotSession` + `HoneypotCommand` (transcription complète de chaque connexion au
  faux shell SSH, chose que Deplay seul ne garde pas), `IgnoreRule`, `AdminAction` (audit : qui a fait quoi, quand),
  `PostureSnapshot` (évolution du bilan de durcissement dans le temps).
- **Lecture seule du serveur** : cette app n'a et n'aura jamais la capacité d'exécuter une commande sur le VPS. Elle
  lit des fichiers écrits par la sentinelle et le honeypot (root), et gère son propre historique. « Copy block
  command » copie une commande `ufw` dans le presse-papiers : rien n'est exécuté à distance.

## Pages

- **Overview** (`/`) : état des deux défenses (sentinelle, honeypot), compteurs, tendance du durcissement, dernières
  sessions du honeypot, dernières actions prises ici.
- **Threats** (`/events`) : tout ce que Threats offre côté Deplay (filtres, 24 h, adresses les plus actives, marquer
  vu / résolu / ignorer, ignorer en masse), plus la source « Honeypot ».
- **Honeypot** (`/honeypot`) : chaque session du faux shell SSH, recherche par adresse/utilisateur/commande tapée ;
  chaque ligne ouvre la transcription complète (`/honeypot/[id]`) : identifiants essayés, chaque commande tapée et la
  réponse donnée, dans l'ordre, rejouable comme un terminal.
- **Hardening** (`/posture`) : le bilan de durcissement de la sentinelle, avec son évolution dans le temps.
- **Settings** (`/settings`) : règles « ignorer » (par type de constat, pour un sujet précis ou pour tous).

## Déploiement (une fois)

```sh
cp deploy/env.example /opt/deplay/sentinel-admin/.env
node scripts/hash-password.mjs "un mot de passe long et unique"   # coller le résultat dans .env
openssl rand -hex 32                                               # coller dans SENTINEL_ADMIN_SESSION_SECRET
sudo /opt/deplay/sentinel-admin/deploy/update.sh
# puis, une seule fois :
sudo cp deploy/nginx/sentinel-admin.conf /www/server/panel/vhost/nginx/
sudo nginx -t && sudo nginx -s reload
```

`deploy/update.sh` : crée le compte système `sentinel-admin` (sans domicile, sans droit), le dossier de données
`/var/lib/sentinel-admin` (700, propriétaire `sentinel-admin`), installe les dépendances, migre sa base, construit,
puis rend tout le code root-owned (comme `deploy/` côté Deplay) avant de démarrer le service : le compte qui l'exécute
ne peut jamais se modifier lui-même. Le service systemd ajoute `sentinel-admin` aux groupes `deplay` et
`deplay-honeypot` **seulement pour la durée du service** (`SupplementaryGroups=`), afin de pouvoir lire (jamais
écrire) les sorties de la sentinelle et du honeypot.

À relancer après chaque mise à jour du dépôt (le dépôt est partagé avec Deplay : `git pull` se fait depuis
`deploy/update.sh` à la racine, celui-ci ne fait que construire et redémarrer).

## Tests

```sh
npm test
```

Logique pure uniquement (`server/utils/events.mjs`, `server/utils/honeypot.mjs`, le format de hachage du mot de
passe) : rien qui touche une vraie base ou un vrai fichier.
