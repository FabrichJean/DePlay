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
    'nav.android': 'Android',
    'nav.cta': 'Open Deplay',

    'hero.title': 'Ship your <span class="chip ic-globe">sites</span> and <span class="chip ic-term">APIs</span> without DevOps.',
    'hero.lede': 'Deplay publishes your sites and APIs with a public address in seconds, and adds a shell and file storage next to them. No server to manage.',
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
    'film.title': 'Under three minutes to see the whole idea.',
    'film.text': 'The thesis, the flow, the console, the command line, the shell, the buckets, your own domain, deploy on push and monitoring, in one film.',
    'film.note': 'The interface and terminal shown are simplified illustrations.',
    'why.card': 'How Deplay keeps it simple',
    'why.l1': 'Import a GitHub repository or upload a folder.',
    'why.l2': 'Every build runs in an isolated container.',
    'why.l3': 'Environment variables, encrypted per project.',
    'why.l4': 'Build logs, runtime logs and usage, live.',
    'why.l5': 'A shell in your browser, and buckets to store and share files.',

    'ws.sh.tag': 'Shell',
    'ws.sh.title': 'A terminal, right in your browser.',
    'ws.sh.text': 'Open a shell in an isolated container, on a workspace kept between sessions. Install packages, run builds, use git, and put a server online with a public link.',
    'ws.sh.l1': 'Several tabs in the same container: a server started in one is visible from the others.',
    'ws.sh.l2': 'Background processes with dpl start, kept running when you close a tab.',
    'ws.sh.l3': 'Public links with the name you choose, a duration, and a check before they are created.',
    'ws.sh.l4': 'git push on request, and Deploy a folder to turn what you built into a web service.',
    'ws.sh.l5': 'From your own terminal too: deplay shell and deplay share.',
    'ws.sh.cta': 'Read the shell guide →',
    'ws.bk.tag': 'Buckets',
    'ws.bk.title': 'File storage with a file manager.',
    'ws.bk.text': 'Keep files next to your projects: upload them, organise them in folders, preview them, download them as a zip and share a file with a link.',
    'ws.bk.l1': 'Upload files, whole folders or drag and drop, up to 100 MB per file.',
    'ws.bk.l2': 'Preview images, PDF, audio, video and text without downloading.',
    'ws.bk.l3': 'Rename, move, copy and search; download a folder as a zip.',
    'ws.bk.l4': 'Public links with an expiry date, revocable at any time.',
    'ws.bk.l5': 'Counted in your 700 MB of storage. Nothing stored in a bucket is ever executed.',
    'ws.bk.cta': 'Read the buckets guide →',

    'cli.tag': 'Command line',
    'cli.title': 'Deploy straight from your terminal.',
    'cli.lede': 'Create a token in Settings, log in once, then ship any local folder with a single command. Builds are streamed live and your address is printed at the end. A token with shell access can also open a terminal on a project and share a running server.',
    'cli.docs': 'Read the CLI guide →',
    'apk.tag': 'Android app',
    'apk.title': 'Deplay in your pocket.',
    'apk.lede': 'Follow your sites and services, read build logs live and redeploy from your phone. The app connects with a token you create in Settings, and is signed so Android can verify it.',
    'apk.btn': 'Download for Android',
    'apk.busy': 'Preparing your link…',
    'apk.note.how': 'Your link is created for this browser session and expires in {min} min.',
    'apk.note.started': 'Download started. This link works in this browser for {min} more minutes.',
    'apk.note.signin': 'Sign in to Deplay to download the app.',
    'apk.signin': 'Sign in',
    'apk.note.error': 'The download could not start. Try again in a moment.',
    'apk.card.name': 'Deplay for Android',
    'apk.card.version': 'Version',
    'apk.card.size': 'Size',
    'apk.card.req': 'Requires',
    'apk.card.req.v': 'Android 8.0 or later',
    'apk.card.sha': 'SHA-256',
    'apk.step.1': 'Download the file, then open it. Android asks once to allow installs from your browser.',
    'apk.step.2': 'Create a token in Settings → CLI tokens on the platform.',
    'apk.step.3': 'Paste it in the app: your projects appear.',
    'apk.badge.signed': 'Signed app',
    'apk.badge.signed.d': 'SHA-256 published',
    'apk.badge.theme': 'Light &amp; dark',
    'apk.badge.lang': 'English &amp; French',
    'apk.pt.manage': 'Create and manage projects',
    'apk.pt.logs': 'Live build logs',
    'apk.pt.admin': 'Admin tools',
    'apk.pt.update': 'Updates in the app',
    'apk.alt.home': 'Deplay for Android: home screen with uptime, visits and builds',
    'apk.alt.projects': 'Deplay for Android: the list of your projects',
    'apk.alt.admin': 'Deplay for Android: the admin center',
    'apk.s.greet': 'Good evening', 'apk.s.count': '12 projects on Deplay', 'apk.s.ok': 'All systems operational',
    'apk.s.up': 'Uptime', 'apk.s.lat': 'Latency', 'apk.s.sites': 'Sites up', 'apk.s.visits': 'Visits', 'apk.s.builds': 'Builds',
    'apk.s.t.home': 'Home', 'apk.s.t.proj': 'Projects', 'apk.s.t.dep': 'Deploys', 'apk.s.t.acc': 'Account',
    'apk.s.projects': 'Projects', 'apk.s.ws': '5 in your workspace', 'apk.s.search': 'Search projects', 'apk.s.all': 'All',
    'apk.s.sitesc': 'Websites', 'apk.s.svc': 'Services', 'apk.s.live': 'Live', 'apk.s.building': 'Building', 'apk.s.attn': 'Attention',
    'apk.s.admin': 'Admin center', 'apk.s.admin.d': 'The whole platform', 'apk.s.accounts': 'Accounts', 'apk.s.deploys24': 'Deploys 24h',
    'apk.s.storage': 'Storage', 'apk.s.recent': 'Recent activity', 'apk.s.last14': 'Last 14 days', 'apk.s.worker': 'Build worker', 'apk.s.shells': 'Shell server', 'apk.s.sec': 'Sentinel', 'apk.s.visits.l': 'visits',
    'cli.t.login': '✔ Logged in',
    'cli.t.pack': '› Packing 12 files',
    'cli.t.up': '› Uploading',
    'cli.t.build': '› Following the build…',
    'cli.t.live': '✔ Live at https://&lt;name&gt;.fabrich.site',

    'lim.tag': 'Account limits',
    'lim.title': 'Real limits, no surprises.',
    'lim.lede': 'What each account gets today, read from the platform’s configuration.',
    'lim.storage': 'Storage',
    'lim.storage.d': 'shared between sites, web services and buckets',
    'lim.mem': 'Memory',
    'lim.mem.d': 'per web service, in its own container',
    'lim.cpu.d': 'per web service',
    'lim.builds': 'Builds',
    'lim.builds.u': 'at once',
    'lim.builds.d': 'across the server, 1 per account',
    'lim.buckets': 'Buckets',
    'lim.buckets.u': 'per account',
    'lim.buckets.d': 'up to 100 MB per file',
    'lim.shells': 'Shells',
    'lim.shells.u': 'per account',
    'lim.shells.d': '1 open at a time · 1 GB · 1 vCPU',
    'lim.build': '<b>Each build:</b> 2 GB of memory · 2 vCPU',
    'lim.rt': 'Exact images and commands →',
    'limits.active': 'active',
    'limits.soon': 'soon',
    'limits.docker.sub': 'your own Dockerfile',

    'cta.title': 'Ready to publish your first project?',
    'cta.lede': 'Connect a repository or upload your files — your public address is ready in seconds.',
    'cta.button': 'Start free',


    'docs.nav.cli': 'Command line',
    'docs.nav.shell': 'Shell',
    'docs.nav.buckets': 'Buckets',
    'docs.cli.title': 'Command line (CLI)',
    'docs.cli.lede': 'Deploy a local folder without opening the dashboard. Requires Node.js 18.17 or later. Deploys websites; with a token that allows it, it also opens shells and shares servers.',
    'docs.cli.s1.title': 'Create a token',
    'docs.cli.s1.desc': 'In Settings → CLI tokens, name the token and create it. Copy it right away: it is shown only once.',
    'docs.cli.s2.title': 'Log in',
    'docs.cli.s3.title': 'Deploy a folder',
    'docs.cli.first': 'On the first deploy the CLI detects the framework, asks for a project name and links the folder through <code>.deplay/project.json</code>. Next runs re-upload the files and rebuild the same project.',
    'docs.cli.cmds': 'Useful commands: <code>deplay whoami</code>, <code>deplay logout</code>, <code>deplay deploy ./dist --preset static</code> (already-built site), <code>--name</code>, <code>--yes</code>, <code>--no-wait</code>, <code>--new</code>. Install once with <code>npm install -g deplay-cli</code> to use the short <code>deplay</code> command.',
    'docs.cli.ignore': 'Never sent: <code>node_modules</code>, <code>.git</code>, <code>.env</code> files and build folders. Add more exclusions in a <code>.deplayignore</code> file (same syntax as <code>.gitignore</code>). Environment variables are set in the project page, not read from your <code>.env</code>. Limits: 200 MB and 5,000 files per upload.',
    'docs.cli.ci': 'In CI, set <code>DEPLAY_TOKEN</code> and run <code>npx deplay-cli deploy --yes</code>; commit <code>.deplay/project.json</code> so that CI updates the same project.',
    'docs.cli.shell': '<strong style="color:var(--text)">Shell from your terminal.</strong> Create a token with “Allow this token to open project shells”, then <code>deplay shell my-project</code> opens a terminal on the project’s workspace. Press <code>Ctrl+]</code> (or type <code>~c</code> at the start of a line) for a <code>deplay&gt;</code> prompt: <code>share 3000 name=my-demo</code>, <code>links</code>, <code>stop all</code>. From another terminal: <code>deplay share my-project 3000 --name my-demo --ttl 60</code>, <code>--list</code>, <code>--stop all</code>. A CLI token never gets your GitHub token or the project’s variables inside the shell.',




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
    'footer.terms': 'Terms',
    'footer.privacy': 'Privacy',
    'footer.aup': 'Acceptable use',
    'legal.terms.title': 'Terms of Service — Deplay',
    'legal.nav.terms': 'Terms of Service',
    'legal.privacy.title': 'Privacy Policy — Deplay',
    'legal.nav.privacy': 'Privacy Policy',
    'legal.acceptable-use.title': 'Acceptable Use & Abuse Reporting — Deplay',
    'legal.nav.acceptable-use': 'Acceptable Use & Abuse Reporting',
    'footer.home': 'Home',
    'docs.meta.title': 'Documentation — Deplay',

    'docs.title': 'Documentation',
    'docs.lede': 'How Deplay builds, publishes and monitors your sites and APIs.',
    'docs.nav.overview': 'Overview',
    'docs.nav.deploy': 'Deployment',
    'docs.nav.services': 'Web services',
    'docs.nav.env': "Environment variables",
    'docs.nav.faq': 'FAQ',
    'docs.shell.title': 'Shell',
    'docs.shell.lede': 'Chaque projet peut ouvrir un terminal dans un conteneur isolé, sur un dossier de travail conservé d’une session à l’autre. Ouvrez-le depuis le menu du projet, ou créez un projet de type Shell pour un espace de travail indépendant.',
    'docs.shell.how': 'Les fichiers de votre projet sont copiés dans <code>/work</code> la première fois (un projet Git est cloné). Les fichiers, les paquets installés et l’historique git restent d’une session à l’autre ; votre dossier personnel <code>~</code> est commun à vos shells. Une session est un conteneur avec 1 Go de mémoire, 1 vCPU, un système en lecture seule et aucun port entrant. Elle se ferme après 15 minutes sans frappe ou 2 heures, et le dossier de travail plus le dossier personnel sont plafonnés à 2 Go.',
    'docs.shell.tabs': 'Ouvrez plusieurs onglets : ils partagent le conteneur, donc un serveur lancé dans l’un est visible depuis les autres. <code>dpl start -n web npm start</code> lance une commande en arrière-plan (elle continue quand vous fermez l’onglet, jusqu’à la fin de la session) ; <code>dpl ps</code>, <code>dpl logs web -f</code>, <code>dpl stop web</code> et <code>dpl restart web</code> la gèrent.',
    'docs.shell.git': 'Pour un projet Git, cochez « Allow git push » pour rendre votre jeton GitHub disponible dans les onglets que vous ouvrez ensuite, puis faites vos commit et push comme d’habitude. Les variables d’environnement du projet ne sont chargées que si vous le demandez, car tout ce que vous lancez dans le shell peut les lire.',
    'docs.shell.deploy': 'Déployer depuis le shell : <strong style="color:var(--text)">Deploy</strong> redéploie ce que vous avez poussé (projet Git) ou copie le dossier de travail dans le projet puis le déploie (projet uploadé) ; <strong style="color:var(--text)">Deploy a folder</strong> transforme un dossier du workspace, par exemple un serveur que vous y avez lancé, en nouveau web service ; <strong style="color:var(--text)">Pull from project</strong> ramène les fichiers du projet dans le dossier de travail.',
    'docs.links.title': 'Liens publics',
    'docs.links.lede': 'Mettez un serveur lancé dans le shell en ligne à une adresse https temporaire. Choisissez un port (3000, 3001, 4000, 4200, 4321, 5000, 5173, 8000, 8080 ou 8888 ; votre serveur doit écouter sur <code>0.0.0.0</code>), un nom (<code>my-demo</code> donne <code>https://my-demo.fabrich.site</code>, ou laissez vide pour un nom aléatoire), une durée (de 15 minutes à 2 heures, ou jusqu’à la fermeture du shell) et si les visiteurs voient d’abord une page d’avertissement.',
    'docs.links.check': 'Avant de créer le lien, Deplay vérifie que le nom est valide, libre et non réservé, et que votre serveur répond sur le port. Une session a 3 liens au plus, et ils s’arrêtent à la fermeture du shell.',
    'docs.buckets.title': 'Buckets',
    'docs.buckets.lede': 'Un bucket stocke des fichiers et vient avec un explorateur : envoi de fichiers, de dossiers entiers ou par glisser-déposer (jusqu’à 100 Mo par fichier, 20 000 fichiers par bucket), recherche, tri, renommer, déplacer, copier, supprimer, aperçu des images, PDF, audio, vidéo et textes, et téléchargement de plusieurs éléments ou d’un dossier en zip.',
    'docs.buckets.share': 'Partagez un fichier par lien public (<code>…/s/&lt;jeton&gt;</code>) valable de 1 heure à 30 jours, ou sans expiration, et révoquez-le à tout moment. Le texte et le HTML sont affichés en texte brut et le SVG dans un bac à sable : rien de ce qui est stocké dans un bucket n’est jamais exécuté. Un bucket compte dans vos 700 Mo de stockage ; 3 buckets par compte.',
    'docs.shell.title': 'Shell',
    'docs.shell.lede': 'Every project can open a terminal in an isolated container, on a workspace that is kept between sessions. Open it from the project menu, or create a project of type Shell for a free-standing workspace.',
    'docs.shell.how': 'Your project’s files are copied into <code>/work</code> the first time (a Git project is cloned). Files, installed packages and git history stay between sessions; your home folder <code>~</code> is shared by your shells. A session is a container with 1 GB of memory, 1 vCPU, a read-only system and no inbound port. It closes after 15 minutes without typing or 2 hours, and workspace plus home are capped at 2 GB.',
    'docs.shell.tabs': 'Open several tabs: they share the container, so a server started in one is visible from the others. <code>dpl start -n web npm start</code> runs a command in the background (it keeps running when you close the tab, until the session ends); <code>dpl ps</code>, <code>dpl logs web -f</code>, <code>dpl stop web</code> and <code>dpl restart web</code> manage it.',
    'docs.shell.git': 'For a Git project, tick “Allow git push” to make your GitHub token available in the tabs you open, then commit and push as usual. The project’s environment variables are loaded only if you ask for it, because anything you run in the shell can read them.',
    'docs.shell.deploy': 'Deploy from the shell: <strong style="color:var(--text)">Deploy</strong> redeploys what you pushed (Git project) or copies the workspace into the project and deploys it (uploaded project); <strong style="color:var(--text)">Deploy a folder</strong> turns a folder of the workspace, for example a server you ran there, into a new web service; <strong style="color:var(--text)">Pull from project</strong> brings the project’s files back into the workspace.',
    'docs.links.title': 'Public links',
    'docs.links.lede': 'Put a server started in the shell online at a temporary https address. Pick a port (3000, 3001, 4000, 4200, 4321, 5000, 5173, 8000, 8080 or 8888; your server must listen on <code>0.0.0.0</code>), choose a name (<code>my-demo</code> gives <code>https://my-demo.fabrich.site</code>, or leave it empty for a random one), a duration (15 minutes to 2 hours, or until the shell closes) and whether visitors first see a warning page.',
    'docs.links.check': 'Before creating the link, Deplay checks that the name is valid, free and not reserved, and that your server answers on the port. A session has at most 3 links, and they stop when the shell closes.',
    'docs.buckets.title': 'Buckets',
    'docs.buckets.lede': 'A bucket stores files and comes with a file manager: upload files, whole folders or drag and drop (up to 100 MB per file, 20,000 files per bucket), search, sort, rename, move, copy, delete, preview images, PDF, audio, video and text, and download several items or a folder as a zip.',
    'docs.buckets.share': 'Share a file with a public link (<code>…/s/&lt;token&gt;</code>) valid for 1 hour to 30 days, or without expiry, and revoke it at any time. Text and HTML are shown as plain text and SVG in a sandbox: nothing stored in a bucket is ever executed. A bucket counts in your 700 MB of storage; 3 buckets per account.',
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
    'docs.nav.more': 'Going further',
    'docs.more.title': 'Going further',
    'docs.more.lede': 'Tools on every project page, below the deployment details.',
    'docs.auto.title': 'Automatic deployment',
    'docs.auto.body': 'Off by default. Turn it on in the project’s <strong style="color:var(--text)">Auto-deploy</strong> tab (projects imported from GitHub): Deplay gives you a payload URL and a secret, which you add once as a webhook in your repository (content type <code>application/json</code>, “Just the push event”). Each push to the project’s branch then starts a deployment. Every delivery is verified with the secret, and the latest ones are listed in the tab.',
    'docs.rollback.title': 'Rollback',
    'docs.rollback.body': 'The <strong style="color:var(--text)">Versions</strong> tab lists the deployments of a project. Click <em>Roll back</em> on an earlier one to put it back online without rebuilding. Deplay keeps the last 3 previous versions of a site and the last previous version of a web service; older ones cannot be restored.',
    'docs.notif.title': 'Notifications',
    'docs.notif.body': 'In Settings → Notifications, choose what you want to hear about (a deployment fails or succeeds, a site goes down or comes back, a scheduled task fails) and where: by e-mail, or to a Slack, Discord or generic webhook. Deplay checks every live site and service once a minute and counts it as down after 3 failures in a row. The Uptime tab shows availability over the last 24 hours.',
    'docs.cron.title': 'Scheduled tasks',
    'docs.cron.body': 'A web service can have up to 5 scheduled tasks (cron, UTC). A task calls a path of your service from the server itself, with the header <code>x-deplay-cron-secret</code>; compare it to the <code>DEPLAY_CRON_SECRET</code> environment variable. “Run now” and the last 30 runs are in the <strong style="color:var(--text)">Scheduled tasks</strong> tab.',
    'docs.domain.title': 'Custom domains',
    'docs.domain.body': 'In the <strong style="color:var(--text)">Domains</strong> tab, add your domain, create the TXT record shown (it proves you own it) and point the domain to Deplay (an A record, or a CNAME for a subdomain). Deplay then obtains a free HTTPS certificate and renews it by itself. If your DNS provider proxies traffic, turn that off until the certificate is issued.',
    'docs.faq.title': 'FAQ',
    'docs.faq.item1': '<strong style="color:var(--text)">Does my private repository work?</strong><br>Yes, Deplay connects to your GitHub account and clones the repository during the build.',
    'docs.faq.item2': '<strong style="color:var(--text)">What happens when I delete a project?</strong><br>The web service’s container is stopped and its public route removed within a minute.',
    'docs.faq.item3': '<strong style="color:var(--text)">Is storage shared?</strong><br>Yes: 700 MB in total per account, across all sites, web services and buckets combined.',
  },
  fr: {
    'meta.title': 'Deplay — Déployer sans DevOps',
    'meta.desc': 'Deplay publie vos sites et vos API depuis GitHub, avec une adresse publique en quelques secondes. Aucun serveur à gérer.',
    'nav.runtimes': 'Runtimes',
    'nav.docs': 'Docs',
    'nav.cli': 'Ligne de commande',
    'nav.android': 'Android',
    'nav.cta': 'Ouvrir Deplay',

    'hero.title': 'Publiez vos <span class="chip ic-globe">sites</span> et vos <span class="chip ic-term">API</span> sans DevOps.',
    'hero.lede': 'Deplay publie vos sites et vos API avec une adresse publique en quelques secondes, et ajoute un shell et du stockage de fichiers à côté. Aucun serveur à gérer.',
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
    'film.title': 'Moins de trois minutes pour voir toute l’idée.',
    'film.text': 'La thèse, le flux, la console, la ligne de commande, le shell, les buckets, votre domaine, le déploiement par push et la surveillance, en un seul film.',
    'film.note': 'L’interface et le terminal montrés sont des illustrations simplifiées.',
    'why.card': 'Comment Deplay simplifie tout',
    'why.l1': 'Importez un dépôt GitHub ou déposez un dossier.',
    'why.l2': 'Chaque build tourne dans un conteneur isolé.',
    'why.l3': 'Variables d’environnement, chiffrées par projet.',
    'why.l4': 'Logs de build, logs d’exécution et usage, en direct.',
    'why.l5': 'Un shell dans votre navigateur, et des buckets pour stocker et partager des fichiers.',

    'ws.sh.tag': 'Shell',
    'ws.sh.title': 'Un terminal, directement dans votre navigateur.',
    'ws.sh.text': 'Ouvrez un shell dans un conteneur isolé, sur un dossier de travail conservé d’une session à l’autre. Installez des paquets, lancez des builds, utilisez git, et mettez un serveur en ligne avec un lien public.',
    'ws.sh.l1': 'Plusieurs onglets dans le même conteneur : un serveur lancé dans l’un est visible depuis les autres.',
    'ws.sh.l2': 'Des processus en arrière-plan avec dpl start, qui continuent quand vous fermez un onglet.',
    'ws.sh.l3': 'Des liens publics au nom de votre choix, avec une durée et une vérification avant création.',
    'ws.sh.l4': 'git push sur demande, et Deploy a folder pour transformer ce que vous avez construit en web service.',
    'ws.sh.l5': 'Aussi depuis votre propre terminal : deplay shell et deplay share.',
    'ws.sh.cta': 'Lire le guide du shell →',
    'ws.bk.tag': 'Buckets',
    'ws.bk.title': 'Du stockage de fichiers avec un explorateur.',
    'ws.bk.text': 'Gardez des fichiers à côté de vos projets : envoyez-les, rangez-les dans des dossiers, prévisualisez-les, téléchargez-les en zip et partagez un fichier par lien.',
    'ws.bk.l1': 'Envoi de fichiers, de dossiers entiers ou par glisser-déposer, jusqu’à 100 Mo par fichier.',
    'ws.bk.l2': 'Aperçu des images, PDF, audio, vidéo et textes sans téléchargement.',
    'ws.bk.l3': 'Renommer, déplacer, copier et rechercher ; télécharger un dossier en zip.',
    'ws.bk.l4': 'Des liens publics avec une date d’expiration, révocables à tout moment.',
    'ws.bk.l5': 'Comptés dans vos 700 Mo de stockage. Rien de ce qui est stocké dans un bucket n’est jamais exécuté.',
    'ws.bk.cta': 'Lire le guide des buckets →',

    'cli.tag': 'Ligne de commande',
    'cli.title': 'Déployez directement depuis votre terminal.',
    'cli.lede': 'Créez un jeton dans les paramètres, connectez-vous une fois, puis publiez n’importe quel dossier local en une commande. Le build s’affiche en direct et votre adresse est donnée à la fin. Un jeton avec accès au shell peut aussi ouvrir un terminal sur un projet et partager un serveur qui tourne.',
    'cli.docs': 'Lire le guide de la CLI →',
    'apk.tag': 'Application Android',
    'apk.title': 'Deplay dans votre poche.',
    'apk.lede': 'Suivez vos sites et services, lisez les journaux de build en direct et redéployez depuis votre téléphone. L’application se connecte avec un jeton créé dans les paramètres, et elle est signée pour qu’Android puisse la vérifier.',
    'apk.btn': 'Télécharger pour Android',
    'apk.busy': 'Préparation de votre lien…',
    'apk.note.how': 'Votre lien est créé pour cette session de navigateur et expire dans {min} min.',
    'apk.note.started': 'Téléchargement lancé. Ce lien fonctionne dans ce navigateur pendant {min} min encore.',
    'apk.note.signin': 'Connectez-vous à Deplay pour télécharger l’application.',
    'apk.signin': 'Se connecter',
    'apk.note.error': 'Le téléchargement n’a pas pu démarrer. Réessayez dans un instant.',
    'apk.card.name': 'Deplay pour Android',
    'apk.card.version': 'Version',
    'apk.card.size': 'Taille',
    'apk.card.req': 'Nécessite',
    'apk.card.req.v': 'Android 8.0 ou plus récent',
    'apk.card.sha': 'SHA-256',
    'apk.step.1': 'Téléchargez le fichier puis ouvrez-le. Android demande une fois d’autoriser les installations depuis votre navigateur.',
    'apk.step.2': 'Créez un jeton dans Paramètres → CLI tokens sur la plateforme.',
    'apk.step.3': 'Collez-le dans l’application : vos projets apparaissent.',
    'apk.badge.signed': 'Application signée',
    'apk.badge.signed.d': 'SHA-256 publié',
    'apk.badge.theme': 'Clair &amp; sombre',
    'apk.badge.lang': 'Français &amp; anglais',
    'apk.pt.manage': 'Créer et gérer vos projets',
    'apk.pt.logs': 'Journaux de build en direct',
    'apk.pt.admin': 'Outils d’administration',
    'apk.pt.update': 'Mises à jour dans l’application',
    'apk.alt.home': 'Deplay pour Android : écran d’accueil avec disponibilité, visites et builds',
    'apk.alt.projects': 'Deplay pour Android : la liste de vos projets',
    'apk.alt.admin': 'Deplay pour Android : le centre d’administration',
    'apk.s.greet': 'Bonsoir', 'apk.s.count': '12 projets sur Deplay', 'apk.s.ok': 'Tous les systèmes fonctionnent',
    'apk.s.up': 'Disponibilité', 'apk.s.lat': 'Latence', 'apk.s.sites': 'Sites en ligne', 'apk.s.visits': 'Visites', 'apk.s.builds': 'Builds',
    'apk.s.t.home': 'Accueil', 'apk.s.t.proj': 'Projets', 'apk.s.t.dep': 'Déploiements', 'apk.s.t.acc': 'Compte',
    'apk.s.projects': 'Projets', 'apk.s.ws': '5 dans votre espace', 'apk.s.search': 'Rechercher des projets', 'apk.s.all': 'Tous',
    'apk.s.sitesc': 'Sites web', 'apk.s.svc': 'Services', 'apk.s.live': 'En ligne', 'apk.s.building': 'En construction', 'apk.s.attn': 'Attention',
    'apk.s.admin': 'Centre d’administration', 'apk.s.admin.d': 'Toute la plateforme', 'apk.s.accounts': 'Comptes', 'apk.s.deploys24': 'Déploiements 24 h',
    'apk.s.storage': 'Stockage', 'apk.s.recent': 'Activité récente', 'apk.s.last14': '14 derniers jours', 'apk.s.worker': 'Worker de build', 'apk.s.shells': 'Serveur de shells', 'apk.s.sec': 'Sentinelle', 'apk.s.visits.l': 'visites',
    'cli.t.login': '✔ Connecté',
    'cli.t.pack': '› Préparation de 12 fichiers',
    'cli.t.up': '› Envoi',
    'cli.t.build': '› Suivi du build…',
    'cli.t.live': '✔ En ligne sur https://&lt;nom&gt;.fabrich.site',

    'lim.tag': 'Limites du compte',
    'lim.title': 'Des limites réelles, sans surprise.',
    'lim.lede': 'Ce que reçoit chaque compte aujourd’hui, lu dans la configuration de la plateforme.',
    'lim.storage': 'Stockage',
    'lim.storage.d': 'partagé entre sites, web services et buckets',
    'lim.mem': 'Mémoire',
    'lim.mem.d': 'par web service, dans son propre conteneur',
    'lim.cpu.d': 'par web service',
    'lim.builds': 'Builds',
    'lim.builds.u': 'en même temps',
    'lim.builds.d': 'sur le serveur, 1 par compte',
    'lim.buckets': 'Buckets',
    'lim.buckets.u': 'par compte',
    'lim.buckets.d': 'jusqu’à 100 Mo par fichier',
    'lim.shells': 'Shells',
    'lim.shells.u': 'par compte',
    'lim.shells.d': '1 ouvert à la fois · 1 Go · 1 vCPU',
    'lim.build': '<b>Chaque build :</b> 2 Go de mémoire · 2 vCPU',
    'lim.rt': 'Images et commandes exactes →',
    'limits.active': 'actif',
    'limits.soon': 'bientôt',
    'limits.docker.sub': 'votre propre Dockerfile',

    'cta.title': 'Prêt à publier votre premier projet ?',
    'cta.lede': 'Connectez un dépôt ou déposez vos fichiers — votre adresse publique est prête en quelques secondes.',
    'cta.button': 'Commencer gratuitement',


    'docs.nav.cli': 'Ligne de commande',
    'docs.nav.shell': 'Shell',
    'docs.nav.buckets': 'Buckets',
    'docs.cli.title': 'Ligne de commande (CLI)',
    'docs.cli.lede': 'Déployez un dossier local sans ouvrir le tableau de bord. Nécessite Node.js 18.17 ou plus. Elle déploie des sites ; avec un jeton qui l’autorise, elle ouvre aussi des shells et partage des serveurs.',
    'docs.cli.s1.title': 'Créer un jeton',
    'docs.cli.s1.desc': 'Dans Paramètres → CLI tokens, nommez le jeton et créez-le. Copiez-le tout de suite : il n’est affiché qu’une fois.',
    'docs.cli.s2.title': 'Se connecter',
    'docs.cli.s3.title': 'Déployer un dossier',
    'docs.cli.first': 'Au premier déploiement, la CLI détecte le framework, demande un nom de projet et lie le dossier via <code>.deplay/project.json</code>. Les envois suivants renvoient les fichiers et reconstruisent le même projet.',
    'docs.cli.cmds': 'Commandes utiles : <code>deplay whoami</code>, <code>deplay logout</code>, <code>deplay deploy ./dist --preset static</code> (site déjà construit), <code>--name</code>, <code>--yes</code>, <code>--no-wait</code>, <code>--new</code>. Installez-la une fois avec <code>npm install -g deplay-cli</code> pour utiliser la commande courte <code>deplay</code>.',
    'docs.cli.ignore': 'Jamais envoyés : <code>node_modules</code>, <code>.git</code>, les fichiers <code>.env</code> et les dossiers de build. Ajoutez des exclusions dans un fichier <code>.deplayignore</code> (même syntaxe que <code>.gitignore</code>). Les variables d’environnement se règlent dans la page du projet, pas depuis votre <code>.env</code>. Limites : 200 Mo et 5 000 fichiers par envoi.',
    'docs.cli.shell': '<strong style="color:var(--text)">Shell depuis votre terminal.</strong> Créez un jeton avec « Allow this token to open project shells », puis <code>deplay shell mon-projet</code> ouvre un terminal sur le dossier de travail du projet. Appuyez sur <code>Ctrl+]</code> (ou tapez <code>~c</code> en début de ligne) pour une invite <code>deplay&gt;</code> : <code>share 3000 name=my-demo</code>, <code>links</code>, <code>stop all</code>. Depuis un autre terminal : <code>deplay share mon-projet 3000 --name my-demo --ttl 60</code>, <code>--list</code>, <code>--stop all</code>. Un jeton CLI n’obtient jamais votre jeton GitHub ni les variables du projet dans le shell.',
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
    'footer.terms': 'Conditions',
    'footer.privacy': 'Confidentialité',
    'footer.aup': 'Usage acceptable',
    'legal.terms.title': 'Conditions d’utilisation — Deplay',
    'legal.nav.terms': 'Conditions d’utilisation',
    'legal.privacy.title': 'Politique de confidentialité — Deplay',
    'legal.nav.privacy': 'Politique de confidentialité',
    'legal.acceptable-use.title': 'Usage acceptable et signalement d’abus — Deplay',
    'legal.nav.acceptable-use': 'Usage acceptable et signalement d’abus',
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
    'docs.nav.more': 'Aller plus loin',
    'docs.more.title': 'Aller plus loin',
    'docs.more.lede': 'Des outils sur chaque page de projet, sous le détail du déploiement.',
    'docs.auto.title': 'Déploiement automatique',
    'docs.auto.body': 'Désactivé par défaut. Activez-le dans l’onglet <strong style="color:var(--text)">Auto-deploy</strong> du projet (projets importés depuis GitHub) : Deplay vous donne une adresse et un secret, que vous ajoutez une fois comme webhook dans votre dépôt (type de contenu <code>application/json</code>, « Just the push event »). Chaque push sur la branche du projet lance alors un déploiement. Chaque livraison est vérifiée avec le secret, et les dernières sont listées dans l’onglet.',
    'docs.rollback.title': 'Retour arrière',
    'docs.rollback.body': 'L’onglet <strong style="color:var(--text)">Versions</strong> liste les déploiements d’un projet. Cliquez sur <em>Roll back</em> sur une version antérieure pour la remettre en ligne sans reconstruire. Deplay garde les 3 dernières versions précédentes d’un site et la dernière version précédente d’un service web ; les plus anciennes ne peuvent plus être restaurées.',
    'docs.notif.title': 'Notifications',
    'docs.notif.body': 'Dans Réglages → Notifications, choisissez ce que vous voulez savoir (un déploiement échoue ou réussit, un site tombe ou revient, une tâche planifiée échoue) et où : par e-mail, ou vers un webhook Slack, Discord ou générique. Deplay vérifie chaque site et service en ligne une fois par minute et le considère en panne après 3 échecs de suite. L’onglet Uptime montre la disponibilité sur les dernières 24 heures.',
    'docs.cron.title': 'Tâches planifiées',
    'docs.cron.body': 'Un service web peut avoir jusqu’à 5 tâches planifiées (cron, UTC). Une tâche appelle un chemin de votre service depuis le serveur lui-même, avec l’en-tête <code>x-deplay-cron-secret</code> ; comparez-le à la variable d’environnement <code>DEPLAY_CRON_SECRET</code>. « Run now » et les 30 dernières exécutions sont dans l’onglet <strong style="color:var(--text)">Scheduled tasks</strong>.',
    'docs.domain.title': 'Domaines personnalisés',
    'docs.domain.body': 'Dans l’onglet <strong style="color:var(--text)">Domains</strong>, ajoutez votre domaine, créez l’enregistrement TXT indiqué (il prouve que vous le possédez) et faites pointer le domaine vers Deplay (un enregistrement A, ou un CNAME pour un sous-domaine). Deplay obtient ensuite un certificat HTTPS gratuit et le renouvelle seul. Si votre fournisseur DNS fait passer le trafic par son proxy, désactivez-le le temps de l’émission du certificat.',
    'docs.faq.title': 'FAQ',
    'docs.faq.item1': '<strong style="color:var(--text)">Mon dépôt privé fonctionne-t-il ?</strong><br>Oui, Deplay se connecte à votre compte GitHub et clone le dépôt lors du build.',
    'docs.faq.item2': '<strong style="color:var(--text)">Que se passe-t-il si je supprime un projet ?</strong><br>Le conteneur du web service est arrêté et sa route publique retirée dans la minute.',
    'docs.faq.item3': '<strong style="color:var(--text)">Le stockage est-il partagé ?</strong><br>Oui : 700 Mo au total par compte, pour tous les sites, web services et buckets réunis.',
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
    document.querySelectorAll('[data-i18n-alt]').forEach(function (el) {
      var key = el.getAttribute('data-i18n-alt')
      if (dict[key] != null) el.setAttribute(el.tagName === 'IMG' ? 'alt' : 'aria-label', dict[key])
    })
    // Pages légales : un bloc de texte par langue
    document.querySelectorAll('[data-lang-only]').forEach(function (el) {
      el.hidden = el.getAttribute('data-lang-only') !== lang
    })
    document.querySelectorAll('.lang-btn').forEach(function (b) {
      b.classList.toggle('is-active', b.dataset.lang === lang)
    })
    var flag = document.getElementById('langFlag')
    if (flag) flag.textContent = FLAGS[lang] || FLAGS.en
    swapFilm(lang)
    document.dispatchEvent(new CustomEvent('deplay:lang', { detail: lang }))
  }
  window.DEPLAY_T = function (key) {
    var dict = window.DEPLAY_I18N[document.documentElement.lang] || window.DEPLAY_I18N.en
    return dict[key] != null ? dict[key] : window.DEPLAY_I18N.en[key] || ''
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
