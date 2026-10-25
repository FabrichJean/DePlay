/* Deplay — FR/EN switch for the public site (index, runtimes, docs).
   Default language: English. The choice is remembered per browser (localStorage).
   Elements marked [data-i18n="key"] get their innerHTML replaced on switch;
   the raw HTML already holds the English text, so there is no flash on first load. */
window.DEPLAY_I18N = {
  en: {
    'meta.title': 'Deplay — Ship without DevOps',
    'meta.desc': 'Deplay publishes your sites and APIs from GitHub, with a public address in seconds. No server to manage.',
    'nav.runtimes': 'Runtimes',
    'nav.docs': 'Docs',
    'nav.cli': 'Command line',
    'nav.cta': 'Open Deplay',

    'hero.title': 'Ship your <span class="chip ic-globe">sites</span> and <span class="chip ic-term">APIs</span> without DevOps.',
    'hero.lede': 'Deplay publishes your sites and APIs, with a public address in seconds. No server to manage.',
    'hero.cta': 'Start free',
    'hero.or': 'or from your terminal',
    'hero.note': '700 MB of storage per account · no credit card',
    'strip.label': 'Works with',
    'shot.note': 'a deploy, start to finish',
    'shot.deployed': 'Deployed',
    'd.s1a': 'Hosting still means servers,',
    'd.s1b': 'certificates and nginx.',
    'd.p1': 'Server setup.',
    'd.p2': 'Certificates.',
    'd.p3': 'Manual deploys.',
    'd.s2a': 'So we built',
    'd.s2b': 'Hosting you don’t have to',
    'd.s2c': 'run yourself.',
    'd.s3a': 'Start from',
    'd.s3b': 'what you have.',
    'd.src1': 'GitHub repository',
    'd.src2': 'Folder or zip',
    'd.src3': 'Terminal (CLI)',
    'd.s4a': 'Sign in once.',
    'd.s4b': 'That’s the setup.',
    'd.gh': 'Continue with GitHub',
    'd.ghok': 'Connected — your repositories are ready.',
    'd.s5a': 'Pick a repository.',
    'd.s5b': 'Hit Deploy.',
    'demo.git': 'Git repository',
    'demo.upload': 'Upload files',
    'demo.deploy': 'Deploy',
    'd.s6a': 'Watch it',
    'd.s6b': 'build.',
    'demo.building': 'Building',
    'shot.deployed': 'Deployed',
    'd.s7a': 'Every build runs',
    'd.s7b': 'on its own.',
    'd.i1': 'Isolated from your account and other projects',
    'd.i2': '2 GB of memory · 2 vCPU',
    'd.i3': 'Read-only filesystem, only your folder mounted',
    'd.s8a': 'Secrets stay',
    'd.s8b': 'secret.',
    'd.e0': 'Environment variables',
    'd.e1': 'encrypted',
    'd.s9a': 'It’s',
    'd.s9b': 'live.',
    'demo.live': 'Your site is live — a public address, no server to manage.',
    'd.s10a': 'Prefer the terminal?',
    'd.s10b': 'One command.',
    'd.s11a': 'Real limits.',
    'd.s11b': 'No surprises.',
    'd.n1': 'Storage',
    'd.n1d': 'per account',
    'd.n2': 'Each build',
    'd.n2d': 'isolated container',
    'd.n3': 'Builds',
    'd.n3u': 'at once',
    'd.n3d': 'across the server',
    'd.f1': 'Publish',
    'd.f2': 'tonight.',
    'd.f3': '700 MB per account · no credit card',
    'hero.cta': 'Start free',

    'why.tag': 'Why Deplay',
    'why.title': 'Publishing shouldn’t feel like a second job.',
    'why.text': 'You didn’t start a project to configure servers, certificates and nginx. Give Deplay your code and get a public address.',
    'why.cta': 'Create an account',
    'film.tag': 'The film',
    'film.title': 'Two minutes to see the whole idea.',
    'film.text': 'The thesis, the flow, the console and the command line, in one film.',
    'film.note': 'The interface and terminal shown are simplified illustrations.',
    'why.card': 'How Deplay keeps it simple',
    'why.l1': 'Import a GitHub repository or upload a folder.',
    'why.l2': 'Every build runs in an isolated container.',
    'why.l3': 'Environment variables, encrypted per project.',
    'why.l4': 'Build logs, runtime logs and usage, live.',

    'cli.tag': 'Command line',
    'cli.title': 'Deploy straight from your terminal.',
    'cli.lede': 'Create a token in Settings, log in once, then ship any local folder with a single command. Builds are streamed live and your address is printed at the end.',
    'cli.docs': 'Read the CLI guide →',
    'cli.t.login': '✔ Logged in',
    'cli.t.pack': '› Packing 12 files',
    'cli.t.up': '› Uploading',
    'cli.t.build': '› Following the build…',
    'cli.t.live': '✔ Live at https://&lt;name&gt;.fabrich.site',

    'lim.tag': 'Account limits',
    'lim.title': 'Real limits, no surprises.',
    'lim.lede': 'What each account gets today, read from the platform’s configuration.',
    'lim.storage': 'Storage',
    'lim.storage.d': 'shared between sites and web services',
    'lim.mem': 'Memory',
    'lim.mem.d': 'per web service, in its own container',
    'lim.cpu.d': 'per web service',
    'lim.builds': 'Builds',
    'lim.builds.u': 'at once',
    'lim.builds.d': 'across the server, 1 per account',
    'lim.build': '<b>Each build:</b> 2 GB of memory · 2 vCPU',
    'lim.rt': 'Exact images and commands →',
    'limits.active': 'active',
    'limits.soon': 'soon',
    'limits.docker.sub': 'your own Dockerfile',

    'cta.title': 'Ready to publish your first project?',
    'cta.lede': 'Connect a repository or upload your files — your public address is ready in seconds.',
    'cta.button': 'Start free',


    'docs.nav.cli': 'Command line',
    'docs.cli.title': 'Command line (CLI)',
    'docs.cli.lede': 'Deploy a local folder without opening the dashboard. Requires Node.js 18.17 or later. Only websites are supported for now.',
    'docs.cli.s1.title': 'Create a token',
    'docs.cli.s1.desc': 'In Settings → CLI tokens, name the token and create it. Copy it right away: it is shown only once.',
    'docs.cli.s2.title': 'Log in',
    'docs.cli.s3.title': 'Deploy a folder',
    'docs.cli.first': 'On the first deploy the CLI detects the framework, asks for a project name and links the folder through <code>.deplay/project.json</code>. Next runs re-upload the files and rebuild the same project.',
    'docs.cli.cmds': 'Useful commands: <code>deplay whoami</code>, <code>deplay logout</code>, <code>deplay deploy ./dist --preset static</code> (already-built site), <code>--name</code>, <code>--yes</code>, <code>--no-wait</code>, <code>--new</code>. Install once with <code>npm install -g deplay-cli</code> to use the short <code>deplay</code> command.',
    'docs.cli.ignore': 'Never sent: <code>node_modules</code>, <code>.git</code>, <code>.env</code> files and build folders. Add more exclusions in a <code>.deplayignore</code> file (same syntax as <code>.gitignore</code>). Environment variables are set in the project page, not read from your <code>.env</code>. Limits: 200 MB and 5,000 files per upload.',
    'docs.cli.ci': 'In CI, set <code>DEPLAY_TOKEN</code> and run <code>npx deplay-cli deploy --yes</code>; commit <code>.deplay/project.json</code> so that CI updates the same project.',




    'footer.doc': 'Documentation',

    'rt.meta.title': 'Runtimes — Deplay',
    'rt.sub': 'Pre-configured <b>runtimes for your web services</b>',
    'rt.lede': 'A Deplay web service runs in one of these runtimes. The image, install command and start command shown here are the ones actually used by the worker.',
    'rt.side.note': "Every value on this page is read from the worker's configuration.",
    'rt.kicker': 'Active runtime',
    'rt.preview': 'Deployment preview',
    'rt.preview.listen': 'listening on $PORT',
    'rt.preview.live': 'live at &lt;name&gt;.fabrich.site',
    'rt.quick': 'Quick commands',
    'rt.hint.install': 'Install dependencies',
    'rt.hint.start': 'Start command (editable per project)',
    'rt.infra': 'Infrastructure',
    'rt.python.desc': 'For APIs, data processing and audio/video work.',
    'rt.installrun': 'Install &amp; run',
    'rt.details': 'Runtime details',
    'rt.env.hint': 'Set automatically in the container.',
    'rt.node.title': 'Node.js',
    'rt.node.bullet1': 'For an Express, Fastify, Hono API, or any Node server listening on the <code>PORT</code> variable.',
    'rt.node.bullet2': 'The repository folder is mounted as-is in the container, nothing is copied beforehand.',
    'rt.node.bullet3': 'Restarts automatically if the process stops.',
    'rt.node.meta.image': 'Image',
    'rt.node.meta.install': 'Install',
    'rt.node.meta.start': 'Start',
    'rt.node.meta.memory': 'Memory',
    'rt.node.meta.cpu': 'CPU',
    'rt.python.title': 'Python',
    'rt.python.bullet1': 'For a FastAPI, Flask API, or any ASGI/WSGI server listening on the <code>PORT</code> variable.',
    'rt.python.bullet2': '<code>ffmpeg</code> is installed in the image, for audio and video processing.',
    'rt.python.bullet3': 'Packages install into <code>/work/.pylocal</code> (<code>PYTHONUSERBASE</code>), specific to each project.',
    'rt.python.meta.env': 'Environment variables',
    'rt.docker.title': 'Docker',
    'rt.docker.pill': 'coming soon',
    'rt.docker.desc': 'Deploy a project from its own Dockerfile, for stacks beyond Node.js and Python. Not available yet.',
    'rt.docker.meta.status': 'Status',
    'rt.docker.meta.soon': 'In development',
    'footer.home': 'Home',
    'docs.meta.title': 'Documentation — Deplay',

    'docs.title': 'Documentation',
    'docs.lede': 'How Deplay builds, publishes and monitors your sites and APIs.',
    'docs.nav.overview': 'Overview',
    'docs.nav.deploy': 'Deployment',
    'docs.nav.services': 'Web services',
    'docs.nav.env': "Environment variables",
    'docs.nav.faq': 'FAQ',
    'docs.deploy.title': 'Deployment',
    'docs.deploy.lede': 'A deployment always goes through the same three steps, whether it is a static site or a web service.',
    'docs.step1.title': 'Connect',
    'docs.step1.desc': 'Import a GitHub repository, or upload your files directly. Deplay detects the framework and pre-fills the commands.',
    'docs.step2.title': 'Deploy',
    'docs.step2.desc': 'The build runs in an isolated container, separate from your account and other projects, with 2 GB of memory and 2 CPUs.',
    'docs.step3.title': 'Monitor',
    'docs.step3.desc': 'Build logs, runtime logs and storage usage are visible live from the dashboard.',
    'docs.services.title': 'Web services',
    'docs.services.lede': 'A web service is a long-running process listening on a port, with its own public address (<code>&lt;name&gt;.fabrich.site</code>). Two runtimes are available: see <a href="/runtimes">Runtimes</a>. A stopped service restarts on its own; limit of 2 services per account, 1 GB of memory each.',
    'docs.env.title': "Environment variables",
    'docs.env.lede': "Each project has its own variables, encrypted and injected at build and at service startup. Import them from a <code>.env</code> file, paste them directly, or add them one by one. Changing them triggers a new deployment.",
    'docs.faq.title': 'FAQ',
    'docs.faq.item1': '<strong style="color:var(--text)">Does my private repository work?</strong><br>Yes, Deplay connects to your GitHub account and clones the repository during the build.',
    'docs.faq.item2': '<strong style="color:var(--text)">What happens when I delete a project?</strong><br>The web service’s container is stopped and its public route removed within a minute.',
    'docs.faq.item3': '<strong style="color:var(--text)">Is storage shared?</strong><br>Yes: 700 MB in total per account, across all sites and web services combined.',
  },
  fr: {
    'meta.title': 'Deplay — Déployer sans DevOps',
    'meta.desc': 'Deplay publie vos sites et vos API depuis GitHub, avec une adresse publique en quelques secondes. Aucun serveur à gérer.',
    'nav.runtimes': 'Runtimes',
    'nav.docs': 'Docs',
    'nav.cli': 'Ligne de commande',
    'nav.cta': 'Ouvrir Deplay',

    'hero.title': 'Publiez vos <span class="chip ic-globe">sites</span> et vos <span class="chip ic-term">API</span> sans DevOps.',
    'hero.lede': 'Deplay publie vos sites et vos API, avec une adresse publique en quelques secondes. Aucun serveur à gérer.',
    'hero.cta': 'Commencer gratuitement',
    'hero.or': 'ou depuis votre terminal',
    'hero.note': '700 Mo de stockage par compte · sans carte bancaire',
    'strip.label': 'Compatible avec',
    'shot.note': 'un déploiement, de A à Z',
    'shot.deployed': 'Déployé',
    'd.s1a': 'Héberger, c’est encore des serveurs,',
    'd.s1b': 'des certificats et nginx.',
    'd.p1': 'Configurer un serveur.',
    'd.p2': 'Les certificats.',
    'd.p3': 'Les déploiements à la main.',
    'd.s2a': 'Alors on a construit',
    'd.s2b': 'Un hébergement que vous n’avez pas à',
    'd.s2c': 'gérer vous-même.',
    'd.s3a': 'Partez de',
    'd.s3b': 'ce que vous avez.',
    'd.src1': 'Dépôt GitHub',
    'd.src2': 'Dossier ou zip',
    'd.src3': 'Terminal (CLI)',
    'd.s4a': 'Connectez-vous une fois.',
    'd.s4b': 'C’est toute la configuration.',
    'd.gh': 'Continuer avec GitHub',
    'd.ghok': 'Connecté — vos dépôts sont prêts.',
    'd.s5a': 'Choisissez un dépôt.',
    'd.s5b': 'Cliquez sur Déployer.',
    'demo.git': 'Dépôt Git',
    'demo.upload': 'Déposer des fichiers',
    'demo.deploy': 'Déployer',
    'd.s6a': 'Regardez-le',
    'd.s6b': 'se construire.',
    'demo.building': 'Build en cours',
    'shot.deployed': 'Déployé',
    'd.s7a': 'Chaque build tourne',
    'd.s7b': 'seul.',
    'd.i1': 'Isolé de votre compte et des autres projets',
    'd.i2': '2 Go de mémoire · 2 vCPU',
    'd.i3': 'Système de fichiers en lecture seule, seul votre dossier est monté',
    'd.s8a': 'Les secrets restent',
    'd.s8b': 'secrets.',
    'd.e0': 'Variables d’environnement',
    'd.e1': 'chiffrées',
    'd.s9a': 'C’est',
    'd.s9b': 'en ligne.',
    'demo.live': 'Votre site est en ligne — une adresse publique, aucun serveur à gérer.',
    'd.s10a': 'Vous préférez le terminal ?',
    'd.s10b': 'Une seule commande.',
    'd.s11a': 'Des limites réelles.',
    'd.s11b': 'Sans surprise.',
    'd.n1': 'Stockage',
    'd.n1d': 'par compte',
    'd.n2': 'Chaque build',
    'd.n2d': 'conteneur isolé',
    'd.n3': 'Builds',
    'd.n3u': 'en même temps',
    'd.n3d': 'sur le serveur',
    'd.f1': 'Publiez',
    'd.f2': 'ce soir.',
    'd.f3': '700 Mo par compte · sans carte bancaire',
    'hero.cta': 'Commencer gratuitement',

    'why.tag': 'Pourquoi Deplay',
    'why.title': 'Publier ne devrait pas être un second métier.',
    'why.text': 'Vous n’avez pas lancé un projet pour configurer des serveurs, des certificats et nginx. Donnez votre code à Deplay et obtenez une adresse publique.',
    'why.cta': 'Créer un compte',
    'film.tag': 'Le film',
    'film.title': 'Deux minutes pour voir toute l’idée.',
    'film.text': 'La thèse, le flux, la console et la ligne de commande, en un seul film.',
    'film.note': 'L’interface et le terminal montrés sont des illustrations simplifiées.',
    'why.card': 'Comment Deplay simplifie tout',
    'why.l1': 'Importez un dépôt GitHub ou déposez un dossier.',
    'why.l2': 'Chaque build tourne dans un conteneur isolé.',
    'why.l3': 'Variables d’environnement, chiffrées par projet.',
    'why.l4': 'Logs de build, logs d’exécution et usage, en direct.',

    'cli.tag': 'Ligne de commande',
    'cli.title': 'Déployez directement depuis votre terminal.',
    'cli.lede': 'Créez un jeton dans les paramètres, connectez-vous une fois, puis publiez n’importe quel dossier local en une commande. Le build s’affiche en direct et votre adresse est donnée à la fin.',
    'cli.docs': 'Lire le guide de la CLI →',
    'cli.t.login': '✔ Connecté',
    'cli.t.pack': '› Préparation de 12 fichiers',
    'cli.t.up': '› Envoi',
    'cli.t.build': '› Suivi du build…',
    'cli.t.live': '✔ En ligne sur https://&lt;nom&gt;.fabrich.site',

    'lim.tag': 'Limites du compte',
    'lim.title': 'Des limites réelles, sans surprise.',
    'lim.lede': 'Ce que reçoit chaque compte aujourd’hui, lu dans la configuration de la plateforme.',
    'lim.storage': 'Stockage',
    'lim.storage.d': 'partagé entre sites et web services',
    'lim.mem': 'Mémoire',
    'lim.mem.d': 'par web service, dans son propre conteneur',
    'lim.cpu.d': 'par web service',
    'lim.builds': 'Builds',
    'lim.builds.u': 'en même temps',
    'lim.builds.d': 'sur le serveur, 1 par compte',
    'lim.build': '<b>Chaque build :</b> 2 Go de mémoire · 2 vCPU',
    'lim.rt': 'Images et commandes exactes →',
    'limits.active': 'actif',
    'limits.soon': 'bientôt',
    'limits.docker.sub': 'votre propre Dockerfile',

    'cta.title': 'Prêt à publier votre premier projet ?',
    'cta.lede': 'Connectez un dépôt ou déposez vos fichiers — votre adresse publique est prête en quelques secondes.',
    'cta.button': 'Commencer gratuitement',


    'docs.nav.cli': 'Ligne de commande',
    'docs.cli.title': 'Ligne de commande (CLI)',
    'docs.cli.lede': 'Déployez un dossier local sans ouvrir le tableau de bord. Nécessite Node.js 18.17 ou plus. Seuls les sites sont gérés pour l’instant.',
    'docs.cli.s1.title': 'Créer un jeton',
    'docs.cli.s1.desc': 'Dans Paramètres → CLI tokens, nommez le jeton et créez-le. Copiez-le tout de suite : il n’est affiché qu’une fois.',
    'docs.cli.s2.title': 'Se connecter',
    'docs.cli.s3.title': 'Déployer un dossier',
    'docs.cli.first': 'Au premier déploiement, la CLI détecte le framework, demande un nom de projet et lie le dossier via <code>.deplay/project.json</code>. Les envois suivants renvoient les fichiers et reconstruisent le même projet.',
    'docs.cli.cmds': 'Commandes utiles : <code>deplay whoami</code>, <code>deplay logout</code>, <code>deplay deploy ./dist --preset static</code> (site déjà construit), <code>--name</code>, <code>--yes</code>, <code>--no-wait</code>, <code>--new</code>. Installez-la une fois avec <code>npm install -g deplay-cli</code> pour utiliser la commande courte <code>deplay</code>.',
    'docs.cli.ignore': 'Jamais envoyés : <code>node_modules</code>, <code>.git</code>, les fichiers <code>.env</code> et les dossiers de build. Ajoutez des exclusions dans un fichier <code>.deplayignore</code> (même syntaxe que <code>.gitignore</code>). Les variables d’environnement se règlent dans la page du projet, pas depuis votre <code>.env</code>. Limites : 200 Mo et 5 000 fichiers par envoi.',
    'docs.cli.ci': 'En CI, définissez <code>DEPLAY_TOKEN</code> et lancez <code>npx deplay-cli deploy --yes</code> ; versionnez <code>.deplay/project.json</code> pour que la CI mette à jour le même projet.',




    'footer.doc': 'Documentation',

    'rt.meta.title': 'Runtimes — Deplay',
    'rt.sub': 'Runtimes <b>préconfigurés pour vos web services</b>',
    'rt.lede': "Un web service Deplay tourne dans l'un de ces runtimes. L'image, la commande d'installation et la commande de démarrage affichées ici sont celles réellement utilisées par le worker.",
    'rt.side.note': 'Chaque valeur de cette page provient de la configuration du worker.',
    'rt.kicker': 'Runtime actif',
    'rt.preview': 'Aperçu du déploiement',
    'rt.preview.listen': 'écoute sur $PORT',
    'rt.preview.live': 'en ligne sur &lt;nom&gt;.fabrich.site',
    'rt.quick': 'Commandes rapides',
    'rt.hint.install': 'Installe les dépendances',
    'rt.hint.start': 'Commande de démarrage (modifiable par projet)',
    'rt.infra': 'Infrastructure',
    'rt.python.desc': 'Pour les API, le traitement de données et l’audio/vidéo.',
    'rt.installrun': 'Installation &amp; lancement',
    'rt.details': 'Détails du runtime',
    'rt.env.hint': 'Définies automatiquement dans le conteneur.',
    'rt.node.title': 'Node.js',
    'rt.node.bullet1': 'Pour une API Express, Fastify, Hono, ou tout serveur Node qui écoute sur la variable <code>PORT</code>.',
    'rt.node.bullet2': 'Le dossier du dépôt est monté tel quel dans le conteneur, rien n’est copié au préalable.',
    'rt.node.bullet3': "Redémarre automatiquement si le processus s'arrête.",
    'rt.node.meta.image': 'Image',
    'rt.node.meta.install': 'Installation',
    'rt.node.meta.start': 'Démarrage',
    'rt.node.meta.memory': 'Mémoire',
    'rt.node.meta.cpu': 'CPU',
    'rt.python.title': 'Python',
    'rt.python.bullet1': 'Pour une API FastAPI, Flask ou tout serveur ASGI/WSGI qui écoute sur la variable <code>PORT</code>.',
    'rt.python.bullet2': '<code>ffmpeg</code> est installé dans l’image, pour les traitements audio et vidéo.',
    'rt.python.bullet3': "Les paquets s'installent dans <code>/work/.pylocal</code> (<code>PYTHONUSERBASE</code>), propre à chaque projet.",
    'rt.python.meta.env': "Variables d'environnement",
    'rt.docker.title': 'Docker',
    'rt.docker.pill': 'bientôt disponible',
    'rt.docker.desc': 'Déployez un projet à partir de son propre Dockerfile, pour les stacks au-delà de Node.js et Python. Pas encore disponible.',
    'rt.docker.meta.status': 'Statut',
    'rt.docker.meta.soon': 'En développement',
    'footer.home': 'Accueil',
    'docs.meta.title': 'Documentation — Deplay',

    'docs.title': 'Documentation',
    'docs.lede': 'Comment Deplay construit, publie et surveille vos sites et vos API.',
    'docs.nav.overview': "Vue d'ensemble",
    'docs.nav.deploy': 'Déploiement',
    'docs.nav.services': 'Web services',
    'docs.nav.env': "Variables d'environnement",
    'docs.nav.faq': 'FAQ',
    'docs.deploy.title': 'Déploiement',
    'docs.deploy.lede': 'Un déploiement passe toujours par les trois mêmes étapes, que ce soit un site statique ou un web service.',
    'docs.step1.title': 'Connectez',
    'docs.step1.desc': 'Importez un dépôt GitHub, ou déposez vos fichiers directement. Deplay détecte le framework et pré-remplit les commandes.',
    'docs.step2.title': 'Déployez',
    'docs.step2.desc': 'Le build tourne dans un conteneur isolé, séparé de votre compte et des autres projets, avec 2 Go de mémoire et 2 CPU.',
    'docs.step3.title': 'Suivez',
    'docs.step3.desc': "Logs de build, logs d'exécution et usage de stockage sont visibles en direct depuis le tableau de bord.",
    'docs.services.title': 'Web services',
    'docs.services.lede': "Un web service est un processus de longue durée, écoutant sur un port, avec sa propre adresse publique (<code>&lt;nom&gt;.fabrich.site</code>). Deux runtimes sont disponibles : voir <a href=\"/runtimes\">Runtimes</a>. Un service arrêté redémarre seul ; limite de 2 services par compte, 1 Go de mémoire chacun.",
    'docs.env.title': "Variables d'environnement",
    'docs.env.lede': "Chaque projet a ses propres variables, chiffrées et injectées au démarrage du build et du service. Elles s'importent depuis un fichier <code>.env</code>, se collent directement, ou s'ajoutent une par une. Les modifier déclenche un nouveau déploiement.",
    'docs.faq.title': 'FAQ',
    'docs.faq.item1': '<strong style="color:var(--text)">Mon dépôt privé fonctionne-t-il ?</strong><br>Oui, Deplay se connecte à votre compte GitHub et clone le dépôt lors du build.',
    'docs.faq.item2': '<strong style="color:var(--text)">Que se passe-t-il si je supprime un projet ?</strong><br>Le conteneur du web service est arrêté et sa route publique retirée dans la minute.',
    'docs.faq.item3': '<strong style="color:var(--text)">Le stockage est-il partagé ?</strong><br>Oui : 700 Mo au total par compte, pour tous les sites et web services réunis.',
  },
}
;(function () {
  var KEY = 'deplay-lang'
  var FLAGS = { en: '🇬🇧', fr: '🇫🇷' }

  function getLang() {
    try { return localStorage.getItem(KEY) || 'en' } catch (e) { return 'en' }
  }
  // Le film existe en français et en anglais : on change la source, en gardant la position si la lecture a commencé
  function swapFilm(lang) {
    var video = document.getElementById('film-video')
    if (!video || video.getAttribute('data-lang') === lang) return
    var at = video.currentTime
    var playing = !video.paused
    video.setAttribute('data-lang', lang)
    video.poster = 'film/poster-' + lang + '.jpg'
    video.src = 'film/deplay-film-' + lang + '.mp4'
    if (at > 0) {
      video.addEventListener('loadedmetadata', function restore() {
        video.removeEventListener('loadedmetadata', restore)
        video.currentTime = at
        if (playing) video.play().catch(function () {})
      })
    }
    video.load()
  }
  function apply(lang) {
    var dict = window.DEPLAY_I18N[lang] || window.DEPLAY_I18N.en
    document.documentElement.lang = lang
    var title = dict[document.body.getAttribute('data-title-key') || 'meta.title']
    if (title) document.title = title
    var desc = document.querySelector('meta[name="description"]')
    if (desc && dict['meta.desc']) desc.setAttribute('content', dict['meta.desc'])
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n')
      if (dict[key] != null) el.innerHTML = dict[key]
    })
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.lang === lang)
    })
    var flag = document.getElementById('langFlag')
    if (flag) flag.textContent = FLAGS[lang] || FLAGS.en
    swapFilm(lang)
  }
  function setLang(lang) {
    try { localStorage.setItem(KEY, lang) } catch (e) {}
    apply(lang)
  }
  function closeMenu() {
    var s = document.getElementById('langSwitch')
    if (!s) return
    s.classList.remove('open')
    var t = document.getElementById('langToggle')
    if (t) t.setAttribute('aria-expanded', 'false')
  }

  // Thème : sombre par défaut, clair au clic ; le choix est mémorisé (script d'amorçage dans le <head>)
  function currentTheme() { return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark' }
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t)
    try { localStorage.setItem('deplay-theme', t) } catch (e) {}
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#themeBtn')) { setTheme(currentTheme() === 'light' ? 'dark' : 'light'); return }
    var toggle = e.target.closest && e.target.closest('#langToggle')
    var option = e.target.closest && e.target.closest('.lang-btn')
    var switchEl = document.getElementById('langSwitch')

    if (toggle) {
      var open = switchEl.classList.toggle('open')
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false')
      return
    }
    if (option) {
      setLang(option.dataset.lang)
      closeMenu()
      return
    }
    // clic ailleurs sur la page : referme le menu s'il est ouvert
    if (!switchEl || !switchEl.contains(e.target)) closeMenu()
  })
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu()
  })

  // En local (npm run dev), la plateforme est servie par la même application : liens relatifs
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    document.querySelectorAll('a[data-app]').forEach(function (a) { a.setAttribute('href', a.getAttribute('data-app')) })
  }

  apply(getLang())
})()
