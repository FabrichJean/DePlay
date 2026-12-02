<div align="center">

<img src="docs/readme/hero.png" alt="Deplay: push your code, get a URL" width="100%">

### Put your projects online in a minute.

Import a GitHub repository, drop a folder, or run one command.
Deplay builds it and gives you an https address.

[**Open the platform**](https://ondeplay.fabrich.site) · [Website](https://deplay.fabrich.site) · [Command line](cli/README.md) · [Run it yourself](#run-it-yourself)

</div>

<br>

> Deplay is built and run by one person, for personal projects and a few independent developers. It is small on purpose, and it is not a Vercel replacement.

## Deploy in three moves

<img src="docs/readme/deploy.gif" alt="Importing a GitHub repository, checking the detected settings, pressing Deploy and watching the build go live" width="100%">

1. **Import.** Pick a GitHub repository (private ones too), a folder or a zip.
2. **Check.** Deplay recognises Nuxt, Next.js, Vite or plain HTML and fills in the install, build and output settings. Change what you want.
3. **Deploy.** The build runs in its own isolated container while you watch the log. When it ends, your site is live at `https://<name>.fabrich.site`, with free HTTPS.

## Or deploy from your terminal

<img src="docs/readme/cli.gif" alt="Running npx deplay-cli deploy in a project folder: the framework is detected, the files are uploaded, the build runs and the live address is printed" width="100%">

```sh
npx deplay-cli login --token dpl_xxxxxxxx   # token: Settings → CLI tokens
npx deplay-cli deploy                       # run it in your project folder
```

It detects your framework, uploads the folder, follows the build and prints the address. Run it again to publish a new version. Everything about it is in [cli/](cli/README.md).

## Services that keep running

<img src="docs/readme/services.png" alt="The web services page: two services running with their memory use, a restart button and live runtime logs" width="100%">

Got an API, a bot or a worker? Deploy a **Node.js or Python** process that listens on a port. It gets its own https address, is restarted if it crashes, and you can read its logs and memory use from the console. Environment variables are stored per project (encrypted) and given to the build and to the running service.

## A terminal in your browser

<img src="docs/readme/shell.gif" alt="A shell in the browser: npm install, a dev server started in the background with dpl, then shared through a public link" width="100%">

Every project can open a shell: an isolated container with the project's **permanent workspace** (npm, pip, git), several tabs, and background processes with `dpl start`. Started a dev server? Share it with a **public link** with the name and duration you choose, or **deploy a folder** of the workspace as a web service in one click. Also from a terminal with `deplay shell` and `deplay share`.

## Files you can share

<img src="docs/readme/buckets.png" alt="A bucket in the file manager with a share link for one image" width="100%">

**Buckets** are file storage with a real file manager: upload files and folders (drag and drop), preview, rename, move, copy, download as zip, and share any file with a link that expires. The content counts in your storage and is never executed.

## Your own domain

<img src="docs/readme/domains.gif" alt="Adding a custom domain, adding the two DNS records, and watching it turn Active with an HTTPS certificate" width="100%">

Add your domain, create the DNS records Deplay shows you, and that is it: the certificate is issued for free and renews by itself.

## Deploys on every push. Undo in one click.

<img src="docs/readme/autodeploy.png" alt="The deployments page: a GitHub webhook toggle and the history with a one-click rollback" width="100%">

Turn on the GitHub webhook and every push to your branch deploys by itself. Something broke? **Roll back** to an earlier version without rebuilding anything.

## It tells you first

<img src="docs/readme/monitoring.png" alt="The uptime page: availability, response time, a 24 hour strip, down and back-up alerts, and a scheduled task" width="100%">

Deplay checks your address **every minute** and tells you by e-mail, Slack or Discord when a site goes down, and again when it is back. Web services can also run **scheduled tasks** (cron).

## And also

- **Android app.** Overview, projects, deployments and build logs on your phone, with a CLI token. See [android/](android/README.md).
- **Administration** (`/admin`), for the person who runs the platform: users (suspend, limits, delete), projects, the build queue, containers, shells, buckets, tokens, an audit log with a hash chain, live security checks and system health. Administrators are listed in `.env`, never in the application, and have no usage limits on their own projects.
- **Limits** apply per account (700 MB of storage, 2 web services, 3 shells, 3 buckets, 1 build at a time, 1 GB and 1 CPU per service) and are listed in [config/limits.json](config/limits.json) and on the public site.

---

## Run it yourself

You need Node.js 22. Docker (or Podman) is only needed to run builds with isolation.

```sh
npm install
cp deploy/env.example .env      # then edit it (see below)
npm run db:migrate
npm run dev                     # http://localhost:3000
```

The example file uses the server's paths (`/opt/deplay/...`). Locally, set `DATABASE_URL="file:./dev.db"`, `NUXT_PROJECTS_STORAGE_DIR="./storage/projects"`, your Clerk development keys, and delete the other lines you do not need. In development the app also serves the public site, so `http://localhost:3000` shows the landing page when you are signed out.

To build projects, start the worker in another terminal. Locally you can skip containers with `BUILD_ISOLATION=none`; never do that on a server.

```sh
npm run worker
```

Other commands: `npm run build`, `npm run db:seed`, `npm test`, `npm run db:claim -- <clerk_user_id>`.

## Put it on a server

Production runs on a single Ubuntu VPS: nginx in front, the app under pm2, the worker under systemd, builds in containers. Everything needed is in [deploy/](deploy/), and [deploy/README.md](deploy/README.md) walks through the installation. Updating is one script:

```sh
sudo /opt/deplay/deploy/update.sh
```

It pulls `origin/main`, installs dependencies, builds, applies migrations, copies the public site and restarts the app and the worker. It stops if the server's copy of the repository has local changes.

<details>
<summary><b>How it fits together</b></summary>

<br>

```
Browser / CLI ──► Nuxt app (pages, API)  ──► SQLite (Prisma)
                         │
                         └─ storage/projects/<name>   uploaded files

Shell server (separate process) ◄── browser (WebSocket, one-time ticket from the app)
   └─ one container per session: project workspace in /work, account home in /home/dev

Worker (separate process) ──► reads queued deployments from the database
   ├─ prepares the code (copy or git clone)
   ├─ runs install and build in a container
   └─ publishes: static files for nginx, or a service container on a local port
```

The app and the worker only talk to each other through the database.

| Part | Choice |
|---|---|
| App | Nuxt 4, Vue 3, Nitro |
| Authentication | Clerk (sessions for the dashboard, personal tokens for the CLI) |
| Database | SQLite through Prisma 6 |
| Worker | Node script in [worker/](worker/), outside Nuxt |
| Isolation | One container per build, service and shell session (Podman, rootless) |
| Public site | static HTML in [public/landing-hero-concept/](public/landing-hero-concept/), English and French |
| Android app | native Kotlin / Compose app in [android/](android/), uses the API with a CLI token |

| Address | What it serves |
|---|---|
| `deplay.fabrich.site` | public site (landing, runtimes, docs), static files through nginx |
| `ondeplay.fabrich.site` | the platform: sign-in, dashboard, API |
| `<name>.fabrich.site` | a published project |

</details>

<details>
<summary><b>Repository layout</b></summary>

<br>

```
pages/ components/ layouts/   dashboard (Nuxt); pages/admin/ is the administration
server/api/                   HTTP routes
server/middleware/            landing (dev only), CLI token authentication, CSRF
server/api/admin/             administration routes (404 for everyone but administrators)
server/utils/                 database, storage, limits, mappers
worker/                       build and publish worker, shell server (shell-gateway.mjs), cron, notifications, custom domains
tests/                        unit tests (`npm test`): cron, notifications and SSRF guard, nginx script, security monitor
prisma/                       schema and migrations
config/                       limits, runtimes, reserved names
public/landing-hero-concept/  public site
cli/                          deplay-cli (npm package, published separately)
android/                      the Android app
deploy/                       nginx, systemd, pm2, update script, VPS notes
docs/readme/                  the pictures and GIFs of this page, and the script that builds them
```

[CONTEXT.md](CONTEXT.md) goes into more detail (in French): routes, worker behaviour, design decisions and security status.

</details>

<details>
<summary><b>Security notes</b></summary>

<br>

The full audit (what is protected, what was fixed, what remains open) is in [SECURITY.md](SECURITY.md), in French.

- Builds run in unprivileged containers with a read-only filesystem, only the build folder mounted, and limits on memory, CPU and processes.
- A project always belongs to one account; another account sees a 404.
- CLI tokens are stored as SHA-256 hashes, shown once, and can be revoked in Settings.
- Sites are published on subdomains of the same registrable domain as the platform. Keep that in mind before opening sign-ups widely: scripts on a published site run next to the platform's cookies.

</details>

<details>
<summary><b>About the pictures on this page</b></summary>

<br>

The screenshots and GIFs are illustrations of the console, drawn with the console's own design tokens and **demo data** (invented names, numbers and addresses). They are built from [docs/readme/src/](docs/readme/src/) by `node docs/readme/build.mjs`, which needs Playwright and ffmpeg (see the top of that script).

</details>

## License

No license has been chosen yet. Until one is added, all rights are reserved.
